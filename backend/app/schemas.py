"""Pydantic API Schemas for VideoMind Platform."""

from typing import Any, Optional
from pydantic import BaseModel, Field


class QuizSubmission(BaseModel):
    quiz_id: str
    selected_option: str
    lesson: str
    user_id: Optional[str] = None


class AskRequest(BaseModel):
    question: str
    concept_id: Optional[str] = None
    lesson: str
    user_id: Optional[str] = None


class UrlProcessRequest(BaseModel):
    url: str
    title: str = Field(default="", max_length=200)
    subject: str = Field(default="Biology", max_length=120)
    chapter: str = Field(default="Module 1", max_length=180)
    instructor: str = Field(default="Instructor", max_length=120)
    recap_language: str = Field(default="auto")  # auto | en | ar


class RuntimeSettingsUpdate(BaseModel):
    groq_api_key: Optional[str] = None
    gemini_api_key: Optional[str] = None


class ConceptUpdateRequest(BaseModel):
    title: Optional[str] = None
    subtitle: Optional[str] = None
    key_takeaways: Optional[list[str]] = None
    quiz_question: Optional[str] = None
    quiz_options: Optional[list[dict[str, Any]]] = None
    quiz_correct_option: Optional[str] = None
