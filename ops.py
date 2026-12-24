"""Response hardening and redacted runtime diagnostics; never logs request bodies or secrets."""

import base64
import functools
import hashlib
import json
import logging
import re
import threading
import traceback
import uuid
from urllib.parse import urlsplit

LOG = logging.getLogger("givelife.ops")
_lock = threading.Lock()
_last = None


READER = (
    "https://cdn.jsdelivr.net"  # the payment-screenshot reader (money-proof.js) comes from here
)
_INLINE = re.compile(rb"<script>(.*?)</script>", re.S)


@functools.lru_cache(maxsize=16)
def page_policy(page):
    """What a page may load and run. Only our own files, its own small start-up scripts (by fingerprint) and the
    screenshot reader: a script that slipped into a name or a message has no way to run or to send anything out."""
    own = " ".join(
        "'sha256-" + base64.b64encode(hashlib.sha256(code).digest()).decode() + "'"
        for code in _INLINE.findall(page)
    )
    return (
        f"default-src 'self'; script-src 'self' 'wasm-unsafe-eval' {READER} {own}; worker-src 'self' blob:; "
        f"connect-src 'self' data: blob: {READER}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
        "media-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; "
    )


def security_headers(origins=(), https=False, page=b""):
    """The safety headers of every answer. `page`: the HTML that is sent, for its own policy."""
    trusted = []
    for origin in origins:
        p = urlsplit(origin)
        if (
            p.scheme == "https"
            and p.netloc
            and not p.username
            and p.path in ("", "/")
            and not p.query
            and not p.fragment
            and not any(c.isspace() for c in origin)
        ):
            trusted.append(p.scheme + "://" + p.netloc)
    headers = {
        "Content-Security-Policy": (page_policy(page) if page else "")
        + "frame-ancestors 'self'"
        + "".join(" " + o for o in trusted),
        "Referrer-Policy": "no-referrer",
        "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    }
    if not trusted:
        headers["X-Frame-Options"] = "SAMEORIGIN"
    if https:
        headers["Strict-Transport-Security"] = "max-age=31536000"
    return headers


def record_error(handler, exc):
    global _last
    ident = uuid.uuid4().hex
    # Code locations and type identify the fault without serialising exception arguments,
    # headers, URL parameters, database URLs, donor records or a fundraising message.
    frames = [
        {"file": f.filename.rsplit("/", 1)[-1], "line": f.lineno, "function": f.name}
        for f in traceback.extract_tb(exc.__traceback__)[-8:]
    ]
    event = {
        "event": "request_failed",
        "id": ident,
        "method": getattr(handler, "command", "unknown"),
        "route": ("/" + getattr(handler, "path", "").split("?", 1)[0].strip("/").split("/")[0]),
        "error_type": type(exc).__name__,
        "frames": frames,
    }
    with _lock:
        _last = event
    LOG.error("%s", json.dumps(event))
    return ident


def diagnostics():
    with _lock:
        return {"last_error": dict(_last) if _last else None}
