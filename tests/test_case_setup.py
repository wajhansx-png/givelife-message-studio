"""Case setup: one pasted message becomes the whole case. Stubbed transport: nothing is ever sent."""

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
