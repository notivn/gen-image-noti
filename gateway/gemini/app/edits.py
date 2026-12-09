"""GEN-IMAGE PATCH (2026-12-09): doc + kiem anh tham chieu cho POST /v1/images/edits.

File MOI cua gen-image-noti (khong co trong topskill). Tach khoi main.py de patch
vao ma topskill giu nho, sync lai tu topskill de hon.

Quy tac:
- Nhan field `image` va `image[]` (1..3 file), moi file <= 10 MB.
- Dinh dang doan bang MAGIC BYTES (png / jpeg / webp), KHONG tin content-type
  hay ten file client gui.
- Ghi ra thu muc tam RIENG cua request voi DUOI THAT: gemini_webapi doan MIME
  theo ten file (bytes tran -> ".txt" / text/plain, Gemini khong coi la anh).
- `mask` duoc chap nhan nhung bo qua (Gemini web khong co mask).
"""

from __future__ import annotations

import mimetypes
import shutil
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from fastapi import HTTPException
from starlette.datastructures import UploadFile

from .config import settings

# gemini_webapi (utils/upload_file.py) dat content-type upload bang
# mimetypes.guess_type(ten file). Python 3.12 slim KHONG biet ".webp" (bang mac dinh
# chi co tu 3.13, image khong co /etc/mime.types) -> anh WebP bi gui thanh
# application/octet-stream. Dang ky tuong minh, idempotent.
mimetypes.add_type("image/webp", ".webp")

IMAGE_FIELDS = ("image", "image[]")
RESPONSE_FORMATS = ("b64_json", "url")
# Doc theo tung khuc de khong nap ca file lon vao RAM chi de biet no qua co.
_READ_CHUNK = 1024 * 1024
# Tran so field / file cua form: du cho 3 anh + mask + vai field chu.
FORM_MAX_FILES = 8
FORM_MAX_FIELDS = 16


def max_body_bytes() -> int:
    """Tran Content-Length cua ca request: (anh toi da + 1 mask) x 10 MB + 1 MB field."""
    return (settings.edit_max_images + 1) * settings.edit_max_image_bytes + 1024 * 1024


def sniff_image_ext(head: bytes) -> str | None:
    """Doan dinh dang anh tu magic bytes. Tra duoi file (".png"...) hoac None."""
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if head.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if len(head) >= 12 and head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return ".webp"
    return None


@dataclass(slots=True)
class EditForm:
    """Form da kiem cua /v1/images/edits. `files` co duoi that trong `workdir`."""

    prompt: str
    model: str | None
    count: int
    size: str | None
    response_format: str
    workdir: Path
    files: list[Path] = field(default_factory=list)

    def cleanup(self) -> None:
        shutil.rmtree(self.workdir, ignore_errors=True)


def _text(form: Any, name: str) -> str | None:
    value = form.get(name)
    if value is None or isinstance(value, UploadFile):
        return None
    value = str(value).strip()
    return value or None


def _parse_count(raw: str | None) -> int:
    if raw is None:
        return 1
    try:
        value = int(raw)
    except ValueError:
        raise HTTPException(status_code=400, detail="n phải là số nguyên") from None
    # Kep 1..4 nhu /v1/images/generations: moi anh la MOT luot goi Gemini web that.
    return max(1, min(value, 4))


async def _read_limited(upload: UploadFile, limit: int) -> bytes:
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await upload.read(_READ_CHUNK)
        if not chunk:
            break
        total += len(chunk)
        if total > limit:
            raise HTTPException(
                status_code=413,
                detail=f"Ảnh tham chiếu vượt quá {limit // (1024 * 1024)} MB",
            )
        chunks.append(chunk)
    return b"".join(chunks)


def _image_uploads(form: Any) -> list[UploadFile]:
    uploads: list[UploadFile] = []
    for name in IMAGE_FIELDS:
        for item in form.getlist(name):
            if isinstance(item, UploadFile):
                uploads.append(item)
            elif str(item).strip():
                # Field anh ma lai la chu (vd URL / base64) - route nay chi nhan file.
                raise HTTPException(status_code=400, detail=f"Trường '{name}' phải là file ảnh")
    return uploads


async def parse_edit_form(form: Any) -> EditForm:
    """Kiem form multipart va ghi anh ra thu muc tam. Loi -> HTTPException (400/413).

    Thu muc tam chi duoc tao SAU khi moi kiem tra re (field chu, so anh) da qua;
    neu ghi file hong giua chung thi thu muc bi xoa truoc khi nem loi.
    """
    prompt = _text(form, "prompt")
    if not prompt:
        raise HTTPException(status_code=400, detail="prompt rỗng")
    count = _parse_count(_text(form, "n"))
    response_format = _text(form, "response_format") or "b64_json"
    if response_format not in RESPONSE_FORMATS:
        raise HTTPException(status_code=400, detail="response_format chỉ nhận b64_json hoặc url")

    uploads = _image_uploads(form)
    if not uploads:
        raise HTTPException(
            status_code=400, detail="Cần ít nhất 1 ảnh tham chiếu (field image hoặc image[])"
        )
    if len(uploads) > settings.edit_max_images:
        raise HTTPException(
            status_code=400,
            detail=f"Tối đa {settings.edit_max_images} ảnh tham chiếu",
        )

    # Doc + kiem het TRUOC khi dung vao dia: anh sai dinh dang khong de lai rac.
    blobs: list[tuple[bytes, str]] = []
    for index, upload in enumerate(uploads, start=1):
        raw = await _read_limited(upload, settings.edit_max_image_bytes)
        if not raw:
            raise HTTPException(status_code=400, detail=f"Ảnh tham chiếu thứ {index} rỗng")
        ext = sniff_image_ext(raw[:16])
        if ext is None:
            raise HTTPException(
                status_code=400,
                detail=f"Ảnh tham chiếu thứ {index} không phải PNG, JPEG hoặc WebP",
            )
        blobs.append((raw, ext))

    workdir = Path(tempfile.mkdtemp(prefix="gen-image-edits-"))
    edit = EditForm(
        prompt=prompt,
        model=_text(form, "model"),
        count=count,
        size=_text(form, "size"),
        response_format=response_format,
        workdir=workdir,
    )
    try:
        for index, (raw, ext) in enumerate(blobs, start=1):
            # Ten trung tinh (khong mang ten file goc cua khach len Google).
            path = workdir / f"ref-{index}{ext}"
            path.write_bytes(raw)
            edit.files.append(path)
    except BaseException:
        edit.cleanup()
        raise
    return edit
