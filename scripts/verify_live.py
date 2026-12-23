"""Is this commit live on Oracle? Compares the files the site serves with the same files in git (line endings ignored).

    python scripts/verify_live.py                 # main, waits up to 3 minutes
    python scripts/verify_live.py --ref HEAD      # the branch just deployed with "Deploy to Oracle"
    python scripts/verify_live.py --wait 0        # one look, no waiting

new-ui.css is served with ".UI2" swapped for the strong prefix (server.NEW_UI_PREFIX), so it is swapped here too: a raw
compare of that file never matches and looks like a deploy that never finishes. /health cannot tell (version: local).
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
import urllib.request

SITE = "https://129-225-68-143.sslip.io"
FILES = ("responsive.css", "new-ui.js", "donors.js", "new-ui.css")
FRONT_EXT = (".js", ".css", ".html")
NEW_UI_PREFIX = "html body.ui2" + "".join(":not(#%s)" % c for c in "abcdefgh")


def wanted(ref: str, name: str) -> str:
    text = subprocess.run(
        ["git", "show", f"{ref}:{name}"], check=True, capture_output=True
    ).stdout.decode("utf-8")
    text = text.replace("\r", "")
    return (
        text.replace(".UI2", NEW_UI_PREFIX)
        if name in ("new-ui.css", "giki.css", "receipts.css", "case-setup.css")
        else text
    )


def served(site: str, name: str) -> str:
    # no ?query: the server only knows these files by their plain path (a query string answers 401)
    req = urllib.request.Request(f"{site}/{name}", headers={"Cache-Control": "no-cache"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read().decode("utf-8").replace("\r", "")


def files_to_check(ref: str) -> tuple[str, ...]:
    """The four main files plus every top-level front-end file the commit itself changed."""
    out = subprocess.run(
        ["git", "diff-tree", "--no-commit-id", "--name-only", "-r", ref],
        capture_output=True,
        text=True,
    ).stdout.split()
    extra = [f for f in out if "/" not in f and f.endswith(FRONT_EXT) and f not in FILES]
    return FILES + tuple(extra)


def hot_sync_note(site: str) -> str:
    """What the instant-update loop says in /health ('' when the site does not say)."""
    try:
        with urllib.request.urlopen(f"{site}/health", timeout=10) as r:
            return json.loads(r.read()).get("hot_sync", {}).get("note", "")
    except Exception:
        return ""


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--ref", default="origin/main")
    ap.add_argument("--site", default=SITE)
    ap.add_argument("--wait", type=int, default=180, help="seconds to keep looking (0 = once)")
    args = ap.parse_args()
    if args.ref.startswith("origin/"):
        subprocess.run(["git", "fetch", "-q", "origin", args.ref.split("/", 1)[1]], check=False)
    start = time.time()
    names = files_to_check(args.ref)
    while True:
        bad = []
        for name in names:
            try:
                same = wanted(args.ref, name) == served(args.site, name)
            except Exception as e:  # network or git trouble: report, keep looking
                same = False
                print(f"  {name}: {e}", file=sys.stderr)
            if not same:
                bad.append(name)
        if not bad:
            print(
                f"LIVE: {args.ref} is on {args.site} after {time.time() - start:.0f}s "
                f"({len(names)} files checked; instant updates: {hot_sync_note(args.site) or 'not reported'})"
            )
            return 0
        if time.time() - start >= args.wait:
            print("NOT LIVE yet, still different: " + ", ".join(bad))
            return 1
        time.sleep(5)


if __name__ == "__main__":
    sys.exit(main())
