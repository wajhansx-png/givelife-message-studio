"""More posters for group posts: they take turns per group. Fake gateway: nothing is ever sent."""

import base64, json, sys, threading, unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import group_extras  # noqa: E402
import poster_set  # noqa: E402
import test_manual_sends  # noqa: E402,F401  (temporary data folder and import path)
from test_manual_sends import app  # noqa: E402

FIRST = poster_set.FIRST
G1 = "120363431210327603@g.us"
G2 = "120363423121755785@g.us"
MP4 = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 200


def jpg(n):
    return "data:image/jpeg;base64," + base64.b64encode(b"\xff\xd8\xff" + bytes([n]) * 300).decode()


class Store(dict):
    def __bool__(self):
        return True

    def put(self, k, v):
        self[k] = v


def run(store, jid, n):
    """n confirmed posts to one group: the posters it got, in order."""
    out = []
    for _ in range(n):
        p = poster_set.pick(store, jid)
        poster_set.sent(store, jid, p)
        out.append(p)
    return out


class Turns(unittest.TestCase):
    def setUp(self):
        self.s = Store()

    def add(self, k):
        return [poster_set.add(self.s, jpg(i), f"p{i}.jpg") for i in range(k)]

    def test_no_added_posters_means_poster_1_every_time(self):
        self.assertEqual(run(self.s, G1, 5), [FIRST] * 5)
        self.assertEqual(
            self.s.get(poster_set.KEY, {}).get("turns", {}).get(G1, {}).get("last"), FIRST
        )

    def test_every_poster_once_per_round_in_order_then_again(self):
        a, b = self.add(2)
        self.assertEqual(run(self.s, G1, 6), [FIRST, a, b, FIRST, a, b])

    def test_never_the_same_twice_in_a_row_over_many_posts_and_changes(self):
        ids = self.add(3)
        got = run(self.s, G1, 7)
        poster_set.remove(self.s, ids[1])
        got += run(self.s, G1, 5)
        poster_set.set_order(self.s, [ids[2], ids[0]])
        got += run(self.s, G1, 5)
        poster_set.make_next(self.s, got[-1])  # asking for the one just sent does not repeat it
        got += run(self.s, G1, 5)
        for x, y in zip(got, got[1:]):
            self.assertNotEqual(x, y)

    def test_each_group_has_its_own_turn(self):
        a, b = self.add(2)
        self.assertEqual(run(self.s, G1, 2), [FIRST, a])
        self.assertEqual(run(self.s, G2, 1), [FIRST])
        self.assertEqual(run(self.s, G1, 1), [b])

    def test_a_failed_send_keeps_the_same_poster_for_next_time(self):
        a, _ = self.add(2)
        run(self.s, G1, 1)
        self.assertEqual(poster_set.pick(self.s, G1), a)  # not confirmed: nothing saved
        self.assertEqual(poster_set.pick(self.s, G1), a)

    def test_make_next_goes_next_once_in_every_group(self):
        a, b = self.add(2)
        run(self.s, G1, 1)
        poster_set.make_next(self.s, b)
        self.assertEqual(run(self.s, G1, 1), [b])
        self.assertEqual(run(self.s, G2, 1), [b])
        self.assertNotEqual(poster_set.pick(self.s, G1), b)

    def test_order_remove_replace_and_limits(self):
        ids = self.add(3)
        poster_set.set_order(self.s, [ids[2], ids[0], ids[1]])
        self.assertEqual(poster_set.pool(self.s), [FIRST, ids[2], ids[0], ids[1]])
        with self.assertRaises(ValueError):
            poster_set.set_order(self.s, [ids[0]])
        new = poster_set.replace(self.s, ids[0], jpg(9), "new.jpg")
        self.assertEqual(poster_set.pool(self.s), [FIRST, ids[2], new, ids[1]])
        poster_set.remove(self.s, ids[2])
        self.assertEqual(poster_set.pool(self.s), [FIRST, new, ids[1]])
        self.add(7)
        with self.assertRaisesRegex(ValueError, "10 posters"):
            poster_set.add(self.s, jpg(1))
        with self.assertRaisesRegex(ValueError, "picture"):
            poster_set.replace(self.s, new, "data:application/pdf;base64,JVBERi0=")

    def test_a_wrong_file_is_refused(self):
        with self.assertRaises(ValueError):
            poster_set.add(
                self.s, "data:image/jpeg;base64," + base64.b64encode(b"%PDF-1.4 x").decode()
            )
        with self.assertRaises(ValueError):
            poster_set.add(self.s, "data:video/mp4;base64," + base64.b64encode(MP4).decode())

    def test_view_says_which_goes_next_to_the_group(self):
        a, _ = self.add(2)
        run(self.s, G2, 1)
        v = poster_set.act(self.s, {"action": "next", "id": a}, G2)
        self.assertEqual(v["next"], a)
        self.assertEqual([r["id"] for r in v["items"]], [a, _])
        with self.assertRaises(ValueError):
            poster_set.act(self.s, {"action": "dance"}, G2)


OK = type("R", (), {"stdout": json.dumps({"code": "SUCCESS", "results": {"message_id": "m"}})})()
BAD = type("R", (), {"stdout": json.dumps({"code": "ERROR", "message": "no"})})()


class Sending(unittest.TestCase):
    def setUp(self):
        self.media, self.calls, self.answers = [], [], []

        def post(jid, cap, path):
            self.media.append((jid, Path(cap).read_text(), str(path)))
            return self.answers.pop(0) if self.answers else OK

        def batch(jid, caption, ident):
            self.calls.append((jid, caption, ident))
            return {"code": "SUCCESS"}

        for p in (
            patch.object(app, "STORE", Store()),
            patch.object(app, "post_media", post),
            patch.object(app, "send_batch_attachment", batch),
            patch.object(app, "poster_media", lambda *a, **k: Path("/x/poster.jpg")),
            patch.object(
                app, "api_result", lambda *a, **k: {"is_connected": True, "is_logged_in": True}
            ),
            patch.object(app, "record_delivery", lambda *a, **k: None),
            patch.object(app, "check_stop", lambda: None),
            patch.object(app, "check_hold", lambda: None),
        ):
            p.start()
            self.addCleanup(p.stop)
        group_extras.set_setup(app.STORE, "group", "text_on", "poster")

    def test_group_posts_take_turns_and_dms_keep_poster_1(self):
        a = poster_set.add(app.STORE, jpg(1), "a.jpg")
        for _ in range(3):
            self.assertEqual(app.send_image(G1, "text")["code"], "SUCCESS")
        app.send_image("923001234567@s.whatsapp.net", "text")
        paths = [m[2] for m in self.media]
        self.assertEqual(paths[0], "/x/poster.jpg")
        self.assertTrue(paths[1].endswith(a + ".jpg"))
        self.assertEqual(paths[2], "/x/poster.jpg")
        self.assertEqual(paths[3], "/x/poster.jpg")  # a DM: poster 1, no turns
        self.assertTrue(all(m[1] == "text" for m in self.media))

    def test_a_failed_post_tries_the_same_poster_next_time(self):
        poster_set.add(app.STORE, jpg(1), "a.jpg")
        self.answers = [BAD]
        app.send_image(G1, "text")
        app.send_image(G1, "text")
        self.assertEqual([m[2] for m in self.media], ["/x/poster.jpg", "/x/poster.jpg"])

    def test_a_gone_poster_sends_poster_1_instead(self):
        a = poster_set.add(app.STORE, jpg(1), "a.jpg")
        poster_set.make_next(app.STORE, a)
        app.STORE.pop("batch_media_" + a)
        app.send_image(G1, "text")
        self.assertEqual(self.media[0][2], "/x/poster.jpg")

    def test_with_the_video_carrying_the_text_the_photo_after_it_takes_turns(self):
        group_extras.add(
            app.STORE, "video", "data:video/mp4;base64," + base64.b64encode(MP4).decode(), "v.mp4"
        )
        group_extras.set_setup(app.STORE, "group", "text_on", "video")
        group_extras.add(app.STORE, "poster", jpg(7), "after.jpg")
        video, after = (
            group_extras.saved(app.STORE, "video"),
            group_extras.saved(app.STORE, "poster"),
        )
        a = poster_set.add(app.STORE, jpg(1), "a.jpg")
        for _ in range(3):
            app.send_image(G1, "text")
        photos = [c[2] for c in self.calls if c[2] != video]
        self.assertEqual(photos, [after, a, after])
        self.assertEqual(
            self.media, []
        )  # the main poster is not sent when the video carries the text

    def test_two_groups_at_once_each_get_their_own_turn(self):
        a = poster_set.add(app.STORE, jpg(1), "a.jpg")
        threads = [threading.Thread(target=app.send_image, args=(g, "t")) for g in (G1, G2)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(sorted(m[2] for m in self.media), ["/x/poster.jpg", "/x/poster.jpg"])
        self.assertEqual(poster_set.pick(app.STORE, G1), a)
        self.assertEqual(poster_set.pick(app.STORE, G2), a)


if __name__ == "__main__":
    unittest.main()


class Clear(unittest.TestCase):
    def test_remove_all_leaves_poster_1_and_resets_turns(self):
        s = Store()
        for i in range(3):
            poster_set.add(s, jpg(i), f"p{i}.jpg")
        run(s, G1, 2)
        view = poster_set.act(s, {"action": "clear"}, G1)
        self.assertEqual(view["items"], [])
        self.assertEqual(view["next"], FIRST)
        self.assertEqual(run(s, G1, 3), [FIRST] * 3)
