"""
VideoMind Platform — Configuration & Runtime Settings
Supports local SQLite + .env AND cloud deployment (Hugging Face Spaces + Supabase).
"""

import os
from pathlib import Path
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
PLATFORM_DIR = BACKEND_DIR.parent
REPO_ROOT = PLATFORM_DIR.parent

# Load .env if present
ENV_PATH = BACKEND_DIR / ".env"
if ENV_PATH.exists():
    load_dotenv(ENV_PATH, override=False)

DATA_DIR = Path(os.getenv("VIDEOMIND_DATA_DIR", str(PLATFORM_DIR / "data")))
MEDIA_DIR = Path(os.getenv("VIDEOMIND_MEDIA_DIR", str(PLATFORM_DIR / "media")))
UPLOADS_DIR = MEDIA_DIR / "uploads"
LESSONS_MEDIA_DIR = MEDIA_DIR / "lessons"
WEB_DIR = PLATFORM_DIR / "web"
RENDERER_DIR = PLATFORM_DIR / "renderer"
DEMO_DIR = REPO_ROOT / "demo"

for _d in (DATA_DIR, MEDIA_DIR, UPLOADS_DIR, LESSONS_MEDIA_DIR):
    _d.mkdir(parents=True, exist_ok=True)


def get_database_url() -> str:
    raw = os.getenv("DATABASE_URL", "").strip()
    if not raw:
        sqlite_path = (DATA_DIR / "videomind.db").as_posix()
        return f"sqlite:///{sqlite_path}"
    # Normalize postgres:// or postgresql:// to SQLAlchemy psycopg v3 dialect
    if raw.startswith("postgres://"):
        return raw.replace("postgres://", "postgresql+psycopg://", 1)
    if raw.startswith("postgresql://") and "+psycopg" not in raw:
        return raw.replace("postgresql://", "postgresql+psycopg://", 1)
    return raw


def get_runtime_keys() -> dict[str, str]:
    """Read API keys dynamically so keys saved from Studio Settings work immediately."""
    if ENV_PATH.exists():
        load_dotenv(ENV_PATH, override=True)
    return {
        "groq_api_key": os.getenv("GROQ_API_KEY", "").strip(),
        "gemini_api_key": os.getenv("GEMINI_API_KEY", "").strip(),
        "groq_whisper_model": os.getenv("GROQ_WHISPER_MODEL", "whisper-large-v3-turbo").strip(),
        "groq_chat_model": os.getenv("GROQ_CHAT_MODEL", "openai/gpt-oss-120b").strip(),
        "gemini_model": os.getenv("GEMINI_MODEL", "gemini-3.1-flash-lite-preview").strip(),
        "skip_remotion_render": os.getenv("SKIP_REMOTION_RENDER", "false").strip().lower() == "true",
    }


def save_runtime_keys(groq_api_key: str | None = None, gemini_api_key: str | None = None) -> None:
    """Persist API keys into platform/backend/.env and update process env."""
    existing: dict[str, str] = {}
    if ENV_PATH.exists():
        for line in ENV_PATH.read_text(encoding="utf-8").splitlines():
            line_s = line.strip()
            if not line_s or line_s.startswith("#") or "=" not in line_s:
                continue
            k, v = line_s.split("=", 1)
            existing[k.strip()] = v.strip()

    if groq_api_key is not None:
        existing["GROQ_API_KEY"] = groq_api_key.strip()
        os.environ["GROQ_API_KEY"] = groq_api_key.strip()
    if gemini_api_key is not None:
        existing["GEMINI_API_KEY"] = gemini_api_key.strip()
        os.environ["GEMINI_API_KEY"] = gemini_api_key.strip()

    lines = [f"{k}={v}" for k, v in existing.items()]
    ENV_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8")
