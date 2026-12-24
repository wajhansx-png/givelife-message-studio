import json, threading, time, unittest, urllib.request
from unittest.mock import patch
import test_manual_sends as fixture

app = fixture.app


class GroupSendTimesTests(unittest.TestCase):
    setUp = fixture.SendTests.setUp
    tearDown = fixture.SendTests.tearDown

    def test_snapshot_uses_newest_confirmed_local_or_persisted_time(self):
        jid = app.GROUPS["main"][1]
        stamp = time.time() - 7200
        app.LAST_LOCAL[jid] = stamp
        app.STORE.put("last_sent", {jid: stamp + 60, "120363431210327603@g.us": stamp - 60})
        times = app.live_snapshot()["last_sent"]
        self.assertEqual(times["main"], stamp + 60)
        self.assertEqual(times["test"], stamp - 60)
        self.assertIsNone(times["community"])
        app.LAST_LOCAL.clear()
        self.assertEqual(
            app.dashboard_send_times()["main"],
            stamp + 60,
            "Persisted receipts survive local cache loss",
        )

    def test_invalid_or_future_records_are_not_displayed_as_sends(self):
        app.STORE.put(
            "last_sent",
            {
                app.GROUPS["main"][1]: "bad",
                app.GROUPS["community"][1]: float("nan"),
                app.GROUPS["fiverr"][1]: time.time() + 10000,
            },
        )
        self.assertTrue(all(v is None for v in app.dashboard_send_times().values()))

    def test_text_only_test_records_success_but_not_failure(self):
        http = app.ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
        threading.Thread(target=http.serve_forever, daemon=True).start()

        def send():
            req = urllib.request.Request(
                "http://127.0.0.1:" + str(http.server_port) + "/test",
                data=json.dumps({"message": "Test caption"}).encode(),
                headers={
                    "Content-Type": "application/json",
                    "Authorization": "Bearer test-only-studio-access-key",
                },
            )
            with urllib.request.urlopen(req, timeout=3) as r:
                return json.load(r)

        try:
            with (
                patch.object(app.workflow(), "options", return_value={"poster": False}),
                patch.object(
                    app, "send_text", return_value={"code": "ERROR", "message": "Uncertain"}
                ),
            ):
                self.assertEqual(send()["code"], "ERROR")
                self.assertIsNone(app.dashboard_send_times()["test"])
            with (
                patch.object(app.workflow(), "options", return_value={"poster": False}),
                patch.object(
                    app,
                    "send_text",
                    return_value={"code": "SUCCESS", "results": {"message_id": "fake"}},
                ),
            ):
                self.assertEqual(send()["code"], "SUCCESS")
                self.assertGreater(app.dashboard_send_times()["test"], time.time() - 5)
        finally:
            http.shutdown()
            http.server_close()


class TestButtonTests(unittest.TestCase):
    """TEST works at once with zero versions, and 4 presses send 4 different wordings."""

    setUp = fixture.SendTests.setUp
    tearDown = fixture.SendTests.tearDown

    def press(self, port, **more):
        req = urllib.request.Request(
            f"http://127.0.0.1:{port}/test",
            data=json.dumps({"message": app.get_message("group")["text"], **more}).encode(),
            headers={
                "Content-Type": "application/json",
                "Authorization": "Bearer test-only-studio-access-key",
            },
        )
        with urllib.request.urlopen(req, timeout=5) as r:
            return json.load(r)

    def test_zero_versions_then_four_different_wordings(self):
        sent = []
        http = app.ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
        threading.Thread(target=http.serve_forever, daemon=True).start()
        fake = lambda jid, text: (
            sent.append(text) or {"code": "SUCCESS", "results": {"message_id": "f"}}
        )
        try:
            with (
                patch.object(app.workflow(), "options", return_value={"poster": False}),
                patch.object(app, "send_text", side_effect=fake),
                patch.object(app.focus_bank(), "_top_up"),
            ):
                bank = app.STORE.get("focus_wording")
                app.STORE.put("focus_wording", {})
                self.assertEqual(self.press(http.server_port)["code"], "SUCCESS")  # no versions yet
                self.assertEqual(sent[-1], app.get_message("group")["text"])
                app.STORE.put("focus_wording", bank)  # the fixture's saved versions
                sent.clear()
                for _ in range(4):
                    self.assertEqual(self.press(http.server_port)["code"], "SUCCESS")
                self.assertEqual(len(set(sent)), 4)
                # another text is on screen: it is the first, then the next versions
                ways = app.focus_bank().get("group")["items"]
                new = app.get_message("group")["text"].replace("can paralyse", "could paralyse")
                app.focus_bank().save("group", new, keep=True)
                sent.clear()
                for _ in range(3):
                    self.assertEqual(self.press(http.server_port)["code"], "SUCCESS")
                self.assertEqual(sent[0], new)
                self.assertEqual(len(set(sent)), 3)
                # a version picked with ‹ › is always sent itself
                sent.clear()
                for _ in range(2):
                    self.press(http.server_port, version=ways[2])
                self.assertEqual(sent, [ways[2]] * 2)
        finally:
            http.shutdown()
            http.server_close()
