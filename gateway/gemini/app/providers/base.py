"""Giao dien chung cho mot nha cung cap mo hinh."""

from __future__ import annotations

import fnmatch
import logging
from abc import ABC, abstractmethod
from collections.abc import AsyncIterator, Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, ClassVar

from fastapi import HTTPException

from ..schemas import ChatMessage

logger = logging.getLogger("gemini-gateway")


@dataclass(slots=True)
class GenerationRequest:
    """Mot yeu cau sinh noi dung da duoc chuan hoa, doc lap voi provider."""

    messages: list[ChatMessage]
    model: str | None = None
    # Do `prepare()` dien vao:
    prompt: str = ""
    files: list[Path] = field(default_factory=list)
    # Tham so mo rong rieng cua tung provider - provider khong ho tro thi BO QUA IM LANG
    gem: str | None = None
    temporary: bool = False
    # Ten session chat dat ten (da validate o main.py). Chi GeminiProvider ho tro.
    session: str | None = None
    temperature: float | None = None
    top_p: float | None = None
    max_tokens: int | None = None


@dataclass(slots=True)
class GenerationResult:
    text: str
    usage: dict[str, int] | None = None
    raw: Any = None


@dataclass(slots=True)
class ProviderField:
    """Mo ta mot o nhap de WebUI dung sinh form dong."""

    key: str
    label: str
    type: str = "text"  # text | password | textarea | checkbox | select
    placeholder: str = ""
    help: str = ""
    secret: bool = False
    options: list[str] | None = None


def mask_secret(value: str) -> str:
    if not value:
        return ""
    if len(value) <= 12:
        return "•" * len(value)
    return f"{value[:6]}…{value[-4:]} ({len(value)} ký tự)"


class BaseProvider(ABC):
    """Lop co so cho mot nha cung cap.

    Quy uoc quan trong:
    - `list_models()` KHONG BAO GIO raise; loi thi tra list rong.
    - `stream()` KHONG bat exception - de tang HTTP dung khung SSE loi thong nhat.
    - Tham so mo rong khong ho tro thi bo qua im lang, khong tra 400.
    """

    name: ClassVar[str] = ""
    label: ClassVar[str] = ""
    claim_patterns: ClassVar[tuple[str, ...]] = ()
    static_models: ClassVar[tuple[str, ...]] = ()

    def __init__(self, config: Mapping[str, Any] | None = None) -> None:
        self._config: dict[str, Any] = dict(config or {})
        self._last_error: str | None = None

    # ---------------- vong doi ----------------

    @abstractmethod
    async def start(self) -> None: ...

    @abstractmethod
    async def close(self) -> None: ...

    async def restart(self) -> None:
        try:
            await self.close()
        except Exception as exc:  # dong that bai khong duoc chan viec mo lai
            logger.warning("[%s] loi khi dong: %s", self.name, exc)
        await self.start()

    async def apply_config(self, values: Mapping[str, Any], reconnect: bool = True) -> None:
        self._config.update(values)
        if reconnect:
            await self.restart()

    def apply_config_values(self, values: Mapping[str, Any]) -> None:
        """Nap lai toan bo cau hinh tu store (khong ket noi lai)."""
        self._config = dict(values)

    def set_error(self, message: str | None) -> None:
        self._last_error = message

    @property
    def config(self) -> dict[str, Any]:
        return self._config

    # ---------------- trang thai ----------------

    @property
    @abstractmethod
    def ready(self) -> bool: ...

    @property
    def last_error(self) -> str | None:
        return self._last_error

    @property
    def enabled(self) -> bool:
        return bool(self._config.get("enabled", False))

    @property
    def configured(self) -> bool:
        """Da co du thong tin de ket noi chua (cookie / api key ...)."""
        return True

    def status(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "label": self.label,
            "enabled": self.enabled,
            "ready": self.ready,
            "configured": self.configured,
            "last_error": self._last_error,
            "models": self.list_models(),
            "default_model": self.default_model(),
            "fields": self.masked_config(),
        }

    def masked_config(self) -> dict[str, Any]:
        """Gia tri cau hinh de hien len WebUI - truong secret luon duoc che."""
        secrets_keys = {f.key for f in self.config_fields() if f.secret}
        out: dict[str, Any] = {}
        for f in self.config_fields():
            value = self._config.get(f.key, "")
            out[f.key] = mask_secret(str(value)) if f.key in secrets_keys and value else value
        out["enabled"] = self.enabled
        return out

    # ---------------- model ----------------

    @abstractmethod
    def list_models(self) -> list[str]: ...

    def default_model(self) -> str:
        return str(self._config.get("default_model", "") or "")

    def owns_model(self, name: str) -> bool:
        if not name:
            return False
        target = name.strip()
        if target in self.list_models() or target in self.static_models:
            return True
        return any(fnmatch.fnmatch(target.lower(), p.lower()) for p in self.claim_patterns)

    # ---------------- sinh noi dung ----------------

    def prepare(self, req: GenerationRequest) -> None:
        """Dien `prompt` va `files` vao request. Mac dinh: ep phang lich su."""
        from .prompt import flatten_messages

        req.prompt, req.files = flatten_messages(req.messages)

    @abstractmethod
    async def generate(self, req: GenerationRequest) -> GenerationResult: ...

    @abstractmethod
    def stream(self, req: GenerationRequest) -> AsyncIterator[str]: ...

    async def render_attachments(self, raw: Any) -> str:
        return ""

    async def generate_images(
        self,
        prompt: str,
        n: int,
        model: str | None,
        size: str | None,
        # GEN-IMAGE PATCH (2026-12-09): anh tham chieu (duong dan co duoi that)
        # cho POST /v1/images/edits; None = chi sinh tu chu nhu cu.
        files: list[Path] | None = None,
    ) -> list[tuple[bytes, str]]:
        """Sinh anh tu prompt. Tra ve danh sach (bytes anh, mime).

        KHONG abstract: provider chua ho tro tao anh thi chi bao 400 chu khong
        lam sap gateway - dung quy uoc "khong ho tro thi khong lam vo" o tren.
        """
        raise HTTPException(status_code=400, detail="Nhà cung cấp này không hỗ trợ tạo ảnh")

    # ---------------- loi ----------------

    @abstractmethod
    def to_http_error(self, exc: Exception) -> HTTPException: ...

    # ---------------- form cau hinh ----------------

    @classmethod
    @abstractmethod
    def config_fields(cls) -> list[ProviderField]: ...
