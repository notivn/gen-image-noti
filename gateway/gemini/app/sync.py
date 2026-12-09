"""Dong bo cookie giua PostgreSQL va provider Gemini.

Luong:
  extension  --POST-->  gateway  --upsert-->  PostgreSQL
                            |
                            +--> nap vao provider Gemini roi ket noi lai

Vong lap nen cung dinh ky doc lai tu DB, de nhieu gateway dung chung mot DB
hoac khi ban sua truc tiep trong DB thi van tu cap nhat.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from .db import database
from .providers.registry import registry
from .store import store

logger = logging.getLogger("gemini-gateway")

_task: asyncio.Task | None = None
last_sync: dict[str, Any] = {"at": None, "result": "chưa chạy", "source": None}


def db_config() -> dict[str, Any]:
    return store.data.get("database", {})


async def connect_database() -> bool:
    """Ket noi PostgreSQL neu duoc bat. Tra True neu ket noi thanh cong."""
    cfg = db_config()
    if not cfg.get("enabled") or not cfg.get("dsn"):
        await database.close()
        return False
    try:
        await database.connect(cfg["dsn"])
        return True
    except Exception as exc:
        database.last_error = f"{type(exc).__name__}: {exc}"
        logger.error("[db] ket noi that bai: %s", exc)
        return False


async def apply_cookies_from_db(reconnect: bool = True) -> dict[str, Any]:
    """Doc cookie moi nhat trong DB, nap vao provider Gemini neu khac cookie hien tai."""
    cfg = db_config()
    account = cfg.get("account") or "default"

    if not database.connected:
        return {"ok": False, "changed": False, "error": "Chưa kết nối PostgreSQL"}

    try:
        row = await database.fetch(account)
    except Exception as exc:
        logger.warning("[db] doc cookie that bai: %s", exc)
        return {"ok": False, "changed": False, "error": str(exc)}

    if not row or not row.get("secure_1psid"):
        return {"ok": True, "changed": False, "error": None, "row": None}

    current = store.provider_config("gemini")
    same = current.get("secure_1psid") == row["secure_1psid"] and current.get(
        "secure_1psidts"
    ) == (row.get("secure_1psidts") or "")

    if same:
        _stamp("không đổi", row.get("source"))
        return {"ok": True, "changed": False, "error": None, "row": row}

    store.update_provider(
        "gemini",
        {
            "secure_1psid": row["secure_1psid"],
            "secure_1psidts": row.get("secure_1psidts") or "",
        },
    )
    provider = registry.get("gemini")
    reconnected = False
    error = None
    if provider is not None:
        provider.apply_config_values(store.provider_config("gemini"))
        if reconnect and cfg.get("auto_reconnect", True):
            try:
                await provider.restart()
                provider.set_error(None)
                reconnected = True
            except Exception as exc:
                error = f"{type(exc).__name__}: {exc}"
                provider.set_error(error)
                logger.warning("[db] nap cookie xong nhung ket noi lai loi: %s", exc)

    _stamp("đã cập nhật cookie mới", row.get("source"))
    logger.info("[db] da nap cookie moi tu DB (account=%s, nguon=%s)", account, row.get("source"))
    return {"ok": True, "changed": True, "reconnected": reconnected, "error": error, "row": row}


async def save_cookies(
    secure_1psid: str,
    secure_1psidts: str = "",
    account: str | None = None,
    source: str = "extension",
    browser: str | None = None,
    reconnect: bool = True,
) -> dict[str, Any]:
    """Nhan cookie tu extension: ghi vao DB (neu bat) roi nap vao provider."""
    cfg = db_config()
    account = account or cfg.get("account") or "default"
    stored = None
    db_error = None

    if database.connected:
        try:
            stored = await database.upsert(account, secure_1psid, secure_1psidts, source, browser)
        except Exception as exc:
            db_error = f"{type(exc).__name__}: {exc}"
            logger.warning("[db] ghi cookie that bai: %s", exc)

    changed = (
        store.provider_config("gemini").get("secure_1psid") != secure_1psid
        or store.provider_config("gemini").get("secure_1psidts") != (secure_1psidts or "")
    )
    store.update_provider(
        "gemini", {"secure_1psid": secure_1psid, "secure_1psidts": secure_1psidts or ""}
    )

    provider = registry.get("gemini")
    reconnected = False
    error = None
    if provider is not None:
        provider.apply_config_values(store.provider_config("gemini"))
        if reconnect and changed and cfg.get("auto_reconnect", True):
            try:
                await provider.restart()
                provider.set_error(None)
                reconnected = True
            except Exception as exc:
                error = f"{type(exc).__name__}: {exc}"
                provider.set_error(error)

    _stamp("nhận cookie từ extension", source)
    return {
        "ok": True,
        "account": account,
        "changed": changed,
        "reconnected": reconnected,
        "saved_to_db": stored is not None,
        "db_error": db_error,
        "error": error,
        "updated_at": (stored or {}).get("updated_at"),
    }


def _stamp(result: str, source: str | None) -> None:
    import time

    last_sync.update({"at": int(time.time()), "result": result, "source": source})


# ---------------- vong lap nen ----------------


async def _loop() -> None:
    while True:
        cfg = db_config()
        delay = max(60, int(cfg.get("poll_seconds") or 300))
        await asyncio.sleep(delay)
        if not cfg.get("enabled"):
            continue
        if not database.connected:
            await connect_database()
        if database.connected:
            try:
                await apply_cookies_from_db()
            except Exception as exc:
                logger.warning("[db] vong lap dong bo loi: %s", exc)


def start_loop() -> None:
    global _task
    if _task is None or _task.done():
        _task = asyncio.create_task(_loop())


async def stop_loop() -> None:
    global _task
    if _task is not None:
        _task.cancel()
        try:
            await _task
        except (asyncio.CancelledError, Exception):
            pass
        _task = None
