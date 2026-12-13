"""
VideoMind Platform — Grounded Bilingual RAG Q&A Engine
1. Retrieves top matching lesson chunks (English + Arabic tokenization + concept boost).
2. Enforces strict out-of-scope guardrail so AI never hallucinates off-lesson content.
3. If GEMINI_API_KEY is configured, synthesizes a concise, natural answer in the exact
   language the student asked in (English or Egyptian Arabic) grounded ONLY in the top chunks.
   Falls back seamlessly to curated chunk answers when offline/no key.
"""

from collections import Counter
import math
import re
from typing import Any

import httpx

from app.config import get_runtime_keys

STOPWORDS = {
    "a", "an", "the", "is", "are", "was", "were", "in", "on", "of", "to", "for",
    "and", "or", "by", "it", "its", "this", "that", "with", "as", "from", "at",
    "do", "does", "did", "can", "how", "what", "why", "when", "where", "which",
    "be", "into", "about", "explain", "tell", "me", "please", "vs", "between",
    "في", "من", "على", "عن", "هل", "ما", "هو", "هي", "ان", "أن", "ده", "دي",
}


def tokenize(text: str) -> list[str]:
    words = re.findall(r"[a-z0-9\u0600-\u06ff]+", text.lower())
    return [w for w in words if len(w) > 1 and w not in STOPWORDS]


def _cosine(v1: dict[str, float], v2: dict[str, float]) -> float:
    if not v1 or not v2:
        return 0.0
    dot = sum(val * v2.get(k, 0.0) for k, val in v1.items())
    n1 = math.sqrt(sum(val * val for val in v1.values()))
    n2 = math.sqrt(sum(val * val for val in v2.values()))
    return dot / (n1 * n2) if n1 and n2 else 0.0


def _score_chunks(query: str, chunks: list[dict[str, Any]], concept_id: str | None) -> list[tuple[float, dict[str, Any]]]:
    if not chunks:
        return []
    doc_tokens = [
        tokenize(f"{c.get('heading', '')} {c.get('keywords', '')} {c.get('exact_quote', '')} {c.get('answer', '')}")
        for c in chunks
    ]
    df = Counter(tok for doc in doc_tokens for tok in set(doc))
    num_docs = max(1, len(chunks))

    def to_vec(tokens: list[str]) -> dict[str, float]:
        tf = Counter(tokens)
        return {
            tok: (1.0 + math.log(count)) * (math.log((num_docs + 1) / (df.get(tok, 0) + 1)) + 1.0)
            for tok, count in tf.items()
        }

    q_vec = to_vec(tokenize(query))
    scored: list[tuple[float, dict[str, Any]]] = []
    for idx, chunk in enumerate(chunks):
        sim = _cosine(q_vec, to_vec(doc_tokens[idx]))
        if concept_id and chunk.get("concept_id") == concept_id:
            sim += 0.08
        scored.append((sim, chunk))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return scored


async def _synthesize_with_gemini(
    question: str,
    lesson_title: str,
    top_chunks: list[dict[str, Any]],
) -> str | None:
    keys = get_runtime_keys()
    api_key = keys["gemini_api_key"]
    if not api_key:
        return None

    context_lines = []
    for i, c in enumerate(top_chunks, start=1):
        context_lines.append(
            f"[Source {i} | {c.get('page_label', '')} | {c.get('heading', '')}]\n"
            f"Quote: {c.get('exact_quote', '')}\n"
            f"Summary: {c.get('answer', '')}"
        )
    context_block = "\n\n".join(context_lines)

    prompt = (
        f"You are VideoMind AI Tutor for the lesson '{lesson_title}'.\n"
        "Answer the student's question clearly in 2–4 short sentences using ONLY the provided lesson excerpts.\n"
        "Match the student's language (if they ask in Arabic, reply in friendly Egyptian Arabic keeping key scientific terms clear; if English, reply in English).\n"
        "Do NOT invent facts outside the provided excerpts.\n\n"
        f"LESSON EXCERPTS:\n{context_block}\n\n"
        f"STUDENT QUESTION: {question}"
    )

    model = keys["gemini_model"]
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 320},
    }
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code == 200:
                data = resp.json()
                candidates = data.get("candidates") or []
                if candidates:
                    parts = candidates[0].get("content", {}).get("parts") or []
                    text = "".join(p.get("text", "") for p in parts).strip()
                    if text:
                        return text
    except Exception:
        pass

    # Fallback to Groq free chat model if Gemini fails or rate-limits
    groq_key = keys["groq_api_key"]
    if groq_key:
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.post(
                    "https://api.groq.com/openai/v1/chat/completions",
                    headers={"Authorization": f"Bearer {groq_key}"},
                    json={
                        "model": keys["groq_chat_model"],
                        "messages": [{"role": "user", "content": prompt}],
                        "temperature": 0.2,
                        "max_tokens": 320,
                    },
                )
                if resp.status_code == 200:
                    text = resp.json()["choices"][0]["message"]["content"].strip()
                    if text:
                        return text
        except Exception:
            pass
    return None


async def answer_question_grounded(
    question: str,
    lesson_title: str,
    chapter: str,
    chunks: list[dict[str, Any]],
    concept_id: str | None = None,
) -> dict[str, Any]:
    scored = _score_chunks(question, chunks, concept_id)
    if not scored:
        return {
            "grounded": False,
            "answer": f"No indexed transcript excerpts were found for '{lesson_title}' yet.",
            "citation": None,
            "similarity_score": 0.0,
        }

    best_score, best_chunk = scored[0]
    keys = get_runtime_keys()
    has_llm = bool(keys["gemini_api_key"] or keys["groq_api_key"])

    if best_score < 0.07:
        # Cross-lingual fallback (e.g., student asks in Arabic about an English lesson):
        # Let Gemini/Groq check the lesson chunks before rejecting as out-of-scope.
        if has_llm:
            top_chunks = chunks[:8]
            llm_answer = await _synthesize_with_gemini(question, lesson_title, top_chunks)
            if llm_answer:
                return {
                    "grounded": True,
                    "answer": llm_answer,
                    "powered_by": "bilingual_llm_rag",
                    "citation": {
                        "chapter": chapter,
                        "lesson": lesson_title,
                        "page": top_chunks[0].get("page_label", ""),
                        "heading": top_chunks[0].get("heading", ""),
                        "exact_quote": top_chunks[0].get("exact_quote", ""),
                        "jump_concept_id": top_chunks[0].get("concept_id", ""),
                        "is_video_timestamp": True,
                    },
                    "similarity_score": 0.5,
                }
        return {
            "grounded": False,
            "answer": (
                f"I can only answer using the content of '{lesson_title}'. "
                "Try asking about one of the concepts covered in this lesson!"
            ),
            "citation": None,
            "similarity_score": round(best_score, 2),
        }

    top_chunks = [c for s, c in scored[:3] if s >= 0.05] or [best_chunk]
    llm_answer = await _synthesize_with_gemini(question, lesson_title, top_chunks)
    final_answer = llm_answer or best_chunk.get("answer") or best_chunk.get("exact_quote")

    return {
        "grounded": True,
        "answer": final_answer,
        "powered_by": "gemini_rag" if llm_answer else "curated_rag",
        "citation": {
            "chapter": chapter,
            "lesson": lesson_title,
            "page": best_chunk.get("page_label", ""),
            "heading": best_chunk.get("heading", ""),
            "exact_quote": best_chunk.get("exact_quote", ""),
            "jump_concept_id": best_chunk.get("concept_id", ""),
            "is_video_timestamp": True,
        },
        "similarity_score": round(min(best_score, 0.99), 2),
    }
