# Thin HTTP wrapper around remove-ai-watermarks (Apache-2.0) for invisible
# watermark removal (SynthID, DWT-DCT) via diffusion regeneration.
# Research use only, on images this project generated.
#
# Endpoints:
#   POST /v1/images/remove-invisible   multipart image -> cleaned PNG (503 without a CUDA GPU)
#   GET  /health                        liveness + model status + GPU (the app only lets admins
#                                       enable SynthID removal when gpu.available is true)
#
# Env:
#   RAIW_API_KEY    Bearer key (>= 32 chars, required in production)
#   RAIW_BACKEND    diffusion pipeline profile of InvisibleEngine (default qwen-zimage)
#   RAIW_TIMEOUT    per-image timeout seconds (default 300)
#   RAIW_PRELOAD    "1" to load the model at startup instead of on first request
import asyncio
import hmac
import logging
import os
import sys
import tempfile
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from fastapi.responses import Response

logger = logging.getLogger("raiw")
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(name)s] %(levelname)s %(message)s",
    stream=sys.stderr,
)

API_KEY: str = os.environ.get("RAIW_API_KEY", "")
BACKEND: str = os.environ.get("RAIW_BACKEND", "qwen-zimage")
TIMEOUT: int = int(os.environ.get("RAIW_TIMEOUT", "300"))
PRELOAD: bool = os.environ.get("RAIW_PRELOAD", "0") in ("1", "true", "yes")

# One image at a time: the diffusion model fills GPU memory.
_sem = asyncio.Semaphore(1)
_model_loaded = False
_engine = None
_engine_lock = threading.Lock()


def _no_gpu(error: str) -> dict:
    return {"available": False, "name": None, "memory_mb": None, "error": error}


def _detect_gpu() -> dict:
    """CUDA device 0 as seen by torch. Without `--gpus` / the nvidia runtime the container sees none."""
    try:
        import torch
    except ImportError as exc:
        return _no_gpu(f"torch not installed: {exc}")
    try:
        if not torch.cuda.is_available():
            return _no_gpu("CUDA not available")
        props = torch.cuda.get_device_properties(0)
        return {
            "available": True,
            "name": props.name,
            "memory_mb": props.total_memory // (1024 * 1024),
            "error": None,
        }
    except Exception as exc:  # noqa: BLE001 - any CUDA driver/runtime error means "no usable GPU"
        return _no_gpu(str(exc))


_gpu: dict = _no_gpu("not checked yet")


def _get_engine():
    """The diffusion engine, created and preloaded once (thread-safe: startup preload vs first request).

    remove-ai-watermarks 0.83.3 API: remove_ai_watermarks.invisible_engine.InvisibleEngine(pipeline=...),
    .preload(), .remove_watermark(image_path, output_path) -> Path. RAIW_BACKEND is the pipeline profile.
    """
    global _engine, _model_loaded
    with _engine_lock:
        if _engine is None:
            from remove_ai_watermarks.invisible_engine import InvisibleEngine

            logger.info("loading diffusion pipeline %s...", BACKEND)
            engine = InvisibleEngine(pipeline=BACKEND)
            engine.preload()
            _engine = engine
            _model_loaded = True
            logger.info("model ready")
        return _engine


def _process(input_bytes: bytes) -> bytes:
    """Run invisible watermark removal on raw image bytes. Blocking, GPU-heavy."""
    engine = _get_engine()
    with tempfile.TemporaryDirectory(prefix="raiw_") as tmpdir:
        in_path = Path(tmpdir) / "input.png"
        in_path.write_bytes(input_bytes)
        t0 = time.monotonic()
        out_path = Path(
            engine.remove_watermark(in_path, output_path=Path(tmpdir) / "output.png")
        )
        logger.info("processed in %.1fs (%s)", time.monotonic() - t0, BACKEND)
        if not out_path.exists():
            raise RuntimeError("output file was not created")
        return out_path.read_bytes()


@asynccontextmanager
async def lifespan(app: FastAPI):
    global _gpu
    _gpu = await asyncio.to_thread(_detect_gpu)
    if _gpu["available"]:
        logger.info("GPU: %s (%s MB)", _gpu["name"], _gpu["memory_mb"])
    else:
        logger.warning("no usable GPU: %s", _gpu["error"])
    if PRELOAD and _gpu["available"]:
        logger.info("preloading model at startup (RAIW_PRELOAD=1)...")
        await asyncio.to_thread(_get_engine)
    yield


app = FastAPI(title="RAIW Gateway", lifespan=lifespan)


def _check_auth(authorization: str | None) -> None:
    if not API_KEY:
        return
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, detail="missing Authorization header")
    if not hmac.compare_digest(authorization[7:].encode(), API_KEY.encode()):
        raise HTTPException(401, detail="invalid API key")


@app.post("/v1/images/remove-invisible")
async def remove_invisible(
    image: Annotated[UploadFile, File()],
    authorization: Annotated[str | None, Header()] = None,
):
    _check_auth(authorization)
    if not _gpu["available"]:
        raise HTTPException(503, detail="no CUDA GPU available")
    content = await image.read()
    if len(content) == 0:
        raise HTTPException(400, detail="empty image")
    if len(content) > 50 * 1024 * 1024:
        raise HTTPException(413, detail="image too large (max 50 MB)")

    if _sem.locked():
        logger.info("waiting for GPU (another image is processing)...")

    await _sem.acquire()
    # A Python thread cannot be killed: the GPU stays busy until _process returns, even after a timeout or a client
    # disconnect. So the lock is released by the task itself when the work really ends (not when we stop waiting),
    # and shield() keeps wait_for / a disconnect from cancelling the task (which would release the lock early).
    task = asyncio.ensure_future(asyncio.to_thread(_process, content))
    task.add_done_callback(lambda _t: _sem.release())
    try:
        result = await asyncio.wait_for(asyncio.shield(task), timeout=TIMEOUT)
    except TimeoutError:
        logger.warning(
            "timed out after %ss; the GPU stays locked until it finishes", TIMEOUT
        )
        task.add_done_callback(_log_late_result)
        raise HTTPException(504, detail="processing timed out")
    except Exception as exc:
        logger.exception("processing failed")
        raise HTTPException(500, detail=str(exc))

    return Response(content=result, media_type="image/png")


def _log_late_result(task: asyncio.Future) -> None:
    exc = task.exception()
    if exc:
        logger.warning("late task failed: %s", exc)
    else:
        logger.info("late task finished; result dropped (client gave up)")


@app.get("/health")
def health():
    return {
        "status": "ok",
        "model_loaded": _model_loaded,
        "backend": BACKEND,
        "gpu": _gpu,
        # true until the running image really finishes (also after its caller timed out)
        "busy": _sem.locked(),
    }
