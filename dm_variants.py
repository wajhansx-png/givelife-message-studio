"""Generate reworded versions of an owner-supplied WhatsApp DM.

The static canonical templates cover the built-in Yousuf DM. This module is
the general path: the owner pastes any complete message, the model rewrites
only the wording, and deterministic checks reject any version that changes the
line structure, emojis, bold/italic markers, numbers or payment details.
"""

import time
import difflib, json, re

import assistant
import dm_composer, draft_workflow, quality

VERSION = "dm-variants-2026-11-02-deep-rewrite"

# Meaning and formatting matter more than matching a character count.
# Allow sentence-level rewrites while keeping each message reasonably compact.
LENGTH_TOLERANCE = 0.28

SYSTEM = """You are the strongest direct-response fundraising copywriter in the world, writing
WhatsApp appeals for GiveLife Foundation. Your versions make a reader stop scrolling, feel the
need in their chest, and send money within a minute. You get that power from the TRUE facts in
the owner's message and from human psychology, never from invented facts.
Return only the JSON array the user asks for. Never add commentary, markdown fences, headings
or a delivery claim. English lines use very easy, punchy English; Urdu lines use simple,
moving Urdu in Urdu script. Rewrite the ENTIRE message, not just one hook.
Never invent medical details, deadlines, outcomes, names, numbers or promises."""


def clean_source(source):
    """Strip a leading/trailing owner instruction from a pasted message."""
    text = str(source or "").replace("\r\n", "\n").strip()
    lines = text.split("\n")
    instruction = re.compile(
        r"(?i)\b(?:generate|make|create|write|rewrite|give|show|prepare|produce)\b"
        r".{0,120}\b(?:versions?|variants?|wordings?|rewrites?)\b"
    )
    while lines and instruction.search(lines[0]) and len(lines[0]) < 300:
        lines.pop(0)
    while lines and instruction.search(lines[-1]) and len(lines[-1]) < 300:
        lines.pop()
    return "\n".join(lines).strip()


def length_range(source):
    n = len(str(source or "").strip())
    return int(n * (1 - LENGTH_TOLERANCE)), int(n * (1 + LENGTH_TOLERANCE)) + 1


def _shape(text):
    """The exact line/blank-line/emoji/marker skeleton of a message."""
    lines = str(text or "").replace("\r\n", "\n").strip("\n").split("\n")
    out = []
    for line in lines:
        if not line.strip():
            out.append(None)
            continue
        lead = re.match(r"^[^\w\s]*", line).group(0)
        out.append((lead, re.findall(r"[*_]+", line), re.findall(r"\{\w+\}", line)))
    return out


def _numbers(text):
    values = [v.replace(",", "") for v in re.findall(r"\d[\d,]*", str(text or ""))]
    return [v if v.isascii() else "".join(str(int(d)) for d in v) for v in values]


def _emojis(text):
    return re.findall(r"[\U0001F000-\U0001FAFF\u2600-\u27BF]", str(text or ""))


def _editable_lines(text):
    # Exclude the lines the app copies word for word (payment/contact, Quran verse and its reference)
    # from variation scoring: they can never change, so they must not make a real rewrite look too similar.
    return [
        line.strip()
        for line in str(text).split("\n")
        if line.strip()
        and not re.search(r"(?i)easypaisa|jazzcash|wajdan khan|reply \*done\*|03097458815", line)
        and not is_fixed_line(line)
    ]


def _similarity(a, b):
    def normalized(text):
        # Urdu (Arabic-script) words count too, so an Urdu hook is judged like an English one.
        return " ".join(
            re.findall(r"[a-z]+|[\u0600-\u06FF]+", "\n".join(_editable_lines(text)).lower())
        )

    return difflib.SequenceMatcher(None, normalized(a), normalized(b), autojunk=False).ratio()


def _meaningful_changes(source, candidate):
    a = _editable_lines(source)
    b = _editable_lines(candidate)
    if len(a) != len(b):
        return 0
    return sum(
        difflib.SequenceMatcher(None, x.lower(), y.lower(), autojunk=False).ratio() < 0.83
        for x, y in zip(a, b)
    )


_URDU = re.compile(r"[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]")
_LATIN = re.compile(r"[A-Za-z]")


# Roman Urdu words that are not normal English words. Two or more in one line (and at least
# a quarter of its words) mean the line is Roman Urdu, even though it uses English letters.
_ROMAN = frozenset(
    """hai hain ka ki ke ko se ne nahi nahin nai aur yeh ye woh wo mein kar karo karna karein
    karen kare dein den diya diye hua hui huay gaya gayi gaye aaj abhi agar sirf log logon baqi
    raqam qarz wapas walidain waldain chahiye chahye taake takay jaise jaisay tarah paani pani aag
    sakti sakta sakte bhi kya hum aap unka uska unki uski unke uske liye apne apni apna bacha
    bachay bachy madad paise paisay paisy farmaya rasool dafan kafan tadfeen gunahon gunah bujha
    deta dete ab tak hoga hogi kyun kyunke lekin magar phir jab tab wala wali walay""".split()
)


def _lang(line):
    u, l = len(_URDU.findall(line)), len(_LATIN.findall(line))
    if u > l:
        return "urdu"
    if not l:
        return ""
    words = re.findall(r"[a-z]+", line.lower())
    hits = sum(w in _ROMAN for w in words)
    return "roman" if hits >= 2 and hits * 4 >= len(words) else "english"


_GREETING = re.compile(r"(?i)^\W*(?:brother|sister|dear|assalam|\{name\})\b")


def hook_line(text):
    """Index of the hook: the first line with words, after a donor greeting line (Brother, please read ...)."""
    idx = [i for i, ln in enumerate(str(text or "").split("\n")) if ln.strip()]
    if not idx:
        return None
    lines = str(text).split("\n")
    if _GREETING.match(lines[idx[0]]) and len(idx) > 1:
        return idx[1]
    return idx[0]


def language_changed(source, text):
    """True when a version changes language: English must stay English (not Urdu script and
    not Roman Urdu), and Urdu or Roman Urdu lines must keep their language."""
    a, b = source.split("\n"), text.split("\n")
    la, lb = [_lang(x) for x in a], [_lang(y) for y in b]
    if "english" in la and not {"urdu", "roman"} & set(la) and {"urdu", "roman"} & set(lb):
        return True
    return len(a) == len(b) and any(x and y and x != y for x, y in zip(la, lb))


_SCRIPTURE = re.compile(r"ارشاد|فرمان|سور[ةۃہ]|حدیث|آیت|قرآن")
# the lines the app copies word for word: payment, the signature and the Reply Done line (repair puts them back)
_PAYMENT = re.compile(
    r"(?i)easypaisa|jazzcash|account|03097458815|wajdan|givelife foundation|reply\s*\*?done\b"
)


def is_fixed_line(line):
    """A line the app copies word for word and never lets the AI touch: a payment line, a Quran
    verse or hadith, its reference, or a quoted line written in Urdu script."""
    s = str(line or "").strip()
    if not s:
        return False
    if _PAYMENT.search(s):
        return True
    if _lang(s) != "urdu":
        return False
    first = s.lstrip("*_ ")[:1]
    return bool(_SCRIPTURE.search(s)) or (bool(first) and first in '"“«')


def repair(source, text, mode=None):
    """Put back what the app is responsible for keeping, so one slip does not waste a whole version.
    When the line count matches, every fixed line (see is_fixed_line) and every line whose language
    flipped is replaced by the source's own line. The caller still runs every safety check after this,
    so a version that is not different enough, or has any other problem, is rejected as before."""
    a = str(source or "").replace("\r\n", "\n").strip().split("\n")
    b = str(text or "").replace("\r\n", "\n").strip().split("\n")
    if len(a) != len(b):
        return text
    out = []
    for x, y in zip(a, b):
        flipped = mode not in ("en", "ur_en") and _lang(x) and _lang(y) and _lang(x) != _lang(y)
        out.append(x if x.strip() and (is_fixed_line(x) or flipped) else y)
    return "\n".join(out)


def validate(source, text, existing=(), mode=None):
    """Return an error string, or '' when the version is safe to save."""
    if not isinstance(text, str):
        return "not text"
    text = text.replace("\r\n", "\n").strip()
    source = str(source or "").replace("\r\n", "\n").strip()
    if len(text) < 180:
        return "too short"
    if len(text) > 10000:
        return "too long"
    if text == source:
        return "same as the source"
    if mode == "en":
        if any(
            _lang(y) in ("urdu", "roman") and not is_fixed_line(x)
            for x, y in zip(source.split("\n"), text.split("\n"))
        ):
            return "a line is still in Urdu; write every line in easy English (only a verse stays as written)"
    elif mode == "ur_en":
        # the hook is in Urdu; a donor message's greeting (Brother, ...) before it stays as written
        at = hook_line(text)
        lines = text.split("\n")
        if at is None or _lang(lines[at]) != "urdu":
            return "the first line must be in Urdu (Urdu script)"
        src_lines = source.split("\n")
        for i, y in enumerate(lines):
            x = src_lines[i] if i < len(src_lines) else ""
            if i != at and _lang(y) == "roman" and _lang(x) != "roman" and not is_fixed_line(x):
                return (
                    "a line is in Roman Urdu; after the Urdu first line every line is easy English"
                )
    elif language_changed(source, text):
        return "language changed; keep English lines English and Urdu lines Urdu"
    low, high = length_range(source)
    if not low <= len(text) <= high:
        return (
            f"length {len(text)} is outside {low}-{high} characters (the source has {len(source)})"
        )
    if text in existing:
        return "duplicate wording"
    if _shape(text) != _shape(source):
        return "line breaks, placeholders or WhatsApp formatting changed"
    if any(_emojis(a) != _emojis(b) for a, b in zip(source.splitlines(), text.splitlines())):
        return "an emoji changed or moved"
    source_lines = source.split("\n")
    text_lines = text.split("\n")
    for source_line, text_line in zip(source_lines, text_lines):
        if _numbers(source_line) != _numbers(text_line):
            return "a number, amount or phone number changed or moved to another line"
        if "Rs." in source_line and "Rs." not in text_line:
            return "the currency formatting changed"
    first_source = next((line for line in source_lines if line.strip()), "")
    first_text = next((line for line in text_lines if line.strip()), "")
    if first_source.startswith("Brother,") and not first_text.startswith("Brother,"):
        return "the greeting punctuation changed"
    for token in (
        "03097458815",
        "EASYPAISA ONLY",
        "Wajdan Khan",
        "Reply *Done* after donating.",
    ):
        if token in source and token not in text:
            return "payment details or the reply instruction changed"
    fixed_lines = [
        line.strip()
        for line in source.split("\n")
        if re.search(
            r"(?i)(?:Easypaisa|JazzCash|Wajdan Khan|03097458815|Reply \*Done\*|GiveLife Foundation)",
            line,
        )
    ]
    if any(line not in text for line in fixed_lines):
        return "payment details or the reply instruction changed"
    if any(
        is_fixed_line(line) and line.strip() and line.strip() not in text
        for line in source.split("\n")
    ):
        return "a Quran verse, its reference or another fixed line changed; copy it word for word"
    rule = quality.hard_reason(
        source, text
    )  # never "gift" / "begging", no banned phrase the owner did not write
    if rule:
        return rule
    hard = quality.fancy_words(source, text)
    if hard:
        return "hard words (" + ", ".join(hard) + "); use easy everyday English"
    scary = alarm_terms(text) - alarm_terms(source)
    if scary:
        return (
            "invented danger or urgency ("
            + ", ".join(sorted(scary))
            + "); keep the owner's own urgency"
        )
    if other_person(source, text):
        return "another person's name instead of the one in the owner's message"
    made_up = invented_facts(source, text)
    if made_up:
        return "a case fact that is not in the owner's message (" + ", ".join(sorted(made_up)) + ")"
    lost = quality.lost_facts(
        source, text, skip_line=hook_line(source) if mode == "ur_en" else None
    )
    if lost:
        return (
            "it dropped a case fact (" + ", ".join(lost) + "); keep these words exactly as written"
        )
    bad = arithmetic_problem(text)
    if bad and not arithmetic_problem(source):
        return bad
    if not dm_composer.complete(text):
        return "the message is not complete"
    lost = strong_words(source) - strong_words(text)
    if lost and not mode:
        return "keep the owner's strong words: " + ", ".join(sorted(lost))
    # Reject superficial variations that merely swap the first sentence.
    # Requiring at least two rewritten editable lines makes the whole appeal change.
    editable = len(_editable_lines(source))
    minimum_lines = 1 if mode else 2 if editable >= 3 else 1
    # a button on the message on screen (English / Urdu + English / Trigger) keeps the same message, so it may
    # stay close to it; only a near copy is refused. Versions must differ deeply.
    if _meaningful_changes(source, text) < minimum_lines or _similarity(source, text) > (
        0.95 if mode else 0.85
    ):
        return "not deeply rewritten; change the opening AND the body wording"
    if any(_similarity(text, other) > 0.87 for other in existing if isinstance(other, str)):
        return "too similar to an existing version; rewrite the story differently"
    return ""


# Words the owner's appeals always capitalise mid-sentence; they say nothing about WHO the appeal is for.
_COMMON_CAPS = frozenset(
    """brother sister bhai rs easypaisa jazzcash only wajdan khan givelife foundation reply done assalam alaikum
    allah insha inshaallah jazakallah ameen quran ramadan eid friday jummah pakistan pakistani lahore karachi
    islamabad rawalpindi peshawar quetta""".split()
)


_START_WORDS = frozenset(
    """the this that these those they them their there then than please kindly may might only just even any every many
    one all some if when while with without our your his her we he she it its in at on for as and but or so let help give
    support today now here also still not no yes dear who what why how can could would should will every each both
    another each other nobody everyone someone anyone allah""".split()
)


def _names(text):
    """Capitalised words that are not the first word of a sentence: the patient's and family's names. A word that is
    also written in lower case somewhere in the same text, or that is a common sentence opener, is not a name."""
    text = str(text or "").replace("\r\n", "\n")
    lower = set(re.findall(r"\b[a-z][a-z']+\b", text))
    out = set()
    for line in text.split("\n"):
        for sentence in re.split(r"(?<=[.!?])[\s_*]+", line):
            words = re.findall(r"[A-Za-z']+", sentence)
            greeting = bool(words) and words[0].lower() in (
                "brother",
                "sister",
                "bhai",
                "dear",
                "assalam",
                "salam",
            )
            for word in words[2 if greeting else 1 :]:
                word = re.sub(r"'s$", "", word)  # "Yousuf's" is Yousuf
                low = word.lower()
                if (
                    len(word) > 2
                    and word[0].isupper()
                    and not word.isupper()
                    and low not in _COMMON_CAPS
                    and low not in _START_WORDS
                    and low not in lower
                ):
                    out.add(low)
    return out


def other_person(source, text):
    """True when `text` is about someone else: it names people the source does not AND keeps none of the source's names.
    (A rewrite that keeps the patient's name and adds one more capitalised word is still the same appeal.)"""
    mine, theirs = _names(source), _names(text)
    return bool(theirs - mine) and not (mine & theirs)


# A diagnosis, a death, an accident or a deadline: facts the owner never gave must not appear in a rewrite.
_CASE_FACTS = re.compile(
    r"(?i)\b(cancer|tumou?rs?|kidneys?|liver|brain|surger(?:y|ies)|operation|icu|ventilator|dialysis|transplant|"
    r"chemo\w*|fractur\w*|paraly[sz]\w*|stroke|infection|fever|diabet\w*|disease|accident|died|dead|death|"
    r"passed away|janaz[ae]h|burial|tonight|tomorrow|deadline)\b"
)


# words that say the same fact (owner's Janazah = a version's burial / passed away): one fact, not a new one
_SAME_FACT = {
    "died": "death",
    "dead": "death",
    "death": "death",
    "passed away": "death",
    "janazah": "death",
    "janazeh": "death",
    "burial": "death",
    "operation": "surgery",
    "surgery": "surgery",
    "surgeries": "surgery",
}


def _case_facts(text):
    # The built-in appeal uses "not by accident" to mean "not by chance".
    text = re.sub(r"(?i)\bnot by accident\b", "", str(text or ""))
    out = set()
    for m in _CASE_FACTS.finditer(text):
        word = m.group().lower().replace("paralyse", "paralyze")
        out.add(_SAME_FACT.get(word, word))
    return out


def invented_facts(source, text):
    """Only the source appeal supplies medical facts and deadlines for a rewrite."""
    return _case_facts(text) - _case_facts(source)


def arithmetic_problem(text):
    """'' when the "N people giving Rs. 2,000 / Rs. 1,000" lines add up to the message's own remaining balance."""
    left = draft_workflow.remaining_amount(text)
    if left is None:
        return ""
    if _numbers(draft_workflow.update_amount(text, left, left)) != _numbers(text):
        return "the people-and-amount lines do not add up to the remaining balance"
    return ""


def fact_problem(master, text):
    """'' when `text` still carries the master's verified facts, else the plain reason. Judged on facts only (not on how
    different the wording is), so it can be run again at send time: a version that was damaged after saving, or that
    belongs to another appeal, is never sent."""
    if not isinstance(text, str) or not isinstance(master, str):
        return "not text"
    master = master.replace("\r\n", "\n").strip()
    text = text.replace("\r\n", "\n").strip()
    if text == master:
        return ""

    def numbered_lines(value):
        lines = (line for line in value.splitlines() if line.strip())
        return [(i, numbers) for i, line in enumerate(lines) if (numbers := _numbers(line))]

    if numbered_lines(master) != numbered_lines(text):
        return "a number, amount or phone number differs from the master"
    for line in master.split("\n"):
        if (
            re.search(
                r"(?i)(?:Easypaisa|JazzCash|Wajdan Khan|03097458815|Reply \*Done\*|GiveLife Foundation)",
                line,
            )
            and line.strip() not in text
        ):
            return "payment details or the reply instruction differ from the master"
    scary = alarm_terms(text) - alarm_terms(master)
    if scary:
        return "invented danger or urgency (" + ", ".join(sorted(scary)) + ")"
    if language_changed(master, text):
        return "language differs from the master"
    if other_person(master, text):
        return "another person's name instead of the master's"
    made_up = invented_facts(master, text)
    if made_up:
        return "a case fact that is not in the master (" + ", ".join(sorted(made_up)) + ")"
    lost = quality.lost_facts(master, text)
    if lost:
        return "a case fact of the master is missing (" + ", ".join(lost) + ")"
    return ""


def _json_list(raw):
    raw = str(raw or "").strip()
    raw = re.sub(r"^```(?:json)?\s*", "", raw, flags=re.I)
    raw = re.sub(r"\s*```$", "", raw)
    try:
        data = json.loads(raw, strict=False)
    except (ValueError, TypeError):
        match = re.search(r"\[[\s\S]*\]", raw)
        if not match:
            raise ValueError("The model did not return a JSON list of messages.")
        data = json.loads(match.group(0), strict=False)
    if isinstance(data, dict):
        data = data.get("versions") or data.get("messages") or data.get("items")
    if isinstance(data, str):
        data = [data]
    if not isinstance(data, list):
        raise ValueError("The model did not return a JSON list of messages.")
    out = []
    for item in data:
        if isinstance(item, str):
            out.append(item)
        elif isinstance(item, dict) and isinstance(item.get("text"), str):
            out.append(item["text"])
    return out


# Set by the server: real past wordings that brought donations (learning.proven_texts).
PROVEN = lambda: []
# Set by the server: the owner's own recent saved messages (FocusBank.owner_style).
OWNER_STYLE = lambda: []
CORRECTIONS = lambda: []  # the owner's saved wording corrections; set by the server
# The owner's taste check, set by the server: one batched AI review (sounds like the owner's examples, follows
# every correction, adds no fact). One reason per version, '' = keep. The default keeps everything.
REVIEW = lambda source, versions: [""] * len(versions)
NEW_FACT = (
    "review: new fact"  # a review reason that is never accepted, not even to make up the count
)
RECORD = lambda text, quality, kind="message": (
    None
)  # archive candidates separately from accepted text


def _prompt(source, count, avoid, stronger=False, mode=None):
    mode = mode or ("stronger" if stronger else None)
    lines = source.split("\n")
    blank = sum(1 for line in lines if not line.strip())
    avoid_text = ""
    if avoid:
        openings = []
        for item in avoid:
            first = next((line.strip() for line in item.split("\n") if line.strip()), "")
            if first and first not in openings:
                openings.append(first[:180])
        if openings:
            avoid_text = (
                "\nThese versions already exist. Do not reuse their openings or wording:\n"
                + "\n".join("- " + opening for opening in openings)
            )
    try:
        proven = [str(t) for t in (PROVEN() or [])][:2]
    except Exception:
        proven = []
    if proven:
        avoid_text += (
            "\n\nPROVEN STYLE (real past messages that were followed by donations). Learn their"
            " structure, opening style, urgency and tone only. Never copy their facts, names,"
            " amounts, times or deadlines; every fact must come from the SOURCE:\n"
            + "\n---\n".join(p[:900] for p in proven)
        )
    try:
        own = [str(t) for t in (OWNER_STYLE() or []) if str(t).strip() != source.strip()][:3]
    except Exception:
        own = []
    if own:
        avoid_text += (
            "\n\nOWNER'S OWN MESSAGES (written by the owner for earlier appeals). Learn their voice,"
            " intensity, hooks and rhythm only. Never copy their facts, names, amounts, times or"
            " deadlines; every fact must come from the SOURCE:\n"
            + "\n---\n".join(t[:900] for t in own)
        )
    import quality

    avoid_text += "\n\nOWNER RULE: " + quality.NEVER_RULE + "\n" + quality.EASY_RULE
    avoid_text += quality.keep_rule(source)
    try:
        avoid_text += quality.corrections_block(CORRECTIONS() or [])
    except Exception:
        pass
    low, high = length_range(source)
    size = len(source)
    return f"""Rewrite the source message below into exactly {count} DISTINCT, fully reworded versions.

The source has {len(lines)} lines and {blank} blank lines. Keep that exact line
structure. Keep every blank line in the same place.

NON-NEGOTIABLE:
- Length: target {low} to {high} characters (source {size}); natural length is
  more important than matching the original number of letters.
- Rewrite the entire message: change the opening AND at least two other meaningful
  prose lines. Do NOT only change two words, replace synonyms, or reorder a sentence.
- THE OWNER'S CONCEPT IS FIXED: first read the whole source and understand what each line says and
  how it says it. Every version is the SAME message said again in fresh words: the same hook idea, the
  same appeal, the same picture, the same strength. Change sentence shape and ordinary words; never
  change the idea. Returning the source unchanged is a failed answer. Only the Quran verse, its
  reference and the payment lines are copied exactly (the app restores them).
- THE OWNER'S STRONG WORDS STAY: a strong word the owner chose (for example deadly, killing, destroying,
  in your hands, about to lose his life) stays in its line, word for word. Never swap it for a softer one
  (deadly is never "dangerous", killing is never "hurting", serious danger is never "risk").
- Maintain the same core concept and verified urgency; use different clear, emotional
  approaches across versions. No invented time pressure, medical progression,
  consequences, deadlines, promises, or extra diagnoses.
- Rewrite each editable paragraph into genuinely different, very easy English, but keep the case's
  medical words, tests, months and money words exactly as written (e.g. hydrocephalus stays hydrocephalus).
- LANGUAGE: every version keeps the source's language line by line. An English line stays
  plain English: never Urdu script and never Roman Urdu (Urdu in English letters, like "Aaj hai
  qarz"). Never turn Urdu into English. Urdu only where the owner asked for it.
- URDU: a line written in Urdu stays in Urdu script and is reworded in simple, moving Urdu
  (never translated to English, never transliterated). A Quran verse, hadith or its
  reference, e.g. (سورة المائدہ: 2), is copied exactly, word for word.
  Retain the original paragraph order, blank lines, and WhatsApp formatting.
- Do not invent guilt, death threats, or unverified claims.
- Keep every emoji and every *, _ and *_ WhatsApp formatting marker in the same
  position. Do not flatten, add or remove formatting.
- Keep every number, amount, phone number, account name, payment method and the
  final reply instruction exactly as written in the source.
- Keep the same greeting form and any name placeholder exactly as written on its original line.
  Do not add a name or a new salutation.
- Do not invent symptoms, hospitals, dates, promises, donations or deadlines.
- Do not use long dashes.
- EVERY new version must differ substantively from the source and other versions
  in both the hook and body. Avoid repeating the same 5-8 word phrases.
- The exact payment/phone and account lines are immutable, copy them verbatim.
- VOICE: copy the owner's own voice from the source: same short punchy lines, same
  bold/italic rhythm, same direct "you" address, same simple words. Never sound formal.
- SAME PLACE, NEW WORDS: line N of every version says what line N of the source says.
  A fact in the first line (for example "22 hours until the Janazah") stays in the first
  line of every version, reworded. Keep each line within about 15% of its source line's
  length. Do not rearrange sections or move facts between lines.
- SAME CONCEPT, NEW WORDS: every line keeps the SAME idea, the SAME feeling and the SAME level of
  urgency as the same line of the source. Only the words and sentence shape change.
  * Hook (line 1): say the source's own hook idea in new words. Never a different hook idea, never
    a question unless the source asks one, never a new fact, never a scarier picture. If the hook
    speaks to the reader (for example "I know you won't ignore a child about to lose his life"),
    every version speaks to the reader the same way; never replace it with another appeal (for
    example "please do not scroll past him" or "you can help him").
  * Name the person the source names and keep their exact situation as written.
  * Keep the source's ask (the amount, how few people it takes) and its reward wording (sadqa, dua).
  * The reader's own part: gently that "you" can be the one who helps (no bystander "someone else
    will"), in the source's own tone.
- URGENCY STAYS THE OWNER'S: never raise it and never lower it. Do NOT add danger or alarm the source
  does not say: no "die", "death", "dying", "last breath", "too late", "any moment", "minutes left",
  "hours left", "fighting for her life", "could lose", "won't survive", no countdowns, no threats.
  Strong, never false: no invented guilt trips, diagnoses, deadlines or outcomes.
- LEARN FROM THE OWNER: the SOURCE and any OWNER'S OWN MESSAGES below are the owner's voice.
  Match their line rhythm, emoji energy and directness, at the same intensity the source has.
- Return ONLY a JSON array of {count} strings. No commentary, no markdown fences.
{MODE_RULES.get(mode, "")}
SOURCE:
<<<SOURCE
{source}
SOURCE>>>{avoid_text}
"""


STRONGER_RULES = """
TRIGGER MODE (this OVERRIDES every earlier line about keeping the same intensity or never raising urgency):
The owner pressed the Trigger button. Rewrite the SAME message so it hits much harder and feels more urgent,
dangerous and heart-breaking to the reader, so they act now.
- Keep EXACTLY the same concept, story, facts, line structure, line order, emojis, * and _ markers, numbers,
  amounts, verse and payment lines. Line N still says what line N of the source says.
- Make every prose line stronger: put the danger the source ALREADY states in the very first line, in plain,
  strong, simple words; short punchy sentences; make the reader picture the child and the family and feel they must
  act this minute. Use the source's own danger facts only, said with more force.
- Keep every medical word, test, month and money word exactly as written, and every fact the source says.
- Still never add a new fact, number, symptom, diagnosis, deadline or promise, and never use these words:
  die, dies, dying, death, dead, last breath, won't survive, minutes left, hours left, any moment, too late.
"""


LANG_RULES = """
SAME MESSAGE, {what} (this OVERRIDES every earlier line about keeping each line's language):
The owner pressed a button on THIS message. Do not write a different message: line N still says what line N of
the source says, with the same facts, numbers, emojis, * and _ markers, verse and payment lines.
{how}
Use easy everyday English (short sentences, common words), but every medical word, test, month and money word
stays exactly as written (hydrocephalus stays hydrocephalus). A Quran verse, hadith or its reference stays exactly
as written. Never add a new fact and never leave one out.
"""
MODE_RULES = {
    "stronger": STRONGER_RULES,
    "en": LANG_RULES.format(
        what="IN EASY ENGLISH",
        how="- Write EVERY line in easy English. A line in Urdu becomes easy English with the same meaning.",
    ),
    "ur_en": LANG_RULES.format(
        what="URDU + ENGLISH",
        how="- The FIRST line (the hook) is in simple, moving Urdu (Urdu script), saying the same hook idea. A greeting"
        " line before it (Brother, ...) stays exactly as written.\n"
        "- Every other line is in easy English (never Roman Urdu).",
    ),
}


ALARM = re.compile(
    r"\b(die|dies|dying|death|dead|last breath|too late|any moment|minutes? left|hours? left|"
    r"fighting for (?:her|his|their) life|could lose|won'?t survive|will not survive|before it'?s too late)\b",
    re.I,
)


STRONG = re.compile(
    r"\b(deadly|killing|kills|destroying|destroys|in your hands|about to lose (?:his|her|their) life)\b",
    re.I,
)


def strong_words(text):
    """The owner's strong words in a text (lower case). A version keeps every one its source uses."""
    return {m.group(0).lower() for m in STRONG.finditer(str(text or ""))}


def alarm_terms(text):
    """Danger / alarm words in a text (lower case). A version may only use the ones its source already uses."""
    return {m.group(0).lower() for m in ALARM.finditer(str(text or ""))}


def _call(key, prompt, deep=False):
    """One writing call. deep=True uses the reasoning model: slower, but it reads the message in depth."""
    message = assistant._chat_raw(
        key,
        SYSTEM,
        [],
        [{"role": "user", "content": prompt}],
        max_tokens=16000 if deep else 8192,
        thinking_mode=None if deep else False,
        timeout=180 if deep else 90,  # five full messages take longer than the default 45 s
        temperature=1.1,
        deep=deep,
    )
    content = message.get("content") if isinstance(message, dict) else ""
    texts = _json_list(content)
    for text in texts:
        RECORD(text, "candidate")
    return texts


AI_BACKOFF = (5, 15, 30)  # seconds to wait after a rate limit / server hiccup before retrying
_sleep = time.sleep


def ai_fatal(message):
    """A key or account problem: retrying cannot help."""
    return bool(
        re.search(
            r"(?i)\b(401|402|403)\b|not connected|api key|unauthori[sz]ed|insufficient",
            str(message),
        )
    )


def ai_transient(message):
    """Busy, rate limited, timed out or a server error: worth one more try after a short wait."""
    return bool(
        re.search(
            r"(?i)\b(429|500|502|503|504|529)\b|timed? ?out|timeout|temporar|overload|connection|reset|unavailable",
            str(message),
        )
    )


def top_reasons(tally, limit=3):
    top = sorted(tally.items(), key=lambda kv: -kv[1])[:limit]
    return "; ".join(f"{r} ({n}x)" if n > 1 else r for r, n in top)


def generate(
    source,
    count=10,
    avoid=None,
    *,
    progress=None,
    allow_partial=False,
    stronger=False,
    rounds=5,
    mode=None,
    ask=1,
):
    mode = mode or ("stronger" if stronger else None)
    """Validate every rewrite, report accepted batches, and optionally retain partial results."""
    source = clean_source(source)
    if not dm_composer.complete(source):
        raise ValueError(
            "Paste the complete message with its paragraphs, amount and payment details."
        )
    count = max(1, min(20, int(count)))
    existing = [
        str(item).strip() for item in (avoid or []) if isinstance(item, str) and item.strip()
    ]
    out = []
    key = assistant.client()
    if key is None:
        raise ValueError(
            "The AI is not connected, so I cannot reword a custom message. The built-in structured DM still works."
        )
    last_error = ""
    reasons = {}
    held = []  # (text, reason): kept every code rule but not the taste check
    waits = list(AI_BACKOFF)
    for attempt in range(5 + len(AI_BACKOFF)):
        if attempt - (len(AI_BACKOFF) - len(waits)) >= rounds:
            break  # extra rounds only make up for rate-limit waits
        need = count - len(out)
        if need <= 0:
            break
        try:
            # Smaller batches avoid model truncation and improve diversity.
            prompt = _prompt(source, min(max(need, ask), 5), existing + out, mode=mode)
            if last_error:
                prompt += (
                    "\nThe previous attempt was rejected because: "
                    + last_error[:240]
                    + ". Correct that while keeping the verified facts."
                )
            candidates = _call(key, prompt)
        except Exception as exc:
            last_error = str(exc)
            if ai_fatal(last_error):
                break
            if ai_transient(last_error) and waits:
                _sleep(waits.pop(0))  # busy or briefly down: wait, then try again
            continue
        before = len(out)
        tried = {}
        passed = []
        for candidate in candidates:
            if isinstance(candidate, str):
                candidate = repair(source, candidate.replace("\r\n", "\n").strip(), mode)
            reason = validate(
                source, candidate, existing + out + passed + [h for h, _ in held], mode
            )
            if reason:
                tried[reason] = tried.get(reason, 0) + 1
                reasons[reason] = reasons.get(reason, 0) + 1
                continue
            passed.append(candidate.strip())
        # The owner's taste, as for the Group versions. Its own failure never blocks a version.
        try:
            verdicts = list(REVIEW(source, passed) or []) if passed and not mode else []
        except Exception:
            verdicts = []
        for i, text in enumerate(passed):
            verdict = str(verdicts[i] or "") if i < len(verdicts) else ""
            if verdict:
                tried[verdict] = tried.get(verdict, 0) + 1
                reasons[verdict] = reasons.get(verdict, 0) + 1
                if not verdict.startswith(NEW_FACT):
                    held.append(
                        (text, verdict)
                    )  # only used if too few versions pass the taste check
                continue
            if len(out) < count:
                out.append(text)
                RECORD(text, "validated", "dm")
        if tried:
            last_error = top_reasons(tried)
        if progress is not None and len(out) > before:
            if progress(list(out)) is False:
                raise ValueError(
                    "Generation stopped because the source changed. Your newer edit is safe."
                )
    # Backup: too few passed the taste check, so fill up with versions that kept every fact and code rule
    # (never one with a new fact). The owner still gets the full count instead of an error.
    before = len(out)
    for text, _ in held:
        if len(out) >= count:
            break
        if not validate(source, text, existing + out, mode):
            out.append(text)
            RECORD(text, "validated", "dm")
    if progress is not None and len(out) > before and progress(list(out)) is False:
        raise ValueError("Generation stopped because the source changed. Your newer edit is safe.")
    if allow_partial and out:
        return out[:count]
    if len(out) < count:
        summary = top_reasons(reasons) or last_error
        detail = (" Rejected because: " + summary + ".") if summary else ""
        raise ValueError(
            f"The AI returned only {len(out)} sufficiently different versions that kept the facts and formatting.{detail} "
            "The saved DM and the message bank were not changed."
        )
    return out[:count]
