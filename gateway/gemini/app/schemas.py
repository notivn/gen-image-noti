from typing import Any, Literal

from pydantic import BaseModel, Field


class ChatMessage(BaseModel):
    role: Literal["system", "user", "assistant", "tool", "developer"]
    # str hoac list content-parts kieu OpenAI vision
    content: str | list[dict[str, Any]] | None = None
    name: str | None = None


class ChatCompletionRequest(BaseModel):
    model: str | None = None
    messages: list[ChatMessage]
    stream: bool = False
    # Cac tham so OpenAI khac duoc chap nhan nhung bo qua (web app khong ho tro)
    temperature: float | None = None
    top_p: float | None = None
    max_tokens: int | None = None
    user: str | None = None

    # Mo rong rieng cua gateway
    gem: str | None = Field(default=None, description="Gem id / ten gem lam system prompt")
    # None = theo cong tac "temporary mac dinh" cua gateway; client dat tuong minh
    # true/false thi thang cong tac. Request co session thi LUON False (xem main.py).
    temporary: bool | None = Field(default=None, description="Khong luu vao lich su Gemini")
    # Chon dich danh session chat dat ten de noi tiep hoi thoai cu. Cach khac:
    # ghep vao ten model dang "gemini-flash@ten-session" (cho client khong gui
    # duoc field ngoai chuan OpenAI).
    session: str | None = Field(default=None, description="Ten session chat dat ten")


class ImageGenerationRequest(BaseModel):
    """Body chuan OpenAI cho POST /v1/images/generations."""

    prompt: str
    model: str | None = None
    # Kep 1..4 o tang route: moi anh la mot luot goi Gemini web that.
    n: int = 1
    # Gemini web KHONG co tham so size/aspect_ratio - gia tri o day chi duoc chen
    # vao prompt duoi dang CAU CHU goi y, khong bao dam kich thuoc chinh xac.
    size: str | None = None
    response_format: Literal["b64_json", "url"] = "b64_json"
    user: str | None = None


class ModelCard(BaseModel):
    id: str
    object: str = "model"
    created: int = 0
    owned_by: str = "gemini"


class ModelList(BaseModel):
    object: str = "list"
    data: list[ModelCard]
