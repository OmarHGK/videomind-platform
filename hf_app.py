"""
VideoMind (Laqta) — Free Hugging Face Spaces Entry Point (Gradio SDK, 16 GB RAM Free — NO Docker Fee!)
Launches the full FastAPI backend + Creator Studio + Student Web Platform on port 7860.
"""

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND_DIR = ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("PORT", "7860")

import uvicorn
from main import app as fastapi_app  # noqa: E402

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "7860"))
    uvicorn.run(fastapi_app, host="0.0.0.0", port=port)
