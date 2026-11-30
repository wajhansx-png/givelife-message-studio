"""Build message (Case page): the answers are kept per case, and the screen gets the approved verses and payment."""

import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

import message_styles
import team_rules
from case_writer import CaseWriter
from persist import SqliteStore


class BuildMessageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        root = Path(self.temp.name)
        self.store = SqliteStore(root / "studio.sqlite")
        self.store.initialize()
        self.case = "case-one"
        self.app = SimpleNamespace(
            DATA=root,
            STORE=self.store,
            read_left=lambda: 39000,
            donors=lambda: SimpleNamespace(
                cases=SimpleNamespace(view=lambda: {"current": self.case})
            ),
        )
        self.writer = CaseWriter(self.app)

    def tearDown(self):
        self.temp.cleanup()

    def body(self, **changes):
        v = self.writer.view()
        out = {k: v[k] for k in ("case_id", "revision", "details", "style", "text")}
        out.update(changes)
        return out

    def test_view_gives_every_approved_verse_and_the_default_payment(self):
        v = self.writer.view()
        self.assertEqual([x["id"] for x in v["verses"]], list(message_styles.VERSES))
        for x in v["verses"]:
            self.assertEqual(x["en"], message_styles.verse_block(x["id"], True))
            self.assertEqual(x["ur"], message_styles.verse_block(x["id"], False))
        self.assertEqual(v["footer"], "\n".join(team_rules.FOOTER))

    def test_answers_are_kept_per_case_and_survive_a_restart(self):
        answers = {
            "who": "boy",
            "name": "Yousuf",
            "age": "2",
            "ill": ["brain"],
            "pick": {"hook": 3},
        }
        saved = self.writer.save(self.body(builder=answers))
        self.assertEqual(saved["builder"], answers)
        self.assertEqual(CaseWriter(self.app).view()["builder"], answers)
        # a save without answers (the old facts box, Write) keeps them
        self.writer.save(self.body(details="Yousuf is 2."))
        self.assertEqual(self.writer.view()["builder"], answers)
        self.assertEqual(self.writer.view()["details"], "Yousuf is 2.")
        # another case starts empty
        self.case = "case-two"
        self.assertNotIn("builder", self.writer.view())

    def test_same_answers_do_not_bump_the_revision(self):
        answers = {"name": "Sara"}
        first = self.writer.save(self.body(builder=answers))
        again = self.writer.save(self.body(builder=answers))
        self.assertEqual(first["revision"], again["revision"])

    def test_bad_answers_are_refused(self):
        with self.assertRaises(ValueError):
            self.writer.save(self.body(builder="not a dict"))
        with self.assertRaises(ValueError):
            self.writer.save(self.body(builder={"words": "x" * 5000}))
        self.assertNotIn("builder", self.writer.view())

    def test_answers_from_an_old_revision_are_refused(self):
        stale = self.body(builder={"name": "A"})
        self.writer.save(self.body(builder={"name": "B"}))
        with self.assertRaises(ValueError):
            self.writer.save(stale)
        self.assertEqual(self.writer.view()["builder"], {"name": "B"})
        json.dumps(self.writer.view(), ensure_ascii=False)  # the view is plain JSON


if __name__ == "__main__":
    unittest.main()
