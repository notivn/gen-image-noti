"""Va loi cua gemini_webapi 2.1.1 ma gateway gap khi chay that (khong sua site-packages).

GEN-IMAGE PATCH (2026-12-11): deadlock khi khoi tao.
  GeminiClient.init() giu `self._lock` (asyncio.Lock, khong reentrant) roi goi _init_rpc ->
  _batch_execute. _batch_execute co @running(retry=2): Google tra HTTP != 200 (vd 400) thi no
  close() client (-> _running=False), ngu 5s roi thu lai; lan thu lai thay client chua chay nen
  goi LAI client.init() -> cho chinh cai khoa dang giu -> treo vinh vien (gateway chi dung
  vi het GEMINI_ACCOUNT_INIT_TIMEOUT). Gap that 11/12 tren mini PC: batchexecute 400 ->
  "het thoi gian cho 60 giay" du mang binh thuong.
  Sua: init() goi lai TU CHINH no trong cung task thi nem InitReentryError (khong phai
  APIError nen @running khong thu lai nua) -> init ngoai dong client va nem loi ngay. Loi goc
  (APIError "... status code 400") nam o __context__ de accounts.py bao dung nguyen nhan.
"""

from __future__ import annotations

import asyncio
import functools
from typing import Any

from gemini_webapi import GeminiClient

_OWNER_ATTR = "_gen_image_init_owner"
_PATCHED_ATTR = "_gen_image_patched"


class InitReentryError(Exception):
    """GeminiClient.init() bi goi lai tu ben trong chinh no (thu lai sau loi luc khoi tao)."""


def install() -> None:
    """Goi MOT lan luc khoi dong. Goi lai khong vá chong."""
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


def root_cause(exc: BaseException) -> BaseException:
    """Loi goc khi khoi tao that bai vi InitReentryError (lay tu __context__)."""
    seen: set[int] = set()
    current: BaseException | None = exc
    while isinstance(current, InitReentryError) and id(current) not in seen:
        seen.add(id(current))
        current = current.__cause__ or current.__context__
    return current if current is not None else exc
