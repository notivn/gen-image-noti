"""Chuyen lich su message kieu OpenAI thanh mot prompt phang.

Tach ra tu GeminiService de moi provider dung chung. Logic giu nguyen byte-for-byte
so voi ban truoc khi refactor - doi mot chu o day la doi chat luong tra loi.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

from ..schemas import ChatMessage
from .media import save_data_url

logger = logging.getLogger("gemini-gateway")

ROLE_LABEL = {
    "system": "System",
    "developer": "System",
    "user": "User",
    "assistant": "Assistant",
    "tool": "Tool",
}


def extract_text(content: Any, files: list[Path]) -> str:
    """Lay phan text tu content; anh/file dinh kem duoc ghi ra dia va them vao `files`."""
    if content is None:
        return ""
    if isinstance(content, str):
        return content

    chunks: list[str] = []
    for part in content:
        if not isinstance(part, dict):
            chunks.append(str(part))
            continue
        ptype = part.get("type")
        if ptype in {"text", "input_text"}:
            chunks.append(part.get("text", ""))
        elif ptype in {"image_url", "input_image"}:
            raw = part.get("image_url") or part.get("image")
            url = raw.get("url") if isinstance(raw, dict) else raw
            saved = save_data_url(url)
            if saved is not None:
                files.append(saved)
            elif url:
                chunks.append(f"(anh tai: {url})")
        elif ptype in {"input_file", "file"}:
            blob = part.get("file") if isinstance(part.get("file"), dict) else part
            saved = save_data_url(blob.get("file_data") or blob.get("url"))
            if saved is not None:
                files.append(saved)
    return "\n".join(c for c in chunks if c)


def flatten_messages(messages: list[ChatMessage]) -> tuple[str, list[Path]]:
    """Ep lich su kieu OpenAI thanh mot prompt + danh sach file dinh kem."""
    files: list[Path] = []
    blocks: list[tuple[str, str]] = []

    for msg in messages:
        text = extract_text(msg.content, files)
        if text.strip():
            blocks.append((msg.role, text.strip()))

    if not blocks:
        return "", files

    # Chi mot luot -> gui prompt tho, chat luong tra loi tot hon
    if len(blocks) == 1:
        return blocks[0][1], files

    parts: list[str] = []
    for role, text in blocks[:-1]:
        parts.append(f"[{ROLE_LABEL.get(role, role.title())}]\n{text}")

    last_role, last_text = blocks[-1]
    label = ROLE_LABEL.get(last_role, last_role.title())
    if last_role in {"user", "tool"}:
        parts.append(
            "Tren day la lich su hoi thoai. Hay tra loi tin nhan cuoi cung duoi day, "
            f"khong lap lai lich su.\n\n[{label}]\n{last_text}"
        )
    else:
        parts.append(f"[{label}]\n{last_text}")

    return "\n\n".join(parts), files
