"""
VideoMind Automated Pipeline — Bilingual Speech-to-Text Transcriber
Uses Groq's FREE Whisper large-v3-turbo API (~10s for a 1-hour lecture, word-level timestamps).
Handles chunked long lectures seamlessly.
"""

from pathlib import Path
from typing import Any

import httpx

from app.config import get_runtime_keys


def transcribe_audio_chunks_groq(
    audio_chunks: list[tuple[Path, float]],
    subject_hint: str = "",
) -> dict[str, Any]:
    keys = get_runtime_keys()
    api_key = keys["groq_api_key"]
    if not api_key:
        raise RuntimeError(
            "GROQ_API_KEY is not set. Add your free Groq API key in Studio Settings (https://console.groq.com/keys)."
        )

    model = keys["groq_whisper_model"]
    url = "https://api.groq.com/openai/v1/audio/transcriptions"
    headers = {"Authorization": f"Bearer {api_key}"}

    all_segments: list[dict[str, Any]] = []
    all_words: list[dict[str, Any]] = []
    detected_language = "en"
    full_text_parts: list[str] = []

    prompt_hint = (
        f"Educational lecture about {subject_hint}. May mix Egyptian Arabic and English scientific terms."
        if subject_hint
        else "Educational lecture that may mix English and Arabic scientific terms."
    )

    with httpx.Client(timeout=180.0) as client:
        for chunk_path, offset_sec in audio_chunks:
            with open(chunk_path, "rb") as af:
                files = {"file": (chunk_path.name, af, "audio/mpeg")}
                data = [
                    ("model", model),
                    ("response_format", "verbose_json"),
                    ("temperature", "0"),
                    ("prompt", prompt_hint),
                    ("timestamp_granularities[]", "word"),
                    ("timestamp_granularities[]", "segment"),
                ]
                resp = client.post(url, headers=headers, files=files, data=data)
                if resp.status_code != 200:
                    raise RuntimeError(f"Groq Whisper API error ({resp.status_code}): {resp.text[:350]}")
                payload = resp.json()

            if payload.get("language"):
                detected_language = str(payload["language"])
            if payload.get("text"):
                full_text_parts.append(payload["text"].strip())

            chunk_words = payload.get("words") or []
            shifted_words = [
                {
                    "word": str(w.get("word", "")).strip(),
                    "start": round(float(w.get("start", 0.0)) + offset_sec, 3),
                    "end": round(float(w.get("end", 0.0)) + offset_sec, 3),
                }
                for w in chunk_words
                if str(w.get("word", "")).strip()
            ]
            all_words.extend(shifted_words)

            for seg in payload.get("segments") or []:
                s0 = round(float(seg.get("start", 0.0)) + offset_sec, 3)
                s1 = round(float(seg.get("end", 0.0)) + offset_sec, 3)
                seg_words = [w for w in shifted_words if w["end"] > s0 - 0.05 and w["start"] < s1 + 0.05]
                all_segments.append(
                    {
                        "start": s0,
                        "end": s1,
                        "text": str(seg.get("text", "")).strip(),
                        "words": seg_words,
                    }
                )

    return {
        "language": detected_language,
        "full_text": " ".join(full_text_parts),
        "segments": all_segments,
        "words": all_words,
    }
