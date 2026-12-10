"""API danh cho extension trinh duyet Noti-Gemini-API.

Xac thuc bang mot token rieng (`X-Extension-Token`), khong dung API key cua gateway
va cung khong dung phien dang nhap admin - de co the thu hoi rieng khi can.
"""

from __future__ import annotations

import logging
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from . import sync
from .db import database
from .providers.registry import registry
from .store import store

logger = logging.getLogger("gemini-gateway")
router = APIRouter(prefix="/api/extension", tags=["extension"])


async def require_extension_token(request: Request) -> None:
    expected = store.extension_token
    if not expected:
        raise HTTPException(status_code=503, detail="Gateway chưa cấu hình token cho extension")
    token = request.headers.get("x-extension-token", "").strip()
    if not token:
        header = request.headers.get("authorization", "")
        if header.lower().startswith("bearer "):
            token = header[7:].strip()
    if not secrets.compare_digest(token, expected):
        raise HTTPException(status_code=401, detail="Token extension không đúng")


class CookiePayload(BaseModel):
    # Tran do dai: cookie that ~150-300 ky tu; chan payload rac lam phinh config/DB.
    secure_1psid: str = Field(min_length=10, max_length=4096)
    secure_1psidts: str = Field(default="", max_length=4096)
    account: str | None = Field(default=None, max_length=100)
    browser: str | None = Field(default=None, max_length=100)


@router.get("/ping", dependencies=[Depends(require_extension_token)])
async def ping() -> dict:
    """Extension goi de kiem tra URL + token truoc khi luu cau hinh."""
    cfg = store.database
    return {
        "ok": True,
        "gateway": "noti-gemini-api",
        "account": cfg.get("account") or "default",
        "database_enabled": bool(cfg.get("enabled")),
        "database_connected": database.connected,
    }


@router.get("/status", dependencies=[Depends(require_extension_token)])
async def status() -> dict:
    provider = registry.get("gemini")
    cfg = store.provider_config("gemini")
    return {
        "ok": True,
        "has_cookie": bool(cfg.get("secure_1psid")),
        "gemini_ready": bool(provider and provider.ready),
        "models": provider.list_models() if provider else [],
        "last_error": provider.last_error if provider else None,
        "last_sync": sync.last_sync,
        "database_connected": database.connected,
    }


@router.post("/cookies", dependencies=[Depends(require_extension_token)])
async def push_cookies(body: CookiePayload) -> dict:
    """Nhan cookie tu extension, ghi vao PostgreSQL va nap vao provider."""
    psid = body.secure_1psid.strip()
    if not psid.startswith("g."):
        # Khong chan cung, chi canh bao - Google co the doi dinh dang.
        # KHONG ghi gia tri cookie (ke ca mot phan) vao log.
        logger.warning("[ext] __Secure-1PSID co dinh dang la (do dai %d)", len(psid))
    result = await sync.save_cookies(
        secure_1psid=psid,
        secure_1psidts=(body.secure_1psidts or "").strip(),
        account=(body.account or "").strip() or None,
        source="extension",
        browser=(body.browser or "").strip() or None,
    )
    provider = registry.get("gemini")
    result["gemini_ready"] = bool(provider and provider.ready)
    result["models"] = provider.list_models() if provider else []
    # GEN-IMAGE PATCH (2026-12-10): psid trung mot tai khoan trong
    # /admin/api/gemini-accounts -> cap nhat cookie + ket noi lai tai khoan do (ngoai
    # luong cu o tren). Tra id tai khoan (null = khong trung), khong tra cookie.
    from .accounts import manager as gemini_accounts

    try:
        result["gemini_account"] = await gemini_accounts.apply_extension_cookies(
            psid, (body.secure_1psidts or "").strip()
        )
    except Exception as exc:
        logger.warning("[ext] cap nhat tai khoan Gemini loi: %s", type(exc).__name__)
        result["gemini_account"] = None
    return result
