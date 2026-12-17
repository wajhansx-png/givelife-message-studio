"""The public one-page website (folder `website/`), served read-only at /site/.

Only the file types below are served, never a path outside the folder. Videos answer byte-range
requests, because iPhones will not play a video that cannot be read in parts. Fonts are cached for a
year (they never change under the same name); pictures and videos for five minutes; the page itself is
checked every time (ETag, so an update shows at once). Pages carry a strict Content-Security-Policy.
"""

import base64
import gzip
import hashlib
import os
import re
from pathlib import Path
from urllib.parse import unquote

import ops

# GIVELIFE_SITE_DIR lets a test serve a copy of the site (for example with sample reels).
SITE_DIR = Path(os.environ.get("GIVELIFE_SITE_DIR") or Path(__file__).resolve().parent / "website")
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
FOREVER = {".woff2"}
FIVE_MINUTES = {".jpg", ".jpeg", ".png", ".webp", ".svg", ".mp4", ".webm"}
_INLINE_SCRIPT = re.compile(rb"<script>(.*?)</script>", re.S)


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


def policy(page=b""):
    """Content-Security-Policy for the site: its own files only; the one inline script is allowed by its hash."""
    hashes = "".join(
        " 'sha256-%s'" % base64.b64encode(hashlib.sha256(s).digest()).decode()
        for s in _INLINE_SCRIPT.findall(page)
    )
    return (
        "default-src 'self'; script-src 'self'%s; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data:; media-src 'self'; font-src 'self'; connect-src 'self'; "
        "base-uri 'none'; form-action 'none'; object-src 'none'" % hashes
    )


def _cache(ext):
    if ext in FOREVER:
        return "public, max-age=31536000, immutable"
    if ext in FIVE_MINUTES:
        return "public, max-age=300"
    return "no-cache"


def _matches(header, etag):
    return any(tag.strip().removeprefix("W/") == etag for tag in (header or "").split(","))


def _head(handler, kind, etag, ext, page=b""):
    head = {
        "Content-Type": kind + ("; charset=utf-8" if ext in TEXT else ""),
        "ETag": etag,
        "Cache-Control": _cache(ext),
        "Vary": "Accept-Encoding",
        "X-Content-Type-Options": "nosniff",
    }
    secure = ops.security_headers(
        handler.remote_config().get("origins", []),
        handler.headers.get("X-Forwarded-Proto") == "https",
    )
    secure["Content-Security-Policy"] = secure.get("Content-Security-Policy", "frame-ancestors 'self'")
    secure["Content-Security-Policy"] += "; " + policy(page)
    head.update(secure)
    return head


def _send(handler, status, headers, body=b""):
    handler.response_sent = True
    handler.send_response(status)
    for name, value in headers.items():
        handler.send_header(name, value)
    handler.end_headers()
    if body and handler.command != "HEAD":
        handler.wfile.write(body)


def serve(handler):
    path = handler.path.split("?", 1)[0]
    if path == "/site":
        return _send(handler, 302, {"Location": "/site/", "Content-Length": "0"})
    target = find(path)
    if target is None:
        return handler.reply({"error": "Not found"}, status=404)
    ext = target.suffix.lower()
    kind = TYPES[ext]
    st = target.stat()
    etag = '"%x-%x"' % (st.st_mtime_ns, st.st_size)
    if ext in VIDEO:
        return _ranged(handler, target, kind, etag, ext, st.st_size)
    if _matches(handler.headers.get("If-None-Match"), etag):
        head = _head(handler, kind, etag, ext)
        head.pop("Content-Type")
        return _send(handler, 304, head)
    raw = target.read_bytes()
    head = _head(handler, kind, etag, ext, raw if ext == ".html" else b"")
    body = raw
    if ext in TEXT and len(raw) > 1024 and "gzip" in handler.headers.get("Accept-Encoding", "").lower():
        body = gzip.compress(raw, 6)
        head["Content-Encoding"] = "gzip"
    head["Content-Length"] = str(len(body))
    return _send(handler, 200, head, body)


def _ranged(handler, target, kind, etag, ext, size):
    start, end, status = 0, size - 1, 200
    m = re.fullmatch(r"bytes=(\d*)-(\d*)", handler.headers.get("Range", "") or "")
    if m and (m.group(1) or m.group(2)):
        if m.group(1):
            start = int(m.group(1))
            end = min(int(m.group(2)), size - 1) if m.group(2) else size - 1
        else:
            start = max(0, size - int(m.group(2)))
        if start > end or start >= size:
            return _send(handler, 416, {"Content-Range": "bytes */%d" % size, "Content-Length": "0"})
        status = 206
    head = _head(handler, kind, etag, ext)
    head["Accept-Ranges"] = "bytes"
    head["Content-Length"] = str(end - start + 1)
    if status == 206:
        head["Content-Range"] = "bytes %d-%d/%d" % (start, end, size)
    _send(handler, status, head)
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
