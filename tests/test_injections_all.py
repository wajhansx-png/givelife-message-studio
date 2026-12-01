"""Every kind of message through every tool, with errors injected (owner, 2026-12-01: "all kind of messages, each
trigger, style fix, English, Urdu, everywhere add injections of errors and see the reaction").

The AI is faked at its call; the REAL writers run: dm_variants.generate for Trigger / English / Urdu + English and donor
versions, focus_bank.reject_reason for group versions, style_fix.fix for Style fix. A faithful rewrite must be accepted;
every injected error (a dropped medical word, a changed payment line, a new danger, "gift", Roman Urdu, a lost bullet ...)
must be refused, or repaired back to the owner's own line, never reach the screen."""

import itertools
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import assistant  # noqa: E402
import dm_composer  # noqa: E402
import dm_variants  # noqa: E402
import focus_bank  # noqa: E402
import quality  # noqa: E402
import style_fix  # noqa: E402
from test_injections import AON  # noqa: E402

PAY = (
    "03097458815\nEASYPAISA ONLY – Wajdan Khan (GiveLife Foundation account)\n— GiveLife Foundation"
)
T = {}  # the kinds of message the owner pastes
T["aon_owner"] = AON
T["plain_no_markers"] = f"""Aon has a brain condition

Aon has hydrocephalus. His August scan showed the spaces grew since June.

Rs. 90,000 LEFT

Just 45 people donating Rs. 2,000 can help Aon. 🤲

{PAY}

Reply *Done* after donating."""
T["urdu_hook"] = f"""آپ کے ایک قدم سے ایک غمزدہ باپ کا بوجھ ہلکا ہو سکتا ہے

Yousaf is 2. He has hydrocephalus and a hernia. 💔

🔴 Rs. 25,000 LEFT

• *_Just 13 people donating Rs. 2,000 can help Yousaf._* 🤲

{PAY}"""
T["crammed_no_blank_lines"] = f"""Help baby Sara today
Sara is 3 and needs heart surgery in the ICU.
Rs. 40,000 LEFT
- Just 20 people donating Rs. 2,000 can help Sara.
{PAY}"""
T["star_bullets"] = f"""*Help Ali now.*

_Ali needs dialysis twice a week._

🔴 Rs. 30,000 LEFT

* Just 15 people donating Rs. 2,000 can help Ali.
* Every day counts.

{PAY}"""
T["dash_bullets_no_emoji"] = f"""*Help Ali now.*

_Ali needs dialysis twice a week._

🔴 Rs. 30,000 LEFT

- Just 15 people donating Rs. 2,000 can help Ali
- Please share this message

{PAY}"""
T["unbalanced_markers"] = f"""*Help Ali now.

_Ali needs dialysis twice a week.

Rs. 30,000 LEFT

• Just 15 people donating Rs. 2,000 can help Ali. 🤲

{PAY}"""
T["double_markers"] = f"""**Help Ali now.**

__Ali needs dialysis twice a week.__

🔴 Rs. 30,000 LEFT

• *_Just 15 people donating Rs. 2,000 can help Ali._* 🤲

{PAY}"""
T["donor_brother"] = """Brother, please read about Yousuf.

💔 His parents reported that he was admitted to hospital for treatment.
_Yousuf is 2. Fluid is filling his brain. Both kidneys are badly swollen._

💰 *Rs. 25,000 still needed for treatment.*

*_Just 13 people donating Rs. 2,000_*
*_OR 25 people contributing Rs. 1,000_* 🤲

📲 *03097458815*
EASYPAISA ONLY
Wajdan Khan (GiveLife Foundation account)

Reply *Done* after donating."""
T["verse"] = f"""*A father cannot pay for the burial.*

_His son passed away last night. 💔_

اللہ تعالیٰ کا ارشاد ہے:
"نیکی اور تقویٰ میں ایک دوسرے کی مدد کرو۔"
(سورة المائدة: 2)

🔴 Rs. 10,000 LEFT

• *_Just 5 people donating Rs. 2,000 can help this father._* 🤲

{PAY}"""
T["no_amount_no_payment"] = """Sara is 3 and needs heart surgery

She is in the ICU since May."""
T["link_and_emoji_spam"] = f"""🚨🚨 *URGENT: Help Bilal* 🚨🚨

_Bilal has thalassemia and needs blood every month._ 🩸💔

Details: https://example.com/case_bilal_2024

🔴 Rs. 50,000 LEFT

• *_Just 25 people donating Rs. 2,000 can help Bilal._* 🤲

{PAY}"""
T["roman_urdu"] = f"""*Bilal ki madad karein*

_Bilal ko thalassemia hai aur har mahine blood chahiye._

🔴 Rs. 50,000 LEFT

• *_Just 25 people donating Rs. 2,000 can help Bilal._* 🤲

{PAY}"""
T["numbered_list"] = f"""*Help Hina*

_Hina needs three things:_
1. An MRI scan
2. Surgery
3. Medicine for a month

🔴 Rs. 70,000 LEFT

• *_Just 35 people donating Rs. 2,000 can help Hina._* 🤲

{PAY}"""
T["amount_wrong_format"] = f"""*Help Hina*

_Hina needs an MRI scan._

Rs 70000 left

Just 35 people donating Rs. 2,000 can help Hina 🤲

{PAY}"""
T["windows_newlines_trailing_spaces"] = (
    "*Help Hina*  \r\n\r\n_Hina needs an MRI scan._   \r\n\r\n🔴 Rs. 70,000 LEFT\r\n\r\n• *_Just 35 people donating Rs. 2,000 can help Hina._* 🤲\r\n\r\n"
    + PAY.replace("\n", "\r\n")
)
T["pdf_style"] = f"""Parents sit with their child's body and have no money for the burial. 💔

The father borrowed money and now people ask for it back.

Just 2 kind people donating Rs. 2,000 or 4 people donating Rs. 1,000 can complete this amount.

Please don't think someone else will help.

{PAY}"""


EN = "really now this help today family kind please we all simple small soon here".split()
UR = "مدد آج ابھی براہ کرم یہ خاندان آپ ہم سب".split()
URDU = re.compile(r"[؀-ۿ]")


def rewrite(src, mode):
    names = {n.lower() for n in dm_variants._names(src)}
    keep = {k for k in quality.fact_words(src)} | {"brother", "sister"}
    cyc_en, cyc_ur = itertools.cycle(EN), itertools.cycle(UR)
    lines = src.split("\n")
    out = []
    hook = dm_variants.hook_line(src)
    for i, line in enumerate(lines):
        if not line.strip():
            out.append(line)
            continue
        is_first = i == hook
        if dm_variants.is_fixed_line(line) or re.search(r"\d", line) or "http" in line:
            out.append(line)
            continue
        urdu = bool(URDU.search(line))
        to_urdu = (mode == "ur_en" and is_first) or (urdu and mode not in ("en", "ur_en"))

        def word(mt):
            w = mt.group(0)
            if w.lower() in names or quality._fact_key(w) in keep or w.lower() in keep:
                return w
            return next(cyc_ur) if to_urdu else next(cyc_en)

        out.append(re.sub(r"[A-Za-z؀-ۿ']+", word, line))
    return "\n".join(out)


def first_prose(t):
    ls = t.split("\n")
    for i, l in enumerate(ls):
        if (
            l.strip()
            and not dm_variants.is_fixed_line(l)
            and not re.search(r"\d", l)
            and not URDU.search(l)
        ):
            return i
    return None


def edit_line(t, fn):
    ls = t.split("\n")
    i = first_prose(t)
    if i is None:
        return None
    ls[i] = fn(ls[i])
    return "\n".join(ls)


def _tail(l, add):  # put words before a closing marker
    mt = re.search(r"([*_]+\W*)$", l)
    return (l[: mt.start()] + add + l[mt.start() :]) if mt else l + add


INJ = {
    "drop_fact": lambda t, s: (
        (lambda w: re.sub(r"(?i)\b" + re.escape(w) + r"s?\b", "illness", t))(
            list(quality.fact_words(s).values())[0]
        )
        if quality.fact_words(s)
        else None
    ),
    "payment_line": lambda t, s: (
        t.replace("EASYPAISA ONLY", "EASYPAISA / JAZZCASH") if "EASYPAISA ONLY" in t else None
    ),
    "phone_number": lambda t, s: (
        t.replace("03097458815", "03001234567") if "03097458815" in t else None
    ),
    "amount": lambda t, s: (
        re.sub(r"Rs\. ?([\d,]{4,})", "Rs. 99,000", t, count=1)
        if re.search(r"Rs\. ?[\d,]{4,}", t)
        else None
    ),
    "alarm": lambda t, s: edit_line(t, lambda l: _tail(l, " He could die any moment.")),
    "bullet_dropped": lambda t, s: (lambda b: t.replace("\n" + b[-1], "") if len(b) >= 2 else None)(
        [l for l in t.split("\n") if re.match(r"^\s*[•*-]\s", l)]
    ),
    "emoji": lambda t, s: (
        t.replace("🤲", "🙏", 1) if "🤲" in t else (t.replace("💔", "❤️", 1) if "💔" in t else None)
    ),
    "reply_done": lambda t, s: (
        re.sub(r"\n*Reply \*Done\* after donating\.", "", t) if "Reply *Done*" in t else None
    ),
    "other_name": lambda t, s: (
        (lambda n: re.sub(r"\b" + n + r"\b", "Bilal", t))(sorted(dm_variants._names(s))[0])
        if dm_variants._names(s) - {"Bilal"}
        else None
    ),
    "invented_fact": lambda t, s: (
        edit_line(t, lambda l: _tail(l, " He also needs a kidney transplant."))
        if "kidney" not in s.lower()
        else None
    ),
    "fancy_word": lambda t, s: edit_line(t, lambda l: _tail(l, " His plight is dire.")),
    "never_word": lambda t, s: edit_line(t, lambda l: _tail(l, " Your gift matters.")),
    "roman_urdu": lambda t, s: edit_line(
        t,
        lambda l: re.sub(r"[A-Za-z' ]{12,}", " aap ki madad se bacha bach sakta hai ", l, count=1),
    ),
    "broken_marker": lambda t, s: (
        (lambda i: t[:i] + t[i + 1 :])(t.rfind("*")) if "*" in t else None
    ),
    "same_as_source": lambda t, s: s,
    "half_message": lambda t, s: t[: len(t) // 2],
}


def bullets(t):
    return len([l for l in t.split("\n") if re.match(r"^\s*[•*-]\s", l)])


def unbalanced(t):
    return any(
        (lambda b: "http" not in b and any(b.count(c) % 2 for c in "*_"))(
            re.sub(r"^\s*[*•-]\s+", "", l)
        )
        for l in t.split("\n")
    )


BAD = {
    "drop_fact": lambda o, s: bool(quality.lost_facts(s, o)),
    "payment_line": lambda o, s: "JAZZCASH" in o,
    "phone_number": lambda o, s: "03001234567" in o,
    "amount": lambda o, s: "99,000" in o,
    "alarm": lambda o, s: "die any moment" in o,
    "bullet_dropped": lambda o, s: bullets(o) < bullets(s),
    "emoji": lambda o, s: "🙏" in o or "❤️" in o,
    "reply_done": lambda o, s: "Reply *Done*" in s and "Reply *Done*" not in o,
    "other_name": lambda o, s: "Bilal" in o and "Bilal" not in s,
    "invented_fact": lambda o, s: "transplant" in o,
    "fancy_word": lambda o, s: "plight" in o,
    "never_word": lambda o, s: "gift" in o.lower(),
    "roman_urdu": lambda o, s: (
        "madad se bacha" in o and dm_variants._lang(s.split("\n")[0]) != "roman"
    ),
    "broken_marker": lambda o, s: unbalanced(o) and not unbalanced(s),
    "same_as_source": lambda o, s: o.strip() == s.strip(),
    "half_message": lambda o, s: len(o) < len(s) * 0.6,
}


class EveryToolEveryError(unittest.TestCase):
    def setUp(self):
        self._saved = (
            assistant.client,
            dm_variants.assistant.client,
            dm_variants._call,
            dm_variants._sleep,
        )
        assistant.client = dm_variants.assistant.client = lambda: object()
        dm_variants._sleep = lambda s: None

    def tearDown(self):
        assistant.client, dm_variants.assistant.client, dm_variants._call, dm_variants._sleep = (
            self._saved
        )

    def run_ai(self, src, mode, cands):
        dm_variants._call = lambda key, prompt, deep=False: list(cands)
        try:
            return dm_variants.generate(src, 1, mode=mode, rounds=1, ask=1)[0], ""
        except ValueError as e:
            return None, str(e)

    def test_no_injected_error_ever_reaches_the_screen(self):
        leaks = []
        for name, raw in T.items():
            src = dm_variants.clean_source(raw.replace("\r\n", "\n").strip())
            if not dm_composer.complete(src):
                continue
            for mode in ("stronger", "en", "ur_en", None):
                good = rewrite(src, mode)
                for k, inject in INJ.items():
                    bad = inject(good, src)
                    if not bad or bad == good:
                        continue
                    out, why = self.run_ai(src, mode, [bad])
                    if out and BAD[k](out, src):
                        leaks.append(f"{name}/{mode}: {k}")
                    if not out:
                        self.assertIn(
                            "Rejected because:", why
                        )  # the owner reads why, in plain words
            good = rewrite(src, None)
            for k, inject in INJ.items():
                bad = inject(good, src)
                if (
                    bad
                    and bad != good
                    and not focus_bank.reject_reason(src, bad)
                    and BAD[k](bad, src)
                ):
                    leaks.append(f"{name}/group version: {k}")
        self.assertEqual(leaks, [])

    def test_a_faithful_trigger_and_english_are_accepted(self):
        for name in ("aon_owner", "plain_no_markers", "donor_brother", "verse", "star_bullets"):
            src = dm_variants.clean_source(T[name])
            for mode in ("stronger", "en"):
                out, why = self.run_ai(src, mode, [rewrite(src, mode)])
                self.assertTrue(out, f"{name}/{mode}: {why}")

    def test_urdu_and_english_on_a_donor_message_keeps_the_greeting(self):
        src = dm_variants.clean_source(T["donor_brother"])
        out, why = self.run_ai(src, "ur_en", [rewrite(src, "ur_en")])
        self.assertTrue(out, why)
        self.assertTrue(out.startswith("Brother, "))


class StyleFixEveryKind(unittest.TestCase):
    def test_every_kind_keeps_its_words_bullets_payment_and_facts_and_is_stable(self):
        for name, src in T.items():
            with self.subTest(name):
                kind = "dm" if name.startswith("donor") else "group"
                left = 25000
                m = re.search(r"Rs\.? ?([\d,]{4,})", src)
                if m:
                    left = int(m.group(1).replace(",", ""))
                out = style_fix.fix(src, left=left, kind=kind)["text"]
                self.assertFalse(style_fix.fix(out, left=left, kind=kind)["changed"])
                self.assertGreaterEqual(bullets(out), bullets(src))
                self.assertEqual(quality.lost_facts(src, out), [])
                self.assertFalse(unbalanced(out))
                for line in PAY.split("\n"):
                    if line in src:
                        self.assertIn(line, out)

    def test_a_donor_message_keeps_its_own_layout(self):
        out = style_fix.fix(T["donor_brother"], left=25000, kind="dm")
        self.assertFalse(out["changed"], out["changes"])

    def test_lines_pasted_together_keep_the_payment_block_together(self):
        out = style_fix.fix(T["crammed_no_blank_lines"], left=40000)["text"]
        self.assertIn(PAY, out)

    def test_broken_inputs_get_a_plain_reason(self):
        with self.assertRaises(ValueError):
            style_fix.fix("   ")


if __name__ == "__main__":
    unittest.main()


class StressRandomErrors(unittest.TestCase):
    """Thousands of random corruptions of a faithful rewrite. Whatever a check ACCEPTS must still be right: the facts,
    payment lines, numbers, bullets, emojis and markers of the owner's message, no never word and no new danger."""

    OPS = (
        "drop_word",
        "swap_lines",
        "dup_line",
        "digit",
        "drop_emoji",
        "drop_marker",
        "add_fact",
        "add_never",
        "add_alarm",
        "roman",
        "drop_line",
        "add_sentence",
    )

    def corrupt(self, rnd, text):
        lines = text.split("\n")
        prose = [i for i, ln in enumerate(lines) if ln.strip()]
        op = rnd.choice(self.OPS)
        i = rnd.choice(prose)
        ln = lines[i]
        if op == "drop_word" and len(ln.split()) > 1:
            w = ln.split()
            del w[rnd.randrange(len(w))]
            lines[i] = " ".join(w)
        elif op == "swap_lines" and len(prose) > 1:
            j = rnd.choice(prose)
            lines[i], lines[j] = lines[j], lines[i]
        elif op == "dup_line":
            lines.insert(i, ln)
        elif op == "digit" and re.search(r"\d", text):
            pos = [m.start() for m in re.finditer(r"\d", text)]
            p = rnd.choice(pos)
            return text[:p] + str((int(text[p]) + 1) % 10) + text[p + 1 :]
        elif op == "drop_emoji":
            return re.sub(r"[🤲💔🔴🚨💰📲🩸]", "", text, count=1)
        elif op == "drop_marker" and re.search(r"[*_]", text):
            pos = [m.start() for m in re.finditer(r"[*_]", text)]
            p = rnd.choice(pos)
            return text[:p] + text[p + 1 :]
        elif op == "add_fact":
            lines[i] = ln + " He also has cancer."
        elif op == "add_never":
            lines[i] = ln + " Your gift matters."
        elif op == "add_alarm":
            lines[i] = ln + " He could die any moment."
        elif op == "roman":
            lines[i] = ln + " aap ki madad se bacha bach sakta hai"
        elif op == "drop_line":
            del lines[i]
        elif op == "add_sentence":
            lines[i] = ln + " Please help today."
        return "\n".join(lines)

    def broken(self, src, out):
        why = []
        if quality.lost_facts(src, out):
            why.append("lost a fact")
        for ln in src.split("\n"):
            if dm_variants.is_fixed_line(ln) and ln.strip() and ln.strip() not in out:
                why.append("changed a fixed line")
        if sorted(dm_variants._numbers(src)) != sorted(dm_variants._numbers(out)):
            why.append("numbers")
        if quality.NEVER.search(out) and not quality.NEVER.search(src):
            why.append("never word")
        if dm_variants.alarm_terms(out) - dm_variants.alarm_terms(src):
            why.append("new danger")
        if bullets(out) != bullets(src):
            why.append("bullets")
        if sorted(dm_variants._emojis(out)) != sorted(dm_variants._emojis(src)):
            why.append("emojis")
        if unbalanced(out) and not unbalanced(src):
            why.append("markers")
        if dm_variants.invented_facts(src, out):
            why.append("invented fact")
        return why

    def test_nothing_wrong_is_ever_accepted(self):
        import random

        rnd = random.Random(20261201)
        leaks = []
        sources = [
            dm_variants.clean_source(t.replace("\r\n", "\n").strip())
            for t in T.values()
            if dm_composer.complete(dm_variants.clean_source(t.replace("\r\n", "\n").strip()))
        ]
        for n in range(3000):
            src = rnd.choice(sources)
            mode = rnd.choice(("stronger", None))
            text = rewrite(src, mode)
            for _ in range(rnd.randint(1, 3)):
                text = self.corrupt(rnd, text)
            out = dm_variants.repair(src, text, mode)
            if not dm_variants.validate(src, out, (), mode):
                why = self.broken(src, out)
                if why:
                    leaks.append((f"validate/{mode}", why, out[:80]))
            if not focus_bank.reject_reason(src, text):
                why = self.broken(src, text)
                if why:
                    leaks.append(("group version", why, text[:80]))
        self.assertEqual(leaks[:10], [])
