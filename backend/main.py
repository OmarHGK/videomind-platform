"""
VideoMind Platform — Unified FastAPI Server
Serves:
  1. Student Learning & Host-App Integration API (/api/*)
  2. Creator Studio & Zero-Manual Auto-Processing API (/api/studio/*)
  3. Streamable Lesson Clips & AI Recap MP4s (/media/*)
  4. Unified Web Platform UI (/)
"""

from contextlib import asynccontextmanager
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import MEDIA_DIR, WEB_DIR
from app.database import SessionLocal, init_db
from app.routers import lessons, studio
from app.seed import seed_initial_lessons


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        seed_initial_lessons(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="VideoMind (Laqta) Platform API",
    version="1.0.0",
    description="Zero-manual adaptive micro-learning video platform (Web + Embeddable Mobile APK)",
    lifespan=lifespan,
)

# Open CORS so Android APK, Expo Go, Web Platform, and any Host App can connect cleanly
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "videomind-platform", "version": "1.0.0"}


app.include_router(lessons.router)
app.include_router(studio.router)

# Serve sliced clips & rendered AI Recap MP4s
app.mount("/media", StaticFiles(directory=str(MEDIA_DIR)), name="media")

# Serve Unified Web Platform (Studio + Student Web App)
if WEB_DIR.exists():
    app.mount("/", StaticFiles(directory=str(WEB_DIR), html=True), name="web")


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    print("\n============================================================")
    print("  VideoMind (Laqta) Full Platform Running!")
    print(f"  Web Platform (Studio + Student): http://127.0.0.1:{port}")
    print(f"  Swagger API Docs:                http://127.0.0.1:{port}/docs")
    print("============================================================\n")
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)
