"""GEN-IMAGE (2026-12-11): ban va deadlock GeminiClient.init (app/webapi_patches.py).

Dung GeminiClient THAT cua gemini_webapi, chi thay mang: get_access_token tra mot phien gia
ma moi POST batchexecute deu nhan HTTP 400 (dung nhu loi that tren mini PC).
"""

from __future__ import annotations

import asyncio
import importlib
import json
from types import SimpleNamespace
from typing import Any

import gemini_webapi.client as gw_client
import gemini_webapi.utils.decorators as gw_decorators
import pytest
from curl_cffi.requests import Cookies
from gemini_webapi import APIError, AuthError, GeminiClient
from gemini_webapi.constants import GRPC, AccountStatus
from gemini_webapi.types import RPCData
from gemini_webapi.utils.get_access_token import InitSession

from app import webapi_patches


class _Session400:
    """Thay curl_cffi AsyncSession: GET khong dung toi, POST nao cung 400."""

    def __init__(self) -> None:
        self.cookies = Cookies()
        self.timeout: float | None = None
        self.posts = 0
        self.closed = False

    async def post(self, *_: Any, **__: Any) -> Any:
        self.posts += 1
        return SimpleNamespace(status_code=400, text=")]}'\n", http_version=2)

    async def close(self) -> None:
        self.closed = True


@pytest.fixture()
def session_400(monkeypatch: pytest.MonkeyPatch) -> list[_Session400]:
    sessions: list[_Session400] = []

    async def fake_get_access_token(**_: Any) -> InitSession:
        session = _Session400()
        sessions.append(session)
        return InitSession(
            access_token="token",
            build_label="build",
            session_id="sid",
            language="vi",
            push_id=None,
            client=session,  # type: ignore[arg-type]
            cookie_source="Base Cookies",
        )

    monkeypatch.setattr(gw_client, "get_access_token", fake_get_access_token)
    monkeypatch.setattr(gw_decorators, "_DELAY_FACTOR", 0)  # bo 5s/10s cho giua cac lan thu
    return sessions


def _client() -> GeminiClient:
    return GeminiClient("g.a000fake-psid", "sidts-fake")


def test_unpatched_library_deadlocks_on_init_error(
    session_400: list[_Session400], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Ghi lai loi cua gemini_webapi 2.1.1. Nang cap thu vien ma test nay fail -> thu vien da
    sua, xem lai co con can webapi_patches khong."""
    webapi_patches.install()
    monkeypatch.setattr(GeminiClient, "init", GeminiClient.init.__wrapped__)
    with pytest.raises(TimeoutError):
        asyncio.run(asyncio.wait_for(_client().init(auto_refresh=False), 1))


def test_patched_init_fails_fast_with_root_cause(session_400: list[_Session400]) -> None:
    webapi_patches.install()
    client = _client()

    async def init() -> None:
        await asyncio.wait_for(client.init(auto_refresh=False), 5)

    with pytest.raises(webapi_patches.InitReentryError) as info:
        asyncio.run(init())

    cause = webapi_patches.root_cause(info.value)
    assert isinstance(cause, APIError)
    assert "400" in str(cause)
    assert len(session_400) == 1 and session_400[0].posts == 1
    assert session_400[0].closed
    assert client._running is False
    # init lan sau (vd admin bam thu lai) khong bi ket lai khoa / owner cu
    with pytest.raises(webapi_patches.InitReentryError):
        asyncio.run(init())
    assert len(session_400) == 2


def test_install_is_idempotent() -> None:
    webapi_patches.install()
    first = GeminiClient.init
    webapi_patches.install()
    assert GeminiClient.init is first


def test_root_cause_without_context_returns_itself() -> None:
    exc = webapi_patches.InitReentryError("x")
    assert webapi_patches.root_cause(exc) is exc
    other = ValueError("y")
    assert webapi_patches.root_cause(other) is other


# ------------- Google doi cach dang nhap (~2026-11-19), xem webapi_patches 2-4 -------------


class _RecordingSession:
    """POST nao cung tra `text` voi HTTP 200; ghi lai f.req da gui."""

    def __init__(self, text: str) -> None:
        self.cookies = Cookies()
        self.text = text
        self.freqs: list[str] = []

    async def post(self, *_: Any, data: dict[str, str] | None = None, **__: Any) -> Any:
        self.freqs.append((data or {}).get("f.req", ""))
        return SimpleNamespace(status_code=200, text=self.text, http_version=2)

    async def close(self) -> None:
        pass


def _running_client(session: _RecordingSession) -> GeminiClient:
    client = _client()
    client.client = session  # type: ignore[assignment]
    client._running = True
    client.access_token = "token"
    client.language = "en"
    return client


def test_signin_page_is_not_a_session() -> None:
    webapi_patches.install()
    module = importlib.import_module("gemini_webapi.utils.get_access_token")
    page = '"SNlM0e":"tok","cfb2h":"boq_identityfrontendauthuiserver_x","FdrFJe":"1"'
    signin = SimpleNamespace(url="https://accounts.google.com/v3/signin/identifier", text=page)
    gemini = SimpleNamespace(url="https://gemini.google.com/app", text=page)
    assert module._extract_payload(signin) is None
    assert module._extract_payload(gemini)[0] == "tok"


def test_user_status_is_asked_with_one() -> None:
    webapi_patches.install()
    session = _RecordingSession(")]}'\n")
    client = _running_client(session)
    asyncio.run(client._batch_execute([RPCData(rpcid=GRPC.GET_USER_STATUS, payload="[]")]))
    assert session.freqs and '"otAQ7b","[1]"' in session.freqs[0]
    asyncio.run(client._batch_execute([RPCData(rpcid=GRPC.GET_ABUSE_STATUS, payload="[]")]))
    assert '"[]"' in session.freqs[1]


def test_refused_heartbeat_raises_auth_error() -> None:
    webapi_patches.install()
    refused = ")]}'\n" + json.dumps([["wrb.fr", GRPC.READ_USER_PREFERENCES, None, None, None, [7]]])
    client = _running_client(_RecordingSession(refused))
    client.account_status = AccountStatus.AVAILABLE
    with pytest.raises(AuthError):
        asyncio.run(client._sync_activity())
    assert client.account_status == AccountStatus.UNAUTHENTICATED


def test_accepted_heartbeat_passes() -> None:
    webapi_patches.install()
    client = _running_client(_RecordingSession(")]}'\n"))
    client.account_status = AccountStatus.AVAILABLE
    asyncio.run(client._sync_activity())
    assert client.account_status == AccountStatus.AVAILABLE
