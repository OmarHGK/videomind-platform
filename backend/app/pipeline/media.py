"""
VideoMind Automated Pipeline — Media Utilities
Handles FFmpeg audio extraction, video duration probing, keyframe sampling,
frame-accurate concept clip slicing, and yt-dlp URL downloads.
"""

import base64
import re
import shutil
import subprocess
from pathlib import Path

import imageio_ffmpeg


def get_ffmpeg_exe() -> str:
    sys_ffmpeg = shutil.which("ffmpeg")
    if sys_ffmpeg:
        return sys_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def probe_duration_sec(video_path: Path) -> float:
    """Read exact video duration in seconds via FFmpeg stderr."""
    ffmpeg = get_ffmpeg_exe()
    proc = subprocess.run(
        [ffmpeg, "-i", str(video_path)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", proc.stderr)
    if not m:
        return 0.0
    hrs, mins, secs = int(m.group(1)), int(m.group(2)), float(m.group(3))
    return round(hrs * 3600 + mins * 60 + secs, 2)


def download_video_from_url(url: str, output_dir: Path, lesson_id: str) -> tuple[Path, str]:
    """Download a YouTube or direct video URL into an MP4 (<=720p) using yt-dlp."""
    import yt_dlp

    output_dir.mkdir(parents=True, exist_ok=True)
    out_tpl = str(output_dir / f"{lesson_id}.%(ext)s")
    ffmpeg_loc = str(Path(get_ffmpeg_exe()).parent)

    ydl_opts = {
        "format": "bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/best[height<=720][ext=mp4]/best[ext=mp4]/best",
        "merge_output_format": "mp4",
        "outtmpl": out_tpl,
        "ffmpeg_location": ffmpeg_loc,
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
    }
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=True)
        title = (info.get("title") or "").strip()

    expected = output_dir / f"{lesson_id}.mp4"
    if expected.exists():
        return expected, title
    candidates = sorted(output_dir.glob(f"{lesson_id}.*"))
    if not candidates:
        raise RuntimeError("yt-dlp finished but no downloaded video file was found.")
    return candidates[0], title


def extract_audio_chunks(video_path: Path, work_dir: Path, chunk_minutes: int = 35) -> list[tuple[Path, float]]:
    """
    Extract compact mono 16kHz 48kbps MP3 audio suitable for Groq's 25MB free upload limit.
    35 minutes @ 48kbps is ~12.6MB, so lectures up to 35m fit in 1 call; longer lectures
    are automatically split into sequential chunks with exact offset seconds.
    """
    ffmpeg = get_ffmpeg_exe()
    duration = probe_duration_sec(video_path)
    chunk_sec = chunk_minutes * 60
    work_dir.mkdir(parents=True, exist_ok=True)

    if duration <= 0 or duration <= chunk_sec:
        out_mp3 = work_dir / "audio_0.mp3"
        subprocess.run(
            [
                ffmpeg, "-y", "-i", str(video_path),
                "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k",
                str(out_mp3),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return [(out_mp3, 0.0)]

    chunks: list[tuple[Path, float]] = []
    offset = 0.0
    idx = 0
    while offset < duration:
        out_mp3 = work_dir / f"audio_{idx}.mp3"
        subprocess.run(
            [
                ffmpeg, "-y",
                "-ss", f"{offset:.2f}",
                "-t", f"{chunk_sec:.2f}",
                "-i", str(video_path),
                "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k",
                str(out_mp3),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        chunks.append((out_mp3, offset))
        offset += chunk_sec
        idx += 1
    return chunks


def sample_slide_keyframes(video_path: Path, work_dir: Path, max_frames: int = 6) -> list[dict]:
    """Sample evenly spaced low-res slide/board JPEGs so Gemini sees board diagrams & headings."""
    ffmpeg = get_ffmpeg_exe()
    duration = probe_duration_sec(video_path)
    if duration <= 2:
        return []

    frames_dir = work_dir / "keyframes"
    frames_dir.mkdir(parents=True, exist_ok=True)
    count = min(max_frames, max(2, int(duration // 45) + 1))
    step = duration / (count + 1)

    sampled = []
    for i in range(1, count + 1):
        ts = round(step * i, 1)
        jpg_path = frames_dir / f"frame_{i:02d}.jpg"
        proc = subprocess.run(
            [
                ffmpeg, "-y", "-ss", f"{ts:.2f}", "-i", str(video_path),
                "-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "6",
                str(jpg_path),
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        if proc.returncode == 0 and jpg_path.exists():
            b64 = base64.b64encode(jpg_path.read_bytes()).decode("ascii")
            sampled.append({"timestamp_sec": ts, "mime_type": "image/jpeg", "data_b64": b64})
    return sampled


def slice_teacher_clip(video_path: Path, start_sec: float, end_sec: float, out_path: Path) -> None:
    """Slice a frame-accurate H.264/AAC faststart clip ready for instant web & mobile streaming."""
    ffmpeg = get_ffmpeg_exe()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    dur = max(2.0, end_sec - start_sec)
    subprocess.run(
        [
            ffmpeg, "-y",
            "-ss", f"{max(0.0, start_sec):.3f}",
            "-i", str(video_path),
            "-t", f"{dur:.3f}",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
            "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "128k",
            "-movflags", "+faststart",
            str(out_path),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
