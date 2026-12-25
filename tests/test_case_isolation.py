"""Regression: one GiveLife case must never inherit another patient's facts.
Uses the existing fake WhatsApp fixture; no donor receives messages.
"""

import base64
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
import test_donor_hub as hub


class CaseIsolation(unittest.TestCase):
    def setUp(self):
        self.fixture = hub.IntegrationTests()
        self.fixture.setUp()
        self.app = self.fixture.app
        # Case creation rewrites captions. Keep this test's drafts isolated so it
        # cannot corrupt other tests or the fixture's saved baseline messages.
        original = self.app.DRAFT
        draft = Path(self.fixture.scope.name) / "isolated-drafts.json"
        draft.write_bytes(original.read_bytes())
        self.draft_patch = patch.object(self.app, "DRAFT", draft)
        self.draft_patch.start()

    def tearDown(self):
        self.draft_patch.stop()
        self.fixture.tearDown()

    def drafts(self):
        return self.app.get_message("group")["text"], self.app.get_message("dm")["text"]

    def test_new_case_uses_name_and_current_amount_without_old_medical_claims(self):
        self.app.donors().cases.new("Affan family", 42000)
        for text in self.drafts():
            self.assertIn("Affan family", text)
            self.assertIn("42,000", text)
            self.assertNotIn("Yousuf", text)
            self.assertNotIn("brain", text.lower())
            self.assertNotIn("kidneys", text.lower())
        self.assertEqual(self.app.studio_state()["case_name"], "Affan family")

    def _starred_people(self):
        book = self.app.donors().book
        a = book.add("Ali Khan", "03001234567")["donor"]
        b = book.add("Bilal Khan", "03007654321")["donor"]
        c = book.add("Cara Khan", "03005550000")["donor"]
        book.update(a["id"], important=True)
        book.update(a["id"], top_donor=True)
        book.update(b["id"], important=True, donated=True, amount=500)
        book.update(c["id"], donated=True, amount=100)
        book.delivery(a["id"], "Sent")
        return book, a["id"], b["id"], c["id"]

    def test_new_case_can_keep_the_important_and_top_lists(self):
        book, a, b, c = self._starred_people()
        before = book.export_case_fields()
        out = self.app.donors().cases.new("New child", 30000, keep_lists=True)
        after = book.export_case_fields()
        for ident in (a, b):
            self.assertTrue(after[ident]["important"])
            self.assertEqual(after[ident]["important_order"], before[ident]["important_order"])
        self.assertTrue(after[a]["top_donor"])
        self.assertEqual(after[a]["top_order"], before[a]["top_order"])
        self.assertFalse(after[c]["important"])
        self.assertFalse(after[b]["top_donor"])
        for ident in (a, b, c):  # donated and DM-sent marks always start fresh
            self.assertFalse(after[ident]["donated"])
            self.assertEqual(after[ident]["amount"], 0)
            self.assertFalse(after[ident]["dm_sent"])
            self.assertEqual(after[ident]["delivery"], "Not contacted")
        self.assertIn("Important and Top donors are kept", out["reply"])

    def test_new_case_without_keep_still_starts_every_mark_fresh(self):
        book, a, b, c = self._starred_people()
        self.app.donors().cases.new("New child", 30000)
        after = book.export_case_fields()
        for ident in (a, b, c):
            self.assertFalse(after[ident]["important"])
            self.assertFalse(after[ident]["top_donor"])

    def test_keeping_the_lists_leaves_the_saved_old_case_whole(self):
        book, a, b, c = self._starred_people()
        cases = self.app.donors().cases
        first = cases.view()["current"]
        cases.new("New child", 30000, keep_lists=True)
        cases.switch(first)  # the old case comes back with its own donated and sent marks
        back = book.export_case_fields()
        self.assertTrue(back[b]["donated"])
        self.assertEqual(back[b]["amount"], 500)
        self.assertTrue(back[a]["dm_sent"] or back[a]["delivery"] == "Sent")

    def test_all_regeneration_paths_remain_inside_current_case(self):
        self.app.donors().cases.new("Food aid family", 18000)
        self.app.next_message()
        self.app.next_dm()
        self.app.set_left(12000)
        for text in self.drafts():
            self.assertIn("Food aid family", text)
            self.assertNotIn("Yousuf", text)
            self.assertNotIn("brain", text.lower())
            self.assertIn("12,000", text)

    def test_completed_case_does_not_solicit_new_donations(self):
        self.app.donors().cases.new("Food aid family", 12000)
        self.app.set_left(0)
        for text in self.drafts():
            self.assertIn("complete", text.lower())
            self.assertNotIn("people donating", text.lower())
            self.assertNotIn("12,000 left", text.lower())
        self.assertTrue(self.app.studio_state()["case_closed"])

    def test_closing_custom_appeal_replaces_zero_people_with_completion(self):
        self.app.donors().cases.new("Another family", 24000)
        self.app.save_draft(
            "group",
            "Urgent family case\n\n*Rs. 24,000 LEFT*\n\n12 people donating Rs. 2,000\n\nGiveLife Foundation",
        )
        self.app.save_draft(
            "dm",
            "Brother,\n\nNeed urgent help.\n\nRs. 24,000 left\n\n12 people donating Rs. 2,000\n\n03097458815",
        )
        self.app.set_left(0)
        for text in self.drafts():
            self.assertIn("complete", text.lower())
            self.assertNotIn("0 people", text.lower())
            self.assertNotIn("Rs. 0 still needed", text)
        self.assertFalse(self.app.auto_on())

    def test_completed_case_rejects_new_mixed_fundraising_caption(self):
        self.app.donors().cases.new("Yousuf", 20000)
        self.app.set_left(0)
        bad = (
            "The case for Yousuf has been completed. Thank you everyone.\\n\\n"
            "*_Rs. 0 LEFT_*\\n*_0 people donating Rs. 2,000_*\\n"
            "Reply Done after you donate. - GiveLife Foundation"
        )
        for kind in ("group", "dm"):
            with self.subTest(kind=kind), self.assertRaisesRegex(ValueError, "completed"):
                self.app.save_draft(kind, bad)
            text = self.app.get_message(kind)["text"]
            self.assertNotIn("people donating", text)
            self.assertIn("complete", text.lower())
        self.assertEqual(self.app.get_message("group")["text"], self.app.build_group(0, 0))

    def test_get_drafts_repairs_persisted_legacy_mixed_completion_appeal(self):
        import json

        self.app.donors().cases.new("Yousuf", 20000)
        self.app.set_left(0)
        stored = json.loads(self.app.DRAFT.read_text(encoding="utf-8"))
        stored["group"] = (
            "*The case for Yousuf has been completed.*\\n\\n*_Rs. 0 LEFT_*\\n*_0 people donating Rs. 2,000_*"
        )
        stored["dm"] = (
            "Thanks everyone!\\n\\nOR 0 people donating Rs. 1,000. Reply Done after you donate."
        )
        self.app.DRAFT.write_text(json.dumps(stored), encoding="utf-8")
        group = self.app.get_message("group")["text"]
        dm = self.app.get_message("dm")["text"]
        self.assertIn("Case complete", group)
        self.assertIn("completed", dm)
        for text in (group, dm):
            self.assertNotIn("0 people", text)
            self.assertNotIn("Rs. 0 LEFT", text)
        repaired = json.loads(self.app.DRAFT.read_text(encoding="utf-8"))
        self.assertEqual(repaired["group"], group)
        self.assertEqual(repaired["dm"], dm)

    def test_completed_case_cannot_dispatch_old_fundraising_caption_even_by_manual_route(self):
        self.app.donors().cases.new("Yousuf", 15000)
        self.app.set_left(0)
        caption = "Case completed, but 0 people donating Rs. 2,000; donate today."
        with self.assertRaisesRegex(ValueError, "completed case"):
            self.app.start_send_job(["main"], caption, manual=True)
        with self.assertRaisesRegex(ValueError, "completed case"):
            self.app.send_custom({"target": "main", "message": caption})

    def test_new_case_never_inherits_old_patient_poster_or_medical_documents(self):
        import base64

        cases = self.app.donors().cases
        original = cases.view()["current"]
        picture = b"old-case-image"
        paper = b"old-case-medical-paper"
        self.app.STORE.put("poster_b64", base64.b64encode(picture).decode())
        self.app.STORE.put("papers_b64", [base64.b64encode(paper).decode()])
        (self.app.DATA / "poster.jpg").write_bytes(picture)
        papers = self.app.DATA / "papers"
        papers.mkdir(exist_ok=True)
        (papers / "paper-0.jpg").write_bytes(paper)
        cases.new("Another child", 28000)
        self.assertFalse((self.app.DATA / "poster.jpg").exists())
        self.assertEqual(list(papers.glob("*.jpg")), [])
        self.assertEqual(self.app.STORE.get("papers_b64"), [])
        cases.switch(original)
        self.assertEqual((self.app.DATA / "poster.jpg").read_bytes(), picture)
        self.assertEqual((papers / "paper-0.jpg").read_bytes(), paper)

    def test_donor_bank_and_auto_messages_never_contain_old_patient_name(self):
        self.app.donors().cases.new("Another child", 32000)
        bank = self.app.donors().messages.get()
        # the new case's own donor message (the one Prepare case shows) is what donors get
        self.assertEqual([row["text"] for row in bank["items"]], [bank["origin"]])
        for row in bank["items"]:
            self.assertIn("Another child", row["text"])
            self.assertNotIn("Yousuf", row["text"])
        for text in (
            self.app.caption_variant(0),
            self.app.dm_text("Ali", "repeat"),
            self.app.dm_text("Ali", "reminder"),
            self.app.update_text(2000, 30000),
            self.app.milestone_text(2000, 30000),
            self.app.thank_text(),
            self.app.share_text(),
            self.app.done_text(),
        ):
            self.assertNotIn("Yousuf", text)

    def test_switch_back_restores_original_drafts_and_case_identity(self):
        cases = self.app.donors().cases
        previous = cases.view()["current"]
        original = self.drafts()
        cases.new("New child", 30000)
        cases.switch(previous)
        self.assertEqual(self.drafts(), original)
        self.assertNotEqual(self.app.studio_state()["case_name"], "New child")

    # a deleted case is never lost: it is kept whole (storage and a file) and restores exactly as it was
    def test_a_deleted_case_is_kept_as_a_backup_and_restores_whole(self):
        book, a, b, c = self._starred_people()
        cases = self.app.donors().cases
        first = cases.view()["current"]
        cases.new("New child", 30000)
        with self.assertRaises(ValueError):
            cases.delete(cases.view()["current"])  # the open case: open another one first
        out = cases.delete(first)
        self.assertNotIn(first, [x["id"] for x in out["cases"]])
        self.assertEqual([x["id"] for x in out["deleted"]], [first])
        self.assertIn("kept as a backup", out["reply"])
        self.assertTrue((self.app.DATA / "case-backups" / f"{first}.json").exists())
        cases.restore(first)
        v = cases.view()
        self.assertIn(first, [x["id"] for x in v["cases"]])
        self.assertEqual(v["deleted"], [])
        self.assertFalse((self.app.DATA / "case-backups" / f"{first}.json").exists())
        cases.switch(first)  # it opens with its own marks, exactly as before
        self.assertTrue(book.export_case_fields()[b]["donated"])
        for bad in (lambda: cases.restore(first), lambda: cases.delete("nope")):
            with self.assertRaises(ValueError):
                bad()

    def test_the_file_copy_restores_the_case_if_storage_lost_it(self):
        cases = self.app.donors().cases
        first = cases.view()["current"]
        cases.new("New child", 30000)
        cases.delete(first)
        self.app.STORE.put(
            cases.BACKUP + first, None
        )  # the stored copy is gone; the file copy is not
        cases.restore(first)
        self.assertIn(first, [x["id"] for x in cases.view()["cases"]])

    def test_a_screen_that_asks_for_the_poster_during_the_switch_never_brings_the_old_one_back(
        self,
    ):
        """The file goes first, the copy in the database a moment later: a look in between wrote the poster of the child
        before into the new case, and it stayed there."""
        app, old = self.app, b"\xff\xd8\xffposter of the child before"

        class Store(dict):
            def put(self, key, value):
                if key == "poster_b64":  # another screen asks right now
                    looks.append(threading.Thread(target=app.poster_media))
                    looks[-1].start()
                    looks[-1].join(0.3)
                self[key] = value

        looks = []
        store = Store(poster_b64=base64.b64encode(old).decode(), poster_kind="image")
        (app.DATA / "poster.jpg").write_bytes(old)
        with patch.object(app, "STORE", store):
            app.donors().cases._apply(None, 42000, "Affan family")
            for t in looks:
                t.join(5)
            self.assertEqual(len(looks), 1)
            self.assertEqual(app.poster_file_kind(), "none")
            self.assertFalse((app.DATA / "poster.jpg").exists())


if __name__ == "__main__":
    unittest.main()
