"""GEN-IMAGE (2026-12-10): nhieu tai khoan Gemini trong MOT gateway.

File moi cua gen-image-noti (khong co trong ma goc). Truoc day 1 container = 1 tai
khoan Google (cookie trong providers.gemini). Module nay giu mot danh sach tai khoan,
moi tai khoan mot GeminiProvider rieng (tai dung nguyen code tao anh cua provider),
admin them / sua / xoa qua /admin/api/gemini-accounts, app chon tai khoan cho tung
anh bang header `X-Gemini-Account`. Khong co header thi route tao anh chay y nhu cu
(provider "gemini" cua registry).

Bi mat: gia tri cookie CHI nam trong data/config.json (khoa `gemini_accounts`) va
trong client dang chay. Khong bao gio ghi log, tra ve API hay dua vao thong bao loi
(chi tra `psid_hint` = 4 ky tu dau + 4 ky tu cuoi).
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import os
import re
import secrets
from collections.abc import AsyncIterator, Mapping
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from gemini_webapi import AuthError
from gemini_webapi import TimeoutError as GeminiTimeoutError

from . import webapi_patches
from .admin import require_admin
from .config import settings
from .providers.base import BaseProvider
from .providers.gemini import GeminiProvider
from .store import store

logger = logging.getLogger("gemini-gateway")

ACCOUNTS_KEY = "gemini_accounts"
MIGRATED_KEY = "gemini_accounts_migrated"
ACCOUNT_HEADER = "x-gemini-account"
ACCOUNT_ID_RE = re.compile(r"^gacc_[0-9a-f]{24}$")

# Khoi tao client cho mot tai khoan (lay access token + danh sach model). Thap hon
# REQUEST_TIMEOUT (300s) vi admin dang cho tren giao dien.
INIT_TIMEOUT = float(os.getenv("GEMINI_ACCOUNT_INIT_TIMEOUT", "60"))

LABEL_MAX = 80
COOKIES_MAX = 20000
COOKIE_VALUE_MAX = 4096

PSID = "__Secure-1PSID"
PSIDTS = "__Secure-1PSIDTS"

MSG_NO_PSID = "Không tìm thấy cookie __Secure-1PSID trong nội dung đã dán."
# GEN-IMAGE (2026-12-11): tu ~2026-11-19 Google can ca dong Cookie (xem webapi_patches.py).
MSG_AUTH = (
    "Google không nhận phiên đăng nhập này (cookie thiếu hoặc đã hết hạn). Mở "
    "gemini.google.com đang đăng nhập, chép lại CẢ DÒNG Cookie rồi dán lại."
)
MSG_ONLY_PAIR = (
    "Google không còn nhận riêng __Secure-1PSID và __Secure-1PSIDTS. Chép CẢ DÒNG Cookie "
    "của gemini.google.com (F12 > Network > request app > Request Headers > Cookie) rồi dán lại."
)
MSG_CONNECT = "Không kết nối được Gemini bằng cookie này: {reason}"
# GEN-IMAGE (2026-12-11): het gio = mang may chu -> Google, KHONG phai cookie sai. Noi ro
# de admin kiem mang thay vi lay cookie moi mai (loi that 11/12: treo 60s tren mini PC).
MSG_NETWORK = (
    "Gateway không nhận được phản hồi từ Google sau {seconds} giây. Mạng từ máy chủ tới "
    "gemini.google.com đang chậm hoặc bị chặn (DNS, IPv6, tường lửa, proxy). Kiểm tra mạng "
    "của máy chủ rồi thử lại."
)
MSG_BAD_BODY = "Dữ liệu gửi lên không hợp lệ."

# AccountStatus cua gemini_webapi ma tai khoan khong dung duoc (Google chan han).
_HARD_BLOCKED = {
    "ACCOUNT_REJECTED",
    "LOCATION_REJECTED",
    "ACCOUNT_REJECTED_BY_GUARDIAN",
    "GUARDIAN_APPROVAL_REQUIRED",
}


# ============================== doc cookie ==============================


# (ten, gia tri, ten mien) - mot cookie trong bo cookie cua tai khoan.
CookieEntry = tuple[str, str, str]

ROOT_DOMAIN = ".google.com"
GEMINI_DOMAIN = "gemini.google.com"
# GEN-IMAGE (2026-12-11): cookie RIENG cua gemini.google.com. Dong Cookie khong ghi ten mien;
# dat chung len .google.com thi gui ca sang lh3.google.com -> tai anh tao ra bi 403
# (HanaokaYuzu/Gemini-API#381, cach lam cua Nativu5/Gemini-FastAPI d1fe663).
GEMINI_HOST_COOKIES = frozenset({"OSID", "__Secure-OSID"})
COOKIES_COUNT_MAX = 120
_COOKIE_NAME_RE = re.compile(r"^[!#$%&'*+\-.^_`|~0-9A-Za-z]{1,128}$")


@dataclass(frozen=True, slots=True)
class ParsedCookies:
    secure_1psid: str
    secure_1psidts: str
    # GEN-IMAGE (2026-12-11): CA BO cookie da dan (gom 2 cookie tren), dung ten mien.
    cookies: tuple[CookieEntry, ...] = ()


# Gia tri cookie hop le: ASCII in duoc, khong dau cach / ; / , / nhay / backslash.
_COOKIE_VALUE_RE = re.compile(r"^[!#-+\--:<-\[\]-~]+$")
_BARE_FORBIDDEN = frozenset("=;{[\r\n")


def _clean_value(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    text = value.strip()
    if len(text) >= 2 and text[0] == text[-1] == '"':
        text = text[1:-1].strip()
    return text


def _valid_value(value: str) -> bool:
    return 0 < len(value) <= COOKIE_VALUE_MAX and bool(_COOKIE_VALUE_RE.match(value))


def _is_google_root(domain: Any) -> bool:
    return isinstance(domain, str) and domain.strip().lstrip(".").lower() == "google.com"


def _cookie_domain(name: str, domain: Any) -> str | None:
    """Ten mien luu cookie: dong Cookie (khong co ten mien) -> OSID ve gemini.google.com,
    con lai .google.com; ban xuat co ten mien thi chi nhan google.com va mien con cua no."""
    if domain is None or (isinstance(domain, str) and not domain.strip()):
        return GEMINI_DOMAIN if name in GEMINI_HOST_COOKIES else ROOT_DOMAIN
    if not isinstance(domain, str):
        return None
    host = domain.strip().lower()
    bare = host.lstrip(".")
    if bare == "google.com":
        return ROOT_DOMAIN
    if bare.endswith(".google.com"):
        return host
    return None


def _collect(jar: dict[tuple[str, str], str] | None, name: str, value: Any, domain: Any) -> None:
    if jar is None or len(jar) >= COOKIES_COUNT_MAX or not _COOKIE_NAME_RE.match(name):
        return
    target = _cookie_domain(name, domain)
    clean = _clean_value(value)
    if target is None or not _valid_value(clean):
        return
    jar.setdefault((name, target), clean)


def _put(
    found: dict[str, str],
    roots: set[str],
    name: Any,
    value: Any,
    domain: Any = None,
    jar: dict[tuple[str, str], str] | None = None,
) -> None:
    """Gom cookie can tim. Trung ten: cookie cua `.google.com` thang (ban xuat tu
    trinh duyet co the kem ca `.google.com.vn`...), con lai giu cai gap truoc.
    GEN-IMAGE (2026-12-11): `jar` gom them MOI cookie hop le (ca bo cua tai khoan)."""
    if not isinstance(name, str):
        return
    key = name.strip()
    _collect(jar, key, value, domain)
    if key not in (PSID, PSIDTS):
        return
    root = _is_google_root(domain)
    if key not in found or (root and key not in roots):
        found[key] = _clean_value(value)
        if root:
            roots.add(key)


def _from_header(text: str, jar: dict[tuple[str, str], str] | None = None) -> dict[str, str]:
    found: dict[str, str] = {}
    roots: set[str] = set()
    for part in re.split(r"[;\r\n]+", text):
        name, sep, value = part.partition("=")
        if sep:
            _put(found, roots, name, value, jar=jar)
    return found


def _from_netscape(text: str, jar: dict[tuple[str, str], str] | None = None) -> dict[str, str]:
    found: dict[str, str] = {}
    roots: set[str] = set()
    for raw_line in text.splitlines():
        line = raw_line.rstrip("\r\n")
        if line.startswith("#HttpOnly_"):
            line = line[len("#HttpOnly_") :]
        elif line.lstrip().startswith("#") or not line.strip():
            continue
        cols = line.split("\t")
        if len(cols) >= 7:
            _put(found, roots, cols[5], cols[6], cols[0], jar=jar)
    return found


def _from_json(text: str, jar: dict[tuple[str, str], str] | None = None) -> dict[str, str]:
    try:
        data = json.loads(text)
    except (ValueError, RecursionError):
        return {}
    found: dict[str, str] = {}
    roots: set[str] = set()

    def walk_list(items: list[Any]) -> None:
        for item in items:
            if isinstance(item, Mapping) and "name" in item and "value" in item:
                _put(found, roots, item.get("name"), item.get("value"), item.get("domain"), jar)

    if isinstance(data, list):
        walk_list(data)
    elif isinstance(data, Mapping):
        if isinstance(data.get("cookies"), list):
            walk_list(data["cookies"])
        for name, value in data.items():
            if isinstance(value, str):
                _put(found, roots, name, value, jar=jar)
    return found


def parse_cookies(raw: str | None, secure_1psidts: str | None = None) -> ParsedCookies | None:
    """Doc __Secure-1PSID / __Secure-1PSIDTS tu noi dung admin dan vao.

    Nhan: (a) gia tri tran = __Secure-1PSID; (b) chuoi header Cookie (`a=b; ...`,
    co the co tien to `Cookie:`); (c) JSON: mang {name, value} (cookie-editor) hoac
    object ten -> gia tri; (d) cookies.txt kieu Netscape (tab, ten cot 6, gia tri cot
    7). `secure_1psidts` truyen rieng (khac rong) thang gia tri trong noi dung dan.
    Tra None khi khong co __Secure-1PSID hop le.
    GEN-IMAGE (2026-12-11): giu CA BO cookie hop le cua google.com (`cookies`), khong chi 2
    cookie: Google gio can ca bo moi cho vao gemini.google.com.
    """
    text = (raw or "").strip()
    if text[:7].lower() == "cookie:":
        text = text[7:].strip()

    found: dict[str, str]
    jar: dict[tuple[str, str], str] = {}
    if not text:
        found = {}
    elif text[0] in "{[":
        found = _from_json(text, jar)
    elif "\t" in text:
        found = _from_netscape(text, jar)
        if not found:
            jar.clear()
            found = _from_header(text, jar)
    elif not any(ch in _BARE_FORBIDDEN or ch.isspace() for ch in text):
        found = {PSID: text}
    else:
        found = _from_header(text, jar)

    psid = _clean_value(found.get(PSID, ""))
    if not _valid_value(psid):
        return None
    psidts = _clean_value(secure_1psidts or "") or _clean_value(found.get(PSIDTS, ""))
    if psidts and not _valid_value(psidts):
        psidts = ""
    # 2 cookie chinh luon la ban da chon o tren (uu tien .google.com), tren .google.com.
    entries = [
        (name, value, domain) for (name, domain), value in jar.items() if name not in (PSID, PSIDTS)
    ]
    entries[:0] = [(PSID, psid, ROOT_DOMAIN)] + ([(PSIDTS, psidts, ROOT_DOMAIN)] if psidts else [])
    return ParsedCookies(secure_1psid=psid, secure_1psidts=psidts, cookies=tuple(entries))


def pair_cookies(psid: str, psidts: str) -> tuple[CookieEntry, ...]:
    """Bo cookie chi co 2 cookie chinh (du lieu cu / extension)."""
    entries: list[CookieEntry] = [(PSID, psid, ROOT_DOMAIN)]
    if psidts:
        entries.append((PSIDTS, psidts, ROOT_DOMAIN))
    return tuple(entries)


def with_psidts(cookies: tuple[CookieEntry, ...], psidts: str) -> tuple[CookieEntry, ...]:
    """Thay __Secure-1PSIDTS trong bo cookie (extension day gia tri moi len)."""
    rest = [c for c in cookies if not (c[0] == PSIDTS and c[2] == ROOT_DOMAIN)]
    if psidts:
        rest.insert(1 if rest and rest[0][0] == PSID else 0, (PSIDTS, psidts, ROOT_DOMAIN))
    return tuple(rest)


def cookies_from_record(raw: Any, psid: str, psidts: str) -> tuple[CookieEntry, ...]:
    """Bo cookie luu trong config.json; ban ghi cu (truoc 0.1.4) chi co 2 cookie."""
    entries: list[CookieEntry] = []
    seen: set[tuple[str, str]] = set()
    for item in raw if isinstance(raw, list) else []:
        if not isinstance(item, Mapping):
            continue
        name, value, domain = item.get("name"), item.get("value"), item.get("domain")
        if not (isinstance(name, str) and isinstance(value, str) and isinstance(domain, str)):
            continue
        if name in (PSID, PSIDTS) or (name, domain) in seen:
            continue
        if _COOKIE_NAME_RE.match(name) and _valid_value(value) and _cookie_domain(name, domain):
            seen.add((name, domain))
            entries.append((name, value, domain))
    return pair_cookies(psid, psidts) + tuple(entries[:COOKIES_COUNT_MAX])


def psid_hint(psid: str) -> str:
    """4 ky tu dau + "…" + 4 ky tu cuoi; gia tri ngan (khong phai cookie that) che het."""
    if len(psid) < 12:
        return "…"
    return f"{psid[:4]}…{psid[-4:]}"


def _sanitize(text: str, values: tuple[str, ...]) -> str:
    """Bo gia tri cookie (neu lot vao thong bao loi), gon dau cach, cat 200 ky tu."""
    out = text
    for value in values:
        if value and len(value) >= 4:
            out = out.replace(value, "***")
    out = re.sub(r"(__Secure-[A-Za-z0-9]+)=[^;\s,]+", r"\1=***", out)
    out = " ".join(out.split())
    return out[:200]


def _now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


# ============================== tai khoan ==============================


class AccountConnectError(Exception):
    """Khoi tao client cho mot bo cookie that bai. `message` da sach bi mat."""

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


def _client_status_name(client: Any) -> str:
    status = getattr(client, "account_status", None)
    return str(getattr(status, "name", "") or "")


def _client_unauthenticated(client: Any) -> bool:
    """gemini_webapi KHONG nem loi khi cookie hong: no roi ve phien khach ("Guest")
    hoac phien UNAUTHENTICATED van lay duoc access token. Phai tu soi."""
    if client is None:
        return False
    source = str(getattr(client, "_cookie_source", "") or "")
    return _client_status_name(client) == "UNAUTHENTICATED" or source.startswith("Guest")


def _is_auth_failure(exc: BaseException) -> bool:
    message = str(exc)
    return (
        isinstance(exc, AuthError)
        or "UNAUTHENTICATED" in message
        or ("cookies have expired" in message)
    )


def _connect_error_message(exc: BaseException, values: tuple[str, ...]) -> str:
    # GEN-IMAGE PATCH (2026-12-11): init loi -> InitReentryError (webapi_patches); bao loi goc.
    exc = webapi_patches.root_cause(exc)
    if _is_auth_failure(exc):
        return MSG_AUTH
    message = str(exc)
    if isinstance(exc, (GeminiTimeoutError, TimeoutError)):
        return MSG_NETWORK.format(seconds=int(INIT_TIMEOUT))
    reason = type(exc).__name__ + (f": {message}" if message else "")
    return MSG_CONNECT.format(reason=_sanitize(reason, values))


async def _close_quietly(provider: BaseProvider | None) -> None:
    if provider is None:
        return
    try:
        await provider.close()
    except Exception as exc:  # dong hong khong duoc chan viec khac
        logger.warning("[gemini-accounts] loi khi dong client: %s", type(exc).__name__)


@dataclass(eq=False)
class GeminiAccount:
    id: str
    label: str
    enabled: bool
    secure_1psid: str
    secure_1psidts: str
    created_at: str
    updated_at: str
    # GEN-IMAGE (2026-12-11): ca bo cookie (gom 2 cookie tren); rong = chi 2 cookie tren.
    cookies: tuple[CookieEntry, ...] = ()
    provider: GeminiProvider | None = None
    starting: bool = False
    last_error: str | None = None
    # Thao tac quan tri tren CUNG tai khoan chay tuan tu (reconnect, doi cookie...).
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    # GEMINI_IMAGE_CONCURRENCY ap dung theo TUNG tai khoan (quota tinh theo tai khoan).
    slots: asyncio.Semaphore = field(
        default_factory=lambda: asyncio.Semaphore(max(1, settings.gemini_image_concurrency))
    )

    @property
    def ready(self) -> bool:
        provider = self.provider
        return bool(
            self.enabled
            and provider is not None
            and provider.ready
            and not _client_unauthenticated(provider.client)
        )

    @property
    def status(self) -> str:
        if not self.enabled:
            return "disabled"
        if self.starting:
            return "starting"
        return "ready" if self.ready else "error"

    def error_message(self) -> str | None:
        status = self.status
        if status in ("ready", "disabled"):
            return None
        if self.last_error:
            return self.last_error
        if status == "starting":
            return None
        provider = self.provider
        if provider is not None and _client_unauthenticated(provider.client):
            return MSG_AUTH
        return "Chưa kết nối Gemini"

    def view(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "label": self.label,
            "enabled": self.enabled,
            "ready": self.ready,
            "status": self.status,
            "last_error": self.error_message(),
            "psid_hint": psid_hint(self.secure_1psid),
            "has_psidts": bool(self.secure_1psidts),
            "cookie_count": len(self.jar()),
            "created_at": self.created_at,
            "updated_at": self.updated_at,
        }

    def record(self) -> dict[str, Any]:
        """Ban ghi luu xuong config.json (CO cookie - chi o day)."""
        return {
            "id": self.id,
            "label": self.label,
            "enabled": self.enabled,
            "secure_1psid": self.secure_1psid,
            "secure_1psidts": self.secure_1psidts,
            "cookies": [
                {"name": name, "value": value, "domain": domain}
                for name, value, domain in self.jar()
                if name not in (PSID, PSIDTS)
            ],
            "created_at": self.created_at,
            "updated_at": self.updated_at,
        }

    def jar(self) -> tuple[CookieEntry, ...]:
        """Bo cookie dung de ket noi (2 cookie chinh luon dung gia tri hien tai)."""
        rest = tuple(c for c in self.cookies if c[0] not in (PSID, PSIDTS))
        return pair_cookies(self.secure_1psid, self.secure_1psidts) + rest


class AccountManager:
    def __init__(self) -> None:
        self._accounts: dict[str, GeminiAccount] = {}
        # psid dang duoc them (cho khoi tao) -> nhan, chan hai lan them dong thoi.
        self._pending: dict[str, str] = {}
        # Client cu dang cho request dang chay xong roi moi dong.
        self._inflight: dict[GeminiProvider, int] = {}
        self._retiring: set[asyncio.Task[None]] = set()
        self._startup_task: asyncio.Task[None] | None = None

    # ---------------- luu / nap ----------------

    def load(self) -> None:
        """Nap danh sach tu store (khong ket noi). Ban ghi hong bi bo qua."""
        accounts: dict[str, GeminiAccount] = {}
        raw = store.data.get(ACCOUNTS_KEY)
        for entry in raw if isinstance(raw, list) else []:
            if not isinstance(entry, Mapping):
                continue
            account_id = entry.get("id")
            psid = entry.get("secure_1psid")
            if not (isinstance(account_id, str) and ACCOUNT_ID_RE.match(account_id)):
                logger.warning("[gemini-accounts] bo qua ban ghi khong co id hop le")
                continue
            if not (isinstance(psid, str) and psid):
                logger.warning("[gemini-accounts] bo qua %s: thieu cookie", account_id)
                continue
            now = _now_iso()
            psidts = str(entry.get("secure_1psidts") or "")
            accounts[account_id] = GeminiAccount(
                id=account_id,
                label=str(entry.get("label") or "Gemini")[:LABEL_MAX],
                enabled=bool(entry.get("enabled", True)),
                secure_1psid=psid,
                secure_1psidts=psidts,
                created_at=str(entry.get("created_at") or now),
                updated_at=str(entry.get("updated_at") or now),
                cookies=cookies_from_record(entry.get("cookies"), psid, psidts),
            )
        self._accounts = accounts

    def _persist(self) -> None:
        # store.update gop sau: list bi thay NGUYEN CA (khong tron phan tu).
        store.update({ACCOUNTS_KEY: [a.record() for a in self.list()], MIGRATED_KEY: True})

    # ---------------- doc ----------------

    def list(self) -> list[GeminiAccount]:
        return sorted(self._accounts.values(), key=lambda a: a.created_at)

    def get(self, account_id: str) -> GeminiAccount | None:
        return self._accounts.get(account_id)

    def require(self, account_id: str) -> GeminiAccount:
        account = self._accounts.get(account_id)
        if account is None:
            raise HTTPException(
                status_code=404, detail=f"Không có tài khoản Gemini '{account_id[:64]}'."
            )
        return account

    def counts(self) -> dict[str, int]:
        accounts = list(self._accounts.values())
        return {"total": len(accounts), "ready": sum(1 for a in accounts if a.ready)}

    def _owner_of(self, psid: str, exclude: str | None = None) -> str | None:
        """Nhan cua tai khoan (hoac ban dang them) dang giu psid nay."""
        for account in self._accounts.values():
            if account.id != exclude and secrets.compare_digest(account.secure_1psid, psid):
                return account.label
        return self._pending.get(psid)

    def _default_label(self) -> str:
        used = {a.label for a in self._accounts.values()} | set(self._pending.values())
        n = len(self._accounts) + 1
        while f"Gemini {n}" in used:
            n += 1
        return f"Gemini {n}"

    # ---------------- ket noi ----------------

    def _provider_config(
        self, psid: str, psidts: str, cookies: tuple[CookieEntry, ...]
    ) -> dict[str, Any]:
        # proxy + model mac dinh dung chung voi provider "gemini" cu.
        legacy = store.provider_config("gemini")
        return {
            "enabled": True,
            "secure_1psid": psid,
            "secure_1psidts": psidts,
            # GEN-IMAGE (2026-12-11): ca bo cookie -> providers.gemini.cookie_jar_from
            "cookie_jar": [list(c) for c in cookies],
            "proxy": legacy.get("proxy") or "",
            "default_model": legacy.get("default_model") or "",
        }

    async def _connect(
        self,
        psid: str,
        psidts: str,
        cookies: tuple[CookieEntry, ...] = (),
        *,
        fresh: bool = False,
    ) -> GeminiProvider:
        """Tao client MOI va kiem no dang nhap that. Loi -> dong client, nem
        AccountConnectError (thong bao da sach cookie).

        fresh=True: cookie admin VUA DAN (them / doi cookie). Bo cache xoay vong cu cua
        psid nay truoc de chi thu MOT lan bang dung cookie da dan (cache cu ra phien
        UNAUTHENTICATED lam ton them mot lan khoi tao, co khi treo toi het gio)."""
        cookies = cookies or pair_cookies(psid, psidts)
        values = (psid, psidts, *(value for _, value, _ in cookies))
        # Chi co 2 cookie chinh: Google gio tu choi -> noi ro can ca dong Cookie.
        msg_auth = MSG_ONLY_PAIR if len(cookies) <= 2 else MSG_AUTH
        if fresh:
            self._drop_cache_file(psid)
        loop = asyncio.get_running_loop()
        for attempt in range(1 if fresh else 2):
            provider = GeminiProvider(self._provider_config(psid, psidts, cookies))
            started = loop.time()
            try:
                await asyncio.wait_for(provider.start(), timeout=INIT_TIMEOUT)
            except BaseException as exc:
                source = str(getattr(provider.client, "_cookie_source", "") or "")
                await _close_quietly(provider)
                if not isinstance(exc, Exception):
                    raise
                cause = webapi_patches.root_cause(exc)
                # chi ten loai loi + thoi gian, khong bao gio noi dung (co the chua cookie)
                logger.warning(
                    "[gemini-accounts] khoi tao client loi sau %.1fs (lan %d): %s",
                    loop.time() - started,
                    attempt + 1,
                    type(cause).__name__,
                )
                if _is_auth_failure(cause):
                    # GEN-IMAGE (2026-12-11): webapi_patches nem AuthError khi phien bi dang
                    # xuat. Cache xoay vong cu bi tu choi -> bo cache, thu lai bang cookie luu.
                    if attempt == 0 and not fresh and source.startswith("Cache"):
                        self._drop_cache_file(psid)
                        continue
                    raise AccountConnectError(msg_auth) from None
                raise AccountConnectError(_connect_error_message(exc, values)) from None
            logger.info(
                "[gemini-accounts] khoi tao client xong sau %.1fs (lan %d)",
                loop.time() - started,
                attempt + 1,
            )
            client = provider.client
            if client is None:  # start() khong tao client (khong le xay ra: co psid)
                raise AccountConnectError(MSG_AUTH)
            status = _client_status_name(client)
            if status in _HARD_BLOCKED:
                await _close_quietly(provider)
                raise AccountConnectError(
                    MSG_CONNECT.format(reason=f"Google từ chối tài khoản ({status})")
                )
            if not _client_unauthenticated(client):
                return provider
            source = str(getattr(client, "_cookie_source", "") or "")
            await _close_quietly(provider)
            # Cache cookie da xoay vong (GEMINI_COOKIE_PATH) duoc thu TRUOC cookie
            # vua dan; cache cu ra phien UNAUTHENTICATED thi thu vien tu xoa cache ->
            # thu lai MOT lan bang dung cookie admin dua.
            if attempt == 0 and source.startswith("Cache"):
                continue
            break
        raise AccountConnectError(msg_auth)

    async def _retire(self, provider: GeminiProvider | None) -> None:
        """Dong client cu; con request dang chay thi doi chung xong (toi da
        REQUEST_TIMEOUT) roi moi dong o nen."""
        if provider is None:
            return
        if self._inflight.get(provider, 0) <= 0:
            await _close_quietly(provider)
            return
        task = asyncio.create_task(self._drain_and_close(provider))
        self._retiring.add(task)
        task.add_done_callback(self._retiring.discard)

    async def _drain_and_close(self, provider: GeminiProvider) -> None:
        loop = asyncio.get_running_loop()
        deadline = loop.time() + settings.request_timeout + 30
        try:
            while self._inflight.get(provider, 0) > 0 and loop.time() < deadline:
                await asyncio.sleep(0.5)
        finally:
            await _close_quietly(provider)

    async def _start(self, account: GeminiAccount) -> None:
        """Ket noi lai mot tai khoan (goi khi dang giu account.lock). Loi ghi vao
        last_error, khong nem."""
        account.starting = True
        old = account.provider
        try:
            provider = await self._connect(
                account.secure_1psid, account.secure_1psidts, account.jar()
            )
        except AccountConnectError as exc:
            account.provider = None
            account.last_error = exc.message
            logger.warning("[gemini-accounts] %s ket noi that bai", account.id)
            await self._retire(old)
            return
        finally:
            account.starting = False
        if self._accounts.get(account.id) is not account or not account.enabled:
            # Bi xoa / tat trong luc dang ket noi.
            await _close_quietly(provider)
            return
        account.provider = provider
        account.last_error = None
        logger.info("[gemini-accounts] %s da ket noi", account.id)
        await self._retire(old)

    # ---------------- thao tac quan tri ----------------

    @contextlib.contextmanager
    def _reserve(self, psid: str, label: str, exclude: str | None = None) -> Any:
        owner = self._owner_of(psid, exclude=exclude)
        if owner is not None:
            raise HTTPException(
                status_code=409, detail=f"Cookie này đã được thêm (tài khoản {owner})."
            )
        self._pending[psid] = label
        try:
            yield
        finally:
            self._pending.pop(psid, None)

    async def add(self, label: str | None, cookies: str, psidts: str | None) -> GeminiAccount:
        parsed = parse_cookies(cookies, psidts)
        if parsed is None:
            raise HTTPException(status_code=400, detail=MSG_NO_PSID)
        name = (label or "").strip() or self._default_label()
        with self._reserve(parsed.secure_1psid, name):
            try:
                provider = await self._connect(
                    parsed.secure_1psid, parsed.secure_1psidts, parsed.cookies, fresh=True
                )
            except AccountConnectError as exc:
                logger.warning("[gemini-accounts] them tai khoan that bai (khoi tao client)")
                raise HTTPException(status_code=422, detail=exc.message) from None
            now = _now_iso()
            account = GeminiAccount(
                id=f"gacc_{secrets.token_hex(12)}",
                label=name,
                enabled=True,
                secure_1psid=parsed.secure_1psid,
                secure_1psidts=parsed.secure_1psidts,
                created_at=now,
                updated_at=now,
                cookies=parsed.cookies,
                provider=provider,
            )
            self._accounts[account.id] = account
            try:
                self._persist()
            except Exception:
                self._accounts.pop(account.id, None)
                await _close_quietly(provider)
                logger.exception("[gemini-accounts] khong ghi duoc config.json")
                raise HTTPException(
                    status_code=500, detail="Không lưu được tài khoản Gemini."
                ) from None
        logger.info("[gemini-accounts] da them %s", account.id)
        return account

    async def update_cookies(
        self, account_id: str, cookies: str, psidts: str | None
    ) -> GeminiAccount:
        account = self.require(account_id)
        parsed = parse_cookies(cookies, psidts)
        if parsed is None:
            raise HTTPException(status_code=400, detail=MSG_NO_PSID)
        with self._reserve(parsed.secure_1psid, account.label, exclude=account.id):
            async with account.lock:
                if self._accounts.get(account.id) is not account:
                    self.require(account_id)  # vua bi xoa -> 404
                try:
                    provider = await self._connect(
                        parsed.secure_1psid, parsed.secure_1psidts, parsed.cookies, fresh=True
                    )
                except AccountConnectError as exc:
                    # Cookie / client cu GIU NGUYEN.
                    logger.warning("[gemini-accounts] %s doi cookie that bai", account.id)
                    raise HTTPException(status_code=422, detail=exc.message) from None
                if self._accounts.get(account.id) is not account:
                    await _close_quietly(provider)
                    self.require(account_id)
                old = account.provider
                old_psid = account.secure_1psid
                account.secure_1psid = parsed.secure_1psid
                account.secure_1psidts = parsed.secure_1psidts
                account.cookies = parsed.cookies
                account.updated_at = _now_iso()
                account.last_error = None
                if account.enabled:
                    account.provider = provider
                else:  # tai khoan dang tat: chi kiem cookie roi dong lai
                    account.provider = None
                    await _close_quietly(provider)
                self._persist()
                await self._retire(old)
                if old_psid != account.secure_1psid:
                    self._clear_cookie_cache(old_psid)
        logger.info("[gemini-accounts] %s da doi cookie", account.id)
        return account

    async def patch(
        self, account_id: str, label: str | None, enabled: bool | None
    ) -> GeminiAccount:
        account = self.require(account_id)
        async with account.lock:
            self.require(account_id)
            if label is not None:
                name = label.strip()
                if not name:
                    raise HTTPException(
                        status_code=400, detail="Tên tài khoản không được để trống."
                    )
                account.label = name
            toggled = enabled is not None and bool(enabled) != account.enabled
            if toggled:
                account.enabled = bool(enabled)
                account.last_error = None
            account.updated_at = _now_iso()
            self._persist()
            if toggled and not account.enabled:
                old, account.provider = account.provider, None
                await self._retire(old)
                logger.info("[gemini-accounts] %s da tat", account.id)
            elif toggled:
                await self._start(account)
        return account

    async def delete(self, account_id: str) -> None:
        account = self.require(account_id)
        async with account.lock:
            if self._accounts.pop(account.id, None) is None:
                self.require(account_id)
            self._persist()
            old, account.provider = account.provider, None
            account.enabled = False
            await self._retire(old)
            self._clear_cookie_cache(account.secure_1psid)
        logger.info("[gemini-accounts] da xoa %s", account.id)

    async def reconnect(self, account_id: str) -> GeminiAccount:
        account = self.require(account_id)
        async with account.lock:
            self.require(account_id)
            if account.enabled:
                await self._start(account)
        return account

    async def apply_extension_cookies(self, psid: str, psidts: str) -> str | None:
        """Extension day cookie len: psid trung tai khoan nao thi cap nhat + ket noi
        lai tai khoan do. Tra id tai khoan (None = khong trung)."""
        account = next(
            (a for a in self._accounts.values() if secrets.compare_digest(a.secure_1psid, psid)),
            None,
        )
        if account is None:
            return None
        async with account.lock:
            if self._accounts.get(account.id) is not account:
                return None
            if psidts == account.secure_1psidts and account.ready:
                return account.id
            account.secure_1psidts = psidts
            account.cookies = with_psidts(account.jar(), psidts)
            account.updated_at = _now_iso()
            self._persist()
            if account.enabled:
                await self._start(account)
        logger.info("[gemini-accounts] %s nhan cookie tu extension", account.id)
        return account.id

    def _clear_cookie_cache(self, psid: str) -> None:
        """Xoa file cache cookie xoay vong cua gemini_webapi cho psid khong con ai dung."""
        if not psid or self._owner_of(psid) is not None:
            return
        legacy = store.provider_config("gemini").get("secure_1psid") or ""
        if legacy and secrets.compare_digest(str(legacy), psid):
            return
        self._drop_cache_file(psid)

    @staticmethod
    def _drop_cache_file(psid: str) -> None:
        """Xoa file cache cookie xoay vong cua gemini_webapi cho psid nay (neu co)."""
        if not psid:
            return
        base = Path(os.environ.get("GEMINI_COOKIE_PATH", "") or "")
        if not str(base):
            return
        target = base / f".cached_cookies_{psid}.json"
        with contextlib.suppress(OSError, ValueError):
            if target.resolve().parent == base.resolve() and target.is_file():
                target.unlink()

    # ---------------- vong doi ----------------

    def migrate_legacy(self) -> None:
        """Lan dau: chua co tai khoan nao ma providers.gemini co cookie -> nhap thanh
        "Gemini 1". Danh dau da lam (xoa tai khoan do sau nay khong nhap lai)."""
        if store.data.get(MIGRATED_KEY):
            return
        if not self._accounts:
            legacy = store.provider_config("gemini")
            psid = str(legacy.get("secure_1psid") or "").strip()
            if psid:
                now = _now_iso()
                account = GeminiAccount(
                    id=f"gacc_{secrets.token_hex(12)}",
                    label="Gemini 1",
                    enabled=True,
                    secure_1psid=psid,
                    secure_1psidts=str(legacy.get("secure_1psidts") or "").strip(),
                    created_at=now,
                    updated_at=now,
                )
                self._accounts[account.id] = account
                logger.info("[gemini-accounts] da nhap cookie cu thanh %s", account.id)
        self._persist()

    async def startup(self, background: bool = True) -> None:
        """Nap + chuyen doi + ket noi moi tai khoan dang bat. Mot tai khoan loi khong
        chan tai khoan khac. background=True: ket noi chay nen, app phuc vu ngay."""
        self.load()
        try:
            self.migrate_legacy()
        except Exception:
            logger.exception("[gemini-accounts] chuyen doi cookie cu that bai")
        enabled = [a for a in self._accounts.values() if a.enabled]
        for account in enabled:
            account.starting = True
        if background:
            self._startup_task = asyncio.create_task(self._start_many(enabled))
        else:
            await self._start_many(enabled)

    async def _start_many(self, accounts: list[GeminiAccount]) -> None:
        async def one(account: GeminiAccount) -> None:
            async with account.lock:
                try:
                    await self._start(account)
                except Exception as exc:  # khong de mot tai khoan lam hong ca lo
                    account.starting = False
                    account.last_error = MSG_CONNECT.format(reason=type(exc).__name__)
                    logger.error("[gemini-accounts] %s loi khi khoi dong", account.id)

        await asyncio.gather(*(one(a) for a in accounts))

    async def close_all(self) -> None:
        task, self._startup_task = self._startup_task, None
        if task is not None and not task.done():
            task.cancel()
            with contextlib.suppress(BaseException):
                await task
        for retiring in list(self._retiring):
            retiring.cancel()
            with contextlib.suppress(BaseException):
                await retiring
        for account in self._accounts.values():
            old, account.provider = account.provider, None
            await _close_quietly(old)

    # ---------------- tao anh ----------------

    def _require_ready(self, account: GeminiAccount) -> GeminiProvider:
        provider = account.provider
        if account.ready and provider is not None:
            return provider
        if not account.enabled:
            reason = "tài khoản đang tắt"
        elif account.starting:
            reason = "đang kết nối"
        else:
            reason = account.error_message() or "chưa kết nối"
        raise HTTPException(
            status_code=503,
            detail=f"Tài khoản Gemini '{account.label}' chưa sẵn sàng: {reason}",
        )

    @contextlib.asynccontextmanager
    async def image_slot(self, account_id: str) -> AsyncIterator[GeminiProvider]:
        """Giu mot cho tao anh cua tai khoan (tran GEMINI_IMAGE_CONCURRENCY rieng)."""
        account = self.require(account_id)
        self._require_ready(account)  # bao 503 ngay, khong xep hang vo ich
        async with account.slots:
            provider = self._require_ready(account)
            self._inflight[provider] = self._inflight.get(provider, 0) + 1
            try:
                yield provider
            finally:
                left = self._inflight.get(provider, 1) - 1
                if left > 0:
                    self._inflight[provider] = left
                else:
                    self._inflight.pop(provider, None)


manager = AccountManager()


def _strip_provider_prefix(model: str | None) -> str | None:
    raw = (model or "").strip()
    for sep in ("/", ":"):
        head, found, tail = raw.partition(sep)
        if found and head.strip().lower() == "gemini":
            return tail.strip() or None
    return raw or None


@contextlib.asynccontextmanager
async def image_provider(
    request: Request, base_model: str | None
) -> AsyncIterator[tuple[BaseProvider, str | None]]:
    """Chon provider cho /v1/images/*: co header X-Gemini-Account -> client cua tai
    khoan do (404 / 503 neu khong co / chua san sang); khong co -> y nhu cu."""
    account_id = request.headers.get(ACCOUNT_HEADER, "").strip()
    if not account_id:
        from .providers.registry import registry

        yield registry.route(base_model)
        return
    async with manager.image_slot(account_id) as provider:
        account = manager.get(account_id)
        try:
            yield provider, _strip_provider_prefix(base_model)
        except HTTPException as exc:
            # to_http_error dua nguyen thong diep loi vao detail: phong khi thong
            # diep co lan cookie cua tai khoan nay thi che di truoc khi tra ve.
            values = tuple(v for _, v, _ in account.jar() if len(v) >= 8) if account else ()
            detail = exc.detail
            if isinstance(detail, str) and any(v and v in detail for v in values):
                for value in values:
                    if value:
                        detail = detail.replace(value, "***")
                raise HTTPException(
                    status_code=exc.status_code, detail=detail, headers=exc.headers
                ) from None
            raise


# ============================== API quan tri ==============================

router = APIRouter(
    prefix="/admin/api/gemini-accounts",
    tags=["gemini-accounts"],
    dependencies=[Depends(require_admin)],
)


async def _json_body(request: Request) -> dict[str, Any]:
    # Tu kiem tay thay vi model pydantic: loi 422 mac dinh cua FastAPI tra lai NGUYEN
    # gia tri dau vao (tuc la cookie) trong response.
    try:
        body = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail=MSG_BAD_BODY) from None
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail=MSG_BAD_BODY)
    return body


def _opt_str(body: Mapping[str, Any], key: str, limit: int, too_long: str) -> str | None:
    value = body.get(key)
    if value is None:
        return None
    if not isinstance(value, str):
        raise HTTPException(status_code=400, detail=MSG_BAD_BODY)
    if len(value) > limit:
        raise HTTPException(status_code=400, detail=too_long)
    return value


def _cookie_fields(body: Mapping[str, Any]) -> tuple[str, str | None]:
    cookies = _opt_str(
        body, "cookies", COOKIES_MAX, f"Nội dung cookie quá dài (tối đa {COOKIES_MAX} ký tự)."
    )
    psidts = _opt_str(body, "secure_1psidts", COOKIE_VALUE_MAX, "__Secure-1PSIDTS quá dài.")
    if not cookies or not cookies.strip():
        raise HTTPException(status_code=400, detail=MSG_NO_PSID)
    return cookies, psidts


_LABEL_TOO_LONG = f"Tên tài khoản tối đa {LABEL_MAX} ký tự."


@router.get("")
async def list_accounts() -> dict[str, Any]:
    return {"accounts": [a.view() for a in manager.list()]}


@router.post("", status_code=201)
async def add_account(request: Request) -> dict[str, Any]:
    body = await _json_body(request)
    label = _opt_str(body, "label", LABEL_MAX, _LABEL_TOO_LONG)
    cookies, psidts = _cookie_fields(body)
    account = await manager.add(label, cookies, psidts)
    return {"account": account.view()}


@router.put("/{account_id}/cookies")
async def replace_cookies(account_id: str, request: Request) -> dict[str, Any]:
    manager.require(account_id)
    body = await _json_body(request)
    cookies, psidts = _cookie_fields(body)
    account = await manager.update_cookies(account_id, cookies, psidts)
    return {"account": account.view()}


@router.patch("/{account_id}")
async def patch_account(account_id: str, request: Request) -> dict[str, Any]:
    manager.require(account_id)
    body = await _json_body(request)
    label = _opt_str(body, "label", LABEL_MAX, _LABEL_TOO_LONG)
    enabled = body.get("enabled")
    if enabled is not None and not isinstance(enabled, bool):
        raise HTTPException(status_code=400, detail=MSG_BAD_BODY)
    account = await manager.patch(account_id, label, enabled)
    return {"account": account.view()}


@router.delete("/{account_id}")
async def delete_account(account_id: str) -> dict[str, bool]:
    await manager.delete(account_id)
    return {"ok": True}


@router.post("/{account_id}/reconnect")
async def reconnect_account(account_id: str) -> dict[str, Any]:
    account = await manager.reconnect(account_id)
    return {"account": account.view()}
