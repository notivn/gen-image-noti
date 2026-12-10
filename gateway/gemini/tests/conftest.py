"""GEN-IMAGE (2026-12-09): fixture chung cho test gateway Gemini.

Khong goi Google that: GeminiClient duoc thay bang FakeGeminiClient. Lifespan cua
app KHONG chay (TestClient khong dung `with`) nen khong co ket noi mang nao; test tu
dung registry va gan client gia vao provider.

Moi gia tri "bi mat" o day la gia tri gia, chi dung trong test.
"""

from __future__ import annotations

import os
import sys
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

# Env phai dat TRUOC khi import app (config.py doc env luc import).
TEST_API_KEY = "test-key-not-a-secret"
os.environ["API_KEYS"] = TEST_API_KEY
os.environ.setdefault("ADMIN_EMAIL", "admin@example.test")
os.environ.setdefault("ADMIN_PASSWORD", "fake-admin-password")
os.environ.setdefault("GEMINI_1PSID", "fake-psid-for-tests")
os.environ.setdefault("DATABASE_ENABLED", "false")

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient  # noqa: E402

from app.config import settings  # noqa: E402
from app.main import app  # noqa: E402
from app.providers.gemini import GeminiProvider  # noqa: E402
from app.providers.registry import registry  # noqa: E402

PNG_1PX = bytes.fromhex(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000"
    "1f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082"
)
JPEG_HEAD = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00" + b"\x00" * 32
WEBP_HEAD = b"RIFF\x24\x00\x00\x00WEBPVP8 " + b"\x00" * 32


@dataclass
class FakeImage:
    """Gia lap GeneratedImage / WebImage: save() ghi file co duoi theo noi dung."""

    data: bytes
    ext: str = ".png"
    url: str = "https://example.test/fake.png"

    async def save(self, path: str, filename: str, **_: Any) -> str:
        target = Path(path) / f"{filename}{self.ext}"
        target.write_bytes(self.data)
        return str(target)


@dataclass
class FakeCandidate:
    rcid: str = "rc_fake"
    text: str = ""
    generated_images: list[FakeImage] = field(default_factory=list)
    web_images: list[FakeImage] = field(default_factory=list)


@dataclass
class FakeOutput:
    candidates: list[FakeCandidate]
    metadata: list[str] = field(default_factory=lambda: ["c_fake_cid", "r_fake"])
    chosen: int = 0


@dataclass
class SeenFile:
    """File ma generate_content nhan, chup NGAY luc goi (sau do thu muc tam bi xoa)."""

    path: Path
    exists: bool
    data: bytes


class FakeGeminiClient:
    """Thay GeminiClient: ghi lai moi luot goi, tra ket qua / nem loi theo cau hinh."""

    def __init__(
        self,
        secure_1psid: str | None = None,
        secure_1psidts: str | None = None,
        proxy: str | None = None,
        **_: Any,
    ) -> None:
        # GEN-IMAGE (2026-12-10): tham so giong GeminiClient de FakeClientFactory tao
        # client cho tung tai khoan (app/accounts.py).
        self.secure_1psid = secure_1psid
        self.secure_1psidts = secure_1psidts
        self.proxy = proxy
        self.init_error: BaseException | None = None
        self.init_kwargs: dict[str, Any] | None = None
        self.account_status = SimpleNamespace(name="AVAILABLE")
        self._cookie_source = "Base Cookies"
        self.closed = False
        self.calls: list[dict[str, Any]] = []
        self.deleted: list[str] = []
        self.output: FakeOutput | None = FakeOutput(
            candidates=[FakeCandidate(generated_images=[FakeImage(PNG_1PX)])]
        )
        self.error: BaseException | None = None
        self.delete_error: BaseException | None = None

    async def generate_content(
        self,
        prompt: str,
        files: list[str] | None = None,
        model: Any = None,
        temporary: bool = False,
        **kwargs: Any,
    ) -> FakeOutput:
        seen = [
            SeenFile(
                path=Path(f),
                exists=Path(f).is_file(),
                data=Path(f).read_bytes() if Path(f).is_file() else b"",
            )
            for f in files or []
        ]
        self.calls.append(
            {
                "prompt": prompt,
                "files": seen,
                "raw_files": files,
                "model": model,
                "temporary": temporary,
                "kwargs": kwargs,
            }
        )
        if self.error is not None:
            raise self.error
        assert self.output is not None
        return self.output

    async def delete_chat(self, cid: str) -> None:
        self.deleted.append(cid)
        if self.delete_error is not None:
            raise self.delete_error

    def resolve_model(self, name: str) -> str:
        return name

    def list_models(self) -> list[Any]:
        return []

    async def init(self, **kwargs: Any) -> None:
        self.init_kwargs = kwargs
        if self.init_error is not None:
            raise self.init_error

    async def close(self) -> None:
        self.closed = True


class FakeClientFactory:
    """GEN-IMAGE (2026-12-10): thay lop GeminiClient trong app.providers.gemini.

    Cau hinh hanh vi theo psid: loi khi init, phien UNAUTHENTICATED, phien khach,
    hay cache cu (lan dau UNAUTHENTICATED tu "Cache", lan sau binh thuong).
    """

    def __init__(self) -> None:
        self.created: list[FakeGeminiClient] = []
        self.init_errors: dict[str, BaseException] = {}
        self.unauthenticated: set[str] = set()
        self.guest: set[str] = set()
        self.stale_cache: set[str] = set()

    def __call__(
        self,
        secure_1psid: str | None = None,
        secure_1psidts: str | None = None,
        proxy: str | None = None,
        **kwargs: Any,
    ) -> FakeGeminiClient:
        client = FakeGeminiClient(secure_1psid, secure_1psidts, proxy, **kwargs)
        psid = secure_1psid or ""
        client.init_error = self.init_errors.get(psid)
        if psid in self.unauthenticated:
            client.account_status = SimpleNamespace(name="UNAUTHENTICATED")
        if psid in self.guest:
            client._cookie_source = "Guest"
        # GEN-IMAGE (2026-12-11): nhu thu vien that, cache cu chi duoc doc khi FILE cache
        # con (gateway xoa file truoc khi thu cookie admin vua dan); dung xong thi xoa.
        cache_file = Path(os.environ.get("GEMINI_COOKIE_PATH", "")) / f".cached_cookies_{psid}.json"
        if psid in self.stale_cache and cache_file.is_file():
            self.stale_cache.discard(psid)
            cache_file.unlink()
            client.account_status = SimpleNamespace(name="UNAUTHENTICATED")
            client._cookie_source = "Cache"
        self.created.append(client)
        return client

    def for_psid(self, psid: str) -> list[FakeGeminiClient]:
        return [c for c in self.created if c.secure_1psid == psid]


@pytest.fixture
def fake_client() -> Iterator[FakeGeminiClient]:
    registry.build()
    provider = registry.get("gemini")
    assert isinstance(provider, GeminiProvider)
    provider.apply_config_values({**provider.config, "enabled": True})
    fake = FakeGeminiClient()
    provider.client = fake  # type: ignore[assignment]
    yield fake
    provider.client = None


@pytest.fixture
def client() -> TestClient:
    # Khong dung `with`: lifespan (ket noi Gemini that, vong sync DB) khong chay.
    return TestClient(app)


@pytest.fixture
def auth() -> dict[str, str]:
    return {"Authorization": f"Bearer {TEST_API_KEY}"}


@pytest.fixture
def image_settings(monkeypatch: pytest.MonkeyPatch) -> Any:
    """Cho test doi cau hinh tao anh ma khong ro ri sang test khac."""
    monkeypatch.setattr(settings, "gemini_image_temporary", True)
    monkeypatch.setattr(settings, "gemini_image_delete_chat", True)
    return settings
