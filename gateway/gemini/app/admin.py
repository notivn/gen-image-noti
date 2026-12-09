"""API quan tri cho WebUI."""

import logging
import secrets
import time
from dataclasses import asdict

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from . import sync
from .config import settings
from .db import database, mask_dsn
from .providers.base import GenerationRequest
from .providers.registry import PROVIDER_CLASSES, registry
from .store import (
    ADMIN_SESSION_MAX,
    ADMIN_SESSION_TTL_S,
    SESSION_NAME_RE,
    admin_sessions,
    metrics,
    store,
)

logger = logging.getLogger("gemini-gateway")
router = APIRouter(prefix="/admin/api", tags=["admin"])


# ----------------------------- auth -----------------------------


def _prune_admin_sessions(now: float) -> None:
    """Bo phien het han; van qua tran thi bo phien SAP het han nhat truoc."""
    for tok in [t for t, exp in admin_sessions.items() if exp <= now]:
        admin_sessions.pop(tok, None)
    while len(admin_sessions) >= ADMIN_SESSION_MAX:
        oldest = min(admin_sessions, key=admin_sessions.get)  # type: ignore[arg-type]
        admin_sessions.pop(oldest, None)


async def require_admin(request: Request) -> None:
    token = request.headers.get("x-admin-token", "").strip()
    exp = admin_sessions.get(token) if token else None
    if exp is None or exp <= time.time():
        if token:
            admin_sessions.pop(token, None)
        raise HTTPException(status_code=401, detail="Chưa đăng nhập quản trị")


class LoginBody(BaseModel):
    email: str = ""
    password: str


@router.post("/login")
async def login(body: LoginBody) -> dict[str, str]:
    # GEN-IMAGE PATCH (2026-12-09): compose map ADMIN_PASSWORD bang `${...:-}` nen
    # quen dat bien = mat khau RONG; khong chan thi body password "" dang nhap duoc.
    if not store.admin_password:
        raise HTTPException(status_code=503, detail="Gateway chưa đặt ADMIN_PASSWORD")
    email_ok = secrets.compare_digest(body.email.strip().lower(), store.admin_email.lower())
    pass_ok = secrets.compare_digest(body.password, store.admin_password)
    # So sanh ca hai truoc khi tra loi de khong lo thong tin nao sai
    if not (email_ok and pass_ok):
        raise HTTPException(status_code=401, detail="Email hoặc mật khẩu không đúng")
    now = time.time()
    _prune_admin_sessions(now)
    token = secrets.token_urlsafe(32)
    admin_sessions[token] = now + ADMIN_SESSION_TTL_S
    return {"token": token, "email": store.admin_email}


@router.post("/logout", dependencies=[Depends(require_admin)])
async def logout(request: Request) -> dict[str, bool]:
    admin_sessions.pop(request.headers.get("x-admin-token", "").strip(), None)
    return {"ok": True}


class AccountBody(BaseModel):
    current: str
    email: str = ""
    new: str = ""


@router.post("/account", dependencies=[Depends(require_admin)])
async def update_account(body: AccountBody) -> dict:
    """Doi email va/hoac mat khau quan tri. Phai xac nhan bang mat khau hien tai."""
    if not secrets.compare_digest(body.current, store.admin_password):
        # 403 chu khong phai 401: phien van hop le, chi la nhap sai mat khau xac nhan.
        # Tra 401 se khien WebUI hieu nham la het phien va da nguoi dung ra ngoai.
        raise HTTPException(status_code=403, detail="Mật khẩu hiện tại không đúng")

    changes: dict[str, str] = {}

    email = body.email.strip()
    if email and email != store.admin_email:
        if "@" not in email or len(email) < 5:
            raise HTTPException(status_code=400, detail="Email không hợp lệ")
        changes["admin_email"] = email

    if body.new:
        if len(body.new) < 6:
            raise HTTPException(status_code=400, detail="Mật khẩu mới tối thiểu 6 ký tự")
        changes["admin_password"] = body.new

    if not changes:
        raise HTTPException(status_code=400, detail="Không có thay đổi nào")

    store.update(changes)
    # Doi thong tin dang nhap -> huy moi phien khac, buoc dang nhap lai
    if "admin_password" in changes:
        admin_sessions.clear()
    return {"ok": True, "email": store.admin_email, "password_changed": "admin_password" in changes}


# ---------------------------- status ----------------------------


def _mask(value: str) -> str:
    if not value:
        return ""
    return f"{value[:6]}…{value[-4:]} ({len(value)} ký tự)"


@router.get("/status", dependencies=[Depends(require_admin)])
async def status() -> dict:
    gemini = registry.get("gemini")
    return {
        # --- khoa cu: giu nguyen de WebUI va script dang dung khong gay ---
        "ready": registry.ready,
        "admin_email": store.admin_email,
        "models": [m for m, _ in registry.all_models()],
        "last_error": gemini.last_error if gemini else None,
        "cookie_1psid": _mask(store.secure_1psid),
        "cookie_1psidts": _mask(store.secure_1psidts),
        "has_cookie": bool(store.secure_1psid),
        "key_count": len(store.api_keys),
        "public_base_url": store.public_base_url,
        "default_model": store.default_model,
        "proxy": store.data.get("proxy", ""),
        "port": settings.port,
        # --- khoa moi cho giao dien da nha cung cap ---
        "providers": registry.status_all(),
        "models_by_provider": registry.models_by_provider(),
        "conflicts": registry.conflicts(),
        **metrics.snapshot(),
    }


# ---------------------------- cookies ----------------------------


class CookieBody(BaseModel):
    secure_1psid: str
    secure_1psidts: str = ""
    proxy: str = ""


@router.post("/cookies", dependencies=[Depends(require_admin)])
async def set_cookies(body: CookieBody) -> dict:
    """Alias cu cho provider gemini - giu de script/WebUI cu khong gay."""
    store.update_provider(
        "gemini",
        {
            "secure_1psid": body.secure_1psid.strip(),
            "secure_1psidts": body.secure_1psidts.strip(),
            "proxy": body.proxy.strip(),
        },
    )
    return await _reconnect_provider("gemini")


@router.post("/reconnect", dependencies=[Depends(require_admin)])
async def reconnect() -> dict:
    return await _reconnect_provider("gemini")


async def _reconnect_provider(name: str) -> dict:
    provider = registry.require(name)
    provider.apply_config_values(store.provider_config(name))
    try:
        await provider.restart()
    except Exception as exc:
        provider.set_error(f"{type(exc).__name__}: {exc}")
        logger.warning("[%s] ket noi lai that bai: %s", name, exc)
        return {"ok": False, "error": provider.last_error, "models": []}
    provider.set_error(None)
    return {"ok": True, "models": provider.list_models(), "error": None}


# ---------------------------- nha cung cap ----------------------------


@router.get("/providers", dependencies=[Depends(require_admin)])
async def list_providers() -> dict:
    return {
        "providers": [
            {**p.status(), "schema": [asdict(f) for f in type(p).config_fields()]}
            for p in registry.all()
        ],
        "order": store.provider_order,
        "default_provider": store.default_provider,
        "conflicts": registry.conflicts(),
    }


class ProviderConfigBody(BaseModel):
    values: dict = {}
    reconnect: bool = True


@router.post("/providers/{name}/config", dependencies=[Depends(require_admin)])
async def set_provider_config(name: str, body: ProviderConfigBody) -> dict:
    if name not in PROVIDER_CLASSES:
        raise HTTPException(status_code=404, detail=f"Không có nhà cung cấp '{name}'")
    # O bi mat de trong = giu nguyen gia tri cu, khong ghi de bang chuoi rong
    secret_keys = {f.key for f in PROVIDER_CLASSES[name].config_fields() if f.secret}
    values = {
        k: v for k, v in body.values.items() if not (k in secret_keys and v in ("", None))
    }
    store.update_provider(name, values)
    if body.reconnect and store.provider_config(name).get("enabled"):
        return await _reconnect_provider(name)
    provider = registry.require(name)
    provider.apply_config_values(store.provider_config(name))
    return {"ok": True, "models": provider.list_models(), "error": None}


class ProviderEnabledBody(BaseModel):
    enabled: bool


@router.post("/providers/{name}/enabled", dependencies=[Depends(require_admin)])
async def set_provider_enabled(name: str, body: ProviderEnabledBody) -> dict:
    provider = registry.require(name)
    store.set_provider_enabled(name, body.enabled)
    provider.apply_config_values(store.provider_config(name))
    if body.enabled:
        return await _reconnect_provider(name)
    try:
        await provider.close()
    except Exception as exc:
        logger.warning("[%s] loi khi dong: %s", name, exc)
    return {"ok": True, "enabled": False, "models": []}


@router.post("/providers/{name}/reconnect", dependencies=[Depends(require_admin)])
async def reconnect_provider(name: str) -> dict:
    return await _reconnect_provider(name)



# ---------------------------- settings ----------------------------


class SettingsBody(BaseModel):
    default_model: str = ""
    public_base_url: str = ""


@router.post("/settings", dependencies=[Depends(require_admin)])
async def update_settings(body: SettingsBody) -> dict[str, bool]:
    store.update(
        {
            "default_model": body.default_model.strip(),
            "public_base_url": body.public_base_url.strip().rstrip("/"),
        }
    )
    return {"ok": True}


# ---------------------------- api keys ----------------------------


class KeyBody(BaseModel):
    name: str = "unnamed"


@router.get("/keys", dependencies=[Depends(require_admin)])
async def list_keys() -> list[dict]:
    return store.api_keys


@router.post("/keys", dependencies=[Depends(require_admin)])
async def create_key(body: KeyBody) -> dict:
    return store.add_key(body.name.strip())


@router.delete("/keys/{key_id}", dependencies=[Depends(require_admin)])
async def delete_key(key_id: str) -> dict[str, bool]:
    if not store.delete_key(key_id):
        raise HTTPException(status_code=404, detail="Không tìm thấy key")
    return {"ok": True}


# ---------------------------- PostgreSQL + extension ----------------------------


def _database_view() -> dict:
    cfg = store.database
    return {
        "enabled": bool(cfg.get("enabled")),
        "dsn": mask_dsn(cfg.get("dsn", "")),
        "dsn_set": bool(cfg.get("dsn")),
        "account": cfg.get("account") or "default",
        "auto_reconnect": bool(cfg.get("auto_reconnect", True)),
        "poll_seconds": int(cfg.get("poll_seconds") or 300),
        "connected": database.connected,
        "last_error": database.last_error,
        "last_sync": sync.last_sync,
    }


@router.get("/database", dependencies=[Depends(require_admin)])
async def get_database() -> dict:
    view = _database_view()
    row = None
    if database.connected:
        try:
            row = await database.fetch(view["account"])
        except Exception as exc:
            view["last_error"] = f"{type(exc).__name__}: {exc}"
    if row:
        row = {
            **row,
            "secure_1psid": _mask(row.get("secure_1psid", "")),
            "secure_1psidts": _mask(row.get("secure_1psidts", "")),
        }
    view["row"] = row
    return view


class DatabaseBody(BaseModel):
    enabled: bool = False
    dsn: str = ""
    account: str = "default"
    auto_reconnect: bool = True
    poll_seconds: int = 300


@router.post("/database", dependencies=[Depends(require_admin)])
async def set_database(body: DatabaseBody) -> dict:
    values = {
        "enabled": body.enabled,
        "account": body.account.strip() or "default",
        "auto_reconnect": body.auto_reconnect,
        "poll_seconds": max(60, int(body.poll_seconds or 300)),
    }
    # O DSN de trong = giu nguyen gia tri cu (vi WebUI hien ban da che mat khau)
    if body.dsn.strip():
        values["dsn"] = body.dsn.strip()
    store.update_database(values)

    if body.enabled:
        connected = await sync.connect_database()
        if not connected:
            return {"ok": False, "error": database.last_error, **_database_view()}
        await sync.apply_cookies_from_db()
    else:
        await database.close()
    return {"ok": True, "error": None, **_database_view()}


class DsnBody(BaseModel):
    dsn: str = ""


@router.post("/database/test", dependencies=[Depends(require_admin)])
async def test_database(body: DsnBody) -> dict:
    dsn = body.dsn.strip() or store.database.get("dsn", "")
    if not dsn:
        raise HTTPException(status_code=400, detail="Chưa nhập chuỗi kết nối")
    try:
        info = await database.probe(dsn)
    except Exception as exc:
        return {"ok": False, "error": f"{type(exc).__name__}: {exc}"}
    return {"ok": True, "error": None, **info}


@router.post("/database/pull", dependencies=[Depends(require_admin)])
async def pull_cookies() -> dict:
    if not database.connected and not await sync.connect_database():
        raise HTTPException(
            status_code=400, detail=database.last_error or "Chưa kết nối PostgreSQL"
        )
    result = await sync.apply_cookies_from_db()
    provider = registry.get("gemini")
    result["models"] = provider.list_models() if provider else []
    return result


@router.get("/extension", dependencies=[Depends(require_admin)])
async def get_extension() -> dict:
    token = store.extension_token
    return {
        "token": token,
        "token_masked": _mask(token),
        "endpoint": f"{store.public_base_url}/api/extension/cookies",
        "account": store.database.get("account") or "default",
    }


@router.post("/extension/rotate", dependencies=[Depends(require_admin)])
async def rotate_extension_token() -> dict:
    token = store.rotate_extension_token()
    return {"ok": True, "token": token}


# ------------------- chat: temporary mac dinh + session dat ten -------------------


class ChatConfigBody(BaseModel):
    temporary_default: bool = False


@router.get("/chat-config", dependencies=[Depends(require_admin)])
async def get_chat_config() -> dict:
    return {"temporary_default": bool(store.chat_config.get("temporary_default"))}


@router.post("/chat-config", dependencies=[Depends(require_admin)])
async def set_chat_config(body: ChatConfigBody) -> dict:
    cfg = store.update_chat_config({"temporary_default": bool(body.temporary_default)})
    return {"ok": True, "temporary_default": bool(cfg.get("temporary_default"))}


def _session_view(name: str, entry: dict) -> dict:
    return {
        "name": name,
        "model": str(entry.get("model") or ""),
        # Da co metadata = da co hoi thoai that tren Gemini de noi tiep
        "has_metadata": bool(entry.get("metadata")),
        "created": int(entry.get("created") or 0),
        "updated": int(entry.get("updated") or 0),
    }


@router.get("/sessions", dependencies=[Depends(require_admin)])
async def list_chat_sessions() -> dict:
    sessions = store.sessions
    return {"sessions": [_session_view(n, sessions.get(n) or {}) for n in sorted(sessions)]}


class SessionBody(BaseModel):
    name: str
    model: str = ""


@router.post("/sessions", dependencies=[Depends(require_admin)])
async def create_chat_session(body: SessionBody) -> dict:
    name = body.name.strip()
    if not SESSION_NAME_RE.match(name):
        raise HTTPException(
            status_code=400,
            detail="Tên session không hợp lệ (chữ/số/._- tối đa 48 ký tự, không dấu cách)",
        )
    if store.get_session(name) is not None:
        raise HTTPException(status_code=400, detail="Session đã tồn tại")
    entry = store.upsert_session(name, model=body.model.strip() or None)
    return {"ok": True, **_session_view(name, entry)}


@router.delete("/sessions/{name}", dependencies=[Depends(require_admin)])
async def delete_chat_session(name: str) -> dict:
    # Chi xoa CON TRO phia gateway - hoi thoai tren gemini.google.com van con,
    # muon don thi xoa trong giao dien Gemini.
    if not store.delete_session(name):
        raise HTTPException(status_code=404, detail="Không tìm thấy session")
    return {"ok": True}


# ---------------------------- playground ----------------------------


class PlaygroundBody(BaseModel):
    prompt: str
    model: str = ""


@router.post("/playground", dependencies=[Depends(require_admin)])
async def playground(body: PlaygroundBody) -> dict:
    from .schemas import ChatMessage

    provider, model_name = registry.route(body.model or None)

    req = GenerationRequest(
        messages=[ChatMessage(role="user", content=body.prompt)], model=model_name
    )
    provider.prepare(req)

    started = time.perf_counter()
    label = body.model or "default"
    try:
        result = await provider.generate(req)
    except Exception as exc:
        latency = int((time.perf_counter() - started) * 1000)
        metrics.record(label, "error", latency, str(exc), provider.name)
        raise provider.to_http_error(exc) from exc
    latency = int((time.perf_counter() - started) * 1000)
    metrics.record(label, "ok", latency, "", provider.name)
    return {
        "text": result.text,
        "latency_ms": latency,
        "provider": provider.name,
        "model": model_name or provider.default_model(),
    }
