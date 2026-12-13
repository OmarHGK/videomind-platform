"""
VideoMind Platform — Initial Demo Lesson Seeder
On first startup (empty DB), automatically imports the validated Hybrid Biology
lesson from d:/VideoMind/demo/ (9 real teacher clips + 9 AI Robot Recaps)
into platform/media/lessons/structural/ so the Web Platform & Android .apk
work immediately out of the box!
"""

import json
import shutil
from pathlib import Path
from sqlalchemy.orm import Session

from app.config import DEMO_DIR, LESSONS_MEDIA_DIR
from app.models import Concept, Lesson, Quiz, RagChunk


def _fmt_mmss(sec: float) -> str:
    sec_i = max(0, int(round(sec)))
    return f"{sec_i // 60}:{sec_i % 60:02d}"


def _build_clip_captions(transcript_segments: list[dict], start_sec: float, end_sec: float) -> list[dict]:
    cues: list[dict] = []
    for seg in transcript_segments:
        s0, s1 = float(seg["start"]), float(seg["end"])
        if s1 <= start_sec + 0.15 or s0 >= end_sec - 0.15:
            continue
        words = seg.get("words") or []
        if words:
            buf = []
            for w in words:
                ws, we = float(w["start"]), float(w["end"])
                if we <= start_sec or ws >= end_sec:
                    continue
                buf.append((max(0.0, ws - start_sec), min(end_sec - start_sec, we - start_sec), w["word"].strip()))
                if len(buf) >= 10:
                    cues.append(
                        {
                            "start": round(buf[0][0], 2),
                            "end": round(buf[-1][1], 2),
                            "text": " ".join(x[2] for x in buf if x[2]),
                        }
                    )
                    buf = []
            if buf:
                cues.append(
                    {
                        "start": round(buf[0][0], 2),
                        "end": round(buf[-1][1], 2),
                        "text": " ".join(x[2] for x in buf if x[2]),
                    }
                )
        else:
            cues.append(
                {
                    "start": round(max(0.0, s0 - start_sec), 2),
                    "end": round(min(end_sec - start_sec, s1 - start_sec), 2),
                    "text": seg["text"].strip(),
                }
            )
    return cues


def seed_initial_lessons(db: Session) -> None:
    """Seed the validated Structural Support Hybrid lesson if not already present."""
    existing = db.query(Lesson).filter(Lesson.id == "structural").first()
    if existing:
        return

    tree_path = DEMO_DIR / "ingest" / "subtopicbio_concept_tree.json"
    transcript_path = DEMO_DIR / "ingest" / "subtopicbio_transcript.json"
    recap_manifest_path = DEMO_DIR / "remotion-diagrams" / "src" / "hybridRecapManifest.json"
    demo_hybrid_videos = DEMO_DIR / "frontend" / "videos" / "hybrid"

    if not tree_path.exists():
        return

    raw_tree = json.loads(tree_path.read_text(encoding="utf-8"))
    raw_transcript = (
        json.loads(transcript_path.read_text(encoding="utf-8"))
        if transcript_path.exists()
        else {"segments": []}
    )
    recap_manifest = (
        json.loads(recap_manifest_path.read_text(encoding="utf-8"))
        if recap_manifest_path.exists()
        else {}
    )
    t_segments = raw_transcript.get("segments", [])

    # Copy existing MP4s into platform/media/lessons/structural/ so platform is self-contained
    target_media_dir = LESSONS_MEDIA_DIR / "structural"
    target_media_dir.mkdir(parents=True, exist_ok=True)
    if demo_hybrid_videos.exists():
        for mp4 in demo_hybrid_videos.glob("*.mp4"):
            dst = target_media_dir / mp4.name
            if not dst.exists():
                shutil.copy2(mp4, dst)

    meta = raw_tree["curriculum_meta"]
    lesson = Lesson(
        id="structural",
        title=meta["topic"],
        subject=meta["subject"],
        chapter=meta["chapter"],
        topic=meta["topic"],
        instructor=meta["source_video"]["instructor"],
        language="bilingual",
        mode_label="Hybrid · Real Teacher Clips + AI Robot Recaps",
        source_label="Mr. Ahmed Saeed (8m 28s YouTube Lesson → 9 Segmented Clips)",
        status="ready",
        quick_prompts_json=json.dumps(
            [
                "Why is structural support permanent?",
                "Difference between cutin and suberin?",
                "Collenchyma vs sclerenchyma?",
                "Why are pears hard while parsley bends?",
            ],
            ensure_ascii=False,
        ),
    )
    db.add(lesson)

    for idx, c in enumerate(raw_tree["concepts"], start=1):
        cid = c["id"]
        start_sec = float(c["start_sec"])
        end_sec = float(c["end_sec"])
        time_range = f"{_fmt_mmss(start_sec)}–{_fmt_mmss(end_sec)}"
        std = c["standard_reel"]
        clip_name = Path(std["video_file"]).name
        recap = c["recap_reel"]
        recap_id = recap["id"]
        recap_dur = int(round(recap_manifest.get(recap_id, {}).get("durationSec", 22.0)))
        captions = _build_clip_captions(t_segments, start_sec, end_sec)

        recap_mp4_exists = (target_media_dir / f"{recap_id}.mp4").exists()
        clip_mp4_exists = (target_media_dir / clip_name).exists()

        concept = Concept(
            id=cid,
            lesson_id="structural",
            order_index=idx,
            title=c["title"],
            subtitle=c["subtitle"],
            page_label=f"Seg {idx} ({time_range})",
            time_range=time_range,
            start_sec=start_sec,
            end_sec=end_sec,
            duration_sec=int(round(c["duration_sec"])),
            source_type="video_segment",
            standard_video_url=f"/media/lessons/structural/{clip_name}" if clip_mp4_exists else "",
            standard_badge=f"🎬 TEACHER CLIP {idx}/{len(raw_tree['concepts'])} · {time_range}",
            key_takeaways_json=json.dumps(c["key_takeaways"], ensure_ascii=False),
            captions_json=json.dumps(captions, ensure_ascii=False),
            recap_id=recap_id,
            recap_title=recap["title"],
            recap_badge=f"🤖 AI ROBOT RECAP · {time_range}",
            recap_video_url=f"/media/lessons/structural/{recap_id}.mp4" if recap_mp4_exists else "",
            recap_duration_sec=recap_dur,
            recap_language="en",
            recap_data_json=json.dumps(recap, ensure_ascii=False),
        )
        db.add(concept)

        q = c["quiz"]
        opt_fb = q.get("option_feedback", {})
        quiz = Quiz(
            id=q["id"],
            lesson_id="structural",
            concept_id=cid,
            source_label=f"Mini-Quiz · Teacher Segment {idx} ({time_range})",
            question=q["question"],
            options_json=json.dumps(q["options"], ensure_ascii=False),
            correct_option=q["correct_option"],
            option_feedback_json=json.dumps(opt_fb, ensure_ascii=False),
            explanation=opt_fb.get(q["correct_option"], ""),
        )
        db.add(quiz)

        # Build rich bilingual RAG chunk directly from concept takeaways + quiz explanation
        chunk = RagChunk(
            id=f"chunk-{cid}",
            lesson_id="structural",
            concept_id=cid,
            page_label=f"Segment {idx} · {time_range}",
            heading=f"{c['title']} — {c['subtitle']}",
            keywords=f"{c['title']} {c['subtitle']} {' '.join(c['key_takeaways'])}",
            exact_quote=" ".join(c["key_takeaways"]),
            answer=" ".join(c["key_takeaways"]),
        )
        db.add(chunk)

    db.commit()
