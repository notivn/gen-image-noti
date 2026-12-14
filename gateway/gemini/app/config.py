import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent


def _bool(name: str, default: bool = False) -> bool:
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


class Settings:
    secure_1psid: str = os.getenv("GEMINI_1PSID", "").strip()
    secure_1psidts: str = os.getenv("GEMINI_1PSIDTS", "").strip()
    proxy: str | None = os.getenv("GEMINI_PROXY", "").strip() or None

    api_keys: set[str] = {k.strip() for k in os.getenv("API_KEYS", "").split(",") if k.strip()}
    default_model: str | None = os.getenv("DEFAULT_MODEL", "").strip() or None
    public_base_url: str = os.getenv("PUBLIC_BASE_URL", "http://127.0.0.1:22222").rstrip("/")

    host: str = os.getenv("HOST", "0.0.0.0")
    port: int = int(os.getenv("PORT", "22222"))

    # ---- PostgreSQL: noi extension day cookie len ----
    database_url: str = os.getenv("DATABASE_URL", "").strip()
    database_enabled: bool = _bool("DATABASE_ENABLED", False)
    database_account: str = os.getenv("DATABASE_ACCOUNT", "default").strip() or "default"
    extension_token: str = os.getenv("EXTENSION_TOKEN", "").strip()

    admin_email: str = os.getenv("ADMIN_EMAIL", "admin@example.com").strip()
    admin_password: str = os.getenv("ADMIN_PASSWORD", "123456").strip()

    files_dir: Path = BASE_DIR / "data" / "images"
    uploads_dir: Path = BASE_DIR / "data" / "uploads"
    static_dir: Path = Path(__file__).resolve().parent / "static"

    request_timeout: int = int(os.getenv("REQUEST_TIMEOUT", "300"))

    # ---- Tao anh ----
    # So luot goi Gemini chay SONG SONG toi da khi client xin n > 1 anh. Quota cua
    # Gemini web tinh theo TAI KHOAN Google chu khong theo API key, nen ban song
    # song khong gioi han la duong nhanh nhat toi 429 (va bi chan tam thoi).
    gemini_image_concurrency: int = max(1, int(os.getenv("GEMINI_IMAGE_CONCURRENCY", "2")))
    # Moi luot tao anh chay o che do "chat tam thoi" (khong rac lich su tai khoan
    # Google). CHUA KIEM CHUNG duoc voi cookie that rang Gemini cho sinh anh trong
    # chat tam thoi hay khong - de tat duoc bang env de khoi phai sua code neu
    # ngoai doi tra ve "khong co anh sinh nao".
    gemini_image_temporary: bool = _bool("GEMINI_IMAGE_TEMPORARY", True)
    # GEN-IMAGE PATCH (2026-12-09): khi KHONG chay chat tam thoi, xoa hoi thoai
    # vua tao anh (best-effort) de lich su tai khoan Google khong day rac.
    gemini_image_delete_chat: bool = _bool("GEMINI_IMAGE_DELETE_CHAT", True)
    # GEN-IMAGE PATCH (2026-12-09): gioi han cho POST /v1/images/edits (anh tham chieu).
    # GEN-IMAGE PATCH (2026-12-12): 3 -> 8 cho Ghep UGC nhieu san pham (toi da 6 san pham
    # + nhan vat + anh nen; Gemini web nhan toi da 10 tep moi luot). Doi bang GEMINI_EDIT_MAX_IMAGES.
    edit_max_images: int = max(1, min(10, int(os.getenv("GEMINI_EDIT_MAX_IMAGES", "8"))))
    edit_max_image_bytes: int = 10 * 1024 * 1024


settings = Settings()
settings.files_dir.mkdir(parents=True, exist_ok=True)
settings.uploads_dir.mkdir(parents=True, exist_ok=True)

# gemini_webapi doc bien nay de luu cookie da refresh
os.environ.setdefault("GEMINI_COOKIE_PATH", str(BASE_DIR / "data" / "cookies"))
Path(os.environ["GEMINI_COOKIE_PATH"]).mkdir(parents=True, exist_ok=True)
