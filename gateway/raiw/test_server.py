# Tests of the raiw HTTP wrapper with torch / remove-ai-watermarks stubbed (no GPU or model needed):
# GPU gate (503), auth, /health fields, and that a timed-out image keeps the GPU lock until it really finishes.
import importlib
import sys
import threading
import time
import types
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

API_KEY = "test-raiw-key-0123456789abcdef0123456789ab"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x01" * 120


def _stub_modules(gpu: bool, process):
    torch = types.ModuleType("torch")
    props = types.SimpleNamespace(name="NVIDIA Test", total_memory=8 * 1024**3)
    torch.cuda = types.SimpleNamespace(
        is_available=lambda: gpu, get_device_properties=lambda _i: props
    )
    pkg = types.ModuleType("remove_ai_watermarks")
    engine_mod = types.ModuleType("remove_ai_watermarks.invisible_engine")
    created: list[str] = []

    # same surface as remove-ai-watermarks 0.83.3 InvisibleEngine
    class InvisibleEngine:
        def __init__(self, device=None, pipeline="qwen-zimage", **_kw):
            created.append(pipeline)

        def preload(self, *, global_only=False):
            pass

        def remove_watermark(self, image_path, output_path=None, **_kw):
            out = Path(output_path or image_path)
            out.write_bytes(process(Path(image_path).read_bytes()))
            return out

    engine_mod.InvisibleEngine = InvisibleEngine
    engine_mod.created = created
    pkg.invisible_engine = engine_mod
    sys.modules.update(
        {
            "torch": torch,
            "remove_ai_watermarks": pkg,
            "remove_ai_watermarks.invisible_engine": engine_mod,
        }
    )
    return engine_mod


def _load(monkeypatch, gpu=True, process=lambda b: b, timeout="300"):
    monkeypatch.setenv("RAIW_API_KEY", API_KEY)
    monkeypatch.setenv("RAIW_TIMEOUT", timeout)
    _stub_modules(gpu, process)
    sys.modules.pop("server", None)
    return importlib.import_module("server")


def _post(client, key=API_KEY):
    return client.post(
        "/v1/images/remove-invisible",
        files={"image": ("image.png", PNG, "image/png")},
        headers={"Authorization": f"Bearer {key}"},
    )


def test_health_reports_gpu_and_idle(monkeypatch):
    server = _load(monkeypatch)
    with TestClient(server.app) as client:
        body = client.get("/health").json()
    assert body["gpu"]["available"] is True
    assert body["gpu"]["name"] == "NVIDIA Test"
    assert body["gpu"]["memory_mb"] == 8192
    assert body["busy"] is False


def test_no_gpu_refuses_every_image(monkeypatch):
    server = _load(monkeypatch, gpu=False)
    with TestClient(server.app) as client:
        assert client.get("/health").json()["gpu"]["available"] is False
        res = _post(client)
    assert res.status_code == 503


def test_wrong_key_is_rejected(monkeypatch):
    server = _load(monkeypatch)
    with TestClient(server.app) as client:
        assert _post(client, key="x" * 40).status_code == 401


def test_success_returns_png_and_marks_model_loaded(monkeypatch):
    server = _load(monkeypatch, process=lambda b: b[::-1])
    with TestClient(server.app) as client:
        assert client.get("/health").json()["model_loaded"] is False
        res = _post(client)
        assert res.status_code == 200
        assert res.content == PNG[::-1]
        assert client.get("/health").json()["model_loaded"] is True
        assert _post(client).status_code == 200
    # one engine for every request, built with RAIW_BACKEND as the pipeline profile
    assert sys.modules["remove_ai_watermarks.invisible_engine"].created == [
        "qwen-zimage"
    ]


def test_timeout_keeps_gpu_locked_until_the_work_ends(monkeypatch):
    done = threading.Event()

    def slow(b):
        done.wait(10)
        return b

    server = _load(monkeypatch, process=slow, timeout="1")
    with TestClient(server.app) as client:
        assert _post(client).status_code == 504
        # the thread is still running on the "GPU": the lock must still be held
        assert client.get("/health").json()["busy"] is True
        done.set()
        deadline = time.monotonic() + 5
        while client.get("/health").json()["busy"]:
            assert time.monotonic() < deadline, "lock never released"
            time.sleep(0.05)


@pytest.fixture(autouse=True)
def _cleanup_modules():
    yield
    for name in (
        "server",
        "torch",
        "remove_ai_watermarks",
        "remove_ai_watermarks.invisible_engine",
    ):
        sys.modules.pop(name, None)
