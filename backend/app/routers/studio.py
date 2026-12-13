"""
VideoMind Platform — Creator Studio & Zero-Manual Auto-Processing API Router
Allows uploading any lecture video OR pasting a YouTube/video URL to automatically
transcribe, segment into concepts, generate quizzes, render AI Robot Recaps, and publish!
"""

import json
import re
import shutil
import uuid
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.config import LESSONS_MEDIA_DIR, UPLOADS_DIR, get_runtime_keys, save_runtime_keys
from app.database import get_db
from app.models import Concept, Lesson, ProcessingJob, Quiz
from app.pipeline.worker import run_processing_job
from app.schemas import ConceptUpdateRequest, RuntimeSettingsUpdate, UrlProcessRequest

router = APIRouter(prefix="/api/studio", tags=["Creator Studio & Pipeline"])


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    slug = slug[:40] if slug else "lesson"
    return f"{slug}-{uuid.uuid4().hex[:6]}"


@router.get("/status")
def studio_status(db: Session = Depends(get_db)):
    keys = get_runtime_keys()
    jobs_total = db.query(ProcessingJob).count()
    jobs_running = db.query(ProcessingJob).filter(ProcessingJob.status.in_(["queued", "running"])).count()
    lessons_ready = db.query(Lesson).filter(Lesson.status == "ready").count()
    return {
        "groq_configured": bool(keys["groq_api_key"]),
        "gemini_configured": bool(keys["gemini_api_key"]),
        "groq_whisper_model": keys["groq_whisper_model"],
        "gemini_model": keys["gemini_model"],
        "skip_remotion_render": keys["skip_remotion_render"],
        "lessons_ready": lessons_ready,
        "jobs_total": jobs_total,
        "jobs_running": jobs_running,
    }


@router.post("/settings")
def update_studio_settings(payload: RuntimeSettingsUpdate):
    save_runtime_keys(groq_api_key=payload.groq_api_key, gemini_api_key=payload.gemini_api_key)
    keys = get_runtime_keys()
    return {
        "status": "saved",
        "groq_configured": bool(keys["groq_api_key"]),
        "gemini_configured": bool(keys["gemini_api_key"]),
    }


@router.post("/upload")
async def upload_and_process_video(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    title: str = Form(default=""),
    subject: str = Form(default="Biology"),
    chapter: str = Form(default="Module 1"),
    instructor: str = Form(default="Instructor"),
    recap_language: str = Form(default="auto"),
    db: Session = Depends(get_db),
):
    filename = file.filename or "lecture.mp4"
    ext = Path(filename).suffix.lower() or ".mp4"
    if ext not in {".mp4", ".mov", ".mkv", ".webm", ".m4v", ".avi"}:
        raise HTTPException(status_code=400, detail=f"Unsupported video format: {ext}")

    clean_title = title.strip() or Path(filename).stem.replace("_", " ").replace("-", " ").title()
    lesson_id = _slugify(clean_title)
    job_id = f"job-{uuid.uuid4().hex[:10]}"

    upload_path = UPLOADS_DIR / f"{lesson_id}{ext}"
    with open(upload_path, "wb") as out_f:
        shutil.copyfileobj(file.file, out_f)

    lesson = Lesson(
        id=lesson_id,
        title=clean_title,
        subject=subject.strip() or "General",
        chapter=chapter.strip() or "Module 1",
        topic=clean_title,
        instructor=instructor.strip() or "Instructor",
        language=recap_language if recap_language in ("en", "ar") else "bilingual",
        source_label=f"Uploaded video ({filename})",
        status="processing",
    )
    job = ProcessingJob(
        id=job_id,
        lesson_id=lesson_id,
        title=clean_title,
        source_type="upload",
        source_ref=str(upload_path),
        recap_language=recap_language,
        status="queued",
        progress_pct=2,
        current_step="Video uploaded — starting automatic pipeline...",
        logs_json=json.dumps(["Video file saved to storage.", "Queued for automatic AI processing."]),
    )
    db.add(lesson)
    db.add(job)
    db.commit()

    background_tasks.add_task(run_processing_job, job_id)
    return {
        "job_id": job_id,
        "lesson_id": lesson_id,
        "status": "queued",
        "message": "Upload complete! Automatic processing has started.",
    }


@router.post("/from-url")
async def process_from_url(
    payload: UrlProcessRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    url = payload.url.strip()
    if not url.startswith(("http://", "https://")):
        raise HTTPException(status_code=400, detail="Please enter a valid http/https video or YouTube URL.")

    clean_title = payload.title.strip() or "Auto-Ingested Video Lesson"
    lesson_id = _slugify(clean_title)
    job_id = f"job-{uuid.uuid4().hex[:10]}"

    lesson = Lesson(
        id=lesson_id,
        title=clean_title,
        subject=payload.subject.strip() or "General",
        chapter=payload.chapter.strip() or "Module 1",
        topic=clean_title,
        instructor=payload.instructor.strip() or "Instructor",
        language=payload.recap_language if payload.recap_language in ("en", "ar") else "bilingual",
        source_label=f"Video URL ({url[:60]})",
        status="processing",
    )
    job = ProcessingJob(
        id=job_id,
        lesson_id=lesson_id,
        title=clean_title,
        source_type="youtube_url",
        source_ref=url,
        recap_language=payload.recap_language,
        status="queued",
        progress_pct=2,
        current_step="Queued — downloading video from URL...",
        logs_json=json.dumps([f"Received video URL: {url}", "Queued for automatic download & AI processing."]),
    )
    db.add(lesson)
    db.add(job)
    db.commit()

    background_tasks.add_task(run_processing_job, job_id)
    return {
        "job_id": job_id,
        "lesson_id": lesson_id,
        "status": "queued",
        "message": "Video URL queued! Automatic download and processing has started.",
    }


@router.get("/jobs")
def list_jobs(db: Session = Depends(get_db)):
    jobs = db.query(ProcessingJob).order_by(ProcessingJob.created_at.desc()).limit(30).all()
    return {
        "jobs": [
            {
                "id": j.id,
                "lesson_id": j.lesson_id,
                "title": j.title,
                "source_type": j.source_type,
                "recap_language": j.recap_language,
                "status": j.status,
                "progress_pct": j.progress_pct,
                "current_step": j.current_step,
                "logs": json.loads(j.logs_json or "[]"),
                "error_message": j.error_message,
                "created_at": j.created_at.isoformat() if j.created_at else None,
                "updated_at": j.updated_at.isoformat() if j.updated_at else None,
            }
            for j in jobs
        ]
    }


@router.get("/jobs/{job_id}")
def get_job(job_id: str, db: Session = Depends(get_db)):
    j = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
    if not j:
        raise HTTPException(status_code=404, detail="Job not found")
    return {
        "id": j.id,
        "lesson_id": j.lesson_id,
        "title": j.title,
        "source_type": j.source_type,
        "recap_language": j.recap_language,
        "status": j.status,
        "progress_pct": j.progress_pct,
        "current_step": j.current_step,
        "logs": json.loads(j.logs_json or "[]"),
        "error_message": j.error_message,
        "created_at": j.created_at.isoformat() if j.created_at else None,
        "updated_at": j.updated_at.isoformat() if j.updated_at else None,
    }


@router.patch("/concepts/{concept_id}")
def edit_concept(concept_id: str, payload: ConceptUpdateRequest, db: Session = Depends(get_db)):
    c = db.query(Concept).filter(Concept.id == concept_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Concept not found")
    if payload.title is not None:
        c.title = payload.title.strip()
    if payload.subtitle is not None:
        c.subtitle = payload.subtitle.strip()
    if payload.key_takeaways is not None:
        c.key_takeaways_json = json.dumps(payload.key_takeaways, ensure_ascii=False)

    q = db.query(Quiz).filter(Quiz.concept_id == concept_id).first()
    if q:
        if payload.quiz_question is not None:
            q.question = payload.quiz_question.strip()
        if payload.quiz_options is not None:
            q.options_json = json.dumps(payload.quiz_options, ensure_ascii=False)
        if payload.quiz_correct_option is not None:
            q.correct_option = payload.quiz_correct_option.strip()
    db.commit()
    return {"status": "updated", "concept_id": concept_id}


@router.delete("/lessons/{lesson_id}")
def delete_lesson(lesson_id: str, db: Session = Depends(get_db)):
    l = db.query(Lesson).filter(Lesson.id == lesson_id).first()
    if not l:
        raise HTTPException(status_code=404, detail="Lesson not found")
    db.delete(l)
    db.commit()
    # Clean up lesson media folder if present
    media_dir = LESSONS_MEDIA_DIR / lesson_id
    if media_dir.exists():
        shutil.rmtree(media_dir, ignore_errors=True)
    return {"status": "deleted", "lesson_id": lesson_id}
