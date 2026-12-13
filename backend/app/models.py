"""
VideoMind Platform — SQLAlchemy Relational Models
Covers Lessons, Concepts, Quizzes, Grounded RAG Chunks, Multi-User Mastery,
Quiz Attempts, and Automated Background Processing Jobs.
"""

from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Lesson(Base):
    __tablename__ = "lessons"

    id = Column(String(120), primary_key=True)
    title = Column(String(255), nullable=False)
    subject = Column(String(160), default="General")
    chapter = Column(String(255), default="Module 1")
    topic = Column(String(255), nullable=False)
    instructor = Column(String(160), default="Instructor")
    language = Column(String(32), default="en")  # en | ar | bilingual
    mode_label = Column(String(160), default="Hybrid · Real Teacher Clips + AI Robot Recaps")
    source_label = Column(String(255), default="")
    status = Column(String(32), default="ready")  # processing | ready | failed
    quick_prompts_json = Column(Text, default="[]")
    created_at = Column(DateTime(timezone=True), default=_utcnow)

    concepts = relationship(
        "Concept",
        back_populates="lesson",
        cascade="all, delete-orphan",
        order_by="Concept.order_index",
    )
    quizzes = relationship("Quiz", back_populates="lesson", cascade="all, delete-orphan")
    rag_chunks = relationship("RagChunk", back_populates="lesson", cascade="all, delete-orphan")


class Concept(Base):
    __tablename__ = "concepts"

    id = Column(String(160), primary_key=True)
    lesson_id = Column(String(120), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False, index=True)
    order_index = Column(Integer, default=1)
    title = Column(String(255), nullable=False)
    subtitle = Column(String(255), default="")
    page_label = Column(String(120), default="")
    time_range = Column(String(64), default="")
    start_sec = Column(Float, default=0.0)
    end_sec = Column(Float, default=0.0)
    duration_sec = Column(Integer, default=30)
    source_type = Column(String(32), default="video_segment")  # video_segment | ai_remotion
    standard_video_url = Column(String(500), default="")
    standard_badge = Column(String(160), default="")
    key_takeaways_json = Column(Text, default="[]")
    captions_json = Column(Text, default="[]")

    # AI Recap Reel fields
    recap_id = Column(String(160), default="")
    recap_title = Column(String(255), default="")
    recap_badge = Column(String(160), default="🤖 AI ROBOT RECAP")
    recap_video_url = Column(String(500), default="")
    recap_duration_sec = Column(Integer, default=22)
    recap_language = Column(String(16), default="en")
    recap_data_json = Column(Text, default="{}")  # cards, beats, exam_rule (fallback visual recap too!)

    lesson = relationship("Lesson", back_populates="concepts")


class Quiz(Base):
    __tablename__ = "quizzes"

    id = Column(String(160), primary_key=True)
    lesson_id = Column(String(120), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False, index=True)
    concept_id = Column(String(160), ForeignKey("concepts.id", ondelete="CASCADE"), nullable=False, index=True)
    source_label = Column(String(200), default="Mini-Quiz")
    question = Column(Text, nullable=False)
    options_json = Column(Text, nullable=False)  # [{id, text}, ...]
    correct_option = Column(String(16), nullable=False)
    option_feedback_json = Column(Text, default="{}")
    explanation = Column(Text, default="")

    lesson = relationship("Lesson", back_populates="quizzes")


class RagChunk(Base):
    __tablename__ = "rag_chunks"

    id = Column(String(160), primary_key=True)
    lesson_id = Column(String(120), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False, index=True)
    concept_id = Column(String(160), nullable=False, index=True)
    page_label = Column(String(120), default="")
    heading = Column(String(255), default="")
    keywords = Column(Text, default="")
    exact_quote = Column(Text, default="")
    answer = Column(Text, default="")

    lesson = relationship("Lesson", back_populates="rag_chunks")


class StudentMastery(Base):
    __tablename__ = "student_mastery"
    __table_args__ = (UniqueConstraint("user_id", "lesson_id", "concept_id", name="uq_user_lesson_concept"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String(120), nullable=False, index=True)
    lesson_id = Column(String(120), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False, index=True)
    concept_id = Column(String(160), ForeignKey("concepts.id", ondelete="CASCADE"), nullable=False, index=True)
    score = Column(Float, default=0.50)
    is_weak = Column(Boolean, default=False)
    updated_at = Column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class QuizAttempt(Base):
    __tablename__ = "quiz_attempts"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String(120), nullable=False, index=True)
    lesson_id = Column(String(120), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False, index=True)
    quiz_id = Column(String(160), ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False, index=True)
    concept_id = Column(String(160), nullable=False)
    selected_option = Column(String(16), nullable=False)
    is_correct = Column(Boolean, default=False)
    explanation = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), default=_utcnow)


class ProcessingJob(Base):
    __tablename__ = "processing_jobs"

    id = Column(String(120), primary_key=True)
    lesson_id = Column(String(120), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    source_type = Column(String(32), default="upload")  # upload | youtube_url
    source_ref = Column(Text, default="")
    recap_language = Column(String(16), default="auto")  # auto | en | ar
    status = Column(String(32), default="queued")  # queued | running | completed | failed
    progress_pct = Column(Integer, default=0)
    current_step = Column(String(255), default="Queued for processing")
    logs_json = Column(Text, default="[]")
    error_message = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), default=_utcnow)
    updated_at = Column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)
