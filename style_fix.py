"""Style fix: the SAME words, laid out in the owner's message structure. No new version, no AI.

The owner's template (see message_styles.assemble and message_rules.problems):
  line 1   the hook            bold         *...*
  line 2   the story           italic       _..._
  verse / hadith               plain
  amount   🔴 Rs. N LEFT        plain
  help     • *_Just N people donating Rs. E can help ..._* 🤲   (bold + italic)
  payment  03097458815 / EASYPAISA ONLY ... / — GiveLife Foundation
A PDF-style message has the exact line 3 ("kind people ... Rs. 2,000 or M ... Rs. 1,000"), line 4 and the footer instead
of the amount / help lines; it is fixed the same way.

fix() changes only markers (stars, underscores), spacing between parts and bullets. It never rewrites a word.
What is MISSING is added from the code-built pieces: the live amount, the donor sum, the saved payment account and
the signature. Nothing is saved or sent here.
"""

import re

import message_rules as MR
import message_styles as MS
import team_rules as T

_MARKS = re.compile(r"[*_~`]")
_NUM = re.compile(r"\d[\d,]*")
_LEFT = re.compile(r"(?i)\bleft\b|باقی")
_BULLET = re.compile(r"^\s*(?:[•·\-–]|\*(?=\s))\s*")
_JUST = re.compile(r"(?i)\bjust\s+\d+\b.*\bdonat")
_VERSE = re.compile(r"(?i)allah says|the prophet|sahih|sunan|surah|سورۃ|سورة|صحیح|سنن|ارشاد")
_PAYMENT = re.compile(r"\b0?\d{10,12}\b|(?i:easy\s?paisa)")
_TAIL_EMOJI = re.compile(r"[\s\U0001F000-\U0001FAFF☀-➿️]+$")
_HOOK_END = tuple(T.HOOK_ENDINGS)


def _plain(text):
    """The words only: no stars or underscores, one space between words."""
    return re.sub(r"[ \t]+", " ", _MARKS.sub("", str(text))).strip()


def _words(text):
    """Letters and digits only, for checking that the words did not change."""
    return re.findall(r"[^\W_]+", _plain(text).casefold())


def _role(block):
    lines = [ln for ln in block.split("\n") if ln.strip()]
    first = lines[0] if lines else ""
    flat = _plain(block)
    if _PAYMENT.search(flat.replace(" ", "")) or _PAYMENT.search(flat):
        return "payment"
    if (
        "GiveLife" in flat and len(flat.split()) <= 6
    ):  # the signature line ("— GiveLife Foundation")
        return "payment"
    if _BULLET.match(first) or _JUST.search(flat):
        return "bullet"
    if _LEFT.search(flat) and _NUM.search(flat) and len(flat.split()) <= 10:
        return "amount"
    if _VERSE.search(flat) or (len(lines) >= 2 and re.search(r"[\"“«]", flat)):
        return "verse"
    if flat == T.LINE4:
        return "line4"
    return "text"


_LEAD_EMOJI = re.compile(r"^[\s\U0001F000-\U0001FAFF☀-➿️]+")


def _wrapped(line, mark):
    """True when the line is already wrapped in `mark` (* bold, _ italic), allowing an emoji before it (🚨 *...*)
    or after it (_..._ 💔) and other markers inside (_He has *hydrocephalus*._). Such a line is kept exactly."""
    s = _TAIL_EMOJI.sub("", _LEAD_EMOJI.sub("", str(line).strip()))
    return len(s) > 2 and s[0] == mark and s[-1] == mark and s[:2] != mark * 2


def _bold_hook(block):
    out = []
    for line in [ln for ln in block.split("\n") if ln.strip()]:
        if _wrapped(line, "*"):
            out.append(
                line.strip()
            )  # already bold: the owner's own layout (an emoji before it stays outside)
            continue
        core = _plain(line)
        end = next((e for e in _HOOK_END if core.endswith(e)), "")
        core = core[: -len(end)].rstrip() if end else core
        out.append(f"*{core}*" + (f" {end}" if end else ""))
    return "\n".join(out)


def _italic(block):
    """Each line in italics. A line already in italics is kept exactly; otherwise its words are wrapped and any bold
    word inside it (*hydrocephalus*) stays."""
    out = []
    for line in [ln for ln in block.split("\n") if ln.strip()]:
        s = line.strip()
        if _wrapped(s, "_"):
            out.append(s)
            continue
        # all in bold (the wrong marker): the stars go; a bold word inside the line (*hydrocephalus*) stays
        body = _plain(s) if _wrapped(s, "*") else s.replace("_", "").strip()
        out.append(f"_{body}_")
    return "\n".join(out)


def _amount(block):
    n = int(_NUM.search(_plain(block))[0].replace(",", "") or 0)
    if _plain(block) == f"🔴 Rs. {n:,} LEFT":
        return (
            block.strip()
        )  # already right: plain or bold (🔴 *Rs. 90,000 LEFT*) as the owner wrote it
    return f"🔴 Rs. {n:,} LEFT"


_HELP_OK = re.compile(r"^•\s\*_[^\n]+_\*(?:\s*[\U0001F000-\U0001FAFF☀-➿️]+)?$")


def _bullet_line(line, help_line):
    """One bullet line. The help line (Just N people donating ...) is • *_..._* with its emoji after; another bullet
    the owner wrote keeps its own bold / italic, and is made bold only when it has none (• *Every day counts.*)."""
    s = line.strip()
    if not help_line and not _BULLET.match(s):
        return s  # not a bullet: left as written
    if help_line:
        if _HELP_OK.match(s):
            return s
        flat = _plain(_BULLET.sub("", s, count=1))
        tail = _TAIL_EMOJI.search(flat)
        emoji = tail[0].strip() if tail else ""
        body = flat[: tail.start()].rstrip() if tail else flat
        return f"• *_{body}_*" + (f" {emoji}" if emoji else "")
    body = _BULLET.sub("", s, count=1).strip()
    if _MARKS.search(body):
        return "• " + body
    tail = _TAIL_EMOJI.search(body)
    core = body[: tail.start()].rstrip() if tail else body
    return f"• *{core}*" + (f" {tail[0].strip()}" if tail and tail[0].strip() else "")


def _bullet(block):
    """Every bullet line on its own line (two bullets are never joined into one)."""
    lines = [ln for ln in block.split("\n") if ln.strip()]
    help_at = next((i for i, ln in enumerate(lines) if _JUST.search(_plain(ln))), 0)
    return "\n".join(_bullet_line(ln, i == help_at) for i, ln in enumerate(lines))


def _verse(block):
    return "\n".join(_plain(line) for line in block.split("\n") if line.strip())


def _split(text):
    parts = MR.blocks(text)
    lines = [ln.strip() for ln in str(text).replace("\r\n", "\n").split("\n") if ln.strip()]
    if len(parts) < 3 and len(lines) >= 4:  # lines pasted without blank lines between them
        parts = lines
    return parts


def fix(text, left=None, saved=()):
    """Return {"text", "changed", "changes"}. `left` is the live amount still needed (None: add nothing that needs it);
    `saved` are the owner's saved messages, where the payment account and signature are copied from."""
    # spaces at the end of a line are not a change the owner can see
    original = "\n".join(
        ln.rstrip() for ln in str(text or "").replace("\r\n", "\n").split("\n")
    ).strip()
    if not original:
        raise ValueError("There is no message to fix. Write or open a message first.")
    blocks = _split(original)
    roles = [_role(b) for b in blocks]
    changes = []
    out = []
    for i, (block, role) in enumerate(zip(blocks, roles)):
        if i == 0 and role == "text":
            new, label = _bold_hook(block), "Line 1 is bold"
        elif i == 1 and role == "text":
            new, label = _italic(block), "Line 2 is italic"
        elif role == "amount":
            new, label = _amount(block), "The amount line is 🔴 Rs. … LEFT"
        elif role == "bullet":
            new, label = _bullet(block), "The help line is bold and italic"
        elif role == "verse":
            new, label = _verse(block), "The verse is plain"
        else:
            new, label = block.strip(), ""
        if label and new != block.strip():
            changes.append(label)
        out.append(new)
    kinds = [
        "hook" if r == "text" and i == 0 else "story" if r == "text" and i == 1 else r
        for i, r in enumerate(roles)
    ]

    pdf = "line4" in kinds or any(MR._LINE3.match(b.strip()) for b in out)
    live = isinstance(left, int) and not isinstance(left, bool) and left > 0

    def at(role_list):
        return next((i for i, k in enumerate(kinds) if k in role_list), len(out))

    def put(index, block, role, why):
        index = max(index, min(len(out), 2))
        out.insert(index, block)
        kinds.insert(index, role)
        changes.append(why)

    if live and not pdf and "amount" not in kinds:
        put(
            at(("bullet", "payment")),
            f"🔴 Rs. {left:,} LEFT",
            "amount",
            f"Added the amount line (Rs. {left:,} left)",
        )
    if live and "bullet" not in kinds:
        if pdf:
            counts = T.gift_counts(left, exact=False)
            if counts:
                put(
                    at(("line4", "payment")),
                    T.LINE3.format(n=counts[0], m=counts[1]),
                    "bullet",
                    "Added the help line",
                )
        else:
            people, each = MS.donor_math(left)
            who = "person" if people == 1 else "people"
            line = f"• *_Just {people} {who} donating Rs. {each:,} can help this family._* 🤲"
            put(
                at(("payment",)) if "amount" not in kinds else kinds.index("amount") + 1,
                line,
                "bullet",
                "Added the help line",
            )
    if pdf and "line4" not in kinds and "bullet" in kinds:
        put(kinds.index("bullet") + 1, T.LINE4, "line4", "Added the closing line")
    if "payment" not in kinds:
        block = "\n".join(T.FOOTER) if pdf else MS.payment_block(original, *saved)
        out.append(block)
        kinds.append("payment")
        changes.append("Added the payment account and signature")
    elif not any("GiveLife" in b for b in out):
        out.append("— GiveLife Foundation")
        kinds.append("payment")
        changes.append("Added the signature")

    result = "\n\n".join(out)
    return {"text": result, "changed": result != original, "changes": changes}
