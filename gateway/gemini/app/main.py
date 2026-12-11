"""Gateway OpenAI-compatible da nha cung cap (Gemini, ChatGPT, ...)."""

import asyncio
import base64
import contextlib
import json
import logging
import time
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from .admin import router as admin_router

# GEN-IMAGE PATCH (2026-12-10): nhieu tai khoan Gemini trong mot gateway (app/accounts.py).
from .accounts import image_provider
from .accounts import manager as gemini_accounts
from .accounts import router as gemini_accounts_router
from .config import settings
from .db import database

# GEN-IMAGE PATCH (2026-12-09): doc/kiem anh tham chieu cho POST /v1/images/edits.
from . import log_redact, webapi_patches
from .edits import FORM_MAX_FIELDS, FORM_MAX_FILES, max_body_bytes, parse_edit_form
from .extension import router as extension_router
from .providers.base import BaseProvider, GenerationRequest
from .providers.gemini import session_busy
from .providers.media import MIME_EXT
from .providers.registry import registry
from .schemas import ChatCompletionRequest, ImageGenerationRequest, ModelCard, ModelList
from .store import SESSION_NAME_RE, metrics, store

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
# GEN-IMAGE PATCH (2026-12-11): gemini_webapi (loguru) in gia tri __Secure-1PSID trong
# ten file cache cookie; thay handler bang ban co che cookie (log_redact.py).
log_redact.install()
# GEN-IMAGE PATCH (2026-12-11): GeminiClient.init tu deadlock khi batchexecute loi luc khoi
# tao (treo toi het gio); va bang webapi_patches.py.
webapi_patches.install()
logger = logging.getLogger("gemini-gateway")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    from . import sync

    registry.build()

    # GEN-IMAGE PATCH (2026-12-09): /v1 mo khi chua co API key nao - noi to len log
    # (o gen-image-noti API_KEYS la BAT BUOC, xem .env.example).
    if not (store.key_values() | settings.api_keys):
        logger.warning("Chua dat API_KEYS: moi request /v1/* deu duoc chap nhan khong can key")

    # Neu bat PostgreSQL: lay cookie moi nhat truoc khi khoi tao provider,
    # de khong phai ket noi hai lan.
    if await sync.connect_database():
        try:
            await sync.apply_cookies_from_db(reconnect=False)
        except Exception as exc:
            logger.warning("Doc cookie tu DB that bai: %s", exc)

    try:
        await registry.start_all()
    except Exception as exc:  # khong bao gio duoc lam sap app khi khoi dong
        logger.error("Khoi tao nha cung cap that bai: %s", exc)

    # GEN-IMAGE PATCH (2026-12-10): nap + ket noi cac tai khoan Gemini (chay nen,
    # mot tai khoan loi khong chan tai khoan khac); lan dau nhap cookie cu thanh "Gemini 1".
    try:
        await gemini_accounts.startup()
    except Exception as exc:
        logger.error("Khoi dong tai khoan Gemini that bai: %s", type(exc).__name__)

    sync.start_loop()
    yield
    await sync.stop_loop()
    # GEN-IMAGE PATCH (2026-12-10): dong client cua moi tai khoan Gemini.
    await gemini_accounts.close_all()
    await registry.close_all()
    await database.close()


app = FastAPI(title="AI Gateway", version="2.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.mount("/files", StaticFiles(directory=str(settings.files_dir)), name="files")
app.mount("/ui", StaticFiles(directory=str(settings.static_dir)), name="ui")
app.include_router(admin_router)
# GEN-IMAGE PATCH (2026-12-10): /admin/api/gemini-accounts (them/sua/xoa tai khoan).
app.include_router(gemini_accounts_router)
app.include_router(extension_router)


@app.get("/", include_in_schema=False)
async def root() -> RedirectResponse:
    return RedirectResponse("/admin")


@app.get("/admin", include_in_schema=False)
async def admin_ui() -> FileResponse:
    return FileResponse(settings.static_dir / "index.html")


# ----------------------------- auth -----------------------------


async def require_api_key(request: Request) -> None:
    # GEN-IMAGE PATCH (2026-12-09): key trong env API_KEYS LUON hop le (khong chi
    # lan khoi dong dau): config.json giu key cua lan dau, doi env sau do ma khong
    # nhan thi app (dung chung env) bi 401 im lang.
    valid = store.key_values() | settings.api_keys
    if not valid:  # chua tao key nao -> mo (chi nen dung local)
        return
    header = request.headers.get("authorization", "")
    token = header[7:].strip() if header.lower().startswith("bearer ") else ""
    token = token or request.headers.get("x-api-key", "").strip()
    if token not in valid:
        raise HTTPException(status_code=401, detail="Invalid API key")


# --------------------------- endpoints ---------------------------


def _session_model_variants() -> list[str]:
    """Moi session dat ten hien thanh mot 'model' dang base@name - client chon
    model la chon luon session, khong can gui field ngoai chuan OpenAI."""
    default = store.default_model or "gemini-flash"
    out: list[str] = []
    for name in sorted(store.sessions):
        entry = store.sessions.get(name) or {}
        base = str(entry.get("model") or default)
        out.append(f"{base}@{name}")
    return out


def _split_session(model: str | None, explicit: str | None) -> tuple[str | None, str | None]:
    """Tach 'gemini-flash@ten-session' -> (model goc, ten session).

    Field `session` tuong minh thang duoi model. Duoi @ chi duoc nhan khi khop
    SESSION_NAME_RE - ten model la co chua @ (khong co model nao nhu vay hien
    tai) se khong bi cat nham.
    """
    raw = (model or "").strip()
    name = (explicit or "").strip() or None
    if "@" in raw:
        base, _, tail = raw.rpartition("@")
        if SESSION_NAME_RE.match(tail):
            return (base.strip() or None), (name or tail)
    return (raw or None), name


@app.get("/health")
async def health() -> dict[str, Any]:
    models = [model for model, _ in registry.all_models()] + _session_model_variants()
    return {
        "status": "ok" if registry.ready else "initializing",
        "models": models,
        # GEN-IMAGE PATCH (2026-12-10): chi dem tai khoan, khong lo cookie.
        "accounts": gemini_accounts.counts(),
    }


@app.get("/v1/models", dependencies=[Depends(require_api_key)])
async def list_models() -> ModelList:
    pairs = registry.all_models()
    if not pairs:
        pairs = [("gemini-pro", "gemini"), ("gemini-flash", "gemini")]
    cards = [ModelCard(id=model, owned_by=owner) for model, owner in pairs]
    cards += [ModelCard(id=variant, owned_by="session") for variant in _session_model_variants()]
    return ModelList(data=cards)


@app.post("/v1/chat/completions", dependencies=[Depends(require_api_key)])
async def chat_completions(body: ChatCompletionRequest):
    base_model, session_name = _split_session(body.model, body.session)
    if session_name and not SESSION_NAME_RE.match(session_name):
        raise HTTPException(
            status_code=400,
            detail="Tên session không hợp lệ (chữ/số/._- tối đa 48 ký tự, không dấu cách)",
        )

    provider, model_name = registry.route(base_model)
    if session_name and provider.name != "gemini":
        raise HTTPException(status_code=400, detail="Session chat chỉ hỗ trợ model Gemini")

    # Session moi dung lan dau -> dang ky ngay (metadata dien sau luot goi dau).
    session_entry = store.get_session(session_name) if session_name else None
    if session_name and session_entry is None:
        session_entry = store.upsert_session(session_name, model=model_name)

    # temporary hieu luc: session thi LUON luu (hoi thoai tam thoi khong noi tiep
    # duoc); con lai client noi tuong minh thi nghe client, khong thi theo cong tac.
    if session_name:
        effective_temporary = False
    elif body.temporary is not None:
        effective_temporary = bool(body.temporary)
    else:
        effective_temporary = bool(store.chat_config.get("temporary_default"))

    # Hoi thoai da co metadata: Gemini nho toan bo lich su phia server -> chi gui
    # tin nhan MOI NHAT, khong nop lai ca lich su (vua nhanh vua khong lap ngu canh).
    messages = body.messages
    if session_entry and session_entry.get("metadata"):
        messages = body.messages[-1:]

    req = GenerationRequest(
        messages=messages,
        model=model_name,
        gem=body.gem,
        temporary=effective_temporary,
        session=session_name,
        temperature=body.temperature,
        top_p=body.top_p,
        max_tokens=body.max_tokens,
    )
    provider.prepare(req)
    if not req.prompt and not req.files and not req.messages:
        raise HTTPException(status_code=400, detail="messages rỗng")

    # Session dang co luot chay -> 429 NGAY thay vi xep hang cam lang sau
    # asyncio.Lock (moi luot giu khoa toi ~300s). Con race thi _hold_session_lock
    # trong provider do; o day chi de client khoi treo cho vo ich.
    if session_name and provider.name == "gemini" and session_busy(session_name):
        _cleanup(req.files)
        raise HTTPException(
            status_code=429,
            detail=f"Session '{session_name}' đang bận (một lượt khác đang chạy) - thử lại sau ít phút",
        )

    model_label = body.model or store.default_model or "gemini-default"

    if body.stream:
        return StreamingResponse(
            _stream(provider, req, model_label),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    started = time.perf_counter()
    try:
        result = await provider.generate(req)
    except Exception as exc:
        _cleanup(req.files)
        metrics.record(
            model_label,
            "error",
            int((time.perf_counter() - started) * 1000),
            str(exc),
            provider.name,
        )
        raise provider.to_http_error(exc) from exc
    _cleanup(req.files)
    metrics.record(
        model_label, "ok", int((time.perf_counter() - started) * 1000), "", provider.name
    )

    return {
        "id": f"chatcmpl-{uuid.uuid4().hex}",
        "object": "chat.completion",
        "created": int(time.time()),
        "model": model_label,
        "choices": [
            {
                "index": 0,
                "message": {"role": "assistant", "content": result.text},
                "finish_reason": "stop",
            }
        ],
        "usage": result.usage
        or {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
    }


@app.post("/v1/images/generations", dependencies=[Depends(require_api_key)])
async def images_generations(body: ImageGenerationRequest, request: Request):
    prompt = (body.prompt or "").strip()
    if not prompt:
        raise HTTPException(status_code=400, detail="prompt rỗng")
    # Kep 1..4: moi anh la MOT luot goi Gemini web that, khong phai tham so n cua API.
    count = max(1, min(int(body.n or 1), 4))

    # Model dang "base@ten-session" van nhan duoc (o chon model cua TopSkill dung
    # chung voi chat) - tao anh khong dung session nen phan sau @ bi bo qua.
    base_model, _ = _split_session(body.model, None)
    model_label = body.model or store.default_model or "gemini-default"

    # GEN-IMAGE PATCH (2026-12-10): header X-Gemini-Account -> client cua tai khoan
    # do (404/503 neu khong co / chua san sang); khong co header = registry.route nhu cu.
    async with image_provider(request, base_model) as (provider, model_name):
        started = time.perf_counter()
        try:
            images = await provider.generate_images(prompt, count, model_name, body.size)
        except Exception as exc:
            metrics.record(
                model_label,
                "error",
                int((time.perf_counter() - started) * 1000),
                str(exc),
                provider.name,
            )
            raise provider.to_http_error(exc) from exc
        metrics.record(
            model_label, "ok", int((time.perf_counter() - started) * 1000), "", provider.name
        )

    # GEN-IMAGE PATCH (2026-12-09): dung chung khuon response voi /v1/images/edits.
    return _images_response(images[:count], body.response_format)


def _images_response(images: list[tuple[bytes, str]], response_format: str) -> dict[str, Any]:
    """GEN-IMAGE PATCH (2026-12-09): tach tu images_generations, khong doi hanh vi."""
    data: list[dict[str, str]] = []
    for raw, mime in images:
        if response_format == "url":
            name = f"{uuid.uuid4().hex}{MIME_EXT.get(mime, '.png')}"
            (settings.files_dir / name).write_bytes(raw)
            data.append({"url": f"{store.public_base_url}/files/{name}"})
        else:
            # b64 THUAN, khong tien to "data:" - dung khuon OpenAI.
            data.append({"b64_json": base64.b64encode(raw).decode("ascii")})
    return {"created": int(time.time()), "data": data}


# GEN-IMAGE PATCH (2026-12-09): tao anh CO anh tham chieu, cung hinh dang voi route
# cung ten cua chatgpt2api de client TS dung chung mot ham. Xem app/edits.py.
@app.post("/v1/images/edits", dependencies=[Depends(require_api_key)])
async def images_edits(request: Request):
    length = request.headers.get("content-length", "")
    if length.isdigit() and int(length) > max_body_bytes():
        raise HTTPException(status_code=413, detail="Request quá lớn")
    content_type = request.headers.get("content-type", "")
    if not content_type.lower().startswith("multipart/form-data"):
        raise HTTPException(status_code=400, detail="Cần gửi multipart/form-data")

    try:
        form = await request.form(max_files=FORM_MAX_FILES, max_fields=FORM_MAX_FIELDS)
    except HTTPException:
        raise
    except Exception as exc:  # multipart hong / vuot tran field
        raise HTTPException(status_code=400, detail="Form multipart không hợp lệ") from exc

    edit = None
    try:
        edit = await parse_edit_form(form)
        base_model, _ = _split_session(edit.model, None)
        model_label = edit.model or store.default_model or "gemini-default"

        # GEN-IMAGE PATCH (2026-12-10): header X-Gemini-Account (xem /generations).
        async with image_provider(request, base_model) as (provider, model_name):
            started = time.perf_counter()
            try:
                images = await provider.generate_images(
                    edit.prompt, edit.count, model_name, edit.size, files=edit.files
                )
            except Exception as exc:
                metrics.record(
                    model_label,
                    "error",
                    int((time.perf_counter() - started) * 1000),
                    str(exc),
                    provider.name,
                )
                raise provider.to_http_error(exc) from exc
            metrics.record(
                model_label, "ok", int((time.perf_counter() - started) * 1000), "", provider.name
            )
        return _images_response(images[: edit.count], edit.response_format)
    finally:
        # Thu muc tam cua request LUON bi xoa (ca khi loi / client ngat).
        if edit is not None:
            edit.cleanup()
        await form.close()


_KEEPALIVE_SECONDS = 10


async def _stream(
    provider: BaseProvider,
    req: GenerationRequest,
    model_label: str,
) -> AsyncIterator[str]:
    completion_id = f"chatcmpl-{uuid.uuid4().hex}"
    created = int(time.time())

    def frame(delta: dict[str, Any], finish: str | None = None) -> str:
        payload = {
            "id": completion_id,
            "object": "chat.completion.chunk",
            "created": created,
            "model": model_label,
            "choices": [{"index": 0, "delta": delta, "finish_reason": finish}],
        }
        return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"

    yield frame({"role": "assistant", "content": ""})
    started = time.perf_counter()
    # Bom ": keepalive" (SSE comment - client chuan tu bo qua) moi khi provider im
    # lang qua _KEEPALIVE_SECONDS: byte chay deu nen proxy + watchdog phia TopSkill
    # phan biet duoc "model dang nghi" voi "duong da chet". Loi that 31/08: session
    # treo lam gateway cam lang ~300s, admin chi thay spinner roi timeout tieng Anh.
    agen = provider.stream(req)
    pending: Any = None
    try:
        while True:
            if pending is None:
                pending = asyncio.ensure_future(agen.__anext__())
            try:
                delta = await asyncio.wait_for(asyncio.shield(pending), timeout=_KEEPALIVE_SECONDS)
            except TimeoutError:
                if pending.done():
                    # pending xong DUNG tick timer no (race hiem cua wait_for):
                    # soi ket qua THAT cua task - exception that (ke ca
                    # TimeoutError cua chinh provider) thi nem exception do,
                    # con delta that thi dung delta. Re-raise mu TimeoutError
                    # cua nhip keepalive lam mat delta / bom "[loi] TimeoutError"
                    # vao cuoi cau tra loi (review 31/08).
                    exc_inner = pending.exception()
                    if exc_inner is not None:
                        raise exc_inner
                    delta = pending.result()
                else:
                    yield ": keepalive\n\n"
                    continue
            pending = None
            if delta:
                yield frame({"content": delta})
    except StopAsyncIteration:
        pending = None
    except Exception as exc:
        logger.exception("Loi khi stream")
        metrics.record(
            model_label,
            "error",
            int((time.perf_counter() - started) * 1000),
            str(exc),
            provider.name,
        )
        # HTTPException mang detail tieng Viet (vd 429 "session dang ban") - dua
        # nguyen detail cho client thay vi repr ky thuat kho hieu.
        reason = exc.detail if isinstance(exc, HTTPException) else f"{type(exc).__name__}: {exc}"
        yield frame({"content": f"\n\n[loi] {reason}"}, finish="stop")
        yield "data: [DONE]\n\n"
        _cleanup(req.files)
        return
    finally:
        if pending is not None:
            pending.cancel()
            # Doi task ket thuc han: vua khong de "Task exception was never
            # retrieved" trong log, vua de agen het "already running" truoc aclose.
            with contextlib.suppress(BaseException):
                await pending
        with contextlib.suppress(Exception):
            await agen.aclose()

    metrics.record(
        model_label, "ok", int((time.perf_counter() - started) * 1000), "", provider.name
    )
    yield frame({}, finish="stop")
    yield "data: [DONE]\n\n"
    _cleanup(req.files)


def _cleanup(files: list[Path]) -> None:
    for path in files:
        with contextlib.suppress(OSError):
            path.unlink(missing_ok=True)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host=settings.host, port=settings.port)
