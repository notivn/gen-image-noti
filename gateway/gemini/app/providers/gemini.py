"""Provider Gemini - boc thu vien gemini_webapi (dang nhap bang cookie tai khoan Google)."""

from __future__ import annotations

import asyncio
import contextlib
import logging
import math
import mimetypes
import os
import tempfile
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any, ClassVar

from curl_cffi.requests import Cookies
from fastapi import HTTPException
from gemini_webapi import (
    APIError,
    AuthError,
    GeminiClient,
    GeminiError,
    TemporarilyBlockedError,
    UsageLimitExceededError,
)
from gemini_webapi import TimeoutError as GeminiTimeoutError

from ..config import settings
from ..store import store
from .base import BaseProvider, GenerationRequest, GenerationResult, ProviderField
from .media import render_attachments

logger = logging.getLogger("gemini-gateway")

# Khoa theo TEN session: hai request cung noi tiep mot hoi thoai ma chay song song
# se lam metadata (rid/rcid) da nhau -> mot trong hai tro thanh nhanh mo coi.
_session_locks: dict[str, asyncio.Lock] = {}


def _session_lock(name: str) -> asyncio.Lock:
    return _session_locks.setdefault(name, asyncio.Lock())


# Cho lay khoa toi da bay nhieu GIAY: mot luot chay giu khoa co the toi ~300s
# (timeout cua gemini_webapi), xep hang cam lang sau no la thu tung bat admin
# ngoi nhin spinner ~5 phut roi nhan timeout tieng Anh (loi that 31/08).
# Tra 429 "dang ban" ngay de client biet duong ma thu lai / roi ve fallback.
SESSION_LOCK_TIMEOUT = float(os.getenv("SESSION_LOCK_TIMEOUT", "20"))


def session_busy(name: str) -> bool:
    """Session dang co luot chay giu khoa? (main.py pre-check de tra 429 som)."""
    return _session_lock(name).locked()


def _session_healable(exc: Exception) -> bool:
    """Loi dang "con tro hoi thoai hong" - mo hoi thoai MOI se khoi (loi that
    31/08: session cu chay hoai khong duoc trong khi session moi tao chay ngon,
    vi metadata cid/rid/rcid tro vao nhanh hoi thoai Gemini khong con hop le).
    KHONG tu chua loi TAI KHOAN (cookie sai, het quota, bi chan, timeout) -
    retry voi hoi thoai moi chi ton them mot luot goi ma van hong y het."""
    if isinstance(
        exc,
        (
            AuthError,
            UsageLimitExceededError,
            TemporarilyBlockedError,
            GeminiTimeoutError,
            TimeoutError,
        ),
    ):
        return False
    return isinstance(exc, (APIError, GeminiError, ValueError))


@contextlib.asynccontextmanager
async def _hold_session_lock(name: str) -> AsyncIterator[None]:
    lock = _session_lock(name)
    try:
        await asyncio.wait_for(lock.acquire(), timeout=SESSION_LOCK_TIMEOUT)
    except TimeoutError:
        raise HTTPException(
            status_code=429,
            detail=f"Session '{name}' đang bận (một lượt khác đang chạy) - thử lại sau ít phút",
        ) from None
    try:
        yield
    finally:
        lock.release()


# ---------------- tao anh ----------------
# Gemini web KHONG co model tao anh rieng: sinh anh = model text binh thuong +
# prompt co DONG TU "generate". Day khong phai chuyen lam mau: README cua
# gemini_webapi canh bao thang - noi "send an image of ..." thi Gemini di LAY ANH
# TU WEB (WebImage, anh cua nguoi khac) thay vi sinh anh moi. Bo tien to nay di la
# endpoint tao anh im lang tra ve anh stock.
IMAGE_PROMPT_PREFIX = "Generate an image. "

# GEN-IMAGE PATCH (2026-12-09): tran thoi gian cho delete_chat (best-effort) de mot
# lan xoa treo khong giu request tao anh lai.
DELETE_CHAT_TIMEOUT = 30.0

# Khong co tham so size / aspect_ratio nao o Gemini web -> chi goi y bang CAU CHU.
# Model co the lam khong dung, day la gioi han cua nen tang chu khong phai bug.
#
# NOI BANG TI LE, DUNG NOI BANG PIXEL: Gemini web hieu "16:9 widescreen landscape"
# kha tot nhung gan nhu bo qua "1920x1080". Nhu cau that cua chu web la ANH BIA
# BLOG 16:9, nen dua TI LE len truoc, so pixel chi con la thong tin phu.
IMAGE_SIZE_HINT = "Aspect ratio: {ratio} ({orientation}). Approximate size: {size} pixels."

# Ti le pho bien -> chu quen thuoc cho model doc. Ngoai bang thi rut gon bang UCLN.
_RATIO_WORDS = {
    (16, 9): "widescreen landscape",
    (9, 16): "tall portrait",
    (3, 2): "landscape",
    (2, 3): "portrait",
    (4, 3): "landscape",
    (3, 4): "portrait",
    (1, 1): "square",
}


def cookie_jar_from(entries: Any) -> Cookies | None:
    """GEN-IMAGE PATCH (2026-12-11): [(ten, gia tri, ten mien), ...] -> curl_cffi Cookies.

    None khi khong co gi (client chi dung 1PSID / 1PSIDTS nhu truoc)."""
    if not isinstance(entries, (list, tuple)) or not entries:
        return None
    jar = Cookies()
    for entry in entries:
        if (
            isinstance(entry, (list, tuple))
            and len(entry) == 3
            and all(isinstance(part, str) and part for part in entry)
        ):
            name, value, domain = entry
            jar.set(name, value, domain=domain, path="/", secure=True)
    return jar if jar.jar else None


def _size_hint(size: str) -> str:
    """Doi "1920x1080" thanh cau goi y ti le. Chuoi la thi giu nguyen van."""
    parts = size.strip().lower().replace(" ", "").split("x")
    if len(parts) != 2 or not all(p.isdigit() for p in parts):
        # Khong parse duoc (vd ai do go tay "banner rong") -> chuyen nguyen van,
        # con hon nuot mat y dinh cua nguoi dung.
        return f"Target image size / aspect ratio: {size}."
    width, height = int(parts[0]), int(parts[1])
    if width <= 0 or height <= 0:
        return f"Target image size / aspect ratio: {size}."
    divisor = math.gcd(width, height)
    ratio_w, ratio_h = width // divisor, height // divisor
    orientation = _RATIO_WORDS.get(
        (ratio_w, ratio_h),
        "square" if ratio_w == ratio_h else ("landscape" if ratio_w > ratio_h else "portrait"),
    )
    return IMAGE_SIZE_HINT.format(
        ratio=f"{ratio_w}:{ratio_h}", orientation=orientation, size=f"{width}x{height}"
    )


def _image_mime(path: Path) -> str:
    """Suy mime tu duoi file that ma thu vien da dat (PNG hoac JPEG deu gap)."""
    mime, _ = mimetypes.guess_type(path.name)
    return mime or "image/png"


# Alias cu cua OpenAI: giu de tuong thich nguoc voi client dang tro vao gateway.
# Chung CHI ve Gemini khi khong provider nao khac nhan - xem registry.route().
LEGACY_ALIASES = {"gpt-3.5-turbo", "gpt-4", "gpt-4o", "gpt-4o-mini", "default", "auto"}


class GeminiProvider(BaseProvider):
    name: ClassVar[str] = "gemini"
    label: ClassVar[str] = "Gemini"
    claim_patterns: ClassVar[tuple[str, ...]] = ("gemini*", "nano-banana*", "imagen*")
    static_models: ClassVar[tuple[str, ...]] = ("gemini-pro", "gemini-flash", "gemini-flash-lite")

    def __init__(self, config: dict[str, Any] | None = None) -> None:
        super().__init__(config)
        self.client: GeminiClient | None = None

    # ---------------- vong doi ----------------

    async def start(self) -> None:
        # GEN-IMAGE PATCH (2026-12-09): chua co cookie thi KHONG khoi tao client.
        # gemini_webapi 2.1.1 khong co cookie se tu roi ve phien KHACH (guest) -
        # gen-image-noti chi tao anh bang tai khoan that, nen bao "chua san sang"
        # (503) cho toi khi admin nap cookie (apply_config -> restart -> start).
        if not self.configured:
            self.client = None
            self._last_error = "Chưa có cookie Gemini (__Secure-1PSID)"
            logger.info("[gemini] chua co cookie, cho admin nap cookie")
            return
        self.client = GeminiClient(
            self._config.get("secure_1psid") or None,
            self._config.get("secure_1psidts") or None,
            proxy=self._config.get("proxy") or None,
        )
        # GEN-IMAGE PATCH (2026-12-11): tu ~2026-11-19 Google can CA BO cookie cua phien dang
        # nhap (SID, HSID, SAPISID, *PSIDCC, OSID...), 1PSID + 1PSIDTS khong con du
        # (HanaokaYuzu/Gemini-API#381). accounts.py dua ca bo vao "cookie_jar", moi cookie
        # tren dung ten mien cua no (OSID cua gemini.google.com; gui sang lh3 -> tai anh 403).
        cookie_jar = cookie_jar_from(self._config.get("cookie_jar"))
        if cookie_jar is not None:
            self.client.cookies = cookie_jar
        await self.client.init(
            timeout=settings.request_timeout,
            auto_close=False,
            auto_refresh=True,
            # Watchdog cua gemini_webapi: bao nhieu GIAY im lang thi coi stream la
            # chet ma thu lai ngam. Trong client.py:
            #   stall_threshold = self.timeout if (is_thinking or is_queueing)
            #                     else min(self.timeout, self.watchdog_timeout)
            # tuc luot nao Gemini bao "thinking/queueing" thi da duoc huong tron
            # timeout (300s) roi. Vi vay mac dinh giu nguyen 120 = KHONG doi hanh
            # vi text dang chay tot; chi de chinh duoc qua env khi luot SINH ANH
            # hay treo (anh mat lau ma khong phai luc nao cung bao thinking).
            watchdog_timeout=float(os.getenv("GEMINI_WATCHDOG_TIMEOUT", "120")),
        )
        self._last_error = None
        logger.info("[gemini] client da khoi tao xong")

    async def close(self) -> None:
        if self.client is None:
            return
        closer = getattr(self.client, "close", None)
        if closer is None:
            self.client = None
            return
        result = closer()
        if hasattr(result, "__await__"):
            await result
        self.client = None

    # ---------------- trang thai ----------------

    @property
    def ready(self) -> bool:
        return self.client is not None

    @property
    def configured(self) -> bool:
        return bool(self._config.get("secure_1psid"))

    # ---------------- model ----------------

    def list_models(self) -> list[str]:
        if self.client is None:
            return []
        try:
            models = self.client.list_models() or []
        except Exception as exc:
            logger.warning("[gemini] khong liet ke duoc model: %s", exc)
            return []
        return [m.model_name for m in models]

    def resolve_model(self, name: str | None):
        """Doi ten model thanh doi tuong model cua gemini_webapi (None = mac dinh)."""
        target = (name or self.default_model() or "").strip()
        if target in LEGACY_ALIASES:
            target = self.default_model().strip()
        if not target or self.client is None:
            return None
        try:
            return self.client.resolve_model(target)
        except Exception:
            logger.warning("[gemini] model %r khong hop le, dung mac dinh cua tai khoan", target)
            return None

    # ---------------- sinh noi dung ----------------

    def _kwargs(self, req: GenerationRequest) -> dict[str, Any]:
        kwargs: dict[str, Any] = {
            "files": [str(p) for p in req.files] or None,
            "model": self.resolve_model(req.model),
        }
        if req.temporary:
            kwargs["temporary"] = True
        if req.gem:
            kwargs["gem"] = req.gem
        return kwargs

    # ----- session dat ten: mo lai DUNG hoi thoai cu tren Gemini -----

    def _session_chat(self, req: GenerationRequest):
        """Mo ChatSession tu metadata da luu (None = hoi thoai moi, metadata dien sau)."""
        assert self.client is not None and req.session is not None
        entry = store.get_session(req.session) or {}
        metadata = entry.get("metadata") or None
        model = self.resolve_model(req.model or entry.get("model"))
        return self.client.start_chat(metadata=metadata, model=model, gem=req.gem or None)

    def _remember_session(self, req: GenerationRequest, chat: Any) -> None:
        """Ghi metadata (cid/rid/rcid) sau moi luot de lan sau noi tiep dung cho."""
        metadata = list(getattr(chat, "metadata", None) or [])
        if req.session and metadata:
            store.upsert_session(req.session, model=req.model or None, metadata=metadata)

    async def generate(self, req: GenerationRequest) -> GenerationResult:
        if self.client is None:
            raise HTTPException(status_code=503, detail="Gemini client chưa sẵn sàng")
        if req.session:
            async with _hold_session_lock(req.session):
                entry = store.get_session(req.session) or {}
                had_metadata = bool(entry.get("metadata"))
                chat = self._session_chat(req)
                try:
                    response = await chat.send_message(
                        req.prompt, files=[str(p) for p in req.files] or None
                    )
                except Exception as exc:
                    if not (had_metadata and _session_healable(exc)):
                        raise
                    # TU CHUA con tro hong: mo hoi thoai MOI (metadata=None) va
                    # ghi de con tro sau khi thanh cong - session khong bao gio
                    # "chet vinh vien" bat admin di xoa tay. Duong stream cung
                    # duoc chua nho fallback stream-hong -> generate() o duoi.
                    logger.warning(
                        "[gemini] session %r loi voi metadata cu (%s: %s) - tu chua bang hoi thoai moi",
                        req.session,
                        type(exc).__name__,
                        exc,
                    )
                    chat = self.client.start_chat(
                        metadata=None,
                        model=self.resolve_model(req.model or entry.get("model")),
                        gem=req.gem or None,
                    )
                    response = await chat.send_message(
                        req.prompt, files=[str(p) for p in req.files] or None
                    )
                self._remember_session(req, chat)
        else:
            response = await self.client.generate_content(req.prompt, **self._kwargs(req))
        text = (response.text or "") + await self.render_attachments(response)
        return GenerationResult(text=text, raw=response)

    async def stream(self, req: GenerationRequest) -> AsyncIterator[str]:
        if self.client is None:
            raise HTTPException(status_code=503, detail="Gemini client chưa sẵn sàng")
        last: Any = None
        sent = False
        try:
            if req.session:
                async with _hold_session_lock(req.session):
                    chat = self._session_chat(req)
                    async for chunk in chat.send_message_stream(
                        req.prompt, files=[str(p) for p in req.files] or None
                    ):
                        last = chunk
                        delta = getattr(chunk, "text_delta", "") or ""
                        if delta:
                            sent = True
                            yield delta
                    self._remember_session(req, chat)
            else:
                async for chunk in self.client.generate_content_stream(
                    req.prompt, **self._kwargs(req)
                ):
                    last = chunk
                    delta = getattr(chunk, "text_delta", "") or ""
                    if delta:
                        sent = True
                        yield delta
        except Exception as exc:
            # Da tra chu ra roi thi khong goi lai duoc (se lap noi dung) - de tang tren xu ly.
            if sent:
                raise
            # 429 "session dang ban" tu _hold_session_lock: fallback generate se
            # xep hang them 20s nua roi van 429 - nem thang cho nhanh xu ly.
            # (Review 31/08: muc tieu "bao ban NGAY" phai dung cho ca hai request
            # den CUNG LUC lot qua pre-check, khong chi request den sau.)
            if isinstance(exc, HTTPException) and exc.status_code == 429:
                raise
            # Kenh STREAM cua Gemini web dong danh hon kenh thuong (loi that da gap:
            # "Unknown API error code: 1185" trong khi khong-stream van chay ngon).
            # Hong TRUOC byte dau -> roi ve khong-stream, tra tron ket qua mot cuc.
            logger.warning(
                "[gemini] stream hong truoc byte dau (%s: %s) - roi ve khong-stream",
                type(exc).__name__,
                exc,
            )
            result = await self.generate(req)
            yield result.text
            return
        if last is not None:
            tail = await self.render_attachments(last)
            if tail:
                yield tail

    async def render_attachments(self, raw: Any) -> str:
        return await render_attachments(raw)

    # ---------------- tao anh ----------------

    async def _generate_one_image(
        self,
        prompt: str,
        model: str | None,
        # GEN-IMAGE PATCH (2026-12-09): anh tham chieu cho /v1/images/edits. Phai la
        # DUONG DAN co DUOI THAT (.png/.jpg/.webp): thu vien doan MIME theo ten file,
        # dua bytes tran thi no dat ten .txt -> Gemini khong coi la anh.
        files: list[Path] | None = None,
    ) -> list[tuple[bytes, str]]:
        """Mot luot goi Gemini -> danh sach (bytes, mime) cua rieng luot do."""
        assert self.client is not None
        response: Any = None
        try:
            response = await self.client.generate_content(
                prompt,
                files=[str(p) for p in files] if files else None,
                model=self.resolve_model(model),
                # Khong rac lich su tai khoan Google: moi luot tao anh la mot hoi thoai
                # dung mot lan, khong co gi de noi tiep. Tat duoc bang env
                # GEMINI_IMAGE_TEMPORARY=false neu Gemini tu choi sinh anh o che do
                # tam thoi (chua kiem chung duoc bang cookie that).
                temporary=settings.gemini_image_temporary,
            )

            # CHI lay `generated_images`. Thuoc tinh `.images` cua ModelOutput TRON ca
            # WebImage (anh Gemini di lay tu web) voi GeneratedImage - tra anh web cho
            # endpoint tao anh la giao nham hang, con dinh ban quyen cua nguoi khac.
            candidates = list(getattr(response, "candidates", None) or [])
            chosen = getattr(response, "chosen", 0) or 0
            if not candidates:
                # GEN-IMAGE PATCH (2026-12-09): 422 thay 502 de app phan biet
                # "khong ra anh" (no_image) voi loi upstream.
                raise HTTPException(status_code=422, detail="Gemini không trả về nội dung nào")
            if chosen >= len(candidates):
                chosen = 0
            images = list(getattr(candidates[chosen], "generated_images", None) or [])
            if not images:
                # GEN-IMAGE PATCH (2026-12-09): 422 thay 502 (xem tren).
                raise HTTPException(
                    status_code=422,
                    detail=(
                        "Gemini không trả về ảnh sinh nào (prompt có thể bị từ chối, "
                        "hoặc tài khoản chưa bật tính năng tạo ảnh)"
                    ),
                )

            out: list[tuple[bytes, str]] = []
            # TemporaryDirectory: doc bytes xong la xoa, khong de rac trong data/images
            # (thu muc do dang duoc phuc vu cong khai qua /files).
            with tempfile.TemporaryDirectory() as tmp:
                for index, image in enumerate(images):
                    # filename KHONG CO DUOI: thu vien chi doan duoi theo content-type
                    # khi filename thieu suffix (xem Image._perform_save). Khong truyen
                    # `full_size` = giu mac dinh True -> lay anh GOC chu khong phai ban
                    # preview thu nho.
                    saved = await image.save(path=tmp, filename=f"gen-{index}")
                    path = Path(str(saved))
                    out.append((path.read_bytes(), _image_mime(path)))
            return out
        finally:
            # GEN-IMAGE PATCH (2026-12-09): chat thuong (khong tam thoi) -> xoa hoi
            # thoai SAU KHI da tai anh xong (xoa truoc co the lam hong link anh).
            if response is not None:
                await self._delete_image_chat(response)

    async def _delete_image_chat(self, response: Any) -> None:
        """GEN-IMAGE PATCH (2026-12-09): xoa hoi thoai cua mot luot tao anh, best-effort.

        Chi chay khi GEMINI_IMAGE_TEMPORARY=false va GEMINI_IMAGE_DELETE_CHAT=true.
        cid nam o ModelOutput.metadata[0] (gemini_webapi 2.1.1, dang "c_..."). Luot
        loi giua chung (exception truoc khi co ModelOutput) thi khong biet cid nen
        khong xoa duoc - hoi thoai do con lai trong lich su.
        """
        if settings.gemini_image_temporary or not settings.gemini_image_delete_chat:
            return
        if self.client is None:
            return
        metadata = getattr(response, "metadata", None) or []
        cid = metadata[0] if metadata else None
        if not isinstance(cid, str) or not cid:
            return
        try:
            await asyncio.wait_for(self.client.delete_chat(cid), timeout=DELETE_CHAT_TIMEOUT)
        except Exception as exc:  # xoa hong khong duoc lam hong luot tao anh
            logger.warning("[gemini] khong xoa duoc hoi thoai tao anh: %s", type(exc).__name__)

    async def generate_images(
        self,
        prompt: str,
        n: int,
        model: str | None,
        size: str | None,
        # GEN-IMAGE PATCH (2026-12-09): anh tham chieu (POST /v1/images/edits).
        files: list[Path] | None = None,
    ) -> list[tuple[bytes, str]]:
        if self.client is None:
            raise HTTPException(status_code=503, detail="Gemini client chưa sẵn sàng")

        wanted = max(1, min(int(n or 1), 4))
        full_prompt = IMAGE_PROMPT_PREFIX + (prompt or "").strip()
        target = (size or "").strip()
        if target and target.lower() != "auto":
            full_prompt = f"{full_prompt}\n\n{_size_hint(target)}"

        # Do song song CO TRAN (mac dinh 2, env GEMINI_IMAGE_CONCURRENCY): ban song
        # song khong gioi han len tai khoan Google web la duong nhanh nhat toi 429.
        sem = asyncio.Semaphore(max(1, settings.gemini_image_concurrency))

        async def one() -> list[tuple[bytes, str]]:
            async with sem:
                return await self._generate_one_image(full_prompt, model, files)

        results = await asyncio.gather(*(one() for _ in range(wanted)), return_exceptions=True)

        images: list[tuple[bytes, str]] = []
        first_error: BaseException | None = None
        for item in results:
            if isinstance(item, BaseException):
                if first_error is None:
                    first_error = item
                logger.warning("[gemini] mot luot tao anh that bai: %s", item)
                continue
            images.extend(item)

        # Mot luot hong ma luot khac xong -> VAN giao anh lay duoc; tat ca cung
        # hong thi nem loi dau tien de client biet nguyen nhan that.
        if not images:
            if first_error is not None:
                raise first_error
            # GEN-IMAGE PATCH (2026-12-09): 422 thay 502 (khong ra anh = no_image).
            raise HTTPException(status_code=422, detail="Gemini không trả về ảnh sinh nào")
        # Mot luot co the tra nhieu anh - nhan het roi cat cho du n.
        return images[:wanted]

    # ---------------- loi ----------------

    def to_http_error(self, exc: Exception) -> HTTPException:
        if isinstance(exc, HTTPException):
            return exc
        if isinstance(exc, AuthError):
            return HTTPException(status_code=401, detail=f"Cookie Gemini không hợp lệ: {exc}")
        if isinstance(exc, (UsageLimitExceededError, TemporarilyBlockedError)):
            return HTTPException(status_code=429, detail=str(exc))
        if isinstance(exc, (GeminiTimeoutError, TimeoutError)):
            return HTTPException(status_code=504, detail=str(exc))
        if isinstance(exc, (GeminiError, APIError)):
            # Server tra UNAUTHENTICATED khi cookie het han -> bao dung 401 cho client
            message = str(exc)
            if "UNAUTHENTICATED" in message or "cookies have expired" in message:
                return HTTPException(status_code=401, detail=message)
            return HTTPException(status_code=502, detail=f"{type(exc).__name__}: {message}")
        logger.exception("[gemini] loi khong xac dinh")
        return HTTPException(status_code=500, detail=str(exc))

    # ---------------- form ----------------

    @classmethod
    def config_fields(cls) -> list[ProviderField]:
        return [
            ProviderField(
                key="secure_1psid",
                label="__Secure-1PSID",
                type="text",
                placeholder="g.a000…",
                secret=True,
                help="Lấy từ cookie của gemini.google.com (F12 → Network).",
            ),
            ProviderField(
                key="secure_1psidts",
                label="__Secure-1PSIDTS",
                type="text",
                placeholder="sidts-…",
                secret=True,
                help="Bỏ trống nếu tài khoản của bạn không có giá trị này.",
            ),
            ProviderField(
                key="proxy",
                label="Proxy (tuỳ chọn)",
                type="text",
                placeholder="http://127.0.0.1:7890",
            ),
            ProviderField(
                key="default_model",
                label="Model mặc định của nhà cung cấp",
                type="text",
                placeholder="gemini-flash",
            ),
        ]
