"""Instant front-end updates: a commit that only changes front-end files is copied at once; one that also changes a
server file waits for the full deploy; nothing unsafe is ever written."""

import io
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hot_sync as hs

SHA = "a" * 40
SHA2 = "b" * 40


def archive(files):
    """A commit archive the way GitHub makes it: everything inside one folder named repo-sha."""
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        d = tarfile.TarInfo("repo-" + SHA)
        d.type = tarfile.DIRTYPE
        tar.addfile(d)
        for name, data in files.items():
            t = tarfile.TarInfo("repo-" + SHA + "/" + name)
            t.size = len(data)
            tar.addfile(t, io.BytesIO(data))
    return buf.getvalue()


class Kinds(unittest.TestCase):
    def test_what_is_copied_ignored_or_waited_for(self):
        for name, want in {
            "responsive.css": "front",
            "new-ui.js": "front",
            "index.html": "front",
            "favicon.svg": "front",
            "server.py": "block",
            "requirements.txt": "block",
            "tests/e2e/x.spec.cjs": "ignore",
            "docs/a.md": "ignore",
            ".github/workflows/a.yml": "ignore",
            "CLAUDE.md": "ignore",
            "package.json": "ignore",
            "drafts.json": "ignore",
            "poster.jpg": "ignore",
            ".gitignore": "ignore",
            "static/app.js": "block",  # a folder the server might read: never guessed
        }.items():
            self.assertEqual(hs.kind(name), want, name)


class Protocol(unittest.TestCase):
    def test_ls_refs_question_and_answer(self):
        body = hs.ls_refs_body("main")
        self.assertIn(b"ref-prefix refs/heads/main\n", body)
        self.assertTrue(body.endswith(b"0000"))
        line = (SHA + " refs/heads/main\n").encode()
        answer = b"%04x" % (len(line) + 4) + line + b"0000"
        self.assertEqual(hs.parse_ls_refs(answer), SHA)
        self.assertEqual(hs.parse_ls_refs(b"0000"), "")
        other = (SHA + " refs/heads/other\n").encode()
        self.assertEqual(hs.parse_ls_refs(b"%04x" % (len(other) + 4) + other + b"0000"), "")


class Sync(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.logs = []
        self.commit = {}
        self.sha = SHA
        self.fetched = []

        def get_commit(sha):
            self.fetched.append(sha)
            return archive(self.commit)

        self.sync = hs.HotSync(
            self.root, get_sha=lambda: self.sha, get_commit=get_commit, log=self.logs.append
        )

    def tearDown(self):
        self.tmp.cleanup()

    def put(self, name, text):
        (self.root / name).write_text(text, encoding="utf-8")

    def test_a_front_end_only_commit_is_written_at_once(self):
        self.put("server.py", "print('same')")
        self.put("responsive.css", "old")
        self.commit = {
            "server.py": b"print('same')",
            "responsive.css": b"new",
            "new-ui.js": b"var a = 1;",
        }
        self.assertIn("live", self.sync.tick())
        self.assertEqual((self.root / "responsive.css").read_text(), "new")
        self.assertEqual((self.root / "new-ui.js").read_text(), "var a = 1;")
        self.assertEqual(list(self.root.glob(".hot-*")), [])  # no temp file left behind

    def test_a_commit_that_also_changes_the_server_waits_for_the_full_deploy(self):
        self.put("server.py", "print('old')")
        self.put("responsive.css", "old")
        self.commit = {"server.py": b"print('new')", "responsive.css": b"new"}
        self.assertIn("waiting for the full deploy", self.sync.tick())
        self.assertEqual((self.root / "responsive.css").read_text(), "old")
        # the full deploy lands (server.py now matches): the next look copies the front-end files
        self.put("server.py", "print('new')")
        self.assertIn("live", self.sync.tick())
        self.assertEqual((self.root / "responsive.css").read_text(), "new")

    def test_a_copy_with_windows_line_endings_is_the_same_file(self):
        (self.root / "server.py").write_bytes(b"a = 1\r\nb = 2\r\n")
        (self.root / "responsive.css").write_bytes(b"x {\r\n}\r\n")
        self.commit = {"server.py": b"a = 1\nb = 2\n", "responsive.css": b"x {\n}\n"}
        self.assertIn("live", self.sync.tick())
        # nothing was rewritten: the front-end file keeps the line endings it has
        self.assertEqual((self.root / "responsive.css").read_bytes(), b"x {\r\n}\r\n")

    def test_a_picture_is_compared_byte_for_byte(self):
        (self.root / "icon.png").write_bytes(b"\x89PNG\r\n\x1a\n-old")
        self.commit = {"icon.png": b"\x89PNG\r\n\x1a\n-new"}
        self.assertIn("live", self.sync.tick())
        self.assertEqual((self.root / "icon.png").read_bytes(), b"\x89PNG\r\n\x1a\n-new")

    def test_nothing_new_downloads_nothing_and_writes_nothing(self):
        self.commit = {"responsive.css": b"x"}
        self.sync.tick()
        self.sync.tick()
        self.assertEqual(self.fetched, [SHA])  # the archive is fetched once per commit id
        self.sha = SHA2
        self.sync.tick()
        self.assertEqual(self.fetched, [SHA, SHA2])

    def test_never_deletes_and_ignores_files_the_server_never_reads(self):
        self.put("old-feature.js", "keep me")
        self.put("server.py", "s")
        self.commit = {
            "server.py": b"s",
            "tests/a.spec.cjs": b"x",
            "docs/n.md": b"y",
            "package.json": b"{}",
        }
        self.assertIn("live", self.sync.tick())
        self.assertEqual((self.root / "old-feature.js").read_text(), "keep me")
        self.assertFalse((self.root / "tests").exists())
        self.assertFalse((self.root / "package.json").exists())

    def test_unsafe_names_and_huge_files_are_never_written(self):
        files = {"../evil.js": b"x", "a/../../b.js": b"x", "ok.js": b"var ok = 1;"}
        front, _ = hs.read_commit(archive(files))
        self.assertEqual(sorted(front), ["ok.js"])
        with self.assertRaises(ValueError):
            self.sync._write("../evil.js", b"x")
        with self.assertRaises(ValueError):
            hs.fetch_commit("not-a-sha")

    def test_a_script_that_does_not_parse_is_refused_and_nothing_is_written(self):
        from shutil import which

        if not which("node"):
            self.skipTest(
                "no node here"
            )  # the live server may have none: it then writes without the check
        self.put("new-ui.js", "var good = 1;")
        self.put("responsive.css", "old")
        self.commit = {"new-ui.js": b"function (", "responsive.css": b"new"}
        self.assertIn("refused", self.sync.tick())
        self.assertEqual((self.root / "new-ui.js").read_text(), "var good = 1;")
        self.assertEqual((self.root / "responsive.css").read_text(), "old")
        self.assertIn("refused", self.sync.tick())  # asked again: still refused, node not run again
        self.commit = {"new-ui.js": b"var fixed = 2;", "responsive.css": b"new"}
        self.sha = SHA2
        self.assertIn("live", self.sync.tick())
        self.assertEqual((self.root / "new-ui.js").read_text(), "var fixed = 2;")

    def test_a_failure_is_reported_and_the_loop_keeps_going(self):
        calls = []

        def get_sha():
            calls.append(1)
            raise OSError("no network")

        sync = hs.HotSync(self.root, get_sha=get_sha, log=self.logs.append)
        stop = hs.threading.Event()
        orig = hs.INTERVAL
        hs.INTERVAL = 0.01
        try:
            t = hs.threading.Thread(target=sync.run, args=(stop,))
            t.start()
            while len(calls) < 3:
                stop.wait(0.01)
            stop.set()
            t.join(5)
        finally:
            hs.INTERVAL = orig
        self.assertGreaterEqual(len(calls), 3)
        self.assertIn("could not check", hs.STATUS["note"])


class Switch(unittest.TestCase):
    def test_off_in_a_git_checkout_and_with_the_flag(self):
        import os

        with tempfile.TemporaryDirectory() as d:
            os.environ.pop("GIVELIFE_HOT_SYNC", None)
            self.assertTrue(hs.enabled(d)[0])
            (Path(d) / ".git").mkdir()
            self.assertFalse(hs.enabled(d)[0])
            os.environ["GIVELIFE_HOT_SYNC"] = "1"
            try:
                self.assertTrue(hs.enabled(d)[0])
                os.environ["GIVELIFE_HOT_SYNC"] = "0"
                self.assertFalse(hs.enabled(d)[0])
            finally:
                os.environ.pop("GIVELIFE_HOT_SYNC", None)


if __name__ == "__main__":
    unittest.main()
