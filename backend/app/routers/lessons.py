"""
VideoMind Platform — Student Learning & Host-App Integration API Router
Multi-user ready (accepts X-User-Id header or user_id query/body param).

Endpoints:
  GET  /api/lessons
  GET  /api/tree?lesson=...
  GET  /api/feed?lesson=...&mode=all|weak
  POST /api/quiz/submit
  POST /api/qa/ask
  POST /api/reset?lesson=...
  GET  /api/progress           (Host-App summary of mastery across all lessons)
"""

import json
from typing import Any, Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Concept, Lesson, Quiz, QuizAttempt, RagChunk, StudentMastery
from app.rag import answer_question_grounded
from app.schemas import AskRequest, QuizSubmission

router = APIRouter(prefix="/api", tags=["Student Learning"])

DEFAULT_USER = "demo-student"
DEFAULT_MASTERY = 0.50


def _resolve_user(user_id_param: Optional[str], x_user_id: Optional[str]) -> str:
    uid = (user_id_param or x_user_id or DEFAULT_USER).strip()
    return uid or DEFAULT_USER


def _mastery_status(score: float) -> str:
    if score >= 0.75:
        return "mastered"
    if score < 0.45:
        return "weak"
    return "in_progress"


def _loads(raw: str | None, fallback: Any) -> Any:
    if not raw:
        return fallback
    try:
        return json.loads(raw)
    except Exception:
        return fallback


def _get_or_init_mastery_map(
    db: Session, user_id: str, lesson_id: str, concepts: list[Concept]
) -> dict[str, StudentMastery]:
    rows = (
        db.query(StudentMastery)
        .filter(StudentMastery.user_id == user_id, StudentMastery.lesson_id == lesson_id)
        .all()
    )
    by_cid = {r.concept_id: r for r in rows}
    created = False
    for c in concepts:
        if c.id not in by_cid:
            row = StudentMastery(
                user_id=user_id,
                lesson_id=lesson_id,
                concept_id=c.id,
                score=DEFAULT_MASTERY,
                is_weak=False,
            )
            db.add(row)
            by_cid[c.id] = row
            created = True
    if created:
        db.commit()
    return by_cid


def _resolve_lesson(db: Session, lesson_id: Optional[str]) -> Lesson:
    if lesson_id:
        lesson = db.query(Lesson).filter(Lesson.id == lesson_id).first()
        if lesson:
            return lesson
    lesson = db.query(Lesson).filter(Lesson.status == "ready").order_by(Lesson.created_at.desc()).first()
    if not lesson:
        raise HTTPException(status_code=404, detail="No ready lessons found. Upload a video in Creator Studio!")
    return lesson


@router.get("/lessons")
def list_lessons(
    user_id: Optional[str] = None,
    x_user_id: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    uid = _resolve_user(user_id, x_user_id)
    lessons = db.query(Lesson).order_by(Lesson.created_at.desc()).all()
    out = []
    for l in lessons:
        concepts = db.query(Concept).filter(Concept.lesson_id == l.id).all()
        m_rows = (
            db.query(StudentMastery)
            .filter(StudentMastery.user_id == uid, StudentMastery.lesson_id == l.id)
            .all()
        )
        m_by_c = {m.concept_id: m for m in m_rows}
        avg = (
            round(
                sum((m_by_c[c.id].score if c.id in m_by_c else DEFAULT_MASTERY) for c in concepts)
                / max(1, len(concepts)),
                2,
            )
            if concepts
            else 0.0
        )
        weak_count = sum(1 for m in m_rows if m.is_weak)
        out.append(
            {
                "id": l.id,
                "title": l.title,
                "topic": l.topic,
                "subject": l.subject,
                "chapter": l.chapter,
                "instructor": l.instructor,
                "language": l.language,
                "mode_label": l.mode_label,
                "source_label": l.source_label,
                "status": l.status,
                "concept_count": len(concepts),
                "average_mastery": avg,
                "weak_count": weak_count,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
        )
    default_id = next((x["id"] for x in out if x["status"] == "ready"), out[0]["id"] if out else None)
    return {"user_id": uid, "default_lesson": default_id, "lessons": out}


@router.get("/progress")
def get_host_app_progress(
    user_id: Optional[str] = None,
    x_user_id: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    """Lightweight summary endpoint designed for the Host Mobile App dashboard."""
    uid = _resolve_user(user_id, x_user_id)
    ready_lessons = db.query(Lesson).filter(Lesson.status == "ready").all()
    total_concepts = 0
    mastered_concepts = 0
    weak_concepts = 0
    for l in ready_lessons:
        concepts = db.query(Concept).filter(Concept.lesson_id == l.id).all()
        total_concepts += len(concepts)
        m_rows = (
            db.query(StudentMastery)
            .filter(StudentMastery.user_id == uid, StudentMastery.lesson_id == l.id)
            .all()
        )
        for m in m_rows:
            if m.score >= 0.75:
                mastered_concepts += 1
            if m.is_weak:
                weak_concepts += 1
    return {
        "user_id": uid,
        "ready_lessons": len(ready_lessons),
        "total_concepts": total_concepts,
        "mastered_concepts": mastered_concepts,
        "weak_concepts": weak_concepts,
        "overall_mastery_pct": int(round((mastered_concepts / max(1, total_concepts)) * 100)),
    }


@router.get("/tree")
def get_concept_tree(
    lesson: Optional[str] = None,
    user_id: Optional[str] = None,
    x_user_id: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    uid = _resolve_user(user_id, x_user_id)
    l = _resolve_lesson(db, lesson)
    concepts = (
        db.query(Concept)
        .filter(Concept.lesson_id == l.id)
        .order_by(Concept.order_index.asc())
        .all()
    )
    m_map = _get_or_init_mastery_map(db, uid, l.id, concepts)

    nodes = []
    for c in concepts:
        m = m_map[c.id]
        score = round(float(m.score), 2)
        takeaways = _loads(c.key_takeaways_json, [])
        nodes.append(
            {
                "id": c.id,
                "order_index": c.order_index,
                "title": c.title,
                "subtitle": c.subtitle,
                "page": c.page_label,
                "time_range": c.time_range,
                "duration_sec": c.duration_sec,
                "mastery": score,
                "status": _mastery_status(score),
                "is_weak": bool(m.is_weak),
                "key_takeaways": takeaways,
                "textbook_excerpt": " • ".join(takeaways),
                "source_type": c.source_type,
                "has_recap_video": bool(c.recap_video_url),
            }
        )

    avg_mastery = round(sum(n["mastery"] for n in nodes) / max(1, len(nodes)), 2)
    return {
        "user_id": uid,
        "lesson_id": l.id,
        "meta": {
            "lesson_id": l.id,
            "title": l.title,
            "subject": l.subject,
            "chapter": l.chapter,
            "topic": l.topic,
            "instructor": l.instructor,
            "language": l.language,
            "mode_label": l.mode_label,
            "source_label": l.source_label,
            "quick_prompts": _loads(l.quick_prompts_json, []),
        },
        "average_mastery": avg_mastery,
        "concepts": nodes,
    }


@router.get("/feed")
def get_adaptive_feed(
    mode: str = "all",
    lesson: Optional[str] = None,
    user_id: Optional[str] = None,
    x_user_id: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    uid = _resolve_user(user_id, x_user_id)
    l = _resolve_lesson(db, lesson)
    concepts = (
        db.query(Concept)
        .filter(Concept.lesson_id == l.id)
        .order_by(Concept.order_index.asc())
        .all()
    )
    m_map = _get_or_init_mastery_map(db, uid, l.id, concepts)

    quizzes = db.query(Quiz).filter(Quiz.lesson_id == l.id).all()
    quiz_by_cid = {q.concept_id: q for q in quizzes}

    # Latest attempt per quiz for this user
    attempts = (
        db.query(QuizAttempt)
        .filter(QuizAttempt.user_id == uid, QuizAttempt.lesson_id == l.id)
        .order_by(QuizAttempt.created_at.asc())
        .all()
    )
    latest_attempt: dict[str, dict[str, Any]] = {}
    for a in attempts:
        q = quiz_by_cid.get(a.concept_id)
        latest_attempt[a.quiz_id] = {
            "selected_option": a.selected_option,
            "correct_option": q.correct_option if q else "",
            "is_correct": bool(a.is_correct),
            "explanation": a.explanation,
        }

    weak_count = sum(1 for m in m_map.values() if m.is_weak)
    feed_items: list[dict[str, Any]] = []

    for c in concepts:
        m = m_map[c.id]
        is_weak = bool(m.is_weak)
        score = round(float(m.score), 2)
        takeaways = _loads(c.key_takeaways_json, [])
        captions = _loads(c.captions_json, [])
        recap_data = _loads(c.recap_data_json, {})
        excerpt = " • ".join(takeaways)

        standard_reel = {
            "id": f"std-{c.id}",
            "concept_id": c.id,
            "variant": "standard",
            "source_type": c.source_type,
            "title": c.title,
            "subtitle": c.subtitle,
            "instructor": l.instructor,
            "time_range": c.time_range,
            "duration_sec": c.duration_sec,
            "video_url": c.standard_video_url,
            "badge": c.standard_badge or f"🎬 CLIP {c.order_index} · {c.time_range}",
            "key_takeaways": takeaways,
            "captions": captions,
        }

        recap_reel = {
            "id": c.recap_id or f"recap-{c.id}",
            "concept_id": c.id,
            "variant": "recap",
            "source_type": "ai_remotion",
            "title": c.recap_title or f"AI Recap: {c.title}",
            "duration_sec": c.recap_duration_sec,
            "video_url": c.recap_video_url,
            "badge": c.recap_badge or "🤖 AI ROBOT RECAP",
            "language": c.recap_language or "en",
            "key_takeaways": takeaways,
            "recap_data": recap_data,
        }

        q = quiz_by_cid.get(c.id)
        quiz_payload = (
            {
                "id": q.id,
                "concept_id": c.id,
                "source_label": q.source_label,
                "question": q.question,
                "options": _loads(q.options_json, []),
            }
            if q
            else None
        )

        if mode == "weak":
            if not is_weak:
                continue
            feed_items.append(
                {
                    "type": "reel",
                    "reel": recap_reel,
                    "concept_title": c.title,
                    "page": c.page_label,
                    "textbook_excerpt": excerpt,
                    "mastery": score,
                    "status": _mastery_status(score),
                }
            )
            if quiz_payload:
                feed_items.append(
                    {
                        "type": "quiz",
                        "quiz": quiz_payload,
                        "concept_title": c.title,
                        "previous_attempt": latest_attempt.get(q.id),
                    }
                )
            continue

        # Standard flow: Teacher Clip -> Mini-Quiz -> Auto-Injected AI Recap (if weak)
        feed_items.append(
            {
                "type": "reel",
                "reel": standard_reel,
                "concept_title": c.title,
                "page": c.page_label,
                "textbook_excerpt": excerpt,
                "mastery": score,
                "status": _mastery_status(score),
            }
        )
        if quiz_payload:
            feed_items.append(
                {
                    "type": "quiz",
                    "quiz": quiz_payload,
                    "concept_title": c.title,
                    "previous_attempt": latest_attempt.get(q.id),
                }
            )
        if is_weak:
            feed_items.append(
                {
                    "type": "reel",
                    "reel": recap_reel,
                    "concept_title": c.title,
                    "page": c.page_label,
                    "textbook_excerpt": excerpt,
                    "mastery": score,
                    "status": _mastery_status(score),
                    "injected_reason": "Auto-injected AI Robot Explanation because you missed the mini-quiz",
                }
            )

    return {
        "user_id": uid,
        "lesson_id": l.id,
        "mode": mode,
        "total_items": len(feed_items),
        "weak_count": weak_count,
        "items": feed_items,
    }


@router.post("/quiz/submit")
def submit_quiz(
    payload: QuizSubmission,
    x_user_id: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    uid = _resolve_user(payload.user_id, x_user_id)
    quiz = db.query(Quiz).filter(Quiz.id == payload.quiz_id).first()
    if not quiz:
        raise HTTPException(status_code=404, detail="Quiz not found")

    is_correct = payload.selected_option == quiz.correct_option
    mastery = (
        db.query(StudentMastery)
        .filter(
            StudentMastery.user_id == uid,
            StudentMastery.lesson_id == quiz.lesson_id,
            StudentMastery.concept_id == quiz.concept_id,
        )
        .first()
    )
    if not mastery:
        mastery = StudentMastery(
            user_id=uid,
            lesson_id=quiz.lesson_id,
            concept_id=quiz.concept_id,
            score=DEFAULT_MASTERY,
            is_weak=False,
        )
        db.add(mastery)

    old_score = round(float(mastery.score), 2)
    if is_correct:
        new_score = min(1.0, round(old_score + 0.30, 2))
        mastery.is_weak = False
        recap_injected = False
    else:
        new_score = max(0.10, round(old_score - 0.30, 2))
        mastery.is_weak = True
        recap_injected = True
    mastery.score = new_score

    opt_fb = _loads(quiz.option_feedback_json, {})
    explanation = opt_fb.get(payload.selected_option) or quiz.explanation or (
        "Correct! Concept mastery increased." if is_correct else "Not quite — watch the AI Recap below to lock this in!"
    )

    attempt = QuizAttempt(
        user_id=uid,
        lesson_id=quiz.lesson_id,
        quiz_id=quiz.id,
        concept_id=quiz.concept_id,
        selected_option=payload.selected_option,
        is_correct=is_correct,
        explanation=explanation,
    )
    db.add(attempt)
    db.commit()

    return {
        "user_id": uid,
        "lesson_id": quiz.lesson_id,
        "quiz_id": quiz.id,
        "concept_id": quiz.concept_id,
        "is_correct": is_correct,
        "correct_option": quiz.correct_option,
        "explanation": explanation,
        "old_mastery": old_score,
        "new_mastery": new_score,
        "status": _mastery_status(new_score),
        "recap_injected": recap_injected,
    }


@router.post("/qa/ask")
async def ask_question(
    payload: AskRequest,
    x_user_id: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    query = payload.question.strip()
    if not query:
        raise HTTPException(status_code=400, detail="Question cannot be empty")

    l = _resolve_lesson(db, payload.lesson)
    db_chunks = db.query(RagChunk).filter(RagChunk.lesson_id == l.id).all()
    chunks = [
        {
            "id": c.id,
            "concept_id": c.concept_id,
            "page_label": c.page_label,
            "heading": c.heading,
            "keywords": c.keywords,
            "exact_quote": c.exact_quote,
            "answer": c.answer,
        }
        for c in db_chunks
    ]
    return await answer_question_grounded(
        question=query,
        lesson_title=l.topic or l.title,
        chapter=l.chapter,
        chunks=chunks,
        concept_id=payload.concept_id,
    )


@router.post("/reset")
def reset_user_progress(
    lesson: Optional[str] = None,
    user_id: Optional[str] = None,
    x_user_id: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    uid = _resolve_user(user_id, x_user_id)
    q_m = db.query(StudentMastery).filter(StudentMastery.user_id == uid)
    q_a = db.query(QuizAttempt).filter(QuizAttempt.user_id == uid)
    if lesson:
        q_m = q_m.filter(StudentMastery.lesson_id == lesson)
        q_a = q_a.filter(QuizAttempt.lesson_id == lesson)
    q_m.delete()
    q_a.delete()
    db.commit()
    return {"status": "reset", "user_id": uid, "lesson": lesson or "all"}
