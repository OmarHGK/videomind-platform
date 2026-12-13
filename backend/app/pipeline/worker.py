"""
VideoMind Automated Pipeline — Zero-Manual Background Job Worker
Executes end-to-end when a user uploads a video or pastes a URL:
  1. Download video (if URL) & probe duration
  2. Extract audio & transcribe via Groq Whisper large-v3-turbo (word timestamps)
  3. Sample slide/board keyframes
  4. Build Concept Tree + Quizzes + AI Recap Specs via Gemini 2.5 Flash
  5. Slice frame-accurate Teacher Clips via FFmpeg
  6. Render 1080x1920 Bilingual AI Robot Recap Reels via edge-tts + Remotion
  7. Persist everything to SQLite/PostgreSQL and mark Lesson READY!
"""

import json
import shutil
import traceback
from pathlib import Path

from app.config import LESSONS_MEDIA_DIR, UPLOADS_DIR, get_runtime_keys
from app.database import SessionLocal
from app.models import Concept, Lesson, ProcessingJob, Quiz, RagChunk
from app.pipeline.media import (
    download_video_from_url,
    extract_audio_chunks,
    probe_duration_sec,
    sample_slide_keyframes,
    slice_teacher_clip,
)
from app.pipeline.recap_renderer import render_ai_recap_video
from app.pipeline.segmenter import build_concept_tree_gemini
from app.pipeline.transcriber import transcribe_audio_chunks_groq
from app.seed import _build_clip_captions, _fmt_mmss


def _update_job(db, job: ProcessingJob, pct: int, step: str, log_line: str | None = None, status: str | None = None):
    job.progress_pct = pct
    job.current_step = step
    if status:
        job.status = status
    if log_line:
        logs = json.loads(job.logs_json or "[]")
        logs.append(log_line)
        job.logs_json = json.dumps(logs, ensure_ascii=False)
    db.commit()


def run_processing_job(job_id: str) -> None:
    db = SessionLocal()
    work_dir: Path | None = None
    try:
        job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
        if not job:
            return
        lesson = db.query(Lesson).filter(Lesson.id == job.lesson_id).first()
        if not lesson:
            return

        _update_job(db, job, 5, "Starting automated pipeline...", "Worker picked up job.", status="running")
        lesson_media_dir = LESSONS_MEDIA_DIR / lesson.id
        lesson_media_dir.mkdir(parents=True, exist_ok=True)
        work_dir = UPLOADS_DIR / f"work_{job.id}"
        work_dir.mkdir(parents=True, exist_ok=True)

        # Step 1: Resolve source video (download if URL)
        if job.source_type == "youtube_url":
            _update_job(db, job, 10, "Downloading video from URL...", f"Downloading: {job.source_ref}")
            video_path, fetched_title = download_video_from_url(job.source_ref, work_dir, lesson.id)
            if fetched_title and lesson.title == "Auto-Ingested Video Lesson":
                lesson.title = fetched_title[:200]
                lesson.topic = fetched_title[:200]
                job.title = fetched_title[:200]
                db.commit()
        else:
            video_path = Path(job.source_ref)
            if not video_path.exists():
                raise FileNotFoundError(f"Uploaded video not found at {video_path}")

        duration_sec = probe_duration_sec(video_path)
        if duration_sec < 8:
            raise RuntimeError("Video is too short or unreadable (duration < 8 seconds).")
        _update_job(
            db, job, 18,
            f"Extracting audio ({_fmt_mmss(duration_sec)} lecture)...",
            f"Video verified: {_fmt_mmss(duration_sec)} ({duration_sec:.1f}s).",
        )

        # Step 2: Audio extraction + Groq Whisper transcription
        audio_chunks = extract_audio_chunks(video_path, work_dir)
        _update_job(
            db, job, 28,
            "Transcribing speech with word-level timestamps (Groq Whisper)...",
            f"Extracted {len(audio_chunks)} audio chunk(s). Calling Groq Whisper large-v3-turbo...",
        )
        transcript = transcribe_audio_chunks_groq(audio_chunks, subject_hint=lesson.subject)
        t_segments = transcript.get("segments") or []
        _update_job(
            db, job, 42,
            "Scanning lecture slides & board visuals...",
            f"Transcribed {len(t_segments)} segments ({len(transcript.get('words') or [])} words, lang={transcript.get('language')}).",
        )

        # Step 3: Sample slide keyframes
        keyframes = sample_slide_keyframes(video_path, work_dir, max_frames=6)
        _update_job(
            db, job, 50,
            "Building Concept Tree, Quizzes & AI Recaps (Gemini AI)...",
            f"Sampled {len(keyframes)} board keyframes. Generating structured curriculum...",
        )

        # Step 4: Multimodal LLM Concept Tree + Quizzes + AI Recaps
        tree = build_concept_tree_gemini(
            transcript=transcript,
            keyframes=keyframes,
            duration_sec=duration_sec,
            title=lesson.title,
            subject=lesson.subject,
            chapter=lesson.chapter,
            instructor=lesson.instructor,
            recap_language=job.recap_language or "auto",
        )
        concepts_data = tree["concepts"]
        detected_lang = tree.get("detected_language", "en")
        lesson.language = detected_lang
        lesson.quick_prompts_json = json.dumps(tree.get("quick_prompts") or [], ensure_ascii=False)
        lesson.source_label = f"{lesson.instructor} ({_fmt_mmss(duration_sec)} → {len(concepts_data)} Auto-Segmented Clips)"
        db.commit()

        _update_job(
            db, job, 62,
            f"Slicing {len(concepts_data)} frame-accurate Teacher Clips (FFmpeg)...",
            f"AI built {len(concepts_data)} micro-concepts (recap lang: {detected_lang}). Slicing clips...",
        )

        # Step 5 & 6: Slice clips + render AI Recaps + save DB records
        keys = get_runtime_keys()
        skip_remotion = keys["skip_remotion_render"]
        total_c = len(concepts_data)

        for idx, c in enumerate(concepts_data, start=1):
            cid = f"{lesson.id}-c{idx}-{c['slug'][:24]}"
            start_sec = float(c["start_sec"])
            end_sec = float(c["end_sec"])
            time_range = f"{_fmt_mmss(start_sec)}–{_fmt_mmss(end_sec)}"

            # 5a. Slice teacher clip
            clip_filename = f"{idx:02d}_{c['slug'][:28]}.mp4"
            clip_out = lesson_media_dir / clip_filename
            slice_teacher_clip(video_path, start_sec, end_sec, clip_out)

            # 5b. Render AI Robot Recap video (with graceful fallback to rich card recap if renderer unavailable)
            recap_spec = c.get("recap_reel") or {}
            recap_id = f"recap-{cid}"
            recap_out = lesson_media_dir / f"{recap_id}.mp4"

            pct = 62 + int(((idx - 0.5) / max(1, total_c)) * 33)
            _update_job(
                db, job, pct,
                f"Rendering AI Robot Recap {idx}/{total_c}: {c['title'][:36]}...",
            )
            rendered_ok = False
            recap_dur = 22
            try:
                rendered_ok, recap_dur = render_ai_recap_video(
                    recap_id=recap_id,
                    concept_title=c["title"],
                    segment_range=time_range,
                    recap_spec=recap_spec,
                    out_mp4_path=recap_out,
                    work_dir=work_dir,
                    skip_render=skip_remotion,
                )
            except Exception as rec_err:
                logs = json.loads(job.logs_json or "[]")
                logs.append(f"Note: Recap video render skipped for concept {idx} ({rec_err}); interactive recap cards saved.")
                job.logs_json = json.dumps(logs, ensure_ascii=False)
                db.commit()

            captions = _build_clip_captions(t_segments, start_sec, end_sec)
            takeaways = c.get("key_takeaways") or []

            concept_row = Concept(
                id=cid,
                lesson_id=lesson.id,
                order_index=idx,
                title=c["title"],
                subtitle=c.get("subtitle", ""),
                page_label=f"Seg {idx} ({time_range})",
                time_range=time_range,
                start_sec=start_sec,
                end_sec=end_sec,
                duration_sec=max(4, int(round(end_sec - start_sec))),
                source_type="video_segment",
                standard_video_url=f"/media/lessons/{lesson.id}/{clip_filename}",
                standard_badge=f"🎬 TEACHER CLIP {idx}/{total_c} · {time_range}",
                key_takeaways_json=json.dumps(takeaways, ensure_ascii=False),
                captions_json=json.dumps(captions, ensure_ascii=False),
                recap_id=recap_id,
                recap_title=recap_spec.get("title") or f"AI Recap: {c['title']}",
                recap_badge=f"🤖 AI ROBOT RECAP · {time_range}",
                recap_video_url=f"/media/lessons/{lesson.id}/{recap_id}.mp4" if rendered_ok else "",
                recap_duration_sec=recap_dur,
                recap_language=recap_spec.get("language") or detected_lang,
                recap_data_json=json.dumps(recap_spec, ensure_ascii=False),
            )
            db.add(concept_row)

            q = c.get("quiz") or {}
            opt_fb = q.get("option_feedback") or {}
            correct_opt = str(q.get("correct_option", "a")).lower()
            quiz_row = Quiz(
                id=f"q-{cid}",
                lesson_id=lesson.id,
                concept_id=cid,
                source_label=f"Mini-Quiz · Segment {idx} ({time_range})",
                question=q.get("question") or f"Which statement best describes {c['title']}?",
                options_json=json.dumps(q.get("options") or [], ensure_ascii=False),
                correct_option=correct_opt,
                option_feedback_json=json.dumps(opt_fb, ensure_ascii=False),
                explanation=opt_fb.get(correct_opt, ""),
            )
            db.add(quiz_row)

            rc = c.get("rag_chunk") or {}
            rag_row = RagChunk(
                id=f"chunk-{cid}",
                lesson_id=lesson.id,
                concept_id=cid,
                page_label=f"Segment {idx} · {time_range}",
                heading=rc.get("heading") or c["title"],
                keywords=rc.get("keywords") or f"{c['title']} {' '.join(takeaways)}",
                exact_quote=rc.get("exact_quote") or " ".join(takeaways),
                answer=rc.get("answer") or " ".join(takeaways),
            )
            db.add(rag_row)
            db.commit()

        lesson.status = "ready"
        db.commit()
        _update_job(
            db, job, 100,
            f"Published! {total_c} clips, quizzes & AI recaps are LIVE.",
            f"Lesson '{lesson.title}' is now LIVE on both Web Platform and Mobile APK!",
            status="completed",
        )

    except Exception as exc:
        err_msg = str(exc) or traceback.format_exc(limit=3)
        job = db.query(ProcessingJob).filter(ProcessingJob.id == job_id).first()
        if job:
            job.status = "failed"
            job.error_message = err_msg[:1500]
            job.current_step = f"Failed: {err_msg[:140]}"
            logs = json.loads(job.logs_json or "[]")
            logs.append(f"ERROR: {err_msg}")
            job.logs_json = json.dumps(logs, ensure_ascii=False)
            lesson = db.query(Lesson).filter(Lesson.id == job.lesson_id).first()
            if lesson:
                lesson.status = "failed"
            db.commit()
    finally:
        db.close()
        if work_dir and work_dir.exists():
            shutil.rmtree(work_dir, ignore_errors=True)
