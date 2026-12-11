"""GEN-IMAGE (2026-12-10): test nhieu tai khoan Gemini trong mot gateway (app/accounts.py).

Doc cookie (4 dinh dang), API quan tri /admin/api/gemini-accounts, tao anh theo header
X-Gemini-Account, /health, khoi dong + chuyen doi cookie cu, extension, tran song song
theo tai khoan, va KHONG lo gia tri cookie ra response / log. Moi client la gia
(FakeClientFactory), moi cookie la chuoi gia.
"""

from __future__ import annotations

import asyncio
import copy
import json
import logging
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from gemini_webapi import APIError, AuthError, UsageLimitExceededError

import app.accounts as accounts_module
import app.main as main_module
import app.providers.gemini as gemini_module
from app.accounts import (
    ACCOUNTS_KEY,
    MIGRATED_KEY,
    MSG_AUTH,
    MSG_NO_PSID,
    MSG_ONLY_PAIR,
    AccountManager,
    parse_cookies,
    psid_hint,
)
from app.config import settings
from app.providers.registry import registry
from app.store import store

from .conftest import PNG_1PX, FakeClientFactory, FakeGeminiClient

BASE = "/admin/api/gemini-accounts"
GENERATIONS = "/v1/images/generations"
EDITS = "/v1/images/edits"
HEADER = "X-Gemini-Account"

# Chuoi GIA, chi de test (dinh dang giong cookie that cho de doc).
PSID_A = "g.a000FAKEaccountA-not-a-real-cookie-000000000000000000AAAA"
PSID_B = "g.a000FAKEaccountB-not-a-real-cookie-000000000000000000BBBB"
PSID_C = "g.a000FAKEaccountC-not-a-real-cookie-000000000000000000CCCC"
PSID_LEGACY = "g.a000FAKElegacy-not-a-real-cookie-0000000000000000000LLLL"
TS_A = "sidts-FAKEtsA-not-real-000000000000AAAA"
TS_A2 = "sidts-FAKEtsA2-not-real-00000000000A2A2"
TS_B = "sidts-FAKEtsB-not-real-000000000000BBBB"
TS_LEGACY = "sidts-FAKEtsLegacy-not-real-0000000LLLL"
SID_A = "FAKEsidA-not-a-real-cookie-0000000000SIDA"
OSID_A = "FAKEosidA-not-a-real-cookie-000000000OSIDA"
SAPISID_A = "FAKEsapisidA-not-real-00000SAPI/A"
SECRETS = (
    PSID_A,
    PSID_B,
    PSID_C,
    PSID_LEGACY,
    TS_A,
    TS_A2,
    TS_B,
    TS_LEGACY,
    SID_A,
    OSID_A,
    SAPISID_A,
)
# GEN-IMAGE (2026-12-11): ca dong Cookie cua gemini.google.com (Google can ca bo tu 11/2026).
FULL_A = (
    f"SID={SID_A}; HSID=AhFAKEhsid0000; __Secure-1PSID={PSID_A}; SAPISID={SAPISID_A}; "
    f"__Secure-1PSIDTS={TS_A}; OSID={OSID_A}; __Secure-OSID=FAKEsecureOsid000; NID=511=abc"
)


def assert_no_secrets(text: str) -> None:
    for value in SECRETS:
        assert value not in text


# ------------------------------- fixtures -------------------------------


@pytest.fixture
def accounts(monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[AccountManager, FakeClientFactory]]:
    """Manager moi + GeminiClient gia; store duoc tra lai nguyen trang sau test."""
    snapshot = copy.deepcopy(store.data)
    factory = FakeClientFactory()
    monkeypatch.setattr(gemini_module, "GeminiClient", factory)
    manager = AccountManager()
    monkeypatch.setattr(accounts_module, "manager", manager)
    monkeypatch.setattr(main_module, "gemini_accounts", manager)
    store.data.pop(ACCOUNTS_KEY, None)
    store.data[MIGRATED_KEY] = True
    yield manager, factory
    asyncio.run(manager.close_all())
    store.data.clear()
    store.data.update(snapshot)
    store.save()


@pytest.fixture
def admin(client: TestClient) -> dict[str, str]:
    res = client.post(
        "/admin/api/login",
        json={"email": store.admin_email, "password": store.admin_password},
    )
    assert res.status_code == 200
    return {"x-admin-token": res.json()["token"]}


def _add(client: TestClient, admin: dict[str, str], cookies: str, **extra: Any) -> Any:
    return client.post(BASE, headers=admin, json={"cookies": cookies, **extra})


def _added(client: TestClient, admin: dict[str, str], cookies: str, **extra: Any) -> dict[str, Any]:
    res = _add(client, admin, cookies, **extra)
    assert res.status_code == 201, res.text
    return res.json()["account"]


# ------------------------------- doc cookie -------------------------------


NETSCAPE = "\n".join(
    [
        "# Netscape HTTP Cookie File",
        "# comment line",
        "",
        "\t".join([".google.com", "TRUE", "/", "TRUE", "1999999999", "NID", "other"]),
        "\t".join(
            ["#HttpOnly_.google.com", "TRUE", "/", "TRUE", "1999999999", "__Secure-1PSID", PSID_A]
        ),
        "\t".join([".google.com", "TRUE", "/", "TRUE", "1999999999", "__Secure-1PSIDTS", TS_A]),
    ]
)


@pytest.mark.parametrize(
    ("raw", "psid", "psidts"),
    [
        (PSID_A, PSID_A, ""),
        (f"  {PSID_A}\n", PSID_A, ""),
        (f"NID=1; __Secure-1PSID={PSID_A}; __Secure-1PSIDTS={TS_A}; SID=x", PSID_A, TS_A),
        (f"Cookie: __Secure-1PSIDTS={TS_A};__Secure-1PSID={PSID_A}", PSID_A, TS_A),
        (f'cookie: __Secure-1PSID="{PSID_A}"', PSID_A, ""),
        (f"__Secure-1PSID={PSID_A}\n__Secure-1PSIDTS={TS_A}\n", PSID_A, TS_A),
        (
            json.dumps(
                [
                    {"name": "NID", "value": "x", "domain": ".google.com"},
                    {"name": "__Secure-1PSID", "value": PSID_B, "domain": ".google.com.vn"},
                    {"name": "__Secure-1PSID", "value": PSID_A, "domain": ".google.com"},
                    {"name": "__Secure-1PSIDTS", "value": TS_A, "domain": ".google.com"},
                ]
            ),
            PSID_A,
            TS_A,
        ),
        (json.dumps({"__Secure-1PSID": PSID_A, "__Secure-1PSIDTS": TS_A, "x": 1}), PSID_A, TS_A),
        (json.dumps({"cookies": [{"name": "__Secure-1PSID", "value": PSID_A}]}), PSID_A, ""),
        (NETSCAPE, PSID_A, TS_A),
    ],
)
def test_parse_cookie_formats(raw: str, psid: str, psidts: str) -> None:
    parsed = parse_cookies(raw)
    assert parsed is not None
    assert parsed.secure_1psid == psid
    assert parsed.secure_1psidts == psidts


@pytest.mark.parametrize(
    "raw",
    [
        "",
        "   ",
        "NID=1; SID=2",
        "[not json",
        '{"__Secure-1PSIDTS": "x"}',
        "two words",
        "__Secure-1PSID=",
        "__Secure-1PSID=has space inside",
        json.dumps([{"name": "__Secure-1PSID", "value": 123}]),
    ],
)
def test_parse_cookie_without_psid(raw: str) -> None:
    assert parse_cookies(raw) is None


def test_explicit_psidts_wins() -> None:
    parsed = parse_cookies(f"__Secure-1PSID={PSID_A}; __Secure-1PSIDTS={TS_A}", f"  {TS_B} ")
    assert parsed is not None
    assert parsed.secure_1psidts == TS_B
    # Rong / chi dau cach -> dung gia tri trong noi dung dan.
    parsed = parse_cookies(f"__Secure-1PSID={PSID_A}; __Secure-1PSIDTS={TS_A}", "  ")
    assert parsed is not None
    assert parsed.secure_1psidts == TS_A


def test_parse_keeps_full_cookie_set_on_their_domains() -> None:
    parsed = parse_cookies(f"Cookie: {FULL_A}; bad name=1; EMPTY=")
    assert parsed is not None
    assert parsed.cookies == (
        ("__Secure-1PSID", PSID_A, ".google.com"),
        ("__Secure-1PSIDTS", TS_A, ".google.com"),
        ("SID", SID_A, ".google.com"),
        ("HSID", "AhFAKEhsid0000", ".google.com"),
        ("SAPISID", SAPISID_A, ".google.com"),
        ("OSID", OSID_A, "gemini.google.com"),
        ("__Secure-OSID", "FAKEsecureOsid000", "gemini.google.com"),
        ("NID", "511=abc", ".google.com"),
    )


def test_parse_json_export_keeps_google_domains_only() -> None:
    raw = json.dumps(
        [
            {"name": "SID", "value": SID_A, "domain": ".google.com"},
            {"name": "OSID", "value": OSID_A, "domain": "gemini.google.com"},
            {"name": "SID", "value": "vnSID000", "domain": ".google.com.vn"},
            {"name": "VISITOR", "value": "yt000000", "domain": ".youtube.com"},
            {"name": "__Secure-1PSID", "value": PSID_A, "domain": "google.com"},
            {"name": "__Secure-1PSIDTS", "value": TS_A, "domain": ".google.com"},
        ]
    )
    parsed = parse_cookies(raw)
    assert parsed is not None
    assert parsed.cookies == (
        ("__Secure-1PSID", PSID_A, ".google.com"),
        ("__Secure-1PSIDTS", TS_A, ".google.com"),
        ("SID", SID_A, ".google.com"),
        ("OSID", OSID_A, "gemini.google.com"),
    )


def test_parse_bare_value_is_pair_only() -> None:
    parsed = parse_cookies(PSID_A, TS_A)
    assert parsed is not None
    assert parsed.cookies == (
        ("__Secure-1PSID", PSID_A, ".google.com"),
        ("__Secure-1PSIDTS", TS_A, ".google.com"),
    )


def test_psid_hint() -> None:
    assert psid_hint(PSID_A) == "g.a0…AAAA"
    assert psid_hint("short") == "…"


# ------------------------------- API quan tri -------------------------------


def test_admin_auth_required(client: TestClient, accounts: Any) -> None:
    assert client.get(BASE).status_code == 401
    assert client.post(BASE, json={"cookies": PSID_A}).status_code == 401
    assert client.get(BASE, headers={"x-admin-token": "nope"}).status_code == 401


def test_account_lifecycle(
    client: TestClient, admin: dict[str, str], accounts: tuple[AccountManager, FakeClientFactory]
) -> None:
    manager, factory = accounts

    # --- them ---
    res = _add(client, admin, f"__Secure-1PSID={PSID_A}; __Secure-1PSIDTS={TS_A}")
    assert res.status_code == 201
    account = res.json()["account"]
    assert set(account) == {
        "id",
        "label",
        "enabled",
        "ready",
        "status",
        "last_error",
        "psid_hint",
        "has_psidts",
        "cookie_count",
        "created_at",
        "updated_at",
    }
    assert account["id"].startswith("gacc_") and len(account["id"]) == 5 + 24
    assert account["label"] == "Gemini 1"
    assert account["enabled"] is True and account["ready"] is True
    assert account["status"] == "ready" and account["last_error"] is None
    assert account["psid_hint"] == "g.a0…AAAA"
    assert account["has_psidts"] is True
    assert account["created_at"].endswith("Z")
    assert_no_secrets(res.text)
    acc_id = account["id"]
    first = factory.for_psid(PSID_A)[-1]
    assert first.secure_1psidts == TS_A and first.init_kwargs is not None

    # Luu xuong config.json (cookie chi o day).
    saved = store.data[ACCOUNTS_KEY]
    assert [r["id"] for r in saved] == [acc_id]
    assert saved[0]["secure_1psid"] == PSID_A and saved[0]["secure_1psidts"] == TS_A

    second = _added(client, admin, PSID_B, label="Shop B")
    assert second["label"] == "Shop B" and second["has_psidts"] is False

    # --- liet ke (theo created_at) ---
    res = client.get(BASE, headers=admin)
    assert res.status_code == 200
    assert [a["id"] for a in res.json()["accounts"]] == [acc_id, second["id"]]
    assert_no_secrets(res.text)

    # --- doi cookie (cung psid, psidts moi) ---
    res = client.put(
        f"{BASE}/{acc_id}/cookies", headers=admin, json={"cookies": PSID_A, "secure_1psidts": TS_A2}
    )
    assert res.status_code == 200, res.text
    assert res.json()["account"]["status"] == "ready"
    assert_no_secrets(res.text)
    assert first.closed is True
    assert factory.for_psid(PSID_A)[-1].secure_1psidts == TS_A2
    assert manager.get(acc_id).secure_1psidts == TS_A2  # type: ignore[union-attr]

    # --- doi ten + tat ---
    res = client.patch(
        f"{BASE}/{acc_id}", headers=admin, json={"label": "  Shop A ", "enabled": False}
    )
    assert res.status_code == 200
    view = res.json()["account"]
    assert view["label"] == "Shop A"
    assert view["enabled"] is False and view["ready"] is False and view["status"] == "disabled"
    assert factory.for_psid(PSID_A)[-1].closed is True
    assert store.data[ACCOUNTS_KEY][0]["enabled"] is False

    # --- bat lai ---
    res = client.patch(f"{BASE}/{acc_id}", headers=admin, json={"enabled": True})
    assert res.status_code == 200
    assert res.json()["account"]["status"] == "ready"

    # --- ket noi lai: client moi, client cu dong ---
    before = factory.for_psid(PSID_A)[-1]
    res = client.post(f"{BASE}/{acc_id}/reconnect", headers=admin)
    assert res.status_code == 200
    assert res.json()["account"]["ready"] is True
    assert before.closed is True
    assert factory.for_psid(PSID_A)[-1] is not before

    # --- xoa ---
    last = factory.for_psid(PSID_A)[-1]
    res = client.delete(f"{BASE}/{acc_id}", headers=admin)
    assert res.status_code == 200 and res.json() == {"ok": True}
    assert last.closed is True
    assert [r["id"] for r in store.data[ACCOUNTS_KEY]] == [second["id"]]
    assert client.delete(f"{BASE}/{acc_id}", headers=admin).status_code == 404
    assert [a["id"] for a in client.get(BASE, headers=admin).json()["accounts"]] == [second["id"]]


def test_add_without_psid_is_400(client: TestClient, admin: dict[str, str], accounts: Any) -> None:
    for body in ({"cookies": "NID=1; SID=2"}, {"cookies": "   "}, {}):
        res = client.post(BASE, headers=admin, json=body)
        assert res.status_code == 400
        assert res.json()["detail"] == MSG_NO_PSID
    assert store.data.get(ACCOUNTS_KEY) in (None, [])


def test_add_rejects_bad_bodies_without_echo(
    client: TestClient, admin: dict[str, str], accounts: Any
) -> None:
    res = client.post(BASE, headers=admin, json={"cookies": PSID_A + "x" * 20000})
    assert res.status_code == 400
    assert "20000" in res.json()["detail"]
    assert_no_secrets(res.text)
    res = client.post(BASE, headers=admin, json={"cookies": PSID_A, "label": "x" * 81})
    assert res.status_code == 400
    res = client.post(BASE, headers=admin, json={"cookies": [PSID_A]})
    assert res.status_code == 400
    assert_no_secrets(res.text)
    res = client.post(BASE, headers=admin, content=b"not json")
    assert res.status_code == 400


def test_add_duplicate_is_409(
    client: TestClient, admin: dict[str, str], accounts: tuple[AccountManager, FakeClientFactory]
) -> None:
    _added(client, admin, PSID_A, label="Shop A")
    res = _add(client, admin, f"__Secure-1PSID={PSID_A}; __Secure-1PSIDTS={TS_B}")
    assert res.status_code == 409
    assert res.json()["detail"] == "Cookie này đã được thêm (tài khoản Shop A)."
    assert len(store.data[ACCOUNTS_KEY]) == 1


@pytest.mark.parametrize(
    "setup",
    ["auth_error", "unauthenticated_message", "unauthenticated_status", "guest"],
)
def test_add_invalid_cookie_is_422_and_not_persisted(
    client: TestClient,
    admin: dict[str, str],
    accounts: tuple[AccountManager, FakeClientFactory],
    setup: str,
) -> None:
    manager, factory = accounts
    if setup == "auth_error":
        factory.init_errors[PSID_C] = AuthError("Failed to initialize client after 2 attempts.")
    elif setup == "unauthenticated_message":
        factory.init_errors[PSID_C] = APIError("UNAUTHENTICATED: cookies have expired")
    elif setup == "unauthenticated_status":
        factory.unauthenticated.add(PSID_C)
    else:
        factory.guest.add(PSID_C)

    res = _add(client, admin, PSID_C)
    assert res.status_code == 422
    # chi 2 cookie chinh -> noi ro Google can ca dong Cookie
    assert res.json()["detail"] == MSG_ONLY_PAIR
    assert store.data.get(ACCOUNTS_KEY) in (None, [])
    assert manager.list() == []
    assert all(c.closed for c in factory.for_psid(PSID_C))
    # Them lai bang cookie dung sau khi loi: khong bi 409 vi "dang them".
    factory.init_errors.clear()
    factory.unauthenticated.clear()
    factory.guest.clear()
    assert _add(client, admin, PSID_C).status_code == 201


def test_add_other_init_failure_is_422_without_secrets(
    client: TestClient, admin: dict[str, str], accounts: tuple[AccountManager, FakeClientFactory]
) -> None:
    _, factory = accounts
    factory.init_errors[PSID_C] = OSError(f"connect failed for {PSID_C} __Secure-1PSIDTS={TS_A}")
    res = _add(client, admin, f"__Secure-1PSID={PSID_C}; __Secure-1PSIDTS={TS_A}")
    assert res.status_code == 422
    detail = res.json()["detail"]
    assert detail.startswith("Không kết nối được Gemini bằng cookie này: OSError: connect failed")
    assert_no_secrets(res.text)
    assert store.data.get(ACCOUNTS_KEY) in (None, [])

    factory.init_errors[PSID_C] = TimeoutError()
    res = _add(client, admin, PSID_C)
    assert res.status_code == 422
    # het gio = mang may chu -> Google, noi ro thay vi "cookie sai"
    assert res.json()["detail"].startswith(
        "Gateway không nhận được phản hồi từ Google sau 60 giây."
    )
    assert_no_secrets(res.text)


def _stale_cache_file(tmp_path: Any, monkeypatch: pytest.MonkeyPatch, psid: str) -> Any:
    monkeypatch.setenv("GEMINI_COOKIE_PATH", str(tmp_path))
    cache = tmp_path / f".cached_cookies_{psid}.json"
    cache.write_text("[]")
    return cache


def test_add_drops_stale_cache_and_tries_once(
    client: TestClient,
    admin: dict[str, str],
    accounts: tuple[AccountManager, FakeClientFactory],
    tmp_path: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, factory = accounts
    cache = _stale_cache_file(tmp_path, monkeypatch, PSID_A)
    factory.stale_cache.add(PSID_A)
    res = _add(client, admin, PSID_A)
    assert res.status_code == 201
    # cookie admin vua dan: bo cache cu truoc, chi MOT lan khoi tao
    assert not cache.exists()
    clients = factory.for_psid(PSID_A)
    assert len(clients) == 1 and not clients[0].closed


def test_reconnect_retries_once_after_stale_cache(
    client: TestClient,
    admin: dict[str, str],
    accounts: tuple[AccountManager, FakeClientFactory],
    tmp_path: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, factory = accounts
    acc = _added(client, admin, PSID_A)
    _stale_cache_file(tmp_path, monkeypatch, PSID_A)
    factory.stale_cache.add(PSID_A)
    res = client.post(f"{BASE}/{acc['id']}/reconnect", headers=admin)
    assert res.status_code == 200
    assert res.json()["account"]["ready"] is True
    first, stale, fresh = factory.for_psid(PSID_A)
    assert first.closed and stale.closed and not fresh.closed


def test_unknown_id_is_404(client: TestClient, admin: dict[str, str], accounts: Any) -> None:
    missing = "gacc_" + "0" * 24
    detail = f"Không có tài khoản Gemini '{missing}'."
    for res in (
        client.put(f"{BASE}/{missing}/cookies", headers=admin, json={"cookies": PSID_A}),
        client.patch(f"{BASE}/{missing}", headers=admin, json={"enabled": False}),
        client.delete(f"{BASE}/{missing}", headers=admin),
        client.post(f"{BASE}/{missing}/reconnect", headers=admin),
    ):
        assert res.status_code == 404
        assert res.json()["detail"] == detail


def test_update_cookies_conflict_and_failure_keep_old(
    client: TestClient, admin: dict[str, str], accounts: tuple[AccountManager, FakeClientFactory]
) -> None:
    manager, factory = accounts
    a = _added(client, admin, f"__Secure-1PSID={PSID_A}; __Secure-1PSIDTS={TS_A}", label="Shop A")
    _added(client, admin, PSID_B, label="Shop B")
    client_a = factory.for_psid(PSID_A)[-1]

    # psid cua tai khoan KHAC -> 409
    res = client.put(f"{BASE}/{a['id']}/cookies", headers=admin, json={"cookies": PSID_B})
    assert res.status_code == 409
    assert res.json()["detail"] == "Cookie này đã được thêm (tài khoản Shop B)."

    # Khong tim thay psid -> 400
    res = client.put(f"{BASE}/{a['id']}/cookies", headers=admin, json={"cookies": "SID=1"})
    assert res.status_code == 400 and res.json()["detail"] == MSG_NO_PSID

    # Cookie moi hong -> 422, cookie + client cu giu nguyen
    factory.init_errors[PSID_C] = AuthError("expired")
    res = client.put(f"{BASE}/{a['id']}/cookies", headers=admin, json={"cookies": PSID_C})
    assert res.status_code == 422 and res.json()["detail"] == MSG_ONLY_PAIR
    account = manager.get(a["id"])
    assert account is not None
    assert account.secure_1psid == PSID_A and account.secure_1psidts == TS_A
    assert account.provider is not None and account.provider.client is client_a
    assert client_a.closed is False
    assert store.data[ACCOUNTS_KEY][0]["secure_1psid"] == PSID_A

    # Doi sang psid moi hop le
    res = client.put(f"{BASE}/{a['id']}/cookies", headers=admin, json={"cookies": PSID_LEGACY})
    assert res.status_code == 200
    assert res.json()["account"]["psid_hint"] == psid_hint(PSID_LEGACY)
    assert res.json()["account"]["has_psidts"] is False
    assert client_a.closed is True


def test_enable_failure_still_200(
    client: TestClient, admin: dict[str, str], accounts: tuple[AccountManager, FakeClientFactory]
) -> None:
    _, factory = accounts
    a = _added(client, admin, PSID_A)
    client.patch(f"{BASE}/{a['id']}", headers=admin, json={"enabled": False})
    factory.init_errors[PSID_A] = APIError(f"boom {PSID_A}")
    res = client.patch(f"{BASE}/{a['id']}", headers=admin, json={"enabled": True})
    assert res.status_code == 200
    view = res.json()["account"]
    assert view["enabled"] is True and view["ready"] is False and view["status"] == "error"
    assert view["last_error"].startswith("Không kết nối được Gemini bằng cookie này: APIError")
    assert_no_secrets(res.text)


def test_reconnect_failure_marks_error(
    client: TestClient, admin: dict[str, str], accounts: tuple[AccountManager, FakeClientFactory]
) -> None:
    _, factory = accounts
    a = _added(client, admin, PSID_A)
    old = factory.for_psid(PSID_A)[-1]
    factory.unauthenticated.add(PSID_A)
    res = client.post(f"{BASE}/{a['id']}/reconnect", headers=admin)
    assert res.status_code == 200
    view = res.json()["account"]
    assert view["status"] == "error" and view["last_error"] == MSG_ONLY_PAIR
    assert old.closed is True


# ------------------------------- tao anh -------------------------------


def test_generation_uses_header_account(
    client: TestClient,
    admin: dict[str, str],
    auth: dict[str, str],
    accounts: tuple[AccountManager, FakeClientFactory],
    fake_client: FakeGeminiClient,
    image_settings: Any,
) -> None:
    _, factory = accounts
    _added(client, admin, PSID_A)
    b = _added(client, admin, PSID_B)

    res = client.post(
        GENERATIONS,
        headers={**auth, HEADER: b["id"]},
        json={"prompt": "a cat", "n": 1, "model": "gemini/gemini-pro", "size": "1080x1350"},
    )
    assert res.status_code == 200, res.text
    assert len(res.json()["data"]) == 1
    client_b = factory.for_psid(PSID_B)[-1]
    client_a = factory.for_psid(PSID_A)[-1]
    assert len(client_b.calls) == 1 and client_a.calls == [] and fake_client.calls == []
    call = client_b.calls[0]
    assert call["prompt"].startswith("Generate an image. a cat")
    assert "4:5" in call["prompt"]
    assert call["model"] == "gemini-pro"
    assert call["temporary"] is True

    # /edits cung theo header
    res = client.post(
        EDITS,
        headers={**auth, HEADER: b["id"]},
        data={"prompt": "same product"},
        files=[("image[]", ("ref.png", PNG_1PX, "image/png"))],
    )
    assert res.status_code == 200, res.text
    assert len(client_b.calls) == 2 and client_b.calls[1]["files"][0].exists
    assert client_a.calls == [] and fake_client.calls == []


def test_generation_errors_map_per_account(
    client: TestClient,
    admin: dict[str, str],
    auth: dict[str, str],
    accounts: tuple[AccountManager, FakeClientFactory],
    image_settings: Any,
) -> None:
    _, factory = accounts
    a = _added(client, admin, PSID_A)
    client_a = factory.for_psid(PSID_A)[-1]
    client_a.error = UsageLimitExceededError("limit")
    res = client.post(GENERATIONS, headers={**auth, HEADER: a["id"]}, json={"prompt": "x"})
    assert res.status_code == 429
    # Thong diep loi lan cookie (gia dinh xau nhat) -> bi che trong detail.
    client_a.error = AuthError(f"expired {PSID_A}")
    res = client.post(GENERATIONS, headers={**auth, HEADER: a["id"]}, json={"prompt": "x"})
    assert res.status_code == 401
    assert res.json()["detail"].startswith("Cookie Gemini không hợp lệ: expired ***")
    assert_no_secrets(res.text)
    client_a.error = None
    client_a.output.candidates[0].generated_images = []  # type: ignore[union-attr]
    res = client.post(GENERATIONS, headers={**auth, HEADER: a["id"]}, json={"prompt": "x"})
    assert res.status_code == 422


def test_generation_unknown_or_unready_account(
    client: TestClient,
    admin: dict[str, str],
    auth: dict[str, str],
    accounts: tuple[AccountManager, FakeClientFactory],
    fake_client: FakeGeminiClient,
) -> None:
    _, factory = accounts
    missing = "gacc_" + "f" * 24
    res = client.post(GENERATIONS, headers={**auth, HEADER: missing}, json={"prompt": "x"})
    assert res.status_code == 404
    assert res.json() == {"detail": f"Không có tài khoản Gemini '{missing}'."}

    a = _added(client, admin, PSID_A, label="Shop A")
    client.patch(f"{BASE}/{a['id']}", headers=admin, json={"enabled": False})
    res = client.post(GENERATIONS, headers={**auth, HEADER: a["id"]}, json={"prompt": "x"})
    assert res.status_code == 503
    assert res.json()["detail"].startswith("Tài khoản Gemini 'Shop A' chưa sẵn sàng: ")

    factory.init_errors[PSID_A] = AuthError("expired")
    client.patch(f"{BASE}/{a['id']}", headers=admin, json={"enabled": True})
    res = client.post(GENERATIONS, headers={**auth, HEADER: a["id"]}, json={"prompt": "x"})
    assert res.status_code == 503
    assert res.json()["detail"] == f"Tài khoản Gemini 'Shop A' chưa sẵn sàng: {MSG_ONLY_PAIR}"

    # Edits: kiem dau vao truoc, roi moi toi tai khoan
    res = client.post(
        EDITS,
        headers={**auth, HEADER: a["id"]},
        data={"prompt": "x"},
        files=[("image[]", ("ref.png", PNG_1PX, "image/png"))],
    )
    assert res.status_code == 503
    assert fake_client.calls == []


def test_generation_without_header_uses_legacy_provider(
    client: TestClient,
    admin: dict[str, str],
    auth: dict[str, str],
    accounts: tuple[AccountManager, FakeClientFactory],
    fake_client: FakeGeminiClient,
    image_settings: Any,
) -> None:
    _, factory = accounts
    _added(client, admin, PSID_A)
    res = client.post(GENERATIONS, headers=auth, json={"prompt": "legacy"})
    assert res.status_code == 200
    res = client.post(GENERATIONS, headers={**auth, HEADER: "  "}, json={"prompt": "legacy"})
    assert res.status_code == 200
    assert len(fake_client.calls) == 2
    assert factory.for_psid(PSID_A)[-1].calls == []


def test_concurrency_limit_is_per_account(
    accounts: tuple[AccountManager, FakeClientFactory], monkeypatch: pytest.MonkeyPatch
) -> None:
    manager, _ = accounts
    monkeypatch.setattr(settings, "gemini_image_concurrency", 1)

    async def scenario() -> None:
        a = await manager.add(None, PSID_A, None)
        b = await manager.add(None, PSID_B, None)
        entered: list[str] = []

        async def hold(account_id: str) -> None:
            async with manager.image_slot(account_id):
                entered.append(account_id)
                await asyncio.sleep(0.2)

        tasks = [asyncio.create_task(hold(a.id))]
        await asyncio.sleep(0.05)
        tasks.append(asyncio.create_task(hold(a.id)))
        tasks.append(asyncio.create_task(hold(b.id)))
        await asyncio.sleep(0.05)
        assert entered == [a.id, b.id]  # luot thu 2 cua A dang xep hang
        await asyncio.gather(*tasks)
        assert entered == [a.id, b.id, a.id]
        await manager.close_all()

    asyncio.run(scenario())


def test_cookie_swap_waits_for_inflight_request(
    accounts: tuple[AccountManager, FakeClientFactory],
) -> None:
    manager, _ = accounts

    async def scenario() -> None:
        account = await manager.add(None, PSID_A, None)
        async with manager.image_slot(account.id) as provider:
            old_client = provider.client
            await manager.update_cookies(account.id, PSID_A, TS_A2)
            assert account.provider is not provider
            assert old_client.closed is False  # type: ignore[union-attr]
        await asyncio.sleep(0.8)
        assert old_client.closed is True  # type: ignore[union-attr]
        await manager.close_all()

    asyncio.run(scenario())


# ------------------------------- health -------------------------------


def test_health_counts_accounts(
    client: TestClient, admin: dict[str, str], accounts: tuple[AccountManager, FakeClientFactory]
) -> None:
    assert client.get("/health").json()["accounts"] == {"total": 0, "ready": 0}
    a = _added(client, admin, PSID_A)
    _added(client, admin, PSID_B)
    client.patch(f"{BASE}/{a['id']}", headers=admin, json={"enabled": False})
    res = client.get("/health")
    assert res.json()["accounts"] == {"total": 2, "ready": 1}
    assert_no_secrets(res.text)


# ------------------------------- khoi dong -------------------------------


def test_startup_migrates_legacy_cookie_once(
    accounts: tuple[AccountManager, FakeClientFactory],
) -> None:
    manager, factory = accounts
    store.data.pop(MIGRATED_KEY, None)
    store.update_provider("gemini", {"secure_1psid": PSID_LEGACY, "secure_1psidts": TS_LEGACY})

    asyncio.run(manager.startup(background=False))
    listed = manager.list()
    assert len(listed) == 1
    view = listed[0].view()
    assert view["label"] == "Gemini 1" and view["ready"] is True and view["has_psidts"] is True
    assert store.data[MIGRATED_KEY] is True
    assert store.data[ACCOUNTS_KEY][0]["secure_1psid"] == PSID_LEGACY
    assert factory.for_psid(PSID_LEGACY)[-1].secure_1psidts == TS_LEGACY

    asyncio.run(manager.delete(listed[0].id))
    asyncio.run(manager.close_all())

    again = AccountManager()
    asyncio.run(again.startup(background=False))
    assert again.list() == []
    # Cau hinh cu giu nguyen.
    assert store.provider_config("gemini")["secure_1psid"] == PSID_LEGACY
    asyncio.run(again.close_all())


def test_startup_without_legacy_cookie_marks_migrated(
    accounts: tuple[AccountManager, FakeClientFactory],
) -> None:
    manager, _ = accounts
    store.data.pop(MIGRATED_KEY, None)
    store.update_provider("gemini", {"secure_1psid": "", "secure_1psidts": ""})
    asyncio.run(manager.startup(background=False))
    assert manager.list() == []
    assert store.data[MIGRATED_KEY] is True


def test_startup_one_failure_does_not_block_others(
    accounts: tuple[AccountManager, FakeClientFactory],
) -> None:
    _, factory = accounts
    records = [
        {
            "id": "gacc_" + "a" * 24,
            "label": "Shop A",
            "enabled": True,
            "secure_1psid": PSID_A,
            "secure_1psidts": "",
            "created_at": "2026-12-10T01:00:00Z",
            "updated_at": "2026-12-10T01:00:00Z",
        },
        {
            "id": "gacc_" + "b" * 24,
            "label": "Shop B",
            "enabled": True,
            "secure_1psid": PSID_B,
            "secure_1psidts": TS_B,
            "created_at": "2026-12-10T02:00:00Z",
            "updated_at": "2026-12-10T02:00:00Z",
        },
        {
            "id": "gacc_" + "c" * 24,
            "label": "Shop C",
            "enabled": False,
            "secure_1psid": PSID_C,
            "secure_1psidts": "",
            "created_at": "2026-12-10T03:00:00Z",
            "updated_at": "2026-12-10T03:00:00Z",
        },
        {"id": "bad", "secure_1psid": "x"},
    ]
    store.data[ACCOUNTS_KEY] = records
    factory.init_errors[PSID_A] = AuthError("expired")

    async def scenario() -> None:
        manager = AccountManager()
        await manager.startup()  # chay nen
        assert [a.status for a in manager.list()] == ["starting", "starting", "disabled"]
        assert manager._startup_task is not None
        await manager._startup_task
        views = [a.view() for a in manager.list()]
        assert [v["status"] for v in views] == ["error", "ready", "disabled"]
        assert views[0]["last_error"] == MSG_ONLY_PAIR
        assert factory.for_psid(PSID_C) == []
        await manager.close_all()
        assert all(c.closed for c in factory.created)

    asyncio.run(scenario())


# ------------------------------- extension -------------------------------


def test_extension_push_updates_matching_account(
    client: TestClient, admin: dict[str, str], accounts: tuple[AccountManager, FakeClientFactory]
) -> None:
    manager, factory = accounts
    registry.build()
    a = _added(client, admin, f"__Secure-1PSID={PSID_A}; __Secure-1PSIDTS={TS_A}")
    old = factory.for_psid(PSID_A)[-1]
    headers = {"X-Extension-Token": store.extension_token}

    res = client.post(
        "/api/extension/cookies",
        headers=headers,
        json={"secure_1psid": PSID_A, "secure_1psidts": TS_A2},
    )
    assert res.status_code == 200, res.text
    assert res.json()["gemini_account"] == a["id"]
    assert_no_secrets(res.text)
    account = manager.get(a["id"])
    assert account is not None and account.secure_1psidts == TS_A2 and account.ready
    assert old.closed is True
    assert store.data[ACCOUNTS_KEY][0]["secure_1psidts"] == TS_A2
    # Luong cu van chay: provider "gemini" nhan cookie.
    assert store.provider_config("gemini")["secure_1psid"] == PSID_A

    res = client.post(
        "/api/extension/cookies",
        headers=headers,
        json={"secure_1psid": PSID_B, "secure_1psidts": TS_B},
    )
    assert res.status_code == 200
    assert res.json()["gemini_account"] is None
    asyncio.run(registry.close_all())


# ------------------------------- bi mat -------------------------------


def test_cookie_values_never_in_responses_or_logs(
    client: TestClient,
    admin: dict[str, str],
    auth: dict[str, str],
    accounts: tuple[AccountManager, FakeClientFactory],
    image_settings: Any,
    caplog: pytest.LogCaptureFixture,
) -> None:
    _, factory = accounts
    caplog.set_level(logging.DEBUG)
    texts: list[str] = []

    res = _add(client, admin, f"__Secure-1PSID={PSID_A}; __Secure-1PSIDTS={TS_A}")
    texts.append(res.text)
    acc_id = res.json()["account"]["id"]
    texts.append(_add(client, admin, PSID_A).text)  # 409
    factory.init_errors[PSID_B] = APIError(f"bad {PSID_B} {TS_B}")
    texts.append(_add(client, admin, PSID_B, secure_1psidts=TS_B).text)  # 422
    factory.init_errors[PSID_C] = AuthError(f"expired {PSID_C}")
    texts.append(_add(client, admin, PSID_C).text)  # 422
    texts.append(
        client.put(
            f"{BASE}/{acc_id}/cookies",
            headers=admin,
            json={"cookies": PSID_A, "secure_1psidts": TS_A2},
        ).text
    )
    texts.append(client.get(BASE, headers=admin).text)
    texts.append(client.get("/health").text)
    texts.append(
        client.post(GENERATIONS, headers={**auth, HEADER: acc_id}, json={"prompt": "x"}).text[:200]
    )
    # (Thong diep loi tao anh cua thu vien that khong chua cookie; provider goc log
    # nguyen thong diep, nen o day dung thong diep sach.)
    factory.for_psid(PSID_A)[-1].error = AuthError("expired")
    texts.append(
        client.post(GENERATIONS, headers={**auth, HEADER: acc_id}, json={"prompt": "x"}).text
    )
    factory.init_errors[PSID_A] = APIError(f"down {PSID_A}")
    texts.append(client.post(f"{BASE}/{acc_id}/reconnect", headers=admin).text)
    texts.append(client.delete(f"{BASE}/{acc_id}", headers=admin).text)

    for text in texts:
        assert_no_secrets(text)
    assert caplog.records  # co log that (them / xoa / loi)
    assert_no_secrets(caplog.text)
    for record in caplog.records:
        assert_no_secrets(record.getMessage())


# ------------------------- ca bo cookie (2026-12-11) -------------------------


def _jar_entries(client: FakeGeminiClient) -> set[tuple[str, str, str]]:
    jar = getattr(client, "cookies", None)
    assert jar is not None, "provider phai gan ca bo cookie vao client"
    return {(c.name, c.value, c.domain) for c in jar.jar}


def test_full_cookie_header_reaches_client_and_survives_restart(
    client: TestClient, admin: dict[str, str], accounts: tuple[AccountManager, FakeClientFactory]
) -> None:
    manager, factory = accounts
    res = _add(client, admin, FULL_A)
    assert res.status_code == 201, res.text
    view = res.json()["account"]
    assert view["cookie_count"] == 8 and view["has_psidts"] is True
    assert_no_secrets(res.text)

    entries = _jar_entries(factory.for_psid(PSID_A)[-1])
    assert ("OSID", OSID_A, "gemini.google.com") in entries
    assert ("SID", SID_A, ".google.com") in entries
    assert ("__Secure-1PSID", PSID_A, ".google.com") in entries

    record = store.data[ACCOUNTS_KEY][0]
    assert record["secure_1psid"] == PSID_A and record["secure_1psidts"] == TS_A
    names = [c["name"] for c in record["cookies"]]
    assert "__Secure-1PSID" not in names and "OSID" in names and len(names) == 6

    async def restart() -> None:
        fresh = AccountManager()
        await fresh.startup(background=False)
        account = fresh.list()[0]
        assert account.ready
        assert ("OSID", OSID_A, "gemini.google.com") in _jar_entries(account.provider.client)
        await fresh.close_all()

    asyncio.run(restart())


def test_full_cookie_header_rejected_gives_generic_auth_message(
    client: TestClient, admin: dict[str, str], accounts: tuple[AccountManager, FakeClientFactory]
) -> None:
    _, factory = accounts
    factory.init_errors[PSID_A] = AuthError("Google no longer accepts these cookies")
    res = _add(client, admin, FULL_A)
    assert res.status_code == 422
    assert res.json()["detail"] == MSG_AUTH
    assert_no_secrets(res.text)


def test_old_records_without_cookie_set_still_load(
    accounts: tuple[AccountManager, FakeClientFactory],
) -> None:
    store.data[ACCOUNTS_KEY] = [
        {
            "id": "gacc_" + "a" * 24,
            "label": "Old",
            "enabled": False,
            "secure_1psid": PSID_A,
            "secure_1psidts": TS_A,
            "cookies": [
                {"name": "SID", "value": SID_A, "domain": ".google.com"},
                {"name": "SID", "value": "dupe0000", "domain": ".google.com"},
                {"name": "X", "value": "evil0000", "domain": ".evil.com"},
                {"name": "__Secure-1PSID", "value": PSID_B, "domain": ".google.com"},
                "junk",
            ],
        },
        {
            "id": "gacc_" + "b" * 24,
            "label": "Older",
            "enabled": False,
            "secure_1psid": PSID_B,
            "secure_1psidts": "",
        },
    ]
    manager = AccountManager()
    manager.load()
    first, second = manager.list()
    assert first.jar() == (
        ("__Secure-1PSID", PSID_A, ".google.com"),
        ("__Secure-1PSIDTS", TS_A, ".google.com"),
        ("SID", SID_A, ".google.com"),
    )
    assert second.jar() == (("__Secure-1PSID", PSID_B, ".google.com"),)


def test_extension_psidts_updates_cookie_set(
    client: TestClient, admin: dict[str, str], accounts: tuple[AccountManager, FakeClientFactory]
) -> None:
    manager, factory = accounts
    a = _added(client, admin, FULL_A)

    async def push() -> None:
        assert await manager.apply_extension_cookies(PSID_A, TS_A2) == a["id"]

    asyncio.run(push())
    account = manager.get(a["id"])
    assert account is not None
    assert ("__Secure-1PSIDTS", TS_A2, ".google.com") in account.jar()
    assert ("__Secure-1PSIDTS", TS_A, ".google.com") not in account.jar()
    assert ("OSID", OSID_A, "gemini.google.com") in account.jar()
    assert ("__Secure-1PSIDTS", TS_A2, ".google.com") in _jar_entries(factory.for_psid(PSID_A)[-1])
