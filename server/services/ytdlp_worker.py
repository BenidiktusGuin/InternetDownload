"""Persistent yt-dlp worker for fast metadata extraction and downloading."""

from collections import OrderedDict
import copy
import json
import os
import sys
import threading
import time

t_import_start = time.perf_counter()
import yt_dlp
from yt_dlp.utils import DownloadCancelled, DownloadError, ExtractorError, ReExtractInfo

STARTUP_SEC = time.perf_counter() - t_import_start

CACHE_TTL_SEC = 300.0
MAX_CACHE_ENTRIES = 20

write_lock = threading.Lock()
cache_lock = threading.Lock()
jobs_lock = threading.Lock()

info_cache: OrderedDict[str, dict] = OrderedDict()
active_jobs: dict[str, threading.Event] = {}


class _WorkerLogger:
    """Collects yt-dlp error lines while suppressing noisy console output."""

    def __init__(self) -> None:
        self.errors: list[str] = []

    def debug(self, msg: str) -> None:
        pass

    def warning(self, msg: str) -> None:
        pass

    def error(self, msg: str) -> None:
        self.errors.append(str(msg))


def emit(payload: dict) -> None:
    """Write a single JSON line to stdout thread-safely."""
    line = json.dumps(payload, ensure_ascii=False)
    with write_lock:
        sys.stdout.write(line + "\n")
        sys.stdout.flush()


def get_cached_entry(cache_key: str) -> dict | None:
    """Return a valid non-expired cache entry and refresh LRU order."""
    now = time.monotonic()
    with cache_lock:
        entry = info_cache.get(cache_key)
        if entry is None:
            return None
        if now >= entry["expires_at"]:
            del info_cache[cache_key]
            return None
        info_cache.move_to_end(cache_key)
        return entry


def set_cached_entry(cache_key: str, info: dict, summary: dict) -> None:
    """Store extracted info dict and UI summary in bounded TTL cache."""
    expires_at = time.monotonic() + CACHE_TTL_SEC
    with cache_lock:
        if cache_key in info_cache:
            info_cache.move_to_end(cache_key)
        elif len(info_cache) >= MAX_CACHE_ENTRIES:
            info_cache.popitem(last=False)
        info_cache[cache_key] = {
            "info": info,
            "summary": summary,
            "expires_at": expires_at,
        }


def delete_cached_entry(cache_key: str) -> None:
    """Remove an invalid or expired cache entry."""
    with cache_lock:
        info_cache.pop(cache_key, None)


def build_quality_label(data: dict, mode: str) -> str:
    """Build a concise quality badge label matching the frontend UI."""
    requested = data.get("requested_formats") or []
    if mode == "audio":
        audio_bitrate = data.get("abr") or next(
            (fmt.get("abr") for fmt in requested if fmt.get("acodec") not in (None, "none") and fmt.get("abr")),
            None,
        )
        return f"{round(audio_bitrate)} kbps • Best Audio" if audio_bitrate else "Best Audio"

    video_height = data.get("height") or next(
        (fmt.get("height") for fmt in requested if fmt.get("vcodec") not in (None, "none") and fmt.get("height")),
        None,
    )
    return f"{video_height}p • MP4" if video_height else "Best Video • MP4"


def summarize_info(info: dict, mode: str) -> dict:
    """Convert raw yt-dlp info dict into compact metadata payload for Node.js."""
    entries = info.get("entries")
    item_count = len(entries) if isinstance(entries, list) else 1
    data = entries[0] if isinstance(entries, list) and entries else info
    thumbnails = data.get("thumbnails") or []
    fallback_thumb = thumbnails[-1].get("url") if thumbnails and isinstance(thumbnails[-1], dict) else None
    duration = data.get("duration")

    return {
        "title": data.get("title") or data.get("fulltitle") or "Untitled",
        "thumbnail": data.get("thumbnail") or fallback_thumb or None,
        "platform": data.get("extractor_key") or data.get("extractor") or "yt-dlp",
        "duration": duration if isinstance(duration, (int, float)) else None,
        "quality": build_quality_label(data, mode),
        "itemCount": item_count,
    }


def base_ydl_opts(mode: str, logger: _WorkerLogger) -> dict:
    """Return shared low-latency IPv4 YoutubeDL options for a given mode."""
    opts: dict = {
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
        "noplaylist": True,
        "source_address": "0.0.0.0",
        "socket_timeout": 15,
        "logger": logger,
    }
    if mode == "video":
        opts["format"] = "bestvideo+bestaudio/best"
        opts["merge_output_format"] = "mp4"
    else:
        opts["format"] = "bestaudio/best"
    return opts


def format_error_message(exc: Exception, logger: _WorkerLogger) -> str:
    """Combine logger error lines and exception string for Node error mapping."""
    lines = list(logger.errors)
    exc_text = str(exc).strip()
    if exc_text and exc_text not in "\n".join(lines):
        lines.append(exc_text)
    return "\n".join(lines) or exc_text or "yt-dlp error"


def handle_info(req_id: str, url: str, mode: str) -> None:
    """Extract metadata without downloading and store info dict in cache."""
    started = time.perf_counter()
    cache_key = f"{mode}:{url}"
    cached = get_cached_entry(cache_key)
    if cached is not None:
        elapsed = time.perf_counter() - started
        emit({
            "id": req_id,
            "type": "result",
            "data": cached["summary"],
            "cached": True,
            "elapsedSec": round(elapsed, 3),
        })
        return

    logger = _WorkerLogger()
    opts = base_ydl_opts(mode, logger)
    opts["skip_download"] = True

    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=False)
        if not info:
            raise ExtractorError("Output metadata yt-dlp kosong.")

        summary = summarize_info(info, mode)
        set_cached_entry(cache_key, info, summary)
        elapsed = time.perf_counter() - started
        emit({
            "id": req_id,
            "type": "result",
            "data": summary,
            "cached": False,
            "elapsedSec": round(elapsed, 3),
        })
    except Exception as exc:
        elapsed = time.perf_counter() - started
        emit({
            "id": req_id,
            "type": "error",
            "error": format_error_message(exc, logger),
            "elapsedSec": round(elapsed, 3),
        })


def handle_download(req_id: str, url: str, mode: str, job_dir: str) -> None:
    """Download media using cached info if available and parallel fragments."""
    started = time.perf_counter()
    cancel_event = threading.Event()
    with jobs_lock:
        active_jobs[req_id] = cancel_event

    logger = _WorkerLogger()
    hook_lock = threading.Lock()
    state = {"last_emit": 0.0, "last_filename": None}

    def progress_hook(d: dict) -> None:
        if cancel_event.is_set():
            raise DownloadCancelled("Proses download dibatalkan oleh klien.")

        status = d.get("status")
        filename = d.get("filename")
        now = time.monotonic()

        with hook_lock:
            if filename and filename != state["last_filename"]:
                state["last_filename"] = filename
                emit({"id": req_id, "type": "progress", "event": "destination"})

            if status == "finished" or (now - state["last_emit"]) >= 0.15:
                state["last_emit"] = now
                downloaded = d.get("downloaded_bytes")
                total = d.get("total_bytes") or d.get("total_bytes_estimate")
                if status == "finished" and downloaded is not None and not total:
                    total = downloaded
                emit({
                    "id": req_id,
                    "type": "progress",
                    "event": "progress",
                    "downloaded": downloaded,
                    "total": total,
                    "status": status,
                })

    def postprocessor_hook(d: dict) -> None:
        if cancel_event.is_set():
            raise DownloadCancelled("Proses download dibatalkan oleh klien.")
        emit({
            "id": req_id,
            "type": "postprocess",
            "postprocessor": d.get("postprocessor"),
            "status": d.get("status"),
        })

    opts = base_ydl_opts(mode, logger)
    opts.update({
        "outtmpl": os.path.join(job_dir, "%(title)s.%(ext)s"),
        "concurrent_fragment_downloads": 8,
        "progress_hooks": [progress_hook],
        "postprocessor_hooks": [postprocessor_hook],
    })
    if mode == "audio":
        opts["postprocessors"] = [
            {
                "key": "FFmpegExtractAudio",
                "preferredcodec": "best",
                "preferredquality": "0",
            }
        ]

    cache_key = f"{mode}:{url}"
    used_cache = False

    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            cached = get_cached_entry(cache_key)
            if cached is not None:
                try:
                    used_cache = True
                    ydl.process_ie_result(copy.deepcopy(cached["info"]), download=True)
                except DownloadCancelled:
                    raise
                except (DownloadError, ReExtractInfo, ExtractorError):
                    if cancel_event.is_set():
                        raise DownloadCancelled("Proses download dibatalkan oleh klien.")
                    # Cached stream URL may have expired; fall back to fresh extraction
                    delete_cached_entry(cache_key)
                    logger.errors.clear()
                    used_cache = False
                    ydl.download([url])
            else:
                ydl.download([url])

        elapsed = time.perf_counter() - started
        emit({
            "id": req_id,
            "type": "result",
            "cached": used_cache,
            "elapsedSec": round(elapsed, 3),
        })
    except DownloadCancelled as exc:
        elapsed = time.perf_counter() - started
        emit({
            "id": req_id,
            "type": "cancelled",
            "error": str(exc),
            "elapsedSec": round(elapsed, 3),
        })
    except Exception as exc:
        elapsed = time.perf_counter() - started
        emit({
            "id": req_id,
            "type": "error",
            "error": format_error_message(exc, logger),
            "elapsedSec": round(elapsed, 3),
        })
    finally:
        with jobs_lock:
            active_jobs.pop(req_id, None)


def main() -> None:
    emit({"type": "ready", "startupSec": round(STARTUP_SEC, 3)})

    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            continue

        op = req.get("op")
        req_id = req.get("id")

        if op == "cancel":
            target_id = req.get("targetId")
            with jobs_lock:
                ev = active_jobs.get(target_id)
            if ev is not None:
                ev.set()
            continue

        if op == "info" and req_id:
            t = threading.Thread(
                target=handle_info,
                args=(req_id, req.get("url", ""), req.get("mode", "video")),
                daemon=True,
            )
            t.start()
        elif op == "download" and req_id:
            t = threading.Thread(
                target=handle_download,
                args=(req_id, req.get("url", ""), req.get("mode", "video"), req.get("jobDir", "")),
                daemon=True,
            )
            t.start()


if __name__ == "__main__":
    main()
