"""The public one-page website (folder `website/`), served read-only at /site/.

Only the file types below are served, never a path outside the folder. Videos answer byte-range
requests, because iPhones will not play a video that cannot be read in parts.
"""

import gzip
import re
from pathlib import Path
from urllib.parse import unquote

import ops

SITE_DIR = Path(__file__).resolve().parent / "website"
TYPES = {
    ".html": "text/html",
    ".css": "text/css",
    ".js": "application/javascript",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".woff2": "font/woff2",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
}
TEXT = {".html", ".css", ".js", ".json", ".svg"}
VIDEO = {".mp4", ".webm"}


def is_site_path(path):
    path = path.split("?", 1)[0]
    return path == "/site" or path.startswith("/site/")


def find(path):
    """The file for a /site/ address, or None."""
    rel = unquote(path.split("?", 1)[0][len("/site/") :]) or "index.html"
    if "\0" in rel or any(part in ("..", "") for part in rel.split("/")[:-1]) or rel.endswith("/"):
        return None
    root = SITE_DIR.resolve()
    target = (root / rel).resolve()
    if root not in target.parents or target.suffix.lower() not in TYPES or not target.is_file():
        return None
    return target


def serve(handler):
    path = handler.path.split("?", 1)[0]
    if path == "/site":
        handler.response_sent = True
        handler.send_response(302)
        handler.send_header("Location", "/site/")
        handler.send_header("Content-Length", "0")
        handler.end_headers()
        return None
    target = find(path)
    if target is None:
        return handler.reply({"error": "Not found"}, status=404)
    ext = target.suffix.lower()
    kind = TYPES[ext]
    st = target.stat()
    etag = '"%x-%x"' % (st.st_mtime_ns, st.st_size)
    if ext in VIDEO:
        return _ranged(handler, target, kind, etag, st.st_size)
    raw = target.read_bytes() if handler.headers.get("If-None-Match") != etag else b""
    gz = gzip.compress(raw, 6) if ext in TEXT and len(raw) > 1024 else None
    return handler.send_cached((None, raw, etag, gz), kind)


def _ranged(handler, target, kind, etag, size):
    start, end, status = 0, size - 1, 200
    m = re.fullmatch(r"bytes=(\d*)-(\d*)", handler.headers.get("Range", "") or "")
    if m and (m.group(1) or m.group(2)):
        if m.group(1):
            start = int(m.group(1))
            end = min(int(m.group(2)), size - 1) if m.group(2) else size - 1
        else:
            start = max(0, size - int(m.group(2)))
        if start > end or start >= size:
            handler.response_sent = True
            handler.send_response(416)
            handler.send_header("Content-Range", "bytes */%d" % size)
            handler.send_header("Content-Length", "0")
            handler.end_headers()
            return None
        status = 206
    handler.response_sent = True
    handler.send_response(status)
    handler.send_header("Content-Type", kind)
    handler.send_header("Accept-Ranges", "bytes")
    handler.send_header("Content-Length", str(end - start + 1))
    if status == 206:
        handler.send_header("Content-Range", "bytes %d-%d/%d" % (start, end, size))
    handler.send_header("ETag", etag)
    handler.send_header("Cache-Control", "no-cache")
    handler.send_header("X-Content-Type-Options", "nosniff")
    for name, value in ops.security_headers(
        handler.remote_config().get("origins", []),
        handler.headers.get("X-Forwarded-Proto") == "https",
    ).items():
        handler.send_header(name, value)
    handler.end_headers()
    if handler.command == "HEAD":
        return None
    left = end - start + 1
    with target.open("rb") as f:
        f.seek(start)
        while left > 0:
            chunk = f.read(min(65536, left))
            if not chunk:
                break
            handler.wfile.write(chunk)
            left -= len(chunk)
    return None
