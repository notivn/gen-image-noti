"""Xu ly file dinh kem vao va media do model tra ve. Dung chung cho moi provider."""

from __future__ import annotations

import base64
import binascii
import logging
import re
import uuid
from pathlib import Path
from typing import Any

from ..config import settings
from ..store import store

logger = logging.getLogger("gemini-gateway")

DATA_URL_RE = re.compile(r"^data:(?P<mime>[\w.+/-]+);base64,(?P<payload>.+)$", re.DOTALL)
MIME_EXT = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "application/pdf": ".pdf",
    "text/plain": ".txt",
}


def save_data_url(url: str | None) -> Path | None:
    """Giai ma data URL base64 ra file tam. Tra None neu khong phai data URL."""
    if not url:
        return None
    match = DATA_URL_RE.match(url.strip())
    if match is None:
        return None
    mime = match.group("mime")
    try:
        raw = base64.b64decode(match.group("payload"), validate=False)
    except (binascii.Error, ValueError):
        logger.warning("Bo qua data URL hong (mime=%s)", mime)
        return None
    path = settings.uploads_dir / f"{uuid.uuid4().hex}{MIME_EXT.get(mime, '.bin')}"
    path.write_bytes(raw)
    return path


async def save_media(obj: Any, suffix: str) -> str | None:
    name = f"{uuid.uuid4().hex}{suffix}"
    try:
        await obj.save(path=str(settings.files_dir), filename=name)
    except Exception as exc:
        logger.warning("Khong luu duoc media: %s", exc)
        return None
    return name


async def render_attachments(response: Any) -> str:
    """Luu anh/video/audio model tra ve, sinh markdown link tro toi gateway."""
    lines: list[str] = []

    for image in getattr(response, "images", None) or []:
        # filename KHONG CO DUOI: thu vien chi doan duoi theo content-type khi
        # filename thieu suffix. Ep ".png" cung (ban cu) lam anh JPEG bi ghi ra ten
        # .png roi phuc vu sai MIME - lay ten THAT tu duong dan save() tra ve.
        base = uuid.uuid4().hex
        alt = getattr(image, "alt", None) or "image"
        try:
            saved = await image.save(path=str(settings.files_dir), filename=base)
        except Exception as exc:
            logger.warning("Khong luu duoc anh: %s", exc)
            url = getattr(image, "url", None)
            if url:
                lines.append(f"![{alt}]({url})")
            continue
        name = Path(str(saved)).name if saved else base
        lines.append(f"![{alt}]({store.public_base_url}/files/{name})")

    for video in getattr(response, "videos", None) or []:
        saved = await save_media(video, ".mp4")
        if saved:
            lines.append(f"[video]({store.public_base_url}/files/{saved})")

    for media in getattr(response, "media", None) or []:
        saved = await save_media(media, ".mp4")
        if saved:
            lines.append(f"[media]({store.public_base_url}/files/{saved})")

    return "\n\n" + "\n".join(lines) if lines else ""
