"""
VideoMind Automated Pipeline — Bilingual AI Recap Audio + Remotion Renderer
Supports BOTH English (en-US-AndrewNeural) and Egyptian Arabic (ar-EG-SalmaNeural)
via free edge-tts + FFmpeg + 30fps RMS lip-sync extraction + DynamicRecapReel Remotion render!
"""

import asyncio
import json
import shutil
import subprocess
import wave
from pathlib import Path
from typing import Any

import edge_tts
import numpy as np

from app.config import DEMO_DIR, RENDERER_DIR
from app.pipeline.media import get_ffmpeg_exe

FPS = 30
PAUSE_SEC = 0.25
SAMPLE_RATE = 24000

VOICE_BY_LANG = {
    "en": ("en-US-AndrewNeural", "+3%"),
    "ar": ("ar-EG-SalmaNeural", "+3%"),
}


def _compute_fallback_word_frames(text: str, start_sec: float, duration_sec: float) -> list[dict]:
    words = text.split()
    if not words:
        return []
    weights = [max(2, len(w)) + (4 if w.endswith((".", "!", "?", "؟")) else 0) for w in words]
    total_w = sum(weights)
    cursor = start_sec
    out = []
    for w, wt in zip(words, weights):
        dur = (wt / total_w) * duration_sec
        out.append(
            {
                "text": w,
                "startFrame": int(round(cursor * FPS)),
                "endFrame": int(round((cursor + dur) * FPS)),
            }
        )
        cursor += dur
    return out


async def _synth_beat_edge_tts(text: str, voice: str, rate: str, mp3_path: Path) -> list[dict]:
    comm = edge_tts.Communicate(text, voice=voice, rate=rate)
    words = []
    with open(mp3_path, "wb") as f:
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                words.append(
                    {
                        "text": chunk["text"],
                        "offset_sec": chunk["offset"] / 10_000_000,
                        "dur_sec": chunk["duration"] / 10_000_000,
                    }
                )
    return words


def _read_wav_float32(wav_path: Path) -> tuple[np.ndarray, int]:
    with wave.open(str(wav_path), "rb") as wf:
        sr = wf.getframerate()
        n_frames = wf.getnframes()
        raw = wf.readframes(n_frames)
        samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
        if wf.getnchannels() > 1:
            samples = samples.reshape(-1, wf.getnchannels()).mean(axis=1)
        return samples, sr


def _write_wav_int16(wav_path: Path, samples: np.ndarray, sr: int) -> None:
    wav_path.parent.mkdir(parents=True, exist_ok=True)
    clipped = np.clip(samples, -1.0, 1.0)
    pcm = (clipped * 32767.0).astype(np.int16)
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def _resolve_renderer_dir() -> Path | None:
    """Use platform/renderer if its node_modules are installed, else fall back to demo/remotion-diagrams."""
    if (RENDERER_DIR / "node_modules" / ".bin").exists() and (RENDERER_DIR / "src" / "DynamicRecapReel.tsx").exists():
        return RENDERER_DIR
    demo_rem = DEMO_DIR / "remotion-diagrams"
    if (demo_rem / "node_modules" / ".bin").exists() and (demo_rem / "src" / "DynamicRecapReel.tsx").exists():
        return demo_rem
    return None


def render_ai_recap_video(
    recap_id: str,
    concept_title: str,
    segment_range: str,
    recap_spec: dict[str, Any],
    out_mp4_path: Path,
    work_dir: Path,
    skip_render: bool = False,
) -> tuple[bool, int]:
    """
    Synthesize bilingual audio + 30fps lip-sync manifest and render a 1080x1920 AI Robot Recap MP4.
    Returns (rendered_ok, duration_sec).
    """
    lang = "ar" if recap_spec.get("language") == "ar" else "en"
    voice, rate = VOICE_BY_LANG[lang]
    beats = (recap_spec.get("beats") or [])[:3]
    if not beats:
        return False, 20

    ffmpeg = get_ffmpeg_exe()
    beat_dir = work_dir / f"recap_{recap_id}"
    beat_dir.mkdir(parents=True, exist_ok=True)

    stitched_chunks: list[np.ndarray] = []
    beats_meta: list[dict[str, Any]] = []
    all_words: list[dict[str, Any]] = []

    cursor_sec = 0.35
    stitched_chunks.append(np.zeros(int(cursor_sec * SAMPLE_RATE), dtype=np.float32))

    for b_idx, beat in enumerate(beats):
        text = str(beat.get("text", "")).strip()
        if not text:
            continue
        mp3_p = beat_dir / f"beat_{b_idx}.mp3"
        wav_p = beat_dir / f"beat_{b_idx}.wav"

        wb_words = asyncio.run(_synth_beat_edge_tts(text, voice, rate, mp3_p))
        subprocess.run(
            [ffmpeg, "-y", "-i", str(mp3_p), "-ar", str(SAMPLE_RATE), "-ac", "1", str(wav_p)],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        samples, sr = _read_wav_float32(wav_p)
        dur_sec = len(samples) / sr

        start_f = int(round(cursor_sec * FPS))
        end_f = int(round((cursor_sec + dur_sec) * FPS))

        if wb_words:
            for w in wb_words:
                ws = cursor_sec + w["offset_sec"]
                we = ws + max(0.08, w["dur_sec"])
                all_words.append(
                    {
                        "text": w["text"],
                        "startFrame": int(round(ws * FPS)),
                        "endFrame": int(round(we * FPS)),
                    }
                )
        else:
            all_words.extend(_compute_fallback_word_frames(text, cursor_sec, dur_sec))

        beats_meta.append(
            {
                "index": b_idx,
                "text": text,
                "diagramStep": b_idx,
                "robotMood": beat.get("robot_mood", "friendly"),
                "startFrame": start_f,
                "endFrame": end_f,
            }
        )

        stitched_chunks.append(samples)
        cursor_sec += dur_sec
        stitched_chunks.append(np.zeros(int(PAUSE_SEC * SAMPLE_RATE), dtype=np.float32))
        cursor_sec += PAUSE_SEC

    # Outro hold
    stitched_chunks.append(np.zeros(int(0.5 * SAMPLE_RATE), dtype=np.float32))
    full_audio = np.concatenate(stitched_chunks)

    total_frames = max(90, int(np.ceil((len(full_audio) / SAMPLE_RATE) * FPS)))
    duration_sec = int(round(total_frames / FPS))

    if skip_render:
        return False, duration_sec

    renderer_dir = _resolve_renderer_dir()
    if not renderer_dir:
        return False, duration_sec

    # Compute 30fps normalized RMS lip-sync amplitudes
    samples_per_frame = int(SAMPLE_RATE / FPS)
    raw_rms = []
    for f in range(total_frames):
        s0 = f * samples_per_frame
        s1 = min(len(full_audio), s0 + samples_per_frame)
        chunk = full_audio[s0:s1]
        rms = float(np.sqrt(np.mean(chunk * chunk))) if len(chunk) else 0.0
        raw_rms.append(rms)
    peak = max(max(raw_rms) if raw_rms else 1.0, 0.01)
    amplitudes = []
    for i, val in enumerate(raw_rms):
        prev_v = raw_rms[i - 1] if i > 0 else val
        smoothed = 0.65 * val + 0.35 * prev_v
        amplitudes.append(round(min(1.0, (smoothed / peak) * 1.45), 2))

    # Stage WAV inside renderer/public/audio/ for Remotion staticFile()
    audio_rel = f"audio/dyn_{recap_id}.wav"
    public_wav = renderer_dir / "public" / audio_rel
    _write_wav_int16(public_wav, full_audio, SAMPLE_RATE)

    cards = (recap_spec.get("cards") or [])[:3]
    props = {
        "reelId": recap_id,
        "language": lang,
        "tag": "⚡ ملخص ذكي للامتحان · VideoMind AI" if lang == "ar" else "⚡ AI EXAM RECAP · VIDEOMIND",
        "headline": recap_spec.get("headline") or concept_title[:36],
        "subline": recap_spec.get("subline") or concept_title[:52],
        "segmentRange": segment_range,
        "examRule": recap_spec.get("exam_rule") or concept_title,
        "cards": cards,
        "audioFile": audio_rel,
        "fps": FPS,
        "durationInFrames": total_frames,
        "beats": beats_meta,
        "words": all_words,
        "amplitudes": amplitudes,
    }
    props_file = beat_dir / "props.json"
    props_file.write_text(json.dumps(props, ensure_ascii=False), encoding="utf-8")

    out_mp4_path.parent.mkdir(parents=True, exist_ok=True)
    npx_bin = shutil.which("npx") or shutil.which("npx.cmd") or "npx"

    try:
        subprocess.run(
            [
                npx_bin, "remotion", "render",
                "src/index.ts", "DynamicRecapReel",
                str(out_mp4_path),
                f"--props={props_file}",
                "--crf=22",
                "--concurrency=4",
            ],
            cwd=str(renderer_dir),
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            text=True,
        )
        return out_mp4_path.exists(), duration_sec
    finally:
        if public_wav.exists():
            try:
                public_wav.unlink()
            except OSError:
                pass
