"""Cau hinh runtime + thong ke, luu xuong data/config.json de WebUI sua duoc."""

import contextlib  # GEN-IMAGE PATCH (2026-12-10): chmod 0600 config.json (xem save)
import json
import logging
import os
import re
import secrets
import shutil
import threading
import time
from collections import deque
from collections.abc import Mapping
from typing import Any

from .config import BASE_DIR, settings

logger = logging.getLogger("gemini-gateway")

CONFIG_PATH = BASE_DIR / "data" / "config.json"
BACKUP_PATH = BASE_DIR / "data" / "config.json.v1.bak"
CONFIG_VERSION = 2

# Ten session chat: khong dau cach, khong "@" (vi "@" la dau phan tach model@session),
# khong tieng Viet co dau - de ghep vao ten model van la mot chuoi model hop le.
SESSION_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,47}$")

# Cac khoa cua provider gemini duoc ghi kep len top-level de rollback code van chay
MIRRORED_GEMINI_KEYS = ("secure_1psid", "secure_1psidts", "proxy")


def _seed() -> dict[str, Any]:
    """Gia tri khoi tao lay tu .env trong lan chay dau tien."""
    keys = [
        {"id": secrets.token_hex(4), "name": "default", "key": k, "created": int(time.time())}
        for k in sorted(settings.api_keys)
    ]
    return {
        "config_version": CONFIG_VERSION,
        # ---- da nha cung cap ----
        "providers": {
            "gemini": {
                "enabled": True,
                "secure_1psid": settings.secure_1psid,
                "secure_1psidts": settings.secure_1psidts,
                "proxy": settings.proxy or "",
                "default_model": settings.default_model or "",
            },
        },
        "provider_order": ["gemini"],
        # ---- dong bo cookie qua PostgreSQL ----
        "database": {
            "enabled": settings.database_enabled,
            "dsn": settings.database_url,
            "account": settings.database_account,
            "auto_reconnect": True,
            "poll_seconds": 300,
        },
        "extension_token": settings.extension_token or f"ext-{secrets.token_urlsafe(24)}",
        "default_provider": "gemini",
        "model_routes": {},
        # ---- giu nguyen tu v1 ----
        "secure_1psid": settings.secure_1psid,
        "secure_1psidts": settings.secure_1psidts,
        "proxy": settings.proxy or "",
        "api_keys": keys,
        "default_model": settings.default_model or "",
        "public_base_url": settings.public_base_url,
        "admin_email": settings.admin_email,
        "admin_password": settings.admin_password,
    }


def _deep_merge(base: dict[str, Any], incoming: Mapping[str, Any]) -> dict[str, Any]:
    """Gop `incoming` vao `base`, GIU LAI ca khoa la (khong vut du lieu nguoi dung)."""
    for key, value in incoming.items():
        if isinstance(value, dict) and isinstance(base.get(key), dict):
            _deep_merge(base[key], value)
        else:
            base[key] = value
    return base


class ConfigStore:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.data: dict[str, Any] = _seed()
        self.load()

    # ---------------- doc / ghi ----------------

    def load(self) -> None:
        if not CONFIG_PATH.exists():
            self.save()
            return
        try:
            saved = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            logger.warning("Khong doc duoc config.json (%s), dung gia tri tu .env", exc)
            return
        if not isinstance(saved, dict):
            logger.warning("config.json khong phai object, bo qua")
            return

        needs_migration = saved.get("config_version", 1) < CONFIG_VERSION
        if needs_migration and not BACKUP_PATH.exists():
            try:
                shutil.copy2(CONFIG_PATH, BACKUP_PATH)
                logger.info("Da sao luu config v1 sang %s", BACKUP_PATH.name)
            except OSError as exc:
                logger.warning("Khong sao luu duoc config: %s", exc)

        saved = self._migrate(saved)
        _deep_merge(self.data, saved)
        # GEN-IMAGE PATCH (2026-12-09): env ADMIN_EMAIL / ADMIN_PASSWORD (neu dat) la
        # NGUON SU THAT o moi lan khoi dong, khong chi lan dau: app gen-image-noti
        # dang nhap admin bang CUNG bien env, config.json giu gia tri cu la app 401.
        env_admin = {
            key: value
            for key, value in (
                ("admin_email", os.getenv("ADMIN_EMAIL", "").strip()),
                ("admin_password", os.getenv("ADMIN_PASSWORD", "").strip()),
            )
            if value and self.data.get(key) != value
        }
        if env_admin:
            self.data.update(env_admin)
        if needs_migration or env_admin:
            self.save()

    def _migrate(self, saved: dict[str, Any]) -> dict[str, Any]:
        """v1 -> v2: chuyen cookie top-level vao providers.gemini. Idempotent."""
        if saved.get("config_version", 1) >= CONFIG_VERSION and "providers" in saved:
            return saved

        providers = saved.setdefault("providers", {})
        gemini = providers.setdefault("gemini", {})
        gemini.setdefault("enabled", True)
        for key in MIRRORED_GEMINI_KEYS:
            if key in saved and not gemini.get(key):
                gemini[key] = saved[key]
        gemini.setdefault("default_model", saved.get("default_model", ""))


        saved.setdefault("provider_order", ["gemini"])
        saved.setdefault(
            "database",
            {
                "enabled": settings.database_enabled,
                "dsn": settings.database_url,
                "account": settings.database_account,
                "auto_reconnect": True,
                "poll_seconds": 300,
            },
        )
        saved.setdefault("extension_token", settings.extension_token or f"ext-{secrets.token_urlsafe(24)}")
        saved.setdefault("default_provider", "gemini")
        saved.setdefault("model_routes", {})
        saved["config_version"] = CONFIG_VERSION
        logger.info("Da nang cau hinh len v2 (giu nguyen cookie, API key, mat khau)")
        return saved

    def save(self) -> None:
        """Ghi atomic: viet file tam roi doi cho - crash giua chung khong mat du lieu."""
        with self._lock:
            self._mirror_gemini()
            CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
            tmp = CONFIG_PATH.with_suffix(".json.tmp")
            tmp.write_text(
                json.dumps(self.data, ensure_ascii=False, indent=2), encoding="utf-8"
            )
            # GEN-IMAGE PATCH (2026-12-10): file giu cookie cua MOI tai khoan Gemini
            # (khoa gemini_accounts) -> chi chu file doc/ghi duoc (0600).
            with contextlib.suppress(OSError):
                os.chmod(tmp, 0o600)
            os.replace(tmp, CONFIG_PATH)

    def _mirror_gemini(self) -> None:
        gemini = self.data.get("providers", {}).get("gemini", {})
        for key in MIRRORED_GEMINI_KEYS:
            if key in gemini:
                self.data[key] = gemini[key]

    def update(self, values: Mapping[str, Any]) -> None:
        with self._lock:
            _deep_merge(self.data, values)
        self.save()

    # ---------------- provider ----------------

    def provider_config(self, name: str) -> dict[str, Any]:
        return dict(self.data.get("providers", {}).get(name, {}))

    def update_provider(self, name: str, values: Mapping[str, Any]) -> dict[str, Any]:
        with self._lock:
            providers = self.data.setdefault("providers", {})
            current = providers.setdefault(name, {})
            current.update(values)
        self.save()
        return dict(current)

    def set_provider_enabled(self, name: str, enabled: bool) -> None:
        self.update_provider(name, {"enabled": bool(enabled)})

    @property
    def provider_order(self) -> list[str]:
        return list(self.data.get("provider_order", []))

    @property
    def default_provider(self) -> str:
        return str(self.data.get("default_provider", "gemini"))

    @property
    def model_routes(self) -> dict[str, str]:
        return dict(self.data.get("model_routes", {}))

    def set_model_route(self, model: str, provider: str | None) -> None:
        with self._lock:
            routes = self.data.setdefault("model_routes", {})
            if provider:
                routes[model] = provider
            else:
                routes.pop(model, None)
        self.save()

    # ----- truy cap tien loi (doc uu tien providers, du phong top-level) -----

    def _gemini(self, key: str) -> str:
        gemini = self.data.get("providers", {}).get("gemini", {})
        return gemini.get(key) or self.data.get(key, "") or ""

    @property
    def secure_1psid(self) -> str:
        return self._gemini("secure_1psid")

    @property
    def secure_1psidts(self) -> str:
        return self._gemini("secure_1psidts")

    @property
    def proxy(self) -> str | None:
        return self._gemini("proxy") or None

    @property
    def default_model(self) -> str:
        return self.data.get("default_model", "")

    @property
    def public_base_url(self) -> str:
        return (self.data.get("public_base_url") or "").rstrip("/")

    @property
    def database(self) -> dict[str, Any]:
        return self.data.setdefault("database", {})

    def update_database(self, values: Mapping[str, Any]) -> dict[str, Any]:
        with self._lock:
            cfg = self.data.setdefault("database", {})
            cfg.update(values)
        self.save()
        return dict(cfg)

    # ---------------- chat: temporary mac dinh + session dat ten ----------------

    @property
    def chat_config(self) -> dict[str, Any]:
        """Cau hinh chat chung. temporary_default=True -> moi request KHONG kem
        session deu chay che do 'chat tam thoi' cua Gemini (khong luu lich su)."""
        return self.data.setdefault("chat", {"temporary_default": False})

    def update_chat_config(self, values: Mapping[str, Any]) -> dict[str, Any]:
        with self._lock:
            cfg = self.data.setdefault("chat", {"temporary_default": False})
            cfg.update(values)
        self.save()
        return dict(cfg)

    @property
    def sessions(self) -> dict[str, dict[str, Any]]:
        """Kho session dat ten: name -> {model, metadata[cid,rid,rcid], created, updated}.

        metadata do gemini_webapi tra ve sau luot goi dau tien - co no la mo lai
        DUNG hoi thoai cu tren Gemini. Entry chua co metadata = session vua dat
        ten, luot goi dau se tao hoi thoai moi va dien metadata vao.
        """
        return self.data.setdefault("sessions", {})

    def get_session(self, name: str) -> dict[str, Any] | None:
        entry = self.sessions.get(name)
        return dict(entry) if isinstance(entry, dict) else None

    def upsert_session(
        self,
        name: str,
        model: str | None = None,
        metadata: list[Any] | None = None,
    ) -> dict[str, Any]:
        with self._lock:
            sessions = self.data.setdefault("sessions", {})
            entry = sessions.setdefault(name, {"created": int(time.time())})
            if model:
                entry["model"] = model
            if metadata is not None:
                entry["metadata"] = metadata
            entry["updated"] = int(time.time())
        self.save()
        return dict(entry)

    def delete_session(self, name: str) -> bool:
        with self._lock:
            sessions = self.data.setdefault("sessions", {})
            existed = sessions.pop(name, None) is not None
        if existed:
            self.save()
        return existed

    @property
    def extension_token(self) -> str:
        return self.data.get("extension_token", "")

    def rotate_extension_token(self) -> str:
        token = f"ext-{secrets.token_urlsafe(24)}"
        self.update({"extension_token": token})
        return token

    @property
    def admin_email(self) -> str:
        return self.data.get("admin_email", "")

    @property
    def admin_password(self) -> str:
        return self.data.get("admin_password", "")

    @property
    def api_keys(self) -> list[dict[str, Any]]:
        return self.data.get("api_keys", [])

    def key_values(self) -> set[str]:
        return {k["key"] for k in self.api_keys if k.get("key")}

    def add_key(self, name: str) -> dict[str, Any]:
        entry = {
            "id": secrets.token_hex(4),
            "name": name or "unnamed",
            "key": f"sk-noti-{secrets.token_urlsafe(24)}",
            "created": int(time.time()),
        }
        self.api_keys.append(entry)
        self.save()
        return entry

    def delete_key(self, key_id: str) -> bool:
        before = len(self.api_keys)
        self.data["api_keys"] = [k for k in self.api_keys if k.get("id") != key_id]
        self.save()
        return len(self.data["api_keys"]) < before


class Metrics:
    """Bo dem + nhat ky vong tron trong bo nho."""

    def __init__(self, capacity: int = 200) -> None:
        self.started_at = time.time()
        self.total = 0
        self.success = 0
        self.failed = 0
        self.logs: deque[dict[str, Any]] = deque(maxlen=capacity)

    def record(
        self,
        model: str,
        status: str,
        latency_ms: int,
        detail: str = "",
        provider: str = "",
    ) -> None:
        self.total += 1
        if status == "ok":
            self.success += 1
        else:
            self.failed += 1
        self.logs.appendleft(
            {
                "ts": int(time.time()),
                "model": model,
                "provider": provider,
                "status": status,
                "latency_ms": latency_ms,
                "detail": detail[:300],
            }
        )

    def snapshot(self) -> dict[str, Any]:
        return {
            "uptime_seconds": int(time.time() - self.started_at),
            "total": self.total,
            "success": self.success,
            "failed": self.failed,
            "logs": list(self.logs)[:50],
        }


store = ConfigStore()
metrics = Metrics()

# Token phien dang nhap admin (chi ton tai trong bo nho, mat khi restart).
# token -> mốc HẾT HẠN (epoch giây). Có TTL + trần số phiên: client tự động (TopSkill)
# login mỗi lời gọi, không giới hạn là token hợp lệ tích lũy vô hạn tới khi restart.
admin_sessions: dict[str, float] = {}
ADMIN_SESSION_TTL_S = 12 * 60 * 60
ADMIN_SESSION_MAX = 500
