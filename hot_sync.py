"""Instant front-end updates (owner, 2026-12-13: "live in seconds, the rest after").

The full deploy (build + restart) takes about a minute. A change to the front-end files (the .js .css .html and
picture files in the top folder) needs neither: the server re-reads them when they change on disk. So this loop asks
GitHub every few seconds what `main` is (65 bytes). When it moved it takes the commit's files and

  * a front-end file that differs is written over the one on disk (temp file + rename, one file at a time);
  * if ANY other file the server runs (a .py, requirements, ...) also differs, nothing is written: the page and the
    server would not match, so the normal deploy brings everything together a minute later, then this loop finds
    nothing left to do.

It never deletes, never touches data, and only writes plain top-level file names of the kinds above. It stays off in a
git checkout (a developer's copy would be overwritten) and with GIVELIFE_HOT_SYNC=0; GIVELIFE_HOT_SYNC=1 forces it on.
`status()` is shown in /health.
"""

from __future__ import annotations

import hashlib
import io
import os
import re
import shutil
import subprocess
import tarfile
import tempfile
import threading
import urllib.request
from pathlib import Path

REPO = "wajhansx-png/givelife-message-studio"
BRANCH = "main"
INTERVAL = 5  # seconds between looks; one look is a 65-byte answer
MAX_TARBALL = 80 * 1024 * 1024
MAX_FILE = 8 * 1024 * 1024
FRONT_EXT = (".js", ".css", ".html", ".svg", ".ico", ".png", ".webmanifest")
# folders and files the running server never reads: a difference there is no reason to wait for the full deploy
IGNORE_DIRS = {
    "tests",
    "docs",
    ".github",
    "scripts",
    "graphify-out",
    "node_modules",
    "build",
    ".claude",
}
IGNORE_EXT = (".md", ".yml", ".yaml", ".cjs", ".mjs")
# top-level files the running server does not use (developer tools) or that the app keeps as live data in its own
# data folder (drafts.json, poster.jpg): a difference there is never a reason to wait, and they are never written
IGNORE_FILES = {
    "Dockerfile",
    "package.json",
    "requirements-dev.txt",
    "ruff.toml",
    "drafts.json",
    "campaign-blocks.json",
    "poster.jpg",
}
# files compared byte for byte; every other file is compared with its line endings made alike (a copy that came through a
# Windows machine has CRLF where git has LF, and the full deploy treats those as the same file)
BINARY_EXT = (
    ".png",
    ".ico",
    ".jpg",
    ".jpeg",
    ".gif",
    ".webp",
    ".pdf",
    ".mp4",
    ".woff2",
    ".sqlite",
    ".db",
)
SAFE_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")

STATUS = {"on": False, "note": "not started", "sha": ""}


def kind(path: str) -> str:
    """'front' (copy it), 'ignore' (the server never reads it) or 'block' (the full deploy must bring it)."""
    if "/" not in path:
        if path in IGNORE_FILES or path.endswith(IGNORE_EXT) or path.startswith("."):
            return "ignore"
        return "front" if path.endswith(FRONT_EXT) and SAFE_NAME.match(path) else "block"
    return "ignore" if path.split("/", 1)[0] in IGNORE_DIRS else "block"


def alike(path: str, data: bytes) -> bytes:
    """The bytes to compare: text with CRLF turned into LF, pictures and other binary files untouched."""
    return data if path.lower().endswith(BINARY_EXT) else data.replace(b"\r\n", b"\n")


def _pkt(data: bytes) -> bytes:
    return b"%04x" % (len(data) + 4) + data


def ls_refs_body(branch: str = BRANCH) -> bytes:
    """git protocol v2 `ls-refs` asking for one branch only (the reply is a single short line)."""
    return (
        _pkt(b"command=ls-refs\n")
        + _pkt(b"agent=givelife-hot-sync\n")
        + b"0001"
        + _pkt(b"ref-prefix refs/heads/" + branch.encode() + b"\n")
        + b"0000"
    )


def parse_ls_refs(data: bytes, branch: str = BRANCH) -> str:
    """The commit id of refs/heads/<branch> from an ls-refs answer ('' when it is not there)."""
    want = ("refs/heads/" + branch).encode()
    i = 0
    while i + 4 <= len(data):
        n = int(data[i : i + 4], 16)
        if n < 4:  # flush / delimiter
            i += 4
            continue
        line = data[i + 4 : i + n].split()
        i += n
        if len(line) >= 2 and line[1] == want and re.fullmatch(rb"[0-9a-f]{40}", line[0]):
            return line[0].decode()
    return ""


def fetch_sha() -> str:
    req = urllib.request.Request(
        f"https://github.com/{REPO}.git/git-upload-pack",
        data=ls_refs_body(),
        headers={
            "Content-Type": "application/x-git-upload-pack-request",
            "Accept": "application/x-git-upload-pack-result",
            "Git-Protocol": "version=2",
            "User-Agent": "git/2.43.0",
        },
    )
    with urllib.request.urlopen(req, timeout=15) as r:
        return parse_ls_refs(r.read(1 << 16))


def fetch_commit(sha: str) -> bytes:
    """The whole commit as a .tar.gz, by its commit id (so a stale cache can never answer for another commit)."""
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise ValueError("bad commit id")
    req = urllib.request.Request(
        f"https://codeload.github.com/{REPO}/tar.gz/{sha}",
        headers={"User-Agent": "givelife-hot-sync"},
    )
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read(MAX_TARBALL + 1)
    if len(data) > MAX_TARBALL:
        raise ValueError("commit archive too large")
    return data


def read_commit(blob: bytes) -> tuple[dict[str, bytes], dict[str, str]]:
    """(front-end files with their bytes, every other file with its sha1) of a commit archive."""
    front: dict[str, bytes] = {}
    others: dict[str, str] = {}
    with tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz") as tar:
        for m in tar:
            if not m.isfile() or "/" not in m.name:
                continue
            path = m.name.split("/", 1)[1]
            if not path or ".." in path.split("/"):
                continue
            f = tar.extractfile(m)
            if f is None:
                continue
            k = kind(path)
            if k == "front":
                if m.size > MAX_FILE:
                    continue
                front[path] = f.read()
            elif k == "block":
                others[path] = hashlib.sha1(
                    alike(path, f.read()), usedforsecurity=False
                ).hexdigest()
    return front, others


class HotSync:
    def __init__(self, root, get_sha=fetch_sha, get_commit=fetch_commit, log=print):
        self.root = Path(root).resolve()
        self.get_sha, self.get_commit, self.log = get_sha, get_commit, log
        self.sha = ""
        self.commit: tuple[dict[str, bytes], dict[str, str]] = ({}, {})
        self.digests: dict[str, tuple[tuple[int, int], str]] = {}
        self.note = ""
        self.refused = ""

    def _digest(self, path: str):
        p = self.root / path
        try:
            st = p.stat()
        except OSError:
            return None
        key = (st.st_mtime_ns, st.st_size)
        hit = self.digests.get(path)
        if hit and hit[0] == key:
            return hit[1]
        d = hashlib.sha1(alike(path, p.read_bytes()), usedforsecurity=False).hexdigest()
        self.digests[path] = (key, d)
        return d

    def _write(self, path: str, data: bytes) -> None:
        if not SAFE_NAME.match(path):
            raise ValueError("unsafe name " + path)
        dest = self.root / path
        tmp = self.root / (".hot-" + path + ".tmp")
        tmp.write_bytes(data)
        os.chmod(tmp, 0o644)
        os.replace(tmp, dest)  # one rename: a request sees the old file or the new one, never half

    def _syntax_error(self, files: dict[str, bytes]) -> str:
        """The first .js file that does not parse ('' when all do, or when this machine has no node to ask)."""
        node = shutil.which("node")
        if not node:
            return ""
        with tempfile.TemporaryDirectory() as tmp:
            for name, data in files.items():
                if not name.endswith(".js"):
                    continue
                f = Path(tmp) / name
                f.write_bytes(data)
                r = subprocess.run([node, "--check", str(f)], capture_output=True, timeout=20)
                if r.returncode != 0:
                    return name
        return ""

    def tick(self) -> str:
        """One look. Returns what happened (also kept in STATUS)."""
        sha = self.get_sha()
        if not sha:
            return self._set("GitHub did not name main")
        if sha != self.sha:
            self.commit = read_commit(self.get_commit(sha))
            self.sha = sha
        front, others = self.commit
        blockers = [p for p, d in others.items() if self._digest(p) != d]
        if blockers:
            first = sorted(blockers)[0]
            size = (
                (self.root / first).stat().st_size if (self.root / first).is_file() else "missing"
            )
            return self._set(
                f"waiting for the full deploy ({len(blockers)} server file(s) differ: "
                f"{', '.join(sorted(blockers)[:5])}; {first} is {size} bytes here)"
            )
        changed = [
            p
            for p, data in front.items()
            if not (self.root / p).is_file()
            or alike(p, (self.root / p).read_bytes()) != alike(p, data)
        ]
        if changed and self.refused != sha:
            bad = self._syntax_error({p: front[p] for p in changed})
            if bad:
                self.refused = sha
                return self._set(f"refused {sha[:7]}: {bad} does not parse (nothing written)")
        elif changed:
            return self._set(f"refused {sha[:7]}: a file does not parse (nothing written)")
        for p in changed:
            self._write(p, front[p])
        if changed:
            self.log(
                f"[hot-sync] {sha[:7]}: wrote {len(changed)} front-end file(s): {', '.join(sorted(changed))}"
            )
        return self._set(
            f"live: {sha[:7]}" + (f" (just wrote {len(changed)} file(s))" if changed else ""),
            sha=sha,
        )

    def _set(self, note: str, sha: str = "") -> str:
        if note != self.note:
            self.note = note
            if not note.startswith("live"):
                self.log("[hot-sync] " + note)
        STATUS.update(on=True, note=note, sha=sha[:7] if sha else STATUS.get("sha", ""))
        return note

    def run(self, stop: threading.Event | None = None) -> None:
        stop = stop or threading.Event()
        wait = INTERVAL
        while not stop.is_set():
            try:
                self.tick()
                wait = INTERVAL
            except Exception as exc:  # network, GitHub or disk trouble: say so, look again later, never crash the site
                wait = min(120, wait * 2)
                self._set("could not check: " + type(exc).__name__)
            stop.wait(wait)


def enabled(root) -> tuple[bool, str]:
    flag = os.environ.get("GIVELIFE_HOT_SYNC", "").strip()
    if flag == "0":
        return False, "off (GIVELIFE_HOT_SYNC=0)"
    if flag == "1":
        return True, "on (GIVELIFE_HOT_SYNC=1)"
    if (Path(root) / ".git").exists():
        return False, "off (a git checkout: the files are yours)"
    return True, "on"


def start(root) -> threading.Thread | None:
    ok, why = enabled(root)
    if not ok:
        STATUS.update(on=False, note=why)
        return None
    STATUS.update(on=True, note="starting")
    t = threading.Thread(target=HotSync(root).run, daemon=True, name="hot-sync")
    t.start()
    return t


def status() -> dict:
    return dict(STATUS)
