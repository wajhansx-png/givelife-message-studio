"""Case setup: one pasted message becomes the whole case. Stubbed transport: nothing is ever sent."""

import time
import unittest
from unittest.mock import patch

from test_manual_sends import app
import test_auto_controls as tac
import case_setup as cs
import dm_composer

PAY = (
    "03097458815 👈 Click to Copy\nEASYPAISA / JAZZCASH – Wajdan Khan (GiveLife Foundation account)"
)
IHTEHSAM = f"""*A Pipe in his head, a Hole in his Spine, water in his brain. Ihtehsam’s only hope is you.💔*

_His brain cannot let the water out. It just sits there and keeps building up. Now his head is *7.6 cm bigger.* 💔_

*_⚠️ He has been like this since birth with Spina Bifida (Hole in his Spine). Doctors put a thin Pipe in his head to help. If that pipe blocks, his life is at stake._*

His father is an imam. He cannot pay for the treatment.

*🔴 Rs. 59,500 STILL LEFT*

*_• Only 30 people giving Rs. 2,000, or 60 people giving Rs. 1,000, is enough to save Ihtehsam. 🤲_*

{PAY}

Reply *Done* after donating."""

# (message, the name it must read or "" = ask, the money it must read or None = ask)
READS = [
    (IHTEHSAM, "Ihtehsam", 59500),
    (
        f"🚨 *Aon has a life-threatening brain condition.*\n\n_Aon has *hydrocephalus*. His August scan showed it grew since "
        f"June._\n\n_The hospital quoted *lakhs of rupees*._ 💔\n\n🔴 *Rs. 90,000 LEFT*\n\n• *_Just 45 people donating Rs. "
        f"2,000 can help Aon._* 🤲\n\n{PAY}\n— GiveLife Foundation",
        "Aon",
        90000,
    ),
    (f"*🚨 Baby Aon is running out of time.*\n\n🔴 Rs. 90,000 LEFT\n\n{PAY}", "Aon", 90000),
    (
        "I know you won't ignore a child about to lose his life. 🚨\n\n*Aon has hydrocephalus (deadly fluid in his brain).*"
        "\n\n🔴 *Rs. 77,500 REQUIRED*\n\n* *Just 39 people giving Rs. 2,000 can save Aon* 🤲",
        "Aon",
        77500,
    ),
    (
        "Brother, please read about Yousuf.\n\n_Yousuf is 2. Fluid is filling his brain._\n\n💰 *Rs. 25,000 still needed for "
        "treatment.*\n\n*_Just 13 people donating Rs. 2,000_*",
        "Yousuf",
        25000,
    ),
    (
        f"*A father cannot pay for the burial.*\n\n_His son passed away last night._\n\n🔴 Rs. 10,000 LEFT\n\n{PAY}",
        "",
        10000,
    ),
    ("Sara is 3 and needs heart surgery\n\nShe is in the ICU since May.", "Sara", None),
    (
        "*Bilal ki madad karein*\n\n_Bilal 6 saal ka hai._\n\n🔴 Rs. 1,20,000 baqi hain",
        "Bilal",
        120000,
    ),
    ("*Only 2 hours until Yousaf's Janazah.*\n\n*Rs. 39,000 still needed*", "Yousaf", 39000),
    (
        "SAVE AHMED'S LIFE TODAY 🚨\n\nDoctors at Shaukat Khanum Hospital said he must start this week.\n\nRs 1.5 lakh needed",
        "Ahmed",
        150000,
    ),
    (
        "Fatima Bibi is a widow with four children.\n\nWe need Rs. 35,000 for her rent and food.",
        "Fatima Bibi",
        35000,
    ),
    (
        "Little Zara is fighting for her life at Children Hospital Lahore. Her father Rashid is a labourer.\n\nOnly 45k left.",
        "Zara",
        45000,
    ),
    (
        "Assalam o alaikum everyone,\n\nMuhammad Ali (7 years) needs a kidney.\n\nTotal required: Rs. 800,000",
        "Muhammad Ali",
        800000,
    ),
    ("ahmed ko bachana hai. dimagh ka tumor hai. 85 hazar chahiye.", "Ahmed", 85000),
    (
        "Ihtehsam. Dimagh mein pani hai. Walid imam hain, ilaj ke paise nahi. 59,500 chahiye.",
        "Ihtehsam",
        59500,
    ),
    (
        "*عائشہ صرف 3 سال کی ہے۔ 💔*\n\n_Ayesha is 3. Her heart has a hole._\n\n🔴 Rs. ۹۵٬۰۰۰ باقی",
        "Ayesha",
        95000,
    ),
    ("احمد کے دماغ میں پانی ہے۔\n\n🔴 *Rs. 88,000 LEFT*", "", 88000),
    (
        "Dr. Imran said Usman will not see Eid without surgery.\n\n🔴 Rs. 110,000 LEFT",
        "Usman",
        110000,
    ),
    (
        "Case: Rimsha\nShe is 5. Burnt by hot water.\nRs 55000 left\n03097458815 Easypaisa",
        "Rimsha",
        55000,
    ),
    (
        "He is 6 and he cannot breathe. The ventilator costs Rs. 25,000 every day.\n\n🔴 Rs. 75,000 LEFT",
        "",
        75000,
    ),
    (
        "*Meningitis is killing this child.*\n\nMeningitis has damaged his brain. Doctors at Shaukat Khanum said he needs two "
        "weeks.\n\nRs. 82,000 LEFT",
        "",
        82000,
    ),
    (
        "*Zunaisha Cannot Hear Without Your Help*\n\nGoal: 1,50,000. Collected: 90,000. Remaining: 60,000",
        "Zunaisha",
        60000,
    ),
    (
        "Total bill 350,000. Paid 300,000. 50,000 baqi.\nFarhan ke dil ka operation hai.",
        "Farhan",
        50000,
    ),
    ("Khizar needs you.\n\nHe needs Rs. 2,000 every day.\n\n🔴 59,500/- chahiye", "Khizar", 59500),
    ("*An orphan girl has no food tonight.*\n\nRs. 24,500 short\n\n— Wajdan Khan", "", 24500),
    ("Just 30 people giving Rs. 2,000 needed to save Rayyan.", "Rayyan", None),
    (
        "*Syed Abdul Hadi is waiting.*\n\n_Hadi is 12._\n\nRs. 900,000 needed",
        "Syed Abdul Hadi",
        900000,
    ),
    ("Hi\n\nPlease donate", "", None),
]


class Reading(unittest.TestCase):
    def test_the_name_and_the_money_are_read_or_asked_never_guessed(self):
        for text, name, money in READS:
            with self.subTest(text=text[:50]):
                self.assertEqual((cs.read_name(text), cs.read_money(text)), (name, money))

    def test_what_one_person_gives_is_never_the_money_left(self):
        for text in (
            "• Only 30 people giving Rs. 2,000, or 60 people giving Rs. 1,000, can save her.",
            "Rs. 1,000 each from 40 donors",
            "Reply Done after donating.\n03097458815",
        ):
            with self.subTest(text=text):
                self.assertIsNone(cs.read_money(text))


class DonorText(unittest.TestCase):
    def test_it_is_the_owners_own_words_with_a_greeting_and_an_ask(self):
        out = cs.donor_text(IHTEHSAM, 59500)
        for line in IHTEHSAM.split("\n"):
            self.assertIn(line, out)
        added = [p for p in out.split("\n\n") if p not in IHTEHSAM]
        self.assertEqual(added, [cs.OPENING, cs.ASK])
        self.assertTrue(dm_composer.complete(out))
        shown = dm_composer.personalize(out, "Sana", "Sister")
        self.assertTrue(
            shown.startswith("Sana Sister, please read this once.\n\n*A Pipe in his head")
        )

    def test_a_message_that_already_greets_is_left_alone(self):
        text = "Brother, please read about Yousuf.\n\n" + IHTEHSAM
        self.assertTrue(cs.donor_text(text, 59500).startswith("Brother, please read about Yousuf."))

    def test_a_short_message_gets_only_what_every_dm_must_have(self):
        out = cs.donor_text("Sara is 3. She needs heart surgery this week.", 80000)
        self.assertIn("Sara is 3. She needs heart surgery this week.", out)
        self.assertIn("80,000 LEFT", out)
        self.assertIn("03097458815", out)
        self.assertIn("Reply *Done*", out)
        self.assertTrue(dm_composer.complete(out))


class Setup(tac.Base):
    # a new case takes the poster away and changes the messages: these go back as they were for the next tests
    FILES = (
        "cases.json",
        "donor-messages.json",
        "poster.jpg",
        "poster-kind.txt",
        "volunteer-message.txt",
        "state.md",
    )

    def put_back(self, kept):
        for name, data in kept.items():
            if data is None:
                (app.DATA / name).unlink(missing_ok=True)
            else:
                (app.DATA / name).write_bytes(data)
        self.h.messages.cache = None

    def setUp(self):
        files = {name: app.DATA / name for name in self.FILES}
        self.addCleanup(
            self.put_back, {n: f.read_bytes() if f.exists() else None for n, f in files.items()}
        )
        for name in ("cases.json", "donor-messages.json"):  # an earlier test's cases
            (app.DATA / name).unlink(missing_ok=True)
        super().setUp()
        self.h.messages.cache = None
        # nothing here may reach a real AI
        self.ai = patch.object(app.assistant, "client", return_value=None)
        self.ai.start()
        self.addCleanup(self.ai.stop)

    def act(self, action, **body):
        return cs.act(app, {"action": action, **body})

    def names(self):
        return [c["name"] for c in cs.view(app)["cases"]]

    def test_new_text_starts_five_and_a_new_set_replaces_the_last_one(self):
        self.act("new", text=IHTEHSAM)
        with self.assertRaisesRegex(ValueError, "AI is not connected"):
            self.act("more")
        bank = app.focus_bank()
        with patch.object(app.assistant, "client", return_value="ai"), patch.object(bank, "_spawn"):
            v = self.act("more")
        self.assertEqual(v["making"], {"done": 0, "of": 5})
        self.assertEqual(v["versions"]["group"], [])
        ways = [IHTEHSAM.replace("is you", w) for w in ("is YOU", "is only you", "is just you")]
        row = bank._load()["group"]
        bank.record("group", row["revision"], {"items": ways[:2], "state": "Ready", "batch": None})
        self.assertEqual(len(cs.view(app)["versions"]["group"]), 3)  # his own and the new ones
        v = self.act("message", kind="group", text=ways[0], how="pick")
        self.assertEqual(v["texts"]["group"], ways[0])
        bank.record(
            "group",
            bank._load()["group"]["revision"],
            {"items": ways[2:], "avoid": ways[:2], "state": "Ready"},
        )
        got = cs.view(app)["versions"]["group"]
        self.assertEqual(
            got, [IHTEHSAM, ways[0], ways[2]]
        )  # the one on screen stays until he moves on

    def test_one_paste_makes_the_whole_case(self):
        v = self.act("new", text=IHTEHSAM)
        self.assertEqual((v["case"]["name"], v["case"]["left"]), ("Ihtehsam", 59500))
        self.assertEqual(v["texts"]["group"], IHTEHSAM)  # exactly as pasted
        self.assertTrue(v["texts"]["donor_shown"].startswith("Ali Bhai, please read this once."))
        self.assertIn("Please share this case", v["texts"]["volunteers"])
        self.assertEqual((v["donor_made"], v["donor_problem"], v["payment"]), (False, "", ""))
        self.assertEqual(
            v["checks"]["poster"], "check"
        )  # a new case never shows the last child's picture
        self.assertFalse(v["ready"])
        # what donors get is what the page shows
        self.assertEqual(self.h.messages.get()["items"][0]["text"], v["texts"]["donor"])
        self.assertEqual(self.sent, [])

    def test_what_cannot_be_read_is_asked_and_nothing_is_made_before(self):
        before = self.names()
        text = (
            "He is 6 and he cannot breathe. The ventilator is not free.\n\nPlease help him today."
        )
        self.assertEqual(self.act("new", text=text)["need"], ["name", "left"])
        out = self.act("new", text=text, name="Hadi")
        self.assertEqual((out["need"], out["name"]), (["left"], "Hadi"))
        self.assertEqual(self.names(), before)
        v = self.act("new", text=text, name="Hadi", left=75000)
        self.assertEqual((v["case"]["name"], v["case"]["left"]), ("Hadi", 75000))
        self.assertEqual(self.names(), before + ["Hadi"])

    def test_the_same_child_twice_asks_first(self):
        self.act("new", text=IHTEHSAM)
        again = self.act("new", text=IHTEHSAM)
        self.assertEqual(again["same"]["name"], "Ihtehsam")
        self.assertEqual(self.names().count("Ihtehsam"), 1)
        v = self.act("new", text=IHTEHSAM, again=True)
        self.assertEqual(v["case"]["name"], "Ihtehsam 2")
        # the same words as the last case: they are this case's message too, not its starter text
        self.assertEqual(v["texts"]["group"], IHTEHSAM)

    def test_done_checks_both_messages_and_money_does_not_uncheck_them(self):
        self.act("new", text=IHTEHSAM)
        (app.DATA / "poster.jpg").write_bytes(b"fake-poster")
        v = self.act("done")
        self.assertEqual(
            (v["checks"]["group"], v["checks"]["donor"], v["ready"]), ("ok", "ok", True)
        )
        v = self.act("left", left=45000)
        self.assertIn("Rs. 45,000 STILL LEFT", v["texts"]["group"])
        self.assertIn("Only 23 people giving Rs. 2,000, or 45 people", v["texts"]["donor"])
        self.assertTrue(v["ready"])
        other = v["texts"]["group"].replace("03097458815", "03001234567")
        self.assertEqual(self.act("message", kind="group", text=other)["checks"]["group"], "again")
        self.assertEqual(self.sent, [])

    def test_the_donor_message_of_a_new_case_is_shown_once_before_the_first_dm(self):
        self.assertFalse(cs.view(app)["look"])  # a case that was there before: never asked
        self.assertTrue(self.act("new", text=IHTEHSAM)["look"])
        self.assertTrue(self.act("done")["look"])  # Done alone does not mean it was read
        self.assertTrue(self.h.caserun.view()["look"])
        self.assertFalse(self.act("seen")["look"])
        self.assertFalse(self.act("left", left=45000)["look"])
        self.assertFalse(self.h.caserun.view()["look"])
        first = cs.view(app)["case"]["id"]  # each case keeps its own answer
        self.assertTrue(self.act("new", text=IHTEHSAM.replace("Ihtehsam", "Bilal"))["look"])
        self.assertFalse(self.act("open", id=first)["look"])
        self.assertEqual(self.sent, [])

    def test_the_donor_message_follows_the_group_message_until_the_owner_writes_one(self):
        self.act("new", text=IHTEHSAM)
        new = IHTEHSAM.replace("His father is an imam.", "His father teaches the Quran.")
        v = self.act("message", kind="group", text=new)
        self.assertIn("His father teaches the Quran.", v["texts"]["donor"])
        mine = v["texts"]["donor"].replace("please read this once", "I need two minutes")
        self.assertEqual(self.act("message", kind="donor", text=mine)["texts"]["donor"], mine)
        v = self.act("message", kind="group", text=IHTEHSAM)
        self.assertEqual((v["texts"]["group"], v["texts"]["donor"]), (IHTEHSAM, mine))
        # Undo puts both back as they were
        v = self.act("message", kind="group", text=new, donor=cs.donor_text(new, 59500))
        self.assertTrue(v["texts"]["donor"].startswith(cs.OPENING))

    def test_a_change_on_the_main_screen_reaches_the_donors_too(self):
        self.act("new", text=IHTEHSAM)
        new = IHTEHSAM.replace("His father is an imam.", "His father teaches the Quran.")
        app.focus_bank().save("group", new)
        cs.follow(app, IHTEHSAM)
        self.assertIn("teaches the Quran", cs.view(app)["texts"]["donor"])

    # --- ‹ 2/4 ›: every text a message had ---
    def words(self, line):
        """The case message with its father line in other words."""
        return IHTEHSAM.replace("His father is an imam.", line)

    def write(self, line, kind="group"):  # what New text, English, Trigger ... do
        return self.act("message", kind=kind, text=self.words(line), how="new", same=True)

    def shown(self, v, kind="group"):
        """(the place of the text on screen, how many there are)"""
        texts = v["versions"][kind]
        return (texts.index(v["texts"][kind]) + 1, len(texts)) if texts else (0, 0)

    def test_every_new_text_is_added_and_the_ones_before_stay(self):
        v = self.act("new", text=IHTEHSAM)
        self.assertEqual(self.shown(v), (0, 0))  # one text: no ‹ ›
        one, two = "His father leads the prayer.", "The father is an imam."
        self.write(one)
        v = self.write(two)
        self.assertEqual(v["versions"]["group"], [IHTEHSAM, self.words(one), self.words(two)])
        self.assertEqual(self.shown(v), (3, 3))
        # ‹: the text before is the message now, and the list stays as it is
        v = self.act("message", kind="group", text=self.words(one), how="pick")
        self.assertEqual((v["texts"]["group"], self.shown(v)), (self.words(one), (2, 3)))
        self.assertIn(one, v["texts"]["donor"])  # the donor message follows, as with every change
        # an edit changes that text, it is not one more; Undo puts the old words back
        mine = "His father leads the prayer in a village."
        v = self.act("message", kind="group", text=self.words(mine))
        self.assertEqual(self.shown(v), (2, 3))
        self.assertNotIn(self.words(one), v["versions"]["group"])
        v = self.act("message", kind="group", text=self.words(one), how="undo")
        self.assertEqual(v["versions"]["group"], [IHTEHSAM, self.words(one), self.words(two)])
        # Undo right after New text: that text goes away
        self.write("A third way to say it: his father is an imam.")
        v = self.act("message", kind="group", text=self.words(one), how="undo")
        self.assertEqual((self.shown(v), len(v["versions"]["group"])), ((2, 3), 3))
        # still there on the next open, and the same words are never there twice
        self.assertEqual(self.shown(cs.view(app)), (2, 3))
        self.assertEqual(self.shown(self.write(two)), (3, 3))
        self.assertEqual(self.sent, [])

    def test_the_donor_message_has_its_own_texts(self):
        v = self.act("new", text=IHTEHSAM)
        first = v["texts"]["donor"]
        mine = first.replace("please read this once", "I need two minutes")
        v = self.act("message", kind="donor", text=mine, how="new", same=True)
        self.assertEqual(v["versions"]["donor"], [first, mine])
        self.assertEqual((self.shown(v, "donor"), self.shown(v)), ((2, 2), (0, 0)))
        self.assertTrue(v["versions"]["donor_shown"][1].startswith("Ali Bhai, I need two minutes"))
        v = self.act("message", kind="donor", text=first, how="pick")
        self.assertEqual((v["texts"]["donor"], self.shown(v, "donor")), (first, (1, 2)))
        self.assertEqual(self.h.messages.get()["items"][0]["text"], first)  # what donors get

    def test_another_case_and_back_all_saved_versions_are_still_there(self):
        """They were gone for good after one look at another case."""
        self.act("new", text=IHTEHSAM)
        shown = app.get_message("group")["text"]
        ways = [shown.replace("Pipe", f"{w} Pipe", 1) for w in ("thin", "small", "long")]
        bank = app.focus_bank()
        data = bank._load()
        data["group"].update(items=ways, manual=ways, state="Ready")
        bank._put(data)
        first = self.h.cases._load()["current"]
        self.h.cases.new("Other case", 30000)
        self.assertEqual(app.focus_bank().get("group")["items"], [])  # never in another case
        self.assertEqual(cs.view(app)["versions"]["group"], [])
        self.act("message", kind="group", text=READS[2][0])
        self.h.cases.switch(first)
        self.assertEqual(app.get_message("group")["text"], shown)
        self.assertEqual(app.focus_bank().get("group")["items"], ways)
        self.assertEqual(len(cs.view(app)["versions"]["group"]), 4)
        self.assertEqual(app.focus_bank().reserve_groups(shown, 1, first=ways[1]), [ways[1]])
        self.assertEqual(self.sent, [])

    def donor_bank(self, texts):
        """The donor texts that Generate (or the app itself, after some DMs) wrote for this message."""
        bank = self.h.messages
        data = bank.get()
        data.update(
            items=bank._entries(texts), generation={"state": "Ready", "source": texts[0], "id": "x"}
        )
        bank._save(data)

    def test_donors_get_the_message_that_is_on_the_page_never_the_one_before(self):
        first = self.act("new", text=IHTEHSAM)["texts"]["donor"]
        ways = "see this today|look at this now|read about him|take a moment|hear his story|stop for him"
        ways += "|read his story|open your heart|help him today|give this one minute|think of him"
        saved = [first, *(first.replace("read this once", w) for w in ways.split("|"))]
        self.donor_bank(saved)
        v = cs.view(app)
        self.assertEqual((v["versions"]["donor"], self.shown(v, "donor")), (saved, (1, 12)))
        # a saved one is picked: it goes first, all the others stay
        self.act("message", kind="donor", text=saved[4], how="pick")
        bank = self.h.messages
        self.assertEqual(bank.reserve_one(), saved[4])
        self.assertEqual(sorted(bank._rotation_texts()), sorted(saved))
        self.act("message", kind="donor", text=first, how="pick")
        # a changed message: 12 old texts were sent in its place before
        mine = first.replace("read this once", "I need two minutes")
        for writer_fails in (False, True):
            with self.subTest(writer_fails=writer_fails):
                v = self.act("message", kind="donor", text=mine)
                self.assertEqual(v["texts"]["donor"], mine)
                if writer_fails:  # it never puts the old message back
                    with patch("dm_variants.generate", side_effect=ValueError("provider down")):
                        bank.start_regeneration()
                        for _ in range(200):
                            if not bank.regeneration_running:
                                break
                            time.sleep(0.01)
                    self.assertEqual(cs.view(app)["texts"]["donor"], mine)
                # a batch needs a second wording: until its own are written the message itself is one of them
                self.assertIn(mine, bank.reserve_round(13))
                self.assertEqual([bank.reserve_one() for _ in range(3)], [mine] * 3)
                self.assertEqual(bank.next_test()[2], mine)
                # Undo: the message of before, with all its texts
                self.act("message", kind="donor", text=first, how="undo")
                self.assertEqual(sorted(bank._rotation_texts()), sorted(saved))
        # another amount reaches the texts that wait too
        self.act("message", kind="donor", text=mine, how="new")
        v = self.act("left", left=41000)
        v = self.act("message", kind="donor", text=v["versions"]["donor"][0], how="pick")
        self.assertEqual(len(bank._rotation_texts()), 12)
        self.assertTrue(all("41,000" in t and "59,500" not in t for t in bank._rotation_texts()))
        self.assertEqual(self.sent, [])

    def test_each_case_keeps_its_own_texts_and_they_say_todays_amount(self):
        a = self.act("new", text=IHTEHSAM)["case"]["id"]
        self.write("The father is an imam.")
        v = self.act("left", left=41000)
        self.assertEqual(self.shown(v), (2, 2))
        self.assertTrue(all("Rs. 41,000 STILL LEFT" in t for t in v["versions"]["group"]))
        v = self.act("new", text=IHTEHSAM.replace("Ihtehsam", "Bilal"))
        self.assertEqual(self.shown(v), (0, 0))
        v = self.act("open", id=a)
        self.assertEqual(self.shown(v), (2, 2))
        self.assertTrue(all("Ihtehsam" in t for t in v["versions"]["group"]))

    def test_twenty_texts_are_kept_and_the_one_on_screen_is_always_there(self):
        self.act("new", text=IHTEHSAM)
        for n in range(cs.MOST + 3):
            v = self.write(f"His father is an imam. Way {n}.")
        self.assertEqual(self.shown(v), (cs.MOST, cs.MOST))
        self.assertNotIn(IHTEHSAM, v["versions"]["group"])  # the oldest went

    def bank(self):
        return app.focus_bank().get("group")["items"]

    def test_the_versions_of_the_main_screen_stay_with_the_same_message_only(self):
        self.act("new", text=IHTEHSAM)
        made = [self.words(f"Saved version {n}. His father is an imam.") for n in range(3)]
        app.focus_bank().get("group")
        app.focus_bank().manual("group", made)
        self.assertEqual(self.shown(cs.view(app)), (1, 4))  # they are in ‹ › here too
        v = self.write("The father is an imam.")
        self.assertEqual((self.bank(), self.shown(v)), (made, (5, 5)))  # once: 3 -> 0
        # an edit can change a fact: the versions of the text before are not sent with it, nor with a rewrite of it
        self.act("message", kind="group", text=self.words("His father is a teacher."))
        self.assertEqual(self.bank(), [])
        self.write("The father is a teacher.")
        self.assertEqual(self.bank(), [])
        # a paste is another message; ‹ back to a text of before brings its versions back
        self.act("message", kind="group", text=self.words("Pasted. His father is ill."), how="new")
        self.assertEqual(self.bank(), [])
        self.act("message", kind="group", text=IHTEHSAM, how="pick")
        self.assertEqual(self.bank(), made)
        # a saved version is on screen: it is the message, the other two stay
        v = self.act("message", kind="group", text=made[1], how="pick")
        self.assertEqual((v["texts"]["group"], self.bank()), (made[1], [made[0], made[2]]))
        self.act("message", kind="group", text=IHTEHSAM, how="undo")
        self.assertEqual(self.bank(), made)
        # a new amount reaches the versions of the texts before too
        self.act("message", kind="group", text=self.words("Pasted. His father is ill."), how="new")
        self.act("left", left=41000)
        self.act("message", kind="group", text=cs.view(app)["versions"]["group"][0], how="pick")
        self.assertEqual(len(self.bank()), 3)
        self.assertTrue(all("Rs. 41,000 STILL LEFT" in t for t in self.bank()))

    def test_the_text_on_screen_is_the_text_that_is_sent(self):
        self.act("new", text=IHTEHSAM)
        bank = app.focus_bank()
        bank.get("group")
        made = [self.words(f"Saved version {n}. His father is an imam.") for n in range(10)]
        bank.manual("group", made)
        send = lambda auto=False, **body: bank.reserve_groups(
            "", 1, auto=auto, first=None if auto else app.on_screen(body)
        )[0]
        # Send and Test with the message itself on screen: that text goes out, never another one, however often
        self.assertEqual([send(), send()], [IHTEHSAM, IHTEHSAM])
        self.assertEqual(
            send(version=made[6]), made[6]
        )  # ‹ › on the main screen: the version on screen
        # a text from Case setup is the next one that the Timer posts; then the saved ones go on
        new = self.write("The father is an imam.")["texts"]["group"]
        self.assertEqual(send(auto=True), new)
        self.assertIn(send(auto=True), made)

    def test_a_message_with_another_amount_asks_which_one_is_right(self):
        self.act("new", text=IHTEHSAM)
        v = self.act("message", kind="group", text=IHTEHSAM.replace("59,500", "41,000"))
        self.assertEqual((v["said"], v["case"]["left"]), (41000, 59500))
        self.assertIn("Rs. 59,500 STILL LEFT", v["texts"]["group"])  # shown as it would be sent
        self.assertEqual(self.act("left", left=41000)["case"]["left"], 41000)

    def test_the_money_page_shows_only_the_lines_that_change(self):
        self.act("new", text=IHTEHSAM)
        lines = cs.money_lines(app, 45000)["lines"]
        self.assertEqual(len(lines), 2)
        self.assertIn("Rs. 45,000 STILL LEFT", lines[0])
        self.assertIn("23 people giving Rs. 2,000, or 45 people giving Rs. 1,000", lines[1])
        self.assertEqual(cs.view(app)["case"]["left"], 59500)  # looking changes nothing

    def test_a_message_without_the_payment_number_gets_it_in_one_tap(self):
        text = IHTEHSAM.replace(PAY + "\n\n", "")
        v = self.act("new", text=text)
        self.assertEqual((v["texts"]["group"], v["payment"]), (text, "none"))
        self.assertIn("03097458815", v["texts"]["donor"])
        v = self.act("pay")
        self.assertEqual(v["payment"], "")
        self.assertTrue(v["texts"]["group"].startswith(text))
        other = self.act(
            "message", kind="group", text=IHTEHSAM.replace("03097458815", "0300 1234567")
        )
        self.assertEqual(other["payment"], "03001234567")

    def test_no_message_the_owner_says_what_happened(self):
        words = (
            "Ihtehsam. Dimagh mein pani hai. Walid imam hain, ilaj ke paise nahi. 59,500 chahiye."
        )
        out = self.act(
            "write", words=words
        )  # no AI here: the owner's own words in the usual layout
        self.assertEqual((out["name"], out["left"], out["by"]), ("Ihtehsam", 59500, "words"))
        for part in (
            "Ihtehsam",
            "Dimagh mein pani hai",
            "Rs. 59,500",
            "03097458815",
            "Reply *Done*",
        ):
            self.assertIn(part, out["text"])
        self.assertNotIn("Ihtehsam", self.names())  # nothing saved yet
        self.assertEqual(
            self.act("write", words="Bohat takleef mein hai")["need"], ["name", "left"]
        )
        asked = {}

        def fake(body, left=None):
            asked.update(body, left=left)
            return {"text": IHTEHSAM}

        with patch.object(app, "message_style", fake):
            out = self.act("write", words=words)
        self.assertEqual((out["by"], out["text"], asked["left"]), ("ai", IHTEHSAM, 59500))
        self.assertIn("Name: Ihtehsam", asked["case_details"])

    def test_cases_open_rename_delete_and_come_back(self):
        first = cs.view(app)["case"]
        made = self.act("new", text=IHTEHSAM)["case"]
        v = self.act("rename", id=made["id"], name="Baby Ihtehsam")
        self.assertEqual(v["case"]["name"], "Baby Ihtehsam")
        v = self.act("open", id=first["id"])
        self.assertEqual(v["case"], first)
        self.assertEqual({c["name"]: c["left"] for c in v["cases"]}["Baby Ihtehsam"], 59500)
        v = self.act("delete", id=made["id"])
        self.assertEqual([c["name"] for c in v["deleted"]], ["Baby Ihtehsam"])
        v = self.act("open", id=self.act("restore", id=made["id"])["cases"][-1]["id"])
        self.assertEqual((v["texts"]["group"], v["case"]["left"]), (IHTEHSAM, 59500))

    def test_an_old_case_with_no_donor_message_shows_one_and_done_saves_it(self):
        self.h.cases.new("Mahnoor", 59500, keep_lists=True)
        v = cs.view(app)
        self.assertEqual(
            (v["texts"]["group"], v["texts"]["donor"]), ("", "")
        )  # the starter text is no message
        v = self.act("message", kind="group", text=IHTEHSAM)
        self.assertEqual(v["texts"]["group"], IHTEHSAM)
        self.assertTrue(v["texts"]["donor"].startswith(cs.OPENING))
        self.act("done")
        self.assertEqual(self.h.messages._rotation_texts()[0], v["texts"]["donor"])


if __name__ == "__main__":
    unittest.main()
