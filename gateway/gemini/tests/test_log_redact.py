"""GEN-IMAGE (2026-12-11): log gemini_webapi khong lo gia tri cookie."""

from __future__ import annotations

import io

from loguru import logger

from app import log_redact

PSID = "g.a000FAkiXa9XXWn-o9mDXKi9wv4TpXSJL65SsiOaGGvHqnosrPSpSez_kNZ01ElvpqAVxnU7WgAC"
TS = "sidts-CjEBflaCdUZZZZfakefake"


def test_redact_cache_file_names_and_cookie_values() -> None:
    line = (
        f"Cleared cached cookies at /app/data/cookies/.cached_cookies_{PSID}.json; "
        f"__Secure-1PSIDTS={TS} raw {PSID} {TS}"
    )
    out = log_redact.redact(line)
    assert PSID not in out and TS not in out
    assert "/app/data/cookies/.cached_cookies_***.json" in out
    assert "__Secure-1PSIDTS=***" in out


def test_installed_handler_redacts_and_drops_debug(monkeypatch) -> None:
    monkeypatch.delenv("GEMINI_WEBAPI_LOG_LEVEL", raising=False)
    sink = io.StringIO()
    monkeypatch.setattr(log_redact.sys, "stderr", sink)
    log_redact.install()
    lib = logger.bind(name="gemini_webapi")
    lib.debug(f"Cleared cached cookies at /x/.cached_cookies_{PSID}.json")
    lib.warning(f"Failed to clear cached cookies at /x/.cached_cookies_{PSID}.json: denied")
    text = sink.getvalue()
    assert "Cleared cached cookies" not in text  # DEBUG khong ghi
    assert "Failed to clear cached cookies at /x/.cached_cookies_***.json" in text
    assert PSID not in text
