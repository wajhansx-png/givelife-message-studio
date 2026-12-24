"""Every tool that changes a message (Style fix, versions, English / Urdu + English / Trigger, write from details), run on
the owner's own Aon message (owner, 2026-12-01). The case's facts, medical words, payment lines, bullets and Reply Done
must survive every one of them; a rewrite that drops one is refused, before saving and again before sending."""

import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import dm_variants  # noqa: E402
import focus_bank  # noqa: E402
import message_styles  # noqa: E402
import quality  # noqa: E402
import style_fix  # noqa: E402

# The owner's taste (owner's own Aon message, 2026-12-01): what every group message the app writes must look like.
_EMOJI_LEAD = re.compile(r"^[\s\U0001F000-\U0001FAFF☀-➿️]*")


def taste_problems(text):
    """[] when a group message has the owner's layout, else plain reasons: a bold first line (an emoji before it is
    fine), an italic story, the 🔴 Rs. N LEFT line, a help line (Just N people donating Rs. ... ), the payment number,
    Reply Done, and none of the owner's never words."""
    lines = [ln.strip() for ln in str(text or "").replace("\r\n", "\n").split("\n") if ln.strip()]
    out = []
    if not lines:
        return ["The message is empty."]
    words = [re.sub(r"[*_~]", " ", ln) for ln in lines]  # _Just 45 ...: a marker never hides a word
    first = _EMOJI_LEAD.sub("", lines[0])
    if not (first.startswith("*") and first.rstrip(" .!🚨💔").endswith("*")):
        out.append("The first line is not bold.")
    if not any(_EMOJI_LEAD.sub("", ln).startswith("_") for ln in lines[1:]):
        out.append("The story is not in italics.")
    if not any(re.search(r"🔴\s*\*?Rs\.\s*[\d,]+\s*LEFT", ln) for ln in lines):
        out.append("The amount line (🔴 Rs. N LEFT) is missing.")
    if not any(
        re.search(r"(?i)\bjust\s+\d+\s+(?:kind\s+)?(?:people|person)\b.*rs\.", ln) for ln in words
    ):
        out.append("The help line (Just N people donating Rs. ...) is missing.")
    if not any(re.search(r"\b03\d{9}\b", ln) for ln in lines):
        out.append("The payment number is missing.")
    if not any(re.search(r"(?i)reply\s+done\b", ln) for ln in words):
        out.append("The Reply Done line is missing.")
    if quality.NEVER.search(text) or quality.BANNED.search(text):
        out.append("It uses a word the owner never uses.")
    return out


AON = """🚨 *Aon has a life-threatening brain condition.*

_Aon has *hydrocephalus*. The spaces in his brain are swollen. His August scan showed they grew since June, and the brain around them is *dangerously thin💔*._

_He also had *serious breathing problems* and a blod infection that *did not stop with several antibiotics*.🤲_

_The hospital quoted *lakhs of rupees*. Without treatment, this is *very dangerous*. He could lose his life._ 💔

🔴 *Rs. 90,000 LEFT*

• *_Just 45 people donating Rs. 2,000 can help Aon._* 🤲
• *Every day counts. Please do not wait.*

03097458815
EASYPAISA ONLY – Wajdan Khan (GiveLife Foundation account)
— GiveLife Foundation

Reply *Done* after donating."""

# what the owner was given (it lost hydrocephalus, the scan months, a bullet, Reply Done, and changed the payment)
BAD = """*🚨 Baby Aon is running out of time.*

_His brain is not safe. Since June, more fluid keeps building inside his head. Now one part of his brain is very thin. 💔_

_He was also not able to breathe easily. An infection stayed, even after so many antibiotics. The hospital said the bill will be in lakhs of rupees._⚠️

If he does not get treatment, he is in danger. 💔

🔴 Rs. 90,000 LEFT

• *_Only 45 people who give Rs. 2000 can save Aon_* 🤲

03097458815
EASYPAISA / JAZZCASH – Wajdan Khan (GiveLife Foundation account)
— GiveLife Foundation"""


def words(text):
    return re.findall(r"[^\W_]+", re.sub(r"[*_]", "", text).casefold())


class FactWords(unittest.TestCase):
    def test_the_aon_facts_are_found(self):
        found = set(quality.fact_words(AON).values())
        for w in (
            "hydrocephalus",
            "brain",
            "August",
            "scan",
            "June",
            "infection",
            "antibiotics",
            "lakhs",
        ):
            self.assertIn(w, found)

    def test_may_is_a_month_only_after_in_or_since(self):
        self.assertNotIn("may", quality.fact_words("May Allah reward you. You may help."))
        self.assertIn("may", quality.fact_words("He is sick since May."))

    def test_the_bad_output_lost_facts(self):
        self.assertIn("hydrocephalus", quality.lost_facts(AON, BAD))
        self.assertIn("August", quality.lost_facts(AON, BAD))
        self.assertIn("scan", quality.lost_facts(AON, BAD))

    def test_plurals_and_case_still_count_as_kept(self):
        self.assertEqual(quality.lost_facts("Two scans in June.", "One SCAN in june."), [])

    def test_urdu_first_line_does_not_have_to_keep_its_words(self):
        src = "His brain is hurt.\n\nHe has hydrocephalus."
        self.assertEqual(
            quality.lost_facts(src, "اس کا دماغ\n\nHe has hydrocephalus.", skip_first=True), []
        )
        self.assertEqual(
            quality.lost_facts(src, "اس کا دماغ\n\nHe is sick.", skip_first=True), ["hydrocephalus"]
        )

    def test_every_prompt_names_the_words_to_keep(self):
        rule = quality.keep_rule(AON)
        self.assertIn("hydrocephalus", rule)
        self.assertIn("August", rule)
        self.assertIn("hydrocephalus", dm_variants._prompt(AON, 3, []))
        self.assertIn("medical words", quality.EASY_RULE)


class Rewrites(unittest.TestCase):
    """Versions (group and donor), English, Urdu + English and Trigger all go through these checks."""

    def simpler(self, text):
        return text.replace("*hydrocephalus*", "*fluid in the brain*")

    def test_group_versions_refuse_the_bad_output(self):
        self.assertTrue(focus_bank.reject_reason(AON, BAD))

    def test_a_version_that_swaps_the_medical_word_is_refused_before_saving_and_before_sending(
        self,
    ):
        why = focus_bank.reject_reason(AON, self.simpler(AON), novelty=False)
        self.assertIn("hydrocephalus", why)
        self.assertEqual(focus_bank.verified_items(AON, [self.simpler(AON)]), [])

    def test_donor_versions_and_every_button_refuse_it(self):
        for mode in (None, "stronger", "en", "ur_en"):
            with self.subTest(mode=mode):
                why = dm_variants.validate(AON, self.simpler(AON), (), mode)
                self.assertTrue(why)
        self.assertIn("hydrocephalus", dm_variants.validate(AON, self.simpler(AON), (), "stronger"))
        self.assertIn("hydrocephalus", dm_variants.fact_problem(AON, self.simpler(AON)))

    def test_a_changed_payment_line_a_lost_bullet_or_lost_reply_done_is_refused(self):
        pay = AON.replace("EASYPAISA ONLY", "EASYPAISA / JAZZCASH")
        self.assertEqual(
            focus_bank.reject_reason(AON, pay, novelty=False), "a payment line changed"
        )
        self.assertTrue(dm_variants.validate(AON, pay, (), "stronger"))
        bullet = AON.replace("\n• *Every day counts. Please do not wait.*", "")
        self.assertTrue(focus_bank.reject_reason(AON, bullet, novelty=False))
        done = AON.replace("\n\nReply *Done* after donating.", "")
        self.assertTrue(dm_variants.validate(AON, done, (), "stronger"))


class WriteFromDetails(unittest.TestCase):
    def ctx(self):
        return {
            "left": 90000,
            "people": 45,
            "each": 2000,
            "facts": "Aon is 8 months old. He has hydrocephalus. Breathing problems.",
            "payment": "03097458815\nEASYPAISA ONLY – Wajdan Khan\n— GiveLife Foundation",
        }

    def test_the_story_must_name_what_is_wrong_in_the_owners_words(self):
        parts = {
            "hook": "Baby Aon needs you now",
            "story": "Fluid keeps building in his head",
            "help": "Aon",
            "verse": next(iter(message_styles.VERSES)),
        }
        text = message_styles.assemble("en", parts, self.ctx())
        self.assertTrue(
            any(
                "hydrocephalus" in p for p in message_styles.problems("en", text, parts, self.ctx())
            )
        )
        parts["story"] = "He has hydrocephalus and cannot breathe well"
        text = message_styles.assemble("en", parts, self.ctx())
        self.assertFalse(
            any(
                "hydrocephalus" in p for p in message_styles.problems("en", text, parts, self.ctx())
            )
        )

    def test_the_prompt_names_the_medical_word(self):
        ctx = dict(self.ctx(), style_examples=[])
        p = message_styles.build_prompt("en", ctx, message_styles.ANGLES[0], [], "", [])
        self.assertIn("hydrocephalus", p)


class StyleFixOnAon(unittest.TestCase):
    def test_a_message_already_in_style_is_left_exactly_as_it_is(self):
        out = style_fix.fix(AON + "  ", left=90000)
        self.assertFalse(out["changed"], out["changes"])
        self.assertEqual(out["text"], AON)

    def test_two_bullets_are_never_joined_and_bold_words_stay(self):
        plain = AON.replace(
            "🚨 *Aon has a life-threatening brain condition.*",
            "🚨 Aon has a life-threatening brain condition.",
        )
        plain = plain.replace(
            "• *Every day counts. Please do not wait.*", "• Every day counts. Please do not wait."
        )
        plain = plain.replace(
            "• *_Just 45 people donating Rs. 2,000 can help Aon._* 🤲",
            "- Just 45 people donating Rs. 2,000 can help Aon. 🤲",
        )
        out = style_fix.fix(plain, left=90000)
        lines = out["text"].split("\n")
        self.assertIn("• *_Just 45 people donating Rs. 2,000 can help Aon._* 🤲", lines)
        self.assertIn("• *Every day counts. Please do not wait.*", lines)
        self.assertIn("*hydrocephalus*", out["text"])
        self.assertEqual(words(out["text"]), words(plain))  # not one word changed
        self.assertFalse(style_fix.fix(out["text"], left=90000)["changed"])  # once is enough

    def test_the_story_keeps_its_bold_words_when_it_is_put_in_italics(self):
        src = AON.replace(
            "_Aon has *hydrocephalus*. The spaces in his brain are swollen. His August scan showed they grew since June, and the brain around them is *dangerously thin💔*._",
            "Aon has *hydrocephalus*. The spaces in his brain are swollen.",
        )
        out = style_fix.fix(src, left=90000)
        self.assertIn(
            "_Aon has *hydrocephalus*. The spaces in his brain are swollen._", out["text"]
        )

    def test_a_bold_amount_line_is_kept(self):
        self.assertIn("🔴 *Rs. 90,000 LEFT*", style_fix.fix(AON, left=90000)["text"])


class OwnersTaste(unittest.TestCase):
    """The owner's layout (the Aon message): bold first line, italic story, 🔴 Rs. N LEFT, the help line, the payment
    number, Reply Done, no never words."""

    def test_the_owners_own_message_is_the_taste(self):
        self.assertEqual(taste_problems(AON), [])

    def test_the_bad_output_is_not(self):
        self.assertIn("The Reply Done line is missing.", taste_problems(BAD))

    def test_a_message_written_from_details_has_the_owners_layout(self):
        ctx = {
            "left": 90000,
            "people": 45,
            "each": 2000,
            "facts": "Aon has hydrocephalus.",
            "payment": "03097458815\nEASYPAISA ONLY – Wajdan Khan (GiveLife Foundation account)\n— GiveLife Foundation",
        }
        parts = {
            "hook": "Aon cannot wait",
            "story": "Aon has hydrocephalus and needs treatment now",
            "help": "Aon",
            "verse": next(iter(message_styles.VERSES)),
        }
        text = message_styles.assemble("en", parts, ctx)
        self.assertEqual(taste_problems(text), [])
        self.assertTrue(text.endswith("Reply *Done* after donating."))

    def test_style_fix_brings_a_plain_message_to_the_owners_layout(self):
        plain = re.sub(r"[*_]", "", AON).replace("🔴 ", "")
        out = style_fix.fix(plain, left=90000)["text"]
        self.assertEqual(taste_problems(out), [])


if __name__ == "__main__":
    unittest.main()
