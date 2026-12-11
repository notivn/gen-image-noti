"""GEN-IMAGE (2026-12-09): test cho cac GEN-IMAGE PATCH cua gateway Gemini.

POST /v1/images/edits (anh tham chieu), 422 khi khong ra anh, delete_chat khi chat
thuong, auth Bearer, don thu muc tam. Moi luot "Gemini" la FakeGeminiClient.
"""

from __future__ import annotations

import base64
import mimetypes
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from gemini_webapi import APIError, UsageLimitExceededError

from app.config import settings
from app.edits import max_body_bytes, sniff_image_ext
from app.store import store

from .conftest import (
    JPEG_HEAD,
    PNG_1PX,
    TEST_API_KEY,
    WEBP_HEAD,
    FakeCandidate,
    FakeGeminiClient,
    FakeImage,
    FakeOutput,
)

EDITS = "/v1/images/edits"
GENERATIONS = "/v1/images/generations"


def _post_edits(
    client: TestClient,
    headers: dict[str, str] | None,
    files: list[tuple[str, tuple[str, bytes, str]]] | None = None,
    **fields: Any,
) -> Any:
    data = {"prompt": "a product photo on a wooden table", **fields}
    if files is None:
        files = [("image[]", ("ref.png", PNG_1PX, "image/png"))]
    return client.post(EDITS, headers=headers or {}, data=data, files=files)


def _seen_dirs(fake: FakeGeminiClient) -> set[Path]:
    return {f.path.parent for call in fake.calls for f in call["files"]}


# ----------------------------- magic bytes -----------------------------


@pytest.mark.parametrize(
    ("head", "ext"),
    [
        (PNG_1PX, ".png"),
        (JPEG_HEAD, ".jpg"),
        (WEBP_HEAD, ".webp"),
        (b"GIF89a" + b"\x00" * 10, None),
        (b"RIFF\x00\x00\x00\x00WAVE", None),
        (b"<svg xmlns=", None),
        (b"", None),
    ],
)
def test_sniff_image_ext(head: bytes, ext: str | None) -> None:
    assert sniff_image_ext(head[:16]) == ext


def test_real_extensions_map_to_image_mime() -> None:
    # gemini_webapi doan content-type upload bang mimetypes theo TEN file.
    for ext, mime in ((".png", "image/png"), (".jpg", "image/jpeg"), (".webp", "image/webp")):
        assert mimetypes.guess_type(f"ref-1{ext}")[0] == mime


# ------------------------------ happy path ------------------------------


def test_edits_passes_files_with_real_extension(
    client: TestClient, auth: dict[str, str], fake_client: FakeGeminiClient, image_settings: Any
) -> None:
    # Ten file va content-type cua client co tinh SAI: gateway phai doan bang magic bytes.
    files = [
        ("image[]", ("photo.txt", PNG_1PX, "text/plain")),
        ("image[]", ("photo.png", JPEG_HEAD, "image/png")),
        ("image[]", ("noext", WEBP_HEAD, "application/octet-stream")),
    ]
    res = _post_edits(client, auth, files, model="gemini-pro", size="1080x1350", n="1")
    assert res.status_code == 200, res.text
    body = res.json()
    assert isinstance(body["created"], int)
    assert body["data"] == [{"b64_json": base64.b64encode(PNG_1PX).decode("ascii")}]

    assert len(fake_client.calls) == 1
    call = fake_client.calls[0]
    seen = call["files"]
    assert [f.path.suffix for f in seen] == [".png", ".jpg", ".webp"]
    assert [f.path.name for f in seen] == ["ref-1.png", "ref-2.jpg", "ref-3.webp"]
    assert all(f.exists for f in seen)
    assert [f.data for f in seen] == [PNG_1PX, JPEG_HEAD, WEBP_HEAD]
    # Thu vien nhan DUONG DAN (str), khong phai bytes tran.
    assert all(isinstance(f, str) for f in call["raw_files"])
    assert call["prompt"].startswith("Generate an image. a product photo")
    assert "Aspect ratio: 4:5 (portrait)" in call["prompt"]
    assert call["model"] == "gemini-pro"
    assert call["temporary"] is True
    # Thu muc tam bi xoa sau khi xong.
    assert all(not d.exists() for d in _seen_dirs(fake_client))
    # Chat tam thoi -> khong xoa hoi thoai.
    assert fake_client.deleted == []


def test_edits_accepts_single_image_field_and_ignores_mask(
    client: TestClient, auth: dict[str, str], fake_client: FakeGeminiClient, image_settings: Any
) -> None:
    files = [
        ("image", ("a.jpg", JPEG_HEAD, "image/jpeg")),
        ("mask", ("mask.png", PNG_1PX, "image/png")),
    ]
    res = _post_edits(client, auth, files)
    assert res.status_code == 200, res.text
    seen = fake_client.calls[0]["files"]
    assert [f.path.name for f in seen] == ["ref-1.jpg"]


def test_edits_n_is_clamped(
    client: TestClient, auth: dict[str, str], fake_client: FakeGeminiClient, image_settings: Any
) -> None:
    res = _post_edits(client, auth, n="9")
    assert res.status_code == 200, res.text
    assert len(fake_client.calls) == 4
    assert len(res.json()["data"]) == 4

    fake_client.calls.clear()
    res = _post_edits(client, auth, n="0")
    assert res.status_code == 200, res.text
    assert len(fake_client.calls) == 1


def test_edits_response_format_url(
    client: TestClient, auth: dict[str, str], fake_client: FakeGeminiClient, image_settings: Any
) -> None:
    res = _post_edits(client, auth, response_format="url")
    assert res.status_code == 200, res.text
    url = res.json()["data"][0]["url"]
    name = url.rsplit("/", 1)[-1]
    assert url.startswith(f"{store.public_base_url}/files/")
    saved = settings.files_dir / name
    assert saved.read_bytes() == PNG_1PX
    saved.unlink()


def test_web_images_are_ignored(
    client: TestClient, auth: dict[str, str], fake_client: FakeGeminiClient, image_settings: Any
) -> None:
    generated = b"\x89PNG\r\n\x1a\n" + b"generated"
    fake_client.output = FakeOutput(
        candidates=[
            FakeCandidate(
                generated_images=[FakeImage(generated)],
                web_images=[FakeImage(b"\x89PNG\r\n\x1a\n" + b"stock-photo")],
            )
        ]
    )
    res = _post_edits(client, auth)
    assert res.status_code == 200, res.text
    assert res.json()["data"] == [{"b64_json": base64.b64encode(generated).decode("ascii")}]


# ------------------------------- no image -------------------------------


@pytest.mark.parametrize(
    "output",
    [
        FakeOutput(candidates=[FakeCandidate(generated_images=[])]),
        FakeOutput(candidates=[FakeCandidate(web_images=[FakeImage(PNG_1PX)])]),
        FakeOutput(candidates=[]),
    ],
    ids=["empty", "web-images-only", "no-candidates"],
)
def test_edits_without_generated_image_is_422(
    client: TestClient,
    auth: dict[str, str],
    fake_client: FakeGeminiClient,
    image_settings: Any,
    output: FakeOutput,
) -> None:
    fake_client.output = output
    res = _post_edits(client, auth)
    assert res.status_code == 422, res.text
    assert "detail" in res.json()
    assert all(not d.exists() for d in _seen_dirs(fake_client))


def test_generations_without_generated_image_is_422(
    client: TestClient, auth: dict[str, str], fake_client: FakeGeminiClient, image_settings: Any
) -> None:
    fake_client.output = FakeOutput(candidates=[FakeCandidate(generated_images=[])])
    res = client.post(GENERATIONS, headers=auth, json={"prompt": "a cat"})
    assert res.status_code == 422, res.text


def test_generations_still_works_without_files(
    client: TestClient, auth: dict[str, str], fake_client: FakeGeminiClient, image_settings: Any
) -> None:
    res = client.post(GENERATIONS, headers=auth, json={"prompt": "a cat", "size": "1024x1024"})
    assert res.status_code == 200, res.text
    assert fake_client.calls[0]["raw_files"] is None
    assert fake_client.calls[0]["prompt"].startswith("Generate an image. a cat")


# ------------------------------ validation ------------------------------


def test_wrong_magic_bytes_is_400(
    client: TestClient, auth: dict[str, str], fake_client: FakeGeminiClient, image_settings: Any
) -> None:
    files = [("image[]", ("fake.png", b"GIF89a-not-allowed", "image/png"))]
    res = _post_edits(client, auth, files)
    assert res.status_code == 400, res.text
    assert fake_client.calls == []


def test_more_than_max_images_is_400(
    client: TestClient, auth: dict[str, str], fake_client: FakeGeminiClient, image_settings: Any
) -> None:
    # GEN-IMAGE PATCH (2026-12-12): toi da 8 anh (Ghep UGC nhieu san pham)
    files = [("image[]", (f"r{i}.png", PNG_1PX, "image/png")) for i in range(9)]
    res = _post_edits(client, auth, files)
    assert res.status_code == 400, res.text
    assert fake_client.calls == []


def test_eight_images_are_passed_in_order(
    client: TestClient, auth: dict[str, str], fake_client: FakeGeminiClient, image_settings: Any
) -> None:
    files = [("image[]", (f"r{i}.png", PNG_1PX, "image/png")) for i in range(8)]
    res = _post_edits(client, auth, files)
    assert res.status_code == 200, res.text
    seen = fake_client.calls[0]["files"]
    assert [f.path.name for f in seen] == [f"ref-{i}.png" for i in range(1, 9)]


def test_image_over_10mb_is_413(
    client: TestClient, auth: dict[str, str], fake_client: FakeGeminiClient, image_settings: Any
) -> None:
    big = PNG_1PX + b"\x00" * (10 * 1024 * 1024 - len(PNG_1PX) + 1)
    files = [("image[]", ("big.png", big, "image/png"))]
    res = _post_edits(client, auth, files)
    assert res.status_code == 413, res.text
    assert fake_client.calls == []


def test_image_exactly_10mb_is_accepted(
    client: TestClient, auth: dict[str, str], fake_client: FakeGeminiClient, image_settings: Any
) -> None:
    exact = PNG_1PX + b"\x00" * (10 * 1024 * 1024 - len(PNG_1PX))
    files = [("image[]", ("exact.png", exact, "image/png"))]
    res = _post_edits(client, auth, files)
    assert res.status_code == 200, res.text


def test_body_over_limit_is_413_before_parsing(
    client: TestClient, auth: dict[str, str], fake_client: FakeGeminiClient, image_settings: Any
) -> None:
    res = client.post(
        EDITS,
        headers={
            **auth,
            "Content-Type": "multipart/form-data; boundary=x",
            "Content-Length": str(max_body_bytes() + 1),
        },
        content=b"--x--\r\n",
    )
    assert res.status_code == 413, res.text


@pytest.mark.parametrize(
    ("fields", "files"),
    [
        ({"prompt": "  "}, None),
        ({"response_format": "png"}, None),
        ({"n": "two"}, None),
        ({}, [("mask", ("mask.png", PNG_1PX, "image/png"))]),
        ({}, [("image[]", ("empty.png", b"", "image/png"))]),
    ],
    ids=["empty-prompt", "bad-response-format", "bad-n", "no-image", "empty-file"],
)
def test_invalid_form_is_400(
    client: TestClient,
    auth: dict[str, str],
    fake_client: FakeGeminiClient,
    image_settings: Any,
    fields: dict[str, str],
    files: list[Any] | None,
) -> None:
    res = _post_edits(client, auth, files, **fields)
    assert res.status_code == 400, res.text
    assert fake_client.calls == []


def test_json_body_is_400(
    client: TestClient, auth: dict[str, str], fake_client: FakeGeminiClient
) -> None:
    res = client.post(EDITS, headers=auth, json={"prompt": "x"})
    assert res.status_code == 400, res.text


# ------------------------------- cleanup -------------------------------


@pytest.mark.parametrize(
    ("error", "status"),
    [
        (APIError("upstream exploded"), 502),
        (UsageLimitExceededError("quota"), 429),
        (TimeoutError("slow"), 504),
    ],
)
def test_temp_dir_removed_on_error(
    client: TestClient,
    auth: dict[str, str],
    fake_client: FakeGeminiClient,
    image_settings: Any,
    error: BaseException,
    status: int,
) -> None:
    fake_client.error = error
    res = _post_edits(client, auth)
    assert res.status_code == status, res.text
    dirs = _seen_dirs(fake_client)
    assert dirs, "generate_content phai nhan duoc file"
    assert all(not d.exists() for d in dirs)


def test_client_not_ready_is_503(
    client: TestClient, auth: dict[str, str], fake_client: FakeGeminiClient
) -> None:
    from app.providers.registry import registry

    provider = registry.get("gemini")
    assert provider is not None
    provider.client = None  # type: ignore[attr-defined]
    res = _post_edits(client, auth)
    assert res.status_code == 503, res.text


# --------------------------------- auth ---------------------------------


@pytest.mark.parametrize(
    "headers",
    [{}, {"Authorization": "Bearer wrong-key"}, {"Authorization": TEST_API_KEY}],
    ids=["missing", "wrong", "no-bearer-prefix"],
)
def test_edits_requires_api_key(
    client: TestClient, fake_client: FakeGeminiClient, headers: dict[str, str]
) -> None:
    res = _post_edits(client, headers)
    assert res.status_code == 401, res.text
    assert fake_client.calls == []


def test_generations_requires_api_key(client: TestClient, fake_client: FakeGeminiClient) -> None:
    res = client.post(GENERATIONS, json={"prompt": "a cat"})
    assert res.status_code == 401


def test_env_api_key_valid_even_if_store_has_other_keys(
    client: TestClient,
    fake_client: FakeGeminiClient,
    image_settings: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # config.json giu key cu tu lan khoi dong dau; key moi trong env van phai dung duoc.
    monkeypatch.setitem(
        store.data, "api_keys", [{"id": "x", "name": "old", "key": "old-key", "created": 0}]
    )
    assert _post_edits(client, {"Authorization": f"Bearer {TEST_API_KEY}"}).status_code == 200
    assert _post_edits(client, {"X-API-Key": "old-key"}).status_code == 200


def test_health_is_public(client: TestClient) -> None:
    res = client.get("/health")
    assert res.status_code == 200
    assert "status" in res.json()


# ---------------------------- delete_chat ----------------------------


def test_delete_chat_called_when_not_temporary(
    client: TestClient,
    auth: dict[str, str],
    fake_client: FakeGeminiClient,
    image_settings: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "gemini_image_temporary", False)
    res = _post_edits(client, auth)
    assert res.status_code == 200, res.text
    assert fake_client.calls[0]["temporary"] is False
    assert fake_client.deleted == ["c_fake_cid"]


def test_delete_chat_also_runs_when_no_image(
    client: TestClient,
    auth: dict[str, str],
    fake_client: FakeGeminiClient,
    image_settings: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "gemini_image_temporary", False)
    fake_client.output = FakeOutput(candidates=[FakeCandidate(generated_images=[])])
    res = _post_edits(client, auth)
    assert res.status_code == 422
    assert fake_client.deleted == ["c_fake_cid"]


def test_delete_chat_failure_does_not_break_result(
    client: TestClient,
    auth: dict[str, str],
    fake_client: FakeGeminiClient,
    image_settings: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "gemini_image_temporary", False)
    fake_client.delete_error = APIError("delete failed")
    res = _post_edits(client, auth)
    assert res.status_code == 200, res.text
    assert fake_client.deleted == ["c_fake_cid"]


def test_delete_chat_disabled_by_flag(
    client: TestClient,
    auth: dict[str, str],
    fake_client: FakeGeminiClient,
    image_settings: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "gemini_image_temporary", False)
    monkeypatch.setattr(settings, "gemini_image_delete_chat", False)
    res = _post_edits(client, auth)
    assert res.status_code == 200, res.text
    assert fake_client.deleted == []


def test_delete_chat_skipped_without_cid(
    client: TestClient,
    auth: dict[str, str],
    fake_client: FakeGeminiClient,
    image_settings: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "gemini_image_temporary", False)
    assert fake_client.output is not None
    fake_client.output.metadata = []
    res = _post_edits(client, auth)
    assert res.status_code == 200, res.text
    assert fake_client.deleted == []


# ------------------------------ admin login ------------------------------


def test_admin_login_refused_when_password_empty(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(store.data, "admin_password", "")
    res = client.post("/admin/api/login", json={"email": store.admin_email, "password": ""})
    assert res.status_code == 503


def test_admin_login_with_env_password(client: TestClient) -> None:
    res = client.post(
        "/admin/api/login",
        json={"email": "admin@example.test", "password": "fake-admin-password"},
    )
    assert res.status_code == 200, res.text
    token = res.json()["token"]
    out = client.post("/admin/api/logout", headers={"X-Admin-Token": token})
    assert out.status_code == 200


# --------------------------- khong cookie ---------------------------


def test_provider_without_cookie_does_not_start_guest_session(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import asyncio

    from app.providers import gemini as gemini_module

    created: list[Any] = []

    def fake_client_factory(*args: Any, **kwargs: Any) -> Any:
        created.append((args, kwargs))
        raise AssertionError("khong duoc tao GeminiClient khi chua co cookie")

    monkeypatch.setattr(gemini_module, "GeminiClient", fake_client_factory)
    provider = gemini_module.GeminiProvider({"enabled": True, "secure_1psid": ""})
    asyncio.run(provider.start())
    assert provider.client is None
    assert provider.ready is False
    assert provider.last_error
    assert created == []
