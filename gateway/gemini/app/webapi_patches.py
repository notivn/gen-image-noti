"""Va loi cua gemini_webapi 2.1.1 ma gateway gap khi chay that (khong sua site-packages).

Goi `install()` MOT lan luc khoi dong (app/main.py). Moi ban va ghi ngay + nguon.

GEN-IMAGE PATCH (2026-12-11) 1 - deadlock khi khoi tao (HanaokaYuzu/Gemini-API#381).
  GeminiClient.init() giu `self._lock` (asyncio.Lock, khong reentrant) roi goi _init_rpc ->
  _batch_execute. _batch_execute co @running(retry=2): Google tra HTTP != 200 (vd 400) thi no
  close() client (-> _running=False), ngu 5s roi thu lai; lan thu lai thay client chua chay nen
  goi LAI client.init() -> cho chinh cai khoa dang giu -> treo vinh vien (gateway chi dung
  vi het GEMINI_ACCOUNT_INIT_TIMEOUT). Gap that 11/12 tren mini PC: batchexecute 400 ->
  "het thoi gian cho 60 giay" du mang binh thuong.
  Sua: init() goi lai TU CHINH no trong cung task thi nem InitReentryError (khong phai
  APIError nen @running khong thu lai nua) -> init ngoai dong client va nem loi ngay. Loi goc
  (APIError "... status code 400") nam o __context__, lay bang root_cause().

GEN-IMAGE PATCH (2026-12-11) 2-4 - Google doi cach dang nhap tu khoang 2026-11-19
  (HanaokaYuzu/Gemini-API#381, #383). Cach sua theo Nativu5/Gemini-FastAPI commit d1fe663
  (MIT, app/services/client.py), viet lai cho gateway nay:
  2. Cookie khong con duoc nhan -> gemini.google.com/app chuyen sang trang dang nhap
     (accounts.google.com/v3/signin/identifier). Trang do CUNG co SNlM0e nen thu vien tuong
     da dang nhap, roi moi batchexecute bi 400. Chi nhan gia tri khoi tao tu
     gemini.google.com; trang khac = lan thu that bai (thu nguon cookie tiep theo).
  3. GET_USER_STATUS (otAQ7b) gui payload "[1]" nhu web app; "[]" bi 400.
  4. Thu vien bo qua tra loi cua heartbeat (READ_USER_PREFERENCES) gui truoc moi tin nhan:
     doc no de lan tu choi danh dau phien UNAUTHENTICATED, va _sync_activity nem AuthError
     khi phien da bi dang xuat -> khong bao gio am tham chay nhu khach (guest).
"""

from __future__ import annotations

import asyncio
import functools
import importlib
from typing import Any
from urllib.parse import urlparse

from gemini_webapi import AuthError, GeminiClient
from gemini_webapi.constants import GRPC, AccountStatus

_OWNER_ATTR = "_gen_image_init_owner"
_PATCHED_ATTR = "_gen_image_patched"
GEMINI_HOST = "gemini.google.com"
MSG_SIGNED_OUT = "Google no longer accepts these cookies (session is signed out)."


class InitReentryError(Exception):
    """GeminiClient.init() bi goi lai tu ben trong chinh no (thu lai sau loi luc khoi tao)."""


def _patch_init_reentry() -> None:
    original = GeminiClient.init
    if getattr(original, _PATCHED_ATTR, False):
        return

    @functools.wraps(original)
    async def init(self: GeminiClient, *args: Any, **kwargs: Any) -> None:
        task = asyncio.current_task()
        if task is not None and getattr(self, _OWNER_ATTR, None) is task:
            raise InitReentryError("Gemini client init failed and tried to re-enter itself")
        setattr(self, _OWNER_ATTR, task)
        try:
            await original(self, *args, **kwargs)
        finally:
            setattr(self, _OWNER_ATTR, None)

    setattr(init, _PATCHED_ATTR, True)
    GeminiClient.init = init  # type: ignore[method-assign]


def _patch_signin_page() -> None:
    module = vars(importlib.import_module("gemini_webapi.utils.get_access_token"))
    original = module["_extract_payload"]
    if getattr(original, _PATCHED_ATTR, False):
        return

    @functools.wraps(original)
    def extract_payload(response: Any) -> Any:
        if urlparse(str(getattr(response, "url", ""))).hostname != GEMINI_HOST:
            return None
        return original(response)

    setattr(extract_payload, _PATCHED_ATTR, True)
    module["_extract_payload"] = extract_payload


def _patch_batch_execute() -> None:
    original = GeminiClient._batch_execute
    if getattr(original, _PATCHED_ATTR, False):
        return

    @functools.wraps(original)
    async def batch_execute(self: GeminiClient, payloads: list[Any], *args: Any, **kwargs: Any):
        payloads = [
            p.model_copy(update={"payload": "[1]"}) if p.rpcid == GRPC.GET_USER_STATUS else p
            for p in payloads
        ]
        response = await original(self, payloads, *args, **kwargs)
        if any(p.rpcid == GRPC.READ_USER_PREFERENCES for p in payloads):
            # doc het generator: lan tu choi (code 7) dat account_status = UNAUTHENTICATED
            list(self._parse_rpc_results(response.text, GRPC.READ_USER_PREFERENCES))
        return response

    setattr(batch_execute, _PATCHED_ATTR, True)
    GeminiClient._batch_execute = batch_execute  # type: ignore[method-assign]


def _patch_sync_activity() -> None:
    original = GeminiClient._sync_activity
    if getattr(original, _PATCHED_ATTR, False):
        return

    @functools.wraps(original)
    async def sync_activity(self: GeminiClient) -> None:
        await original(self)
        # Gateway chi chay client CO cookie tai khoan: phien UNAUTHENTICATED = bi dang xuat.
        if getattr(self, "account_status", None) == AccountStatus.UNAUTHENTICATED:
            raise AuthError(MSG_SIGNED_OUT)

    setattr(sync_activity, _PATCHED_ATTR, True)
    GeminiClient._sync_activity = sync_activity  # type: ignore[method-assign]


def install() -> None:
    """Goi MOT lan luc khoi dong. Goi lai khong va chong."""
    _patch_init_reentry()
    _patch_signin_page()
    _patch_batch_execute()
    _patch_sync_activity()


def root_cause(exc: BaseException) -> BaseException:
    """Loi goc khi khoi tao that bai vi InitReentryError (lay tu __context__)."""
    seen: set[int] = set()
    current: BaseException | None = exc
    while isinstance(current, InitReentryError) and id(current) not in seen:
        seen.add(id(current))
        current = current.__cause__ or current.__context__
    return current if current is not None else exc
