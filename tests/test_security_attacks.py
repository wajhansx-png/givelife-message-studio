"""Attacks on the real server, on this computer only: no key, guessed keys, SQL and path tricks, wrong types, other
web pages, damaged files. No WhatsApp is reachable and nothing is sent."""

import base64
import http.client
import json
import re
import threading
import unittest
import urllib.parse
from http.server import ThreadingHTTPServer
from unittest.mock import patch

import test_manual_sends as fixture
from test_manual_sends import app

from guess_limit import GuessLimit

KEY = "Bearer test-only-studio-access-key"
PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)
NASTY = [
    "' OR '1'='1",
    "'; DROP TABLE givelife_studio_state; --",
    '" UNION SELECT key, value FROM givelife_studio_state --',
    "1); SELECT pg_sleep(5); --",
    "../../../../etc/passwd",
    "..%2f..%2f..%2fetc%2fpasswd",
    "$(touch /tmp/x); `id`",
    "\x00\x1f\u202e",
    "%s%s%n{0.__class__}",
    "a" * 5000,
]
# What must never stand in an answer: a piece of the program, of the database or of the machine.
LEAKS = re.compile(
    r'Traceback|File "|sqlite3|psycopg|givelife_studio_state|root:x:0|/home/|site-packages'
)


class Attacks(unittest.TestCase):
    def setUp(self):
        fixture.SendTests.setUp(self)
        self.addCleanup(fixture.SendTests.tearDown, self)
        limit = patch.object(app, "WRONG_KEYS", GuessLimit(tries=30))
        limit.start()
        self.addCleanup(limit.stop)
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
        self.http.daemon_threads = True
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.addCleanup(self.http.server_close)
        self.addCleanup(self.http.shutdown)

    def ask(self, method, path, body=None, key=KEY, **headers):
        """Status, headers and text of one answer. A dropped connection fails the test by itself."""
        headers = {name.replace("_", "-"): value for name, value in headers.items()}
        if key is not None:
            headers["Authorization"] = key
        if body is not None and not isinstance(body, bytes):
            body = json.dumps(body).encode()
        conn = http.client.HTTPConnection("127.0.0.1", self.http.server_port, timeout=30)
        try:
            conn.request(method, path, body, headers)
            answer = conn.getresponse()
            return (
                answer.status,
                dict(answer.getheaders()),
                answer.read().decode("utf-8", "replace"),
            )
        finally:
            conn.close()


class Doors(Attacks):
    def test_no_private_address_answers_without_the_key(self):
        for method, routes in app.ROUTES.items():
            for path in routes:
                for key in (None, "", "Bearer ", "Bearer wrong", "Basic dGVzdDp0ZXN0", KEY + "x"):
                    with self.subTest(method=method, path=path, key=key):
                        body = {} if method == "POST" else None
                        self.assertEqual(self.ask(method, path, body, key)[0], 401)

    def test_a_key_with_odd_letters_is_refused_not_a_crash(self):
        for key in ("Bearer \xe9\xff", "Bearer " + "x" * 20000):
            self.assertEqual(self.ask("GET", "/drafts", key=key)[0], 401)

    def test_guessing_keys_is_stopped_for_the_guesser_only(self):
        guesser, owner = "203.0.113.9", "198.51.100.7"
        seen = [
            self.ask("GET", "/drafts", key=f"Bearer guess-{n}", X_Forwarded_For=guesser)[0]
            for n in range(32)
        ]
        self.assertEqual(seen, [401] * 29 + [429] * 3)
        # even the right key waits there: a lucky guess after the stop tells nothing
        status, headers, _ = self.ask("GET", "/drafts", X_Forwarded_For=guesser)
        self.assertEqual((status, headers["Retry-After"]), (429, "600"))
        # a made-up address in front of the proxy's own one does not help
        forged = "192.0.2.1, " + guesser
        self.assertEqual(self.ask("GET", "/drafts", X_Forwarded_For=forged)[0], 429)
        self.assertEqual(self.ask("GET", "/drafts", X_Forwarded_For=owner)[0], 200)

    def test_an_old_saved_key_never_locks_the_owner_out(self):
        phone = "198.51.100.8"
        for _ in range(60):
            self.assertEqual(
                self.ask("GET", "/drafts", key="Bearer old", X_Forwarded_For=phone)[0], 401
            )
        self.assertEqual(self.ask("GET", "/drafts", X_Forwarded_For=phone)[0], 200)

    def test_guesses_at_the_same_moment_are_all_counted(self):
        limit, passed = GuessLimit(tries=5), []
        start = threading.Barrier(20)

        def guess():
            start.wait()
            if limit.claim("one client"):
                passed.append(1)

        threads = [threading.Thread(target=guess) for _ in range(20)]
        [t.start() for t in threads]
        [t.join() for t in threads]
        self.assertEqual(len(passed), 5)

    def test_what_the_server_does_right_now_is_not_told_to_visitors(self):
        self.assertEqual(self.ask("GET", "/health/busy", key=None)[0], 200)
        visitor = self.ask("GET", "/health/busy", key=None, X_Forwarded_For="203.0.113.1")
        self.assertEqual(visitor[0], 401)

    def test_another_web_page_cannot_post(self):
        port = self.http.server_port
        for origin in ("https://evil.example", "null", f"http://127.0.0.1:{port + 1}"):
            self.assertEqual(self.ask("POST", "/rules", {}, Origin=origin)[0], 403, origin)
        ours = self.ask("POST", "/no-such-address", {}, Origin=f"http://127.0.0.1:{port}")
        self.assertEqual(ours[0], 404)
        headers = self.ask("GET", "/drafts", Origin="https://evil.example")[1]
        self.assertNotIn(headers.get("Access-Control-Allow-Origin"), ("*", "https://evil.example"))

    def test_the_page_allows_no_foreign_or_inline_code(self):
        status, headers, page = self.ask("GET", "/", key=None)
        self.assertEqual(status, 200)
        policy = dict(
            part.strip().split(" ", 1)
            for part in headers["Content-Security-Policy"].split(";")
            if " " in part.strip()
        )
        self.assertNotIn("unsafe-inline", policy["script-src"])
        self.assertNotIn("*", policy["script-src"].split())
        self.assertEqual(policy["object-src"], "'none'")
        self.assertEqual(policy["base-uri"], "'none'")
        self.assertEqual(headers["X-Content-Type-Options"], "nosniff")
        self.assertIsNone(re.search(r"<[^>]+\son[a-z]+\s*=", page), "an inline handler is blocked")


class Input(Attacks):
    def test_sql_and_path_tricks_in_every_address(self):
        """Every reading address, with the trick in the address and in its question."""
        for path in app.ROUTES["GET"]:
            for trick in NASTY:
                quoted = urllib.parse.quote(trick, safe="")[:6000]
                for target in (f"{path}?q={quoted}&id={quoted}&key={quoted}&tab={quoted}",) + (
                    (path + quoted,) if path.endswith("/") else ()
                ):
                    with self.subTest(target=target[:80]):
                        status, _, text = self.ask("GET", target)
                        self.assertIsNone(LEAKS.search(text), text[:300])
                        self.assertNotEqual(status, 500)

    def test_wrong_types_in_every_posting_address(self):
        """No body may crash an address: a refusal in plain words, never the program's own error."""
        fields = "action id key text name phone people ids kind value group message to amount data".split()
        bodies = [
            {name: value for name in fields}
            for value in (NASTY[1], NASTY[4], -1, 1e308, None, True, [], {}, [[None]], {"a": [1]})
        ]
        for path in app.ROUTES["POST"]:
            for body in bodies:
                with self.subTest(path=path, body=str(body)[:60]):
                    status, _, text = self.ask("POST", path, body)
                    self.assertIsNone(LEAKS.search(text), text[:300])
                    self.assertNotEqual(status, 500)

        # only the Test button sends without asking, and it reaches nobody but the Test group
        self.assertEqual({sent["phone"] for sent in self.sent} - {app.TEST_GROUP_JID}, set())

    def test_a_body_that_is_not_an_object(self):
        for raw in (
            b"[]",
            b"1",
            b'"text"',
            b"{",
            b"\xff\xfe",
            b'{"left": NaN}',
            b'{"a": Infinity}',
        ):
            with self.subTest(raw=raw):
                self.assertEqual(self.ask("POST", "/rules", raw)[0], 400)
        self.assertEqual(self.ask("POST", "/rules", b"")[0], 400)

    def test_a_body_that_is_too_large_is_refused_before_it_is_read(self):
        conn = http.client.HTTPConnection("127.0.0.1", self.http.server_port, timeout=30)
        conn.putrequest("POST", "/rules")
        conn.putheader("Authorization", KEY)
        conn.putheader("Content-Length", str(12_000_001))
        conn.endheaders()
        self.assertEqual(conn.getresponse().status, 400)
        conn.close()

    def test_a_damaged_file_is_refused_in_plain_words(self):
        with self.assertRaisesRegex(ValueError, "did not arrive whole"):
            app.upload_bytes("data:image/png;base64,abc")
        for data in (b"<script>alert(1)</script>", b"%PDF-1.4", b""):
            with self.assertRaisesRegex(ValueError, "Choose a picture"):
                app.save_papers("data:image/png;base64," + base64.b64encode(data).decode())

    def test_the_newest_paper_is_one_of_the_six_a_donor_gets(self):
        for n in range(8):
            data = base64.b64encode(PNG + bytes([n])).decode()
            self.assertEqual(app.save_papers("data:image/png;base64," + data), min(n + 1, 6))
        self.assertEqual(
            [f.read_bytes()[-1] for f in sorted(app.PAPERS.glob("*.jpg"))], [2, 3, 4, 5, 6, 7]
        )


if __name__ == "__main__":
    unittest.main()
