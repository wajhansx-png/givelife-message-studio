"""The public one-page website is served read-only at /site/, safely, and videos answer byte ranges."""

import http.client
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

import test_manual_sends as fixture
import site_files

app = fixture.app


class SiteRoutes(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.site = Path(tmp.name) / "website"
        (self.site / "media").mkdir(parents=True)
        (self.site / "index.html").write_text("<!doctype html><title>Site</title>" + "x" * 2000)
        (self.site / "site.css").write_text("body{color:red}")
        (self.site / "README.md").write_text("private notes")
        (self.site / "media" / "clip.mp4").write_bytes(bytes(range(200)))
        (Path(tmp.name) / "secret.json").write_text('{"secret": true}')
        patcher = patch.object(site_files, "SITE_DIR", self.site)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.addCleanup(self.srv.server_close)
        self.addCleanup(self.srv.shutdown)

    def get(self, path, method="GET", headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.srv.server_port)
        conn.request(method, path, headers=headers or {})
        r = conn.getresponse()
        body = r.read()
        out = (r.status, dict((k.lower(), v) for k, v in r.getheaders()), body)
        conn.close()
        return out

    def test_pages_and_files_are_served_without_a_key(self):
        status, head, body = self.get("/site/")
        self.assertEqual(status, 200)
        self.assertIn("text/html", head["content-type"])
        self.assertIn(b"<title>Site</title>", body)
        self.assertEqual(self.get("/site/site.css")[0], 200)
        self.assertEqual(self.get("/site/?x=1")[0], 200)
        self.assertEqual(self.get("/site/", "HEAD")[0], 200)

    def test_bare_address_goes_to_the_slash_address(self):
        status, head, _ = self.get("/site")
        self.assertEqual((status, head["location"]), (302, "/site/"))

    def test_only_known_file_types_inside_the_folder(self):
        for path in (
            "/site/README.md",
            "/site/missing.css",
            "/site/media/",
            "/site/../secret.json",
            "/site/%2e%2e/secret.json",
            "/site/..%2fsecret.json",
            "/site/media/../../secret.json",
            "/site//etc/passwd",
        ):
            with self.subTest(path=path):
                self.assertEqual(self.get(path)[0], 404)

    def test_repeat_load_is_a_304(self):
        _, head, _ = self.get("/site/site.css")
        status, _, body = self.get("/site/site.css", headers={"If-None-Match": head["etag"]})
        self.assertEqual((status, body), (304, b""))

    def test_big_text_is_gzipped_when_asked(self):
        _, head, _ = self.get("/site/", headers={"Accept-Encoding": "gzip"})
        self.assertEqual(head.get("content-encoding"), "gzip")

    def test_video_answers_byte_ranges(self):
        status, head, body = self.get("/site/media/clip.mp4")
        self.assertEqual((status, len(body), head["accept-ranges"]), (200, 200, "bytes"))
        self.assertEqual(head["content-type"], "video/mp4")
        status, head, body = self.get("/site/media/clip.mp4", headers={"Range": "bytes=10-19"})
        self.assertEqual(
            (status, body, head["content-range"]), (206, bytes(range(10, 20)), "bytes 10-19/200")
        )
        status, head, body = self.get("/site/media/clip.mp4", headers={"Range": "bytes=190-"})
        self.assertEqual((status, len(body)), (206, 10))
        status, head, body = self.get("/site/media/clip.mp4", headers={"Range": "bytes=-5"})
        self.assertEqual((status, body), (206, bytes(range(195, 200))))
        self.assertEqual(self.get("/site/media/clip.mp4", headers={"Range": "bytes=500-"})[0], 416)
        self.assertEqual(self.get("/site/media/clip.mp4", "HEAD")[2], b"")

    def test_framing_is_still_blocked(self):
        _, head, _ = self.get("/site/")
        self.assertIn("frame-ancestors 'self'", head["content-security-policy"])

    def test_the_real_site_folder_has_what_the_page_needs(self):
        real = Path(site_files.__file__).resolve().parent / "website"
        for name in ("index.html", "site.css", "site.js", "content.json", "reels.json"):
            self.assertTrue((real / name).is_file(), name)


if __name__ == "__main__":
    unittest.main()
