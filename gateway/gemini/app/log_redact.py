"""GEN-IMAGE (2026-12-11): log cua gemini_webapi khong bao gio lo gia tri cookie.

File moi cua gen-image-noti. gemini_webapi (loguru) in duong dan file cache cookie
`.cached_cookies_<__Secure-1PSID>.json` (muc DEBUG "Cleared cached cookies at ...",
muc WARNING "Failed to clear cached cookies at ..."), tuc in NGUYEN gia tri cookie ra
docker logs (loi that tren may chu 11/12). Loguru mac dinh ghi ca DEBUG.

Module nay thay handler loguru bang mot handler duy nhat:
- muc toi thieu GEMINI_WEBAPI_LOG_LEVEL (mac dinh INFO; DEBUG/TRACE van duoc che);
- moi dong deu qua `redact()`: ten file cache, `__Secure-*=gia_tri`, chuoi dang
  g.a000... / sidts-... deu thanh `***`.
"""

from __future__ import annotations

import os
import re
import sys
from typing import Any

from loguru import logger as _loguru

_FORMAT = "{time:YYYY-MM-DD HH:mm:ss.SSS} | {level: <8} | {name}:{function}:{line} - {message}"
_LEVELS = {"TRACE", "DEBUG", "INFO", "SUCCESS", "WARNING", "ERROR", "CRITICAL"}

_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\.cached_cookies_[^\s/\\'\"]+"), ".cached_cookies_***.json"),
    (re.compile(r"(__Secure-[A-Za-z0-9]+)=[^;\s,'\"]+"), r"\1=***"),
    (re.compile(r"\bg\.a0[0-9A-Za-z._-]{8,}"), "g.a0***"),
    (re.compile(r"\bsidts-[0-9A-Za-z._-]{4,}"), "sidts-***"),
)


def redact(text: str) -> str:
    """Che moi thu trong giong gia tri cookie Google trong mot dong log."""
    out = text
    for pattern, repl in _PATTERNS:
        out = pattern.sub(repl, out)
    return out


def _filter(record: dict[str, Any]) -> bool:
    record["message"] = redact(str(record["message"]))
    return True


def install() -> None:
    """Goi MOT lan luc khoi dong (truoc khi tao GeminiClient)."""
    level = os.getenv("GEMINI_WEBAPI_LOG_LEVEL", "INFO").strip().upper() or "INFO"
    if level not in _LEVELS:
        level = "INFO"
    _loguru.remove()
    _loguru.add(
        sys.stderr,
        level=level,
        filter=_filter,
        format=_FORMAT,
        backtrace=False,
        diagnose=False,
    )
