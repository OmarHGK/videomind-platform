"""
VideoMind Automated Pipeline — Multimodal Concept Tree & Quiz Builder
Uses Google Gemini Free API (gemini-2.5-flash) to read the timestamped transcript +
sampled slide/board frames and automatically generate:
  - Atomic concept segments [start_sec, end_sec] (filtering intros/cutoffs)
  - Concise key takeaways
  - Exam-style Mini-Quizzes with per-option wrong-answer misconception feedback
  - Simplified 3-beat AI Recap visual board specs (English LTR or Egyptian Arabic RTL!)
  - Grounded bilingual RAG Q&A chunks
"""

import json
import re
from typing import Any

import httpx

from app.config import get_runtime_keys


def _detect_target_recap_language(recap_language: str, transcript_lang: str, sample_text: str) -> str:
    if recap_language in ("en", "ar"):
        return recap_language
    # Auto-detect: if transcript is predominantly Arabic characters, use Egyptian Arabic recaps!
    ar_chars = len(re.findall(r"[\u0600-\u06ff]", sample_text))
    en_chars = len(re.findall(r"[A-Za-z]", sample_text))
    if transcript_lang.lower().startswith("ar") and ar_chars > en_chars * 1.4:
        return "ar"
    return "en"


def _format_transcript_for_llm(segments: list[dict[str, Any]], max_chars: int = 24000) -> str:
    lines = []
    total = 0
    for seg in segments:
        line = f"[{seg['start']:.1f}s - {seg['end']:.1f}s] {seg['text']}"
        if total + len(line) > max_chars:
            break
        lines.append(line)
        total += len(line) + 1
    return "\n".join(lines)


def build_concept_tree_gemini(
    transcript: dict[str, Any],
    keyframes: list[dict[str, Any]],
    duration_sec: float,
    title: str,
    subject: str,
    chapter: str,
    instructor: str,
    recap_language: str = "auto",
) -> dict[str, Any]:
    keys = get_runtime_keys()
    api_key = keys["gemini_api_key"]
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY is not set. Add your free Google Gemini API key in Studio Settings "
            "(https://aistudio.google.com/apikey)."
        )

    target_lang = _detect_target_recap_language(
        recap_language,
        transcript.get("language", "en"),
        transcript.get("full_text", "")[:2500],
    )

    transcript_text = _format_transcript_for_llm(transcript.get("segments") or [])
    if not transcript_text.strip():
        raise RuntimeError("Transcript is empty — cannot build concept tree.")

    # Decide smart target concept count based on lecture length
    min_concepts = 2 if duration_sec < 120 else 3
    max_concepts = min(10, max(3, int(duration_sec // 55) + 1))

    lang_instruction = (
        "Write the `recap_reel` narration beats, chalkboard cards, headline, subline, and exam_rule in "
        "clear, friendly EGYPTIAN ARABIC (العامية المصرية التعليمية) while keeping key scientific terms accurate. "
        "Write quiz questions and key_takeaways in the primary language of the lecture."
        if target_lang == "ar"
        else "Write the `recap_reel` narration beats, chalkboard cards, headline, subline, exam_rule, "
        "key_takeaways, and quiz questions in crisp, exam-ready ENGLISH (even if the teacher mixes Arabic & English, "
        "you may include Arabic keywords in rag_chunk.keywords for bilingual Q&A search)."
    )

    system_prompt = f"""You are VideoMind's expert educational curriculum architect.
Analyze the timestamped lecture transcript (total duration: {duration_sec:.1f} seconds) and the sampled lecture slide frames.

Metadata:
- Title: {title}
- Subject: {subject}
- Chapter: {chapter}
- Instructor: {instructor}
- Target AI Recap Language: {target_lang}

Instructions:
1. Split the lecture into {min_concepts} to {max_concepts} atomic, self-contained micro-concepts.
2. Each concept MUST have accurate `start_sec` and `end_sec` within [0.0, {duration_sec:.1f}], snapped to natural pauses/topic boundaries (minimum 15 seconds per concept, skip greetings/filler/cutoffs).
3. {lang_instruction}
4. Every concept MUST have:
   - `title`, `subtitle`, `key_takeaways` (3 concise bullets)
   - `quiz`: 1 sharp exam-style MCQ with 4 options (`a`, `b`, `c`, `d`), `correct_option`, and `option_feedback` explaining WHY each specific choice is right or wrong.
   - `recap_reel`: A simplified 3-beat "exam-trick" explanation for students who miss the quiz, with:
     - `title`, `headline` (short, <=38 chars), `subline` (short, <=55 chars), `exam_rule` (short memorable rule, <=80 chars)
     - `cards`: EXACTLY 3 cards (`icon` single emoji, `badge` <=16 chars, `label` <=36 chars, `detail` <=95 chars, `accent` hex from ["#38bdf8", "#fde047", "#4ade80", "#f87171"])
     - `beats`: EXACTLY 3 spoken sentences (`text`, `robot_mood` from ["friendly", "curious", "worried", "excited"]), 12–22 words each so the recap stays ~18–26 seconds total.
   - `rag_chunk`: `heading`, `keywords` (include BOTH English and Arabic search terms!), `exact_quote`, `answer`.
5. Include 4 `quick_prompts` (short questions a student might ask about this lesson).

Return STRICT JSON matching this exact structure (no markdown fences):
{{
  "lesson_title": "...",
  "detected_language": "{target_lang}",
  "quick_prompts": ["...", "...", "...", "..."],
  "concepts": [
    {{
      "slug": "short-kebab-id",
      "title": "...",
      "subtitle": "...",
      "start_sec": 0.0,
      "end_sec": 45.0,
      "key_takeaways": ["...", "...", "..."],
      "quiz": {{
        "question": "...",
        "options": [
          {{"id": "a", "text": "..."}},
          {{"id": "b", "text": "..."}},
          {{"id": "c", "text": "..."}},
          {{"id": "d", "text": "..."}}
        ],
        "correct_option": "b",
        "option_feedback": {{
          "a": "...",
          "b": "...",
          "c": "...",
          "d": "..."
        }}
      }},
      "recap_reel": {{
        "title": "...",
        "language": "{target_lang}",
        "headline": "...",
        "subline": "...",
        "exam_rule": "...",
        "cards": [
          {{"icon": "⚡", "badge": "STEP 1", "label": "...", "detail": "...", "accent": "#38bdf8"}},
          {{"icon": "🔬", "badge": "STEP 2", "label": "...", "detail": "...", "accent": "#fde047"}},
          {{"icon": "✅", "badge": "EXAM KEY", "label": "...", "detail": "...", "accent": "#4ade80"}}
        ],
        "beats": [
          {{"text": "...", "robot_mood": "curious"}},
          {{"text": "...", "robot_mood": "friendly"}},
          {{"text": "...", "robot_mood": "excited"}}
        ]
      }},
      "rag_chunk": {{
        "heading": "...",
        "keywords": "...",
        "exact_quote": "...",
        "answer": "..."
      }}
    }}
  ]
}}

TIMESTAMPED TRANSCRIPT:
{transcript_text}
"""

    parts: list[dict[str, Any]] = [{"text": system_prompt}]
    for kf in keyframes[:6]:
        parts.append({"text": f"[Lecture board frame at {kf['timestamp_sec']}s]"})
        parts.append({"inlineData": {"mimeType": kf["mime_type"], "data": kf["data_b64"]}})

    model = keys["gemini_model"]
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    payload = {
        "contents": [{"parts": parts}],
        "generationConfig": {
            "temperature": 0.25,
            "responseMimeType": "application/json",
        },
    }

    raw_text = ""
    gemini_err = None
    try:
        with httpx.Client(timeout=180.0) as client:
            resp = client.post(url, json=payload)
            if resp.status_code == 200:
                data = resp.json()
                candidates = data.get("candidates") or []
                if candidates:
                    raw_text = "".join(
                        p.get("text", "") for p in (candidates[0].get("content", {}).get("parts") or [])
                    ).strip()
            else:
                gemini_err = f"Gemini API ({resp.status_code}): {resp.text[:300]}"
    except Exception as exc:
        gemini_err = str(exc)

    # Automatic free fallback to Groq LLM if Gemini hits rate limit or fails
    if not raw_text and keys["groq_api_key"]:
        with httpx.Client(timeout=180.0) as client:
            g_resp = client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {keys['groq_api_key']}"},
                json={
                    "model": keys["groq_chat_model"],
                    "messages": [{"role": "user", "content": system_prompt}],
                    "response_format": {"type": "json_object"},
                    "temperature": 0.25,
                },
            )
            if g_resp.status_code != 200:
                raise RuntimeError(f"Both Gemini ({gemini_err}) and Groq ({g_resp.status_code}) failed.")
            raw_text = g_resp.json()["choices"][0]["message"]["content"].strip()

    if not raw_text:
        raise RuntimeError(gemini_err or "LLM returned empty response.")

    # Strip accidental code fences if any
    raw_text = re.sub(r"^```(?:json)?\s*", "", raw_text)
    raw_text = re.sub(r"\s*```$", "", raw_text)

    parsed = json.loads(raw_text)
    concepts = parsed.get("concepts") or []
    if not concepts:
        raise RuntimeError("Gemini returned 0 concepts.")

    # Sanitize and clamp timestamps safely against video duration
    clean_concepts = []
    for idx, c in enumerate(concepts):
        s0 = max(0.0, min(duration_sec - 4.0, float(c.get("start_sec", 0.0))))
        s1 = max(s0 + 4.0, min(duration_sec, float(c.get("end_sec", min(duration_sec, s0 + 45.0)))))
        c["start_sec"] = round(s0, 2)
        c["end_sec"] = round(s1, 2)
        c["duration_sec"] = max(4, int(round(s1 - s0)))
        if not c.get("slug"):
            c["slug"] = f"concept-{idx + 1}"
        # Ensure recap_reel has language set
        recap = c.get("recap_reel") or {}
        recap["language"] = recap.get("language") or target_lang
        c["recap_reel"] = recap
        clean_concepts.append(c)

    parsed["concepts"] = clean_concepts
    parsed["detected_language"] = target_lang
    return parsed
