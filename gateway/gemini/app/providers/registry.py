"""So dang ky provider + dinh tuyen model -> provider."""

from __future__ import annotations

import logging
from typing import Any

from fastapi import HTTPException

from ..store import store
from .base import BaseProvider
from .gemini import GeminiProvider

logger = logging.getLogger("gemini-gateway")

PROVIDER_CLASSES: dict[str, type[BaseProvider]] = {
    GeminiProvider.name: GeminiProvider,
}

SEPARATORS = ("/", ":")


class ProviderRegistry:
    def __init__(self) -> None:
        self._providers: dict[str, BaseProvider] = {}

    # ---------------- dang ky ----------------

    def build(self) -> None:
        """Tao instance cho moi provider tu cau hinh dang luu."""
        for name, cls in PROVIDER_CLASSES.items():
            self._providers[name] = cls(store.provider_config(name))

    def get(self, name: str) -> BaseProvider | None:
        return self._providers.get(name)

    def require(self, name: str) -> BaseProvider:
        provider = self._providers.get(name)
        if provider is None:
            raise HTTPException(status_code=404, detail=f"Không có nhà cung cấp '{name}'")
        return provider

    def all(self) -> list[BaseProvider]:
        return [self._providers[n] for n in self.order() if n in self._providers]

    def enabled(self) -> list[BaseProvider]:
        return [p for p in self.all() if p.enabled]

    def order(self) -> list[str]:
        configured = [n for n in store.provider_order if n in PROVIDER_CLASSES]
        rest = [n for n in PROVIDER_CLASSES if n not in configured]
        return configured + rest

    # ---------------- vong doi ----------------

    async def start_all(self) -> None:
        for provider in self.all():
            if not provider.enabled:
                logger.info("[%s] dang tat, bo qua", provider.name)
                continue
            try:
                await provider.start()
            except Exception as exc:  # mot provider hong khong duoc chan provider khac
                provider.set_error(f"{type(exc).__name__}: {exc}")
                logger.error("[%s] khoi tao that bai: %s", provider.name, exc)

    async def close_all(self) -> None:
        for provider in self.all():
            try:
                await provider.close()
            except Exception as exc:
                logger.warning("[%s] loi khi dong: %s", provider.name, exc)

    # ---------------- model ----------------

    def models_by_provider(self) -> dict[str, list[str]]:
        return {p.name: p.list_models() for p in self.enabled()}

    def all_models(self) -> list[tuple[str, str]]:
        """Tra ve [(model_id, provider_name)] theo thu tu provider_order.

        Model trung ten giua cac provider se duoc them ban 'provider/model'.
        """
        seen: dict[str, str] = {}
        out: list[tuple[str, str]] = []
        for provider in self.enabled():
            for model in provider.list_models():
                if model in seen:
                    out.append((f"{provider.name}/{model}", provider.name))
                else:
                    seen[model] = provider.name
                    out.append((model, provider.name))
        return out

    def conflicts(self) -> dict[str, list[str]]:
        owners: dict[str, list[str]] = {}
        for provider in self.enabled():
            for model in provider.list_models():
                owners.setdefault(model, []).append(provider.name)
        return {m: names for m, names in owners.items() if len(names) > 1}

    # ---------------- dinh tuyen ----------------

    def route(self, model: str | None) -> tuple[BaseProvider, str | None]:
        """Chon nha cung cap cho ten model. Tra (provider, ten_model_da_boc_tien_to)."""
        raw = (model or "").strip()

        # Tien to tuong minh: "gemini/gemini-pro" hoac "gemini:gemini-flash"
        for sep in SEPARATORS:
            if sep in raw:
                head, _, tail = raw.partition(sep)
                provider = self._providers.get(head.strip().lower())
                if provider is not None and provider.enabled:
                    return self._ensure_ready(provider), tail.strip() or None

        # Bang anh xa do admin dat
        mapped = store.model_routes.get(raw)
        if mapped:
            provider = self._providers.get(mapped)
            if provider is not None and provider.enabled:
                return self._ensure_ready(provider), raw

        # Provider tu nhan theo mau ten
        if raw:
            for provider in self.enabled():
                if provider.owns_model(raw):
                    return self._ensure_ready(provider), raw

        return self._fallback(), (raw or None)

    def _fallback(self) -> BaseProvider:
        preferred = store.default_provider
        provider = self._providers.get(preferred)
        if provider is not None and provider.enabled and provider.ready:
            return provider
        for candidate in self.enabled():
            if candidate.ready:
                return candidate
        # Giu nguyen thong bao cu khi chi co Gemini, de client cu khong bi la
        raise HTTPException(status_code=503, detail="Gemini client chưa sẵn sàng")

    @staticmethod
    def _ensure_ready(provider: BaseProvider) -> BaseProvider:
        if not provider.ready:
            raise HTTPException(
                status_code=503,
                detail=f"Nhà cung cấp '{provider.name}' chưa sẵn sàng"
                + (f": {provider.last_error}" if provider.last_error else ""),
            )
        return provider

    # ---------------- trang thai ----------------

    def status_all(self) -> list[dict[str, Any]]:
        return [p.status() for p in self.all()]

    @property
    def ready(self) -> bool:
        return any(p.ready for p in self.enabled())


registry = ProviderRegistry()
