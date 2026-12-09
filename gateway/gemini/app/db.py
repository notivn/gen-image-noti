"""Luu cookie Gemini trong PostgreSQL.

Extension trinh duyet day cookie len gateway, gateway ghi vao bang nay.
Khi khoi dong (va dinh ky) gateway doc nguoc ve de dung, thay vi nhap tay.

Neu khong bat PostgreSQL, moi thu van chay nhu cu voi cookie trong config.json.
"""

from __future__ import annotations

import logging
import re
from datetime import datetime
from typing import Any

import asyncpg

logger = logging.getLogger("gemini-gateway")

SCHEMA = """
CREATE TABLE IF NOT EXISTS gemini_cookies (
    account        TEXT PRIMARY KEY,
    secure_1psid   TEXT NOT NULL,
    secure_1psidts TEXT NOT NULL DEFAULT '',
    source         TEXT NOT NULL DEFAULT 'extension',
    browser        TEXT,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
"""

# Che mat khau khi hien DSN len WebUI: postgresql://user:MATKHAU@host/db
DSN_PASSWORD_RE = re.compile(r"(?P<head>://[^:/@]+:)(?P<pw>[^@]+)(?P<tail>@)")


def mask_dsn(dsn: str) -> str:
    if not dsn:
        return ""
    return DSN_PASSWORD_RE.sub(lambda m: f"{m.group('head')}••••••{m.group('tail')}", dsn)


class CookieDatabase:
    """Bao boc mot pool asyncpg, tu tao bang khi ket noi lan dau."""

    def __init__(self) -> None:
        self._pool: asyncpg.Pool | None = None
        self._dsn: str = ""
        self.last_error: str | None = None

    # ---------------- vong doi ----------------

    @property
    def connected(self) -> bool:
        return self._pool is not None

    @property
    def dsn(self) -> str:
        return self._dsn

    async def connect(self, dsn: str) -> None:
        """Mo pool moi. Loi se duoc nem ra de tang goi biet ma bao nguoi dung."""
        await self.close()
        if not dsn:
            raise ValueError("Chưa cấu hình chuỗi kết nối PostgreSQL")
        pool = await asyncpg.create_pool(
            dsn, min_size=1, max_size=4, command_timeout=15, timeout=15
        )
        async with pool.acquire() as conn:
            await conn.execute(SCHEMA)
        self._pool = pool
        self._dsn = dsn
        self.last_error = None
        logger.info("[db] da ket noi PostgreSQL va dam bao bang gemini_cookies")

    async def close(self) -> None:
        if self._pool is not None:
            try:
                await self._pool.close()
            except Exception as exc:
                logger.warning("[db] loi khi dong pool: %s", exc)
            self._pool = None

    @staticmethod
    async def probe(dsn: str) -> dict[str, Any]:
        """Thu ket noi mot lan roi dong ngay - dung cho nut 'Kiem tra ket noi'."""
        conn = await asyncpg.connect(dsn, timeout=10)
        try:
            version = await conn.fetchval("SHOW server_version")
            db = await conn.fetchval("SELECT current_database()")
            can_write = True
            try:
                await conn.execute(SCHEMA)
            except Exception as exc:
                can_write = False
                logger.warning("[db] khong tao duoc bang: %s", exc)
                raise RuntimeError(f"Kết nối được nhưng không tạo được bảng: {exc}") from exc
            return {"version": version, "database": db, "can_write": can_write}
        finally:
            await conn.close()

    # ---------------- doc / ghi ----------------

    async def upsert(
        self,
        account: str,
        secure_1psid: str,
        secure_1psidts: str = "",
        source: str = "extension",
        browser: str | None = None,
    ) -> dict[str, Any]:
        if self._pool is None:
            raise RuntimeError("Chưa kết nối PostgreSQL")
        row = await self._pool.fetchrow(
            """
            INSERT INTO gemini_cookies (account, secure_1psid, secure_1psidts, source, browser, updated_at)
            VALUES ($1, $2, $3, $4, $5, now())
            ON CONFLICT (account) DO UPDATE SET
                secure_1psid   = EXCLUDED.secure_1psid,
                secure_1psidts = EXCLUDED.secure_1psidts,
                source         = EXCLUDED.source,
                browser        = EXCLUDED.browser,
                updated_at     = now()
            RETURNING account, secure_1psid, secure_1psidts, source, browser, updated_at
            """,
            account,
            secure_1psid,
            secure_1psidts or "",
            source,
            browser,
        )
        return _row_to_dict(row)

    async def fetch(self, account: str) -> dict[str, Any] | None:
        if self._pool is None:
            return None
        row = await self._pool.fetchrow(
            "SELECT account, secure_1psid, secure_1psidts, source, browser, updated_at"
            " FROM gemini_cookies WHERE account = $1",
            account,
        )
        return _row_to_dict(row) if row else None

    async def list_accounts(self) -> list[dict[str, Any]]:
        if self._pool is None:
            return []
        rows = await self._pool.fetch(
            "SELECT account, secure_1psid, secure_1psidts, source, browser, updated_at"
            " FROM gemini_cookies ORDER BY updated_at DESC"
        )
        return [_row_to_dict(r) for r in rows]

    async def delete(self, account: str) -> bool:
        if self._pool is None:
            return False
        result = await self._pool.execute(
            "DELETE FROM gemini_cookies WHERE account = $1", account
        )
        return result.endswith("1")


def _row_to_dict(row: Any) -> dict[str, Any]:
    d = dict(row)
    ts = d.get("updated_at")
    if isinstance(ts, datetime):
        d["updated_at"] = ts.isoformat()
    return d


database = CookieDatabase()
