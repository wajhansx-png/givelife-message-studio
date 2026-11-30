"""The screens get a small copy of the poster (made by the browser when it saves the poster) instead of the whole
poster: only ever for that exact poster, and a repeat load is a tiny 304. What WhatsApp gets is never the small copy."""

import base64
import http.client
import json
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

import test_manual_sends as fixture

app = fixture.app
AUTH = {"Authorization": "Bearer test-only-studio-access-key"}
BIG = b"\xff\xd8\xff\xe0" + b"\x01" * 5000
SMALL = b"\xff\xd8\xff\xdb" + b"\x02" * 300


def url(raw, mime="image/jpeg"):
    return f"data:{mime};base64," + base64.b64encode(raw).decode()


class Store(dict):
    def __bool__(self):  # an empty store is still a store
        return True

    def put(self, k, v):
        self[k] = v


class PosterPreview(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        d = Path(tmp.name)
        (d / "attachments").mkdir()
        for p in (
            patch.object(app, "DATA", d),
            patch.object(app, "ATT", d / "attachments"),
            patch.object(app, "STORE", Store()),
        ):
            p.start()
            self.addCleanup(p.stop)
        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.addCleanup(self.srv.server_close)
        self.addCleanup(self.srv.shutdown)

    def get(self, path, etag=None):
        c = http.client.HTTPConnection("127.0.0.1", self.srv.server_port)
        c.request("GET", path, headers={**AUTH, **({"If-None-Match": etag} if etag else {})})
        r = c.getresponse()
        body = r.read()
        c.close()
        return r.status, r.getheader("ETag"), body

    def post(self, path, body):
        c = http.client.HTTPConnection("127.0.0.1", self.srv.server_port)
        c.request(
            "POST",
            path,
            body=json.dumps(body),
            headers={**AUTH, "Content-Type": "application/json"},
        )
        r = c.getresponse()
        d = json.loads(r.read() or b"{}")
        c.close()
        return r.status, d

    def test_the_screens_get_the_small_copy_and_a_repeat_load_is_a_304(self):
        status, d = self.post(
            "/upload-image", {"use": "dm_poster", "data": url(BIG), "preview": url(SMALL)}
        )
        self.assertEqual((status, d.get("id")), (200, "poster"))
        status, etag, body = self.get("/poster-preview")
        self.assertEqual((status, body), (200, SMALL))
        self.assertEqual(self.get("/poster-preview", etag)[:1], (304,))  # nothing is sent again
        status, full, body = self.get("/poster")
        self.assertEqual((status, body), (200, BIG))  # what WhatsApp gets is the whole poster
        self.assertEqual(self.get("/poster", full)[:1], (304,))
        self.assertNotEqual(etag, full)

    def test_a_poster_saved_without_a_small_copy_gives_the_whole_one_until_a_screen_sends_one(self):
        self.post("/upload-image", {"use": "dm_poster", "data": url(BIG), "preview": url(SMALL)})
        new = b"\xff\xd8\xff\xe1" + b"\x03" * 4000
        self.post("/upload-image", {"use": "dm_poster", "data": url(new)})  # no small copy
        status, etag, body = self.get("/poster-preview")
        self.assertEqual((status, body), (200, new))  # never the old poster's small copy
        tag = etag.strip('"')
        for bad in (
            {"tag": "an-older-poster", "data": url(SMALL)},
            {"tag": tag, "data": url(SMALL, "image/png")},
            {"tag": tag, "data": url(b"not a picture")},
        ):
            self.assertEqual(self.post("/poster-preview", bad)[1], {"saved": False})
        self.assertEqual(self.get("/poster-preview")[2], new)
        self.assertEqual(
            self.post("/poster-preview", {"tag": tag, "data": url(SMALL)})[1], {"saved": True}
        )
        self.assertEqual(self.get("/poster-preview")[2], SMALL)

    def test_no_poster_yet_is_a_plain_note(self):
        status, _, body = self.get("/poster-preview")
        self.assertEqual(status, 404)
        self.assertIn("no poster picture yet", json.loads(body)["error"])


if __name__ == "__main__":
    unittest.main()
