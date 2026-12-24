"""Money proof: payment screenshots ride on the next group post. Fake gateway: nothing is ever sent."""

import base64, sys, unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import money_proof as mp  # noqa: E402
import test_manual_sends  # noqa: E402,F401  (temporary data folder and import path)
from test_manual_sends import app  # noqa: E402
from test_poster_set import BAD, OK, Store  # noqa: E402

import json  # noqa: E402

UNSURE = type("R", (), {"stdout": json.dumps({"code": "UNCERTAIN"})})()
G1 = "120363431210327603@g.us"
G2 = "120363423121755785@g.us"
T0 = 1_800_000_000


def jpg(n):
    return "data:image/jpeg;base64," + base64.b64encode(b"\xff\xd8\xff" + bytes([n]) * 300).decode()


class Rules(unittest.TestCase):
    def setUp(self):
        self.s = Store()

    def test_one_by_one_oldest_first_once_per_group(self):
        a = mp.add(self.s, jpg(1), "5,000", now=T0)
        b = mp.add(self.s, jpg(2), 2000, now=T0 + 60)
        mp.act(self.s, {"action": "mode", "value": "single"}, G1, 40000, now=T0)
        d = mp.due(self.s, G1, 40000, T0 + 120)
        self.assertEqual(d["of"], [a])
        self.assertIn("Rs. 5,000 just came in today", d["caption"])
        self.assertIn("Rs. 40,000 LEFT", d["caption"])
        mp.sent(self.s, G1, d, "SUCCESS")
        self.assertEqual(mp.due(self.s, G1, 40000, T0 + 120)["of"], [b])
        self.assertEqual(mp.due(self.s, G2, 40000, T0 + 120)["of"], [a])  # each group its own

    def test_collage_of_2_to_4_goes_as_one_with_the_total(self):
        ids = [mp.add(self.s, jpg(i), 1000 * (i + 1), now=T0 + i) for i in range(5)]
        need = mp.collage_needs(self.s, G2, T0 + 10)
        self.assertEqual(need, ids[1:])  # the 4 newest
        mp.act(self.s, {"action": "collage", "of": need, "data": jpg(9)}, G2, 9000, now=T0 + 10)
        d = mp.due(self.s, G2, 9000, T0 + 20)
        self.assertEqual(d["of"], ids[1:])
        self.assertIn("4 donors sent Rs. 14,000 today", d["caption"])
        mp.sent(self.s, G2, d, "SUCCESS")
        self.assertEqual(
            mp.due(self.s, G2, 9000, T0 + 20)["of"], [ids[0]]
        )  # the one left goes alone
        # another group that already had one of them gets them one by one, never twice
        mp.sent(self.s, G1, {"of": [ids[2]]}, "SUCCESS")
        self.assertEqual(mp.due(self.s, G1, 9000, T0 + 20)["of"], [ids[0]])

    def test_today_after_24h_stops_after_3_days_and_at_rs_0(self):
        mp.add(self.s, jpg(1), 3000, now=T0)
        self.assertIn("today", mp.due(self.s, G1, 100, T0 + 3600)["caption"])
        self.assertNotIn("today", mp.due(self.s, G1, 100, T0 + mp.DAY + 1)["caption"])
        self.assertIsNone(mp.due(self.s, G1, 100, T0 + 3 * mp.DAY + 1))
        self.assertIsNone(mp.due(self.s, G1, 0, T0 + 10))
        self.assertEqual(mp.view(self.s, G1, 0, T0 + 10)["stop"], "Rs. 0 left: proofs stop.")

    def test_unclear_never_twice_error_tries_again(self):
        mp.add(self.s, jpg(1), 3000, now=T0)
        d = mp.due(self.s, G1, 100, T0)
        mp.sent(self.s, G1, d, "ERROR")
        self.assertIsNotNone(mp.due(self.s, G1, 100, T0))
        mp.sent(self.s, G1, d, "UNCERTAIN")
        self.assertIsNone(mp.due(self.s, G1, 100, T0))

    def test_same_payment_twice_wrong_amount_and_receiver_are_refused(self):
        mp.add(self.s, jpg(1), 3000, tid="TID 0412 99", now=T0)
        with self.assertRaisesRegex(ValueError, "already added"):
            mp.add(self.s, jpg(2), 3000, tid="tid041299", now=T0)
        with self.assertRaisesRegex(ValueError, "already added"):
            mp.add(self.s, jpg(1), 3000, now=T0)
        with self.assertRaisesRegex(ValueError, "amount"):
            mp.add(self.s, jpg(3), "", now=T0)
        with self.assertRaisesRegex(ValueError, "ours"):
            mp.act(
                self.s,
                {"action": "add", "data": jpg(4), "amount": 1, "receiver": "Ali Raza"},
                G1,
                10,
                T0,
            )
        mp.act(self.s, {"action": "ours", "name": "Muhammad Hassan Azmat"}, G1, 10, T0)
        self.assertTrue(mp.is_ours(self.s, "MUHAMMAD HASSAN  AZMAT"))
        mp.act(
            self.s,
            {"action": "add", "data": jpg(4), "amount": 1, "receiver": "Muhammad Hassan Azmat"},
            G1,
            10,
            T0,
        )

    def test_lines_amount_remove(self):
        a = mp.add(self.s, jpg(1), 3000, now=T0)
        mp.act(self.s, {"action": "mode", "value": "single"}, G1, 10, T0)
        mp.act(self.s, {"action": "line", "id": a, "text": "From Lahore, JazakAllah"}, G1, 10, T0)
        mp.act(self.s, {"action": "amount", "id": a, "amount": "4500"}, G1, 10, T0)
        d = mp.due(self.s, G1, 10, T0)
        self.assertIn("Rs. 4,500", d["caption"])
        self.assertTrue(d["caption"].endswith("\nFrom Lahore, JazakAllah"))
        mp.act(self.s, {"action": "remove", "id": a}, G1, 10, T0)
        self.assertIsNone(mp.due(self.s, G1, 10, T0))

    def test_every_caption_pushes_to_give_and_says_few_are_left(self):
        import quality

        self.assertEqual(mp.ask(28000), "14 people giving Rs. 2,000")
        self.assertEqual(mp.ask(2001), "2 people giving Rs. 2,000")
        self.assertEqual(mp.ask(1500), "1 person giving Rs. 1,500")
        rows = [{"amount": 2000, "at": T0}] * 4
        for count in range(6):  # every wording in turn, for one proof and for a collage
            for picked in (rows[:1], rows):
                text = mp._caption(picked, 28000, "", count, T0)
                self.assertIn("save a life", text)
                self.assertIn("14 people giving Rs. 2,000", text)  # the few that are still needed
                self.assertIn("LEFT", text)
                self.assertFalse(quality.NEVER.search(text) or quality.BANNED.search(text))
                self.assertNotIn("{", text)  # every place was filled

    def test_whole_caption_edit_keeps_numbers_live(self):
        for i, amt in enumerate((1000, 2000, 2000, 2000)):
            mp.add(self.s, jpg(10 + i), amt, now=T0)
        mp.set_collage(self.s, mp.collage_needs(self.s, G1, T0), jpg(90), G1, T0)
        own = (
            "Alhamdulillah! 4 donors gave Rs. 7,000 today.\nRs. 28,000 LEFT. "
            "Only 14 people giving Rs. 2,000 can finish it."
        )
        mp.act(self.s, {"action": "text", "id": "", "text": own}, G1, 28000, T0)
        self.assertEqual(mp.due(self.s, G1, 28000, T0)["caption"], own)  # exactly what they typed
        self.assertEqual(
            mp.view(self.s, G1, 28000, T0)["text"],
            "Alhamdulillah! {n} donors gave Rs. {amount}{today}.\nRs. {left} LEFT. Only {ask} can finish it.",
        )
        # a new proof and less left: the numbers follow by themselves
        mp.add(self.s, jpg(20), 3000, now=T0)
        mp.set_collage(self.s, mp.collage_needs(self.s, G1, T0), jpg(91), G1, T0)
        self.assertEqual(
            mp.due(self.s, G1, 25000, T0)["caption"],
            "Alhamdulillah! 4 donors gave Rs. 9,000 today.\nRs. 25,000 LEFT. "
            "Only 13 people giving Rs. 2,000 can finish it.",
        )
        # a day later "today" drops by itself
        self.assertNotIn("today", mp.due(self.s, G1, 25000, T0 + mp.DAY + 1)["caption"])
        # a number they typed over stays; empty = the automatic wording again
        mp.act(self.s, {"action": "text", "id": "", "text": "Rs. 99 LEFT only"}, G1, 25000, T0)
        self.assertEqual(mp.view(self.s, G1, 25000, T0)["text"], "Rs. 99 LEFT only")
        mp.act(self.s, {"action": "text", "id": "", "text": ""}, G1, 25000, T0)
        self.assertEqual(mp.view(self.s, G1, 25000, T0)["text"], "")
        self.assertIn("donors sent", mp.due(self.s, G1, 25000, T0)["caption"])

    def test_whole_caption_edit_for_one_proof_and_line_breaks(self):
        a = mp.add(self.s, jpg(1), 3000, now=T0)
        mp.act(self.s, {"action": "mode", "value": "single"}, G1, 10, T0)
        mp.act(
            self.s,
            {
                "action": "text",
                "id": a,
                "text": "Rs. 3,000  came in today\r\n\r\n\r\n\r\nfrom Lahore {x}",
            },
            G1,
            40000,
            T0,
        )
        d = mp.due(self.s, G1, 40000, T0)
        self.assertEqual(d["caption"], "Rs. 3,000 came in today\n\nfrom Lahore {x}")
        self.assertEqual(mp.view(self.s, G1, 40000, T0)["shots"][0]["caption"], d["caption"])
        # a line added before is now part of the text
        mp.act(self.s, {"action": "line", "id": a, "text": "old line"}, G1, 40000, T0)
        mp.act(self.s, {"action": "text", "id": a, "text": "New words"}, G1, 40000, T0)
        self.assertEqual(mp.due(self.s, G1, 40000, T0)["caption"], "New words")


class Sending(unittest.TestCase):
    def setUp(self):
        self.media, self.answers = [], []

        def post(jid, cap, path):
            self.media.append((jid, Path(cap).read_text(), str(path)))
            return self.answers.pop(0) if self.answers else OK

        for p in (
            patch.object(app, "STORE", Store()),
            patch.object(app, "post_media", post),
            patch.object(app, "send_batch_attachment", lambda *a: {"code": "SUCCESS"}),
            patch.object(app, "poster_media", lambda *a, **k: Path("/x/poster.jpg")),
            patch.object(
                app, "api_result", lambda *a, **k: {"is_connected": True, "is_logged_in": True}
            ),
            patch.object(app, "record_delivery", lambda *a, **k: None),
            patch.object(app, "check_stop", lambda: None),
            patch.object(app, "check_hold", lambda: None),
            patch.object(app, "read_left", lambda: 25000),
        ):
            p.start()
            self.addCleanup(p.stop)
        import group_extras

        group_extras.set_setup(app.STORE, "group", "text_on", "poster")

    def test_the_proof_goes_just_before_the_post_once(self):
        a = mp.add(app.STORE, jpg(1), 5000)
        self.assertEqual(app.send_image(G1, "text")["code"], "SUCCESS")
        app.send_image(G1, "text")
        self.assertEqual(len(self.media), 3)
        self.assertTrue(self.media[0][2].endswith(a + ".jpg"))
        self.assertIn("Rs. 25,000 LEFT", self.media[0][1])
        self.assertEqual([m[1] for m in self.media[1:]], ["text", "text"])

    def test_a_failed_proof_never_stops_the_post_and_goes_next_time(self):
        mp.add(app.STORE, jpg(1), 5000)
        self.answers = [BAD]
        self.assertEqual(app.send_image(G1, "text")["code"], "SUCCESS")
        app.send_image(G1, "text")
        self.assertEqual([m[1] == "text" for m in self.media], [False, True, False, True])

    def test_dms_never_get_proofs_and_test_can_repeat(self):
        mp.add(app.STORE, jpg(1), 5000)
        app.send_image("923001234567@s.whatsapp.net", "text")
        self.assertEqual(len(self.media), 1)
        for _ in range(2):
            self.assertEqual(app.send_proof_test()["code"], "SUCCESS")
        self.assertEqual([m[0] for m in self.media[1:]], [app.TEST_GROUP_JID] * 2)

    def test_send_now_goes_to_the_main_group_once_and_a_post_does_not_repeat_it(self):
        main = app.GROUPS["main"][1]
        self.assertEqual(app.send_proof_now()["code"], "ERROR")  # nothing waiting
        mp.add(app.STORE, jpg(1), 5000)
        self.assertEqual(app.send_proof_now(), {"code": "SUCCESS", "message": ""})
        self.assertEqual([m[0] for m in self.media], [main])
        self.assertIn("Rs. 5,000", self.media[0][1])
        self.assertEqual(app.send_proof_now()["code"], "ERROR")  # once
        app.send_image(main, "text")  # the post that follows carries no second copy
        self.assertEqual(len(self.media), 2)
        self.answers = [BAD]  # not confirmed: nothing is marked sent, it can be tried again
        mp.add(app.STORE, jpg(2), 2000)
        self.assertEqual(app.send_proof_now()["code"], "ERROR")
        self.assertEqual(app.send_proof_now()["code"], "SUCCESS")
        self.answers = [UNSURE]  # unclear: marked sent, never twice
        mp.add(app.STORE, jpg(3), 1000)
        r = app.send_proof_now()
        self.assertEqual(r["code"], "UNCERTAIN")
        self.assertIn("Check the group chat", r["message"])
        self.assertEqual(app.send_proof_now()["code"], "ERROR")


if __name__ == "__main__":
    unittest.main()
