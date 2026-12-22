"""Message quality: the owner's hard rules (code) and one batched AI review for natural wording.

Code rules always run first. The AI review only scores versions that already passed them, five per
call, and its answer must be valid JSON; an invalid or missing answer never blocks a version.
"""

import re

BANNED = re.compile(
    r"(?i)\bdanger\b|please send now|please help if you can|please help us if you can|"
    r"help if you can|kindly help if possible"
)


# Owner rules, always on, even when the source says it: a donation is never called a "gift" (gift, gifts, gifted,
# gifting), and a family is never "begging" (beg, begs, begged, begging, beggar). The new wording must say
# donation, giving, helping, an amount, or state the need plainly instead.
NEVER = re.compile(r"(?i)\b(?:gift(?:s|ed|ing)?|beg(?:s|ged|ging)?|beggars?)\b")
NEVER_RULE = (
    'Never use the word "gift" (or gifts or gifting). Say donation, giving, helping or the amount instead. '
    'Never use the word "begging" (or beg, begs, begged, beggar). Say what the family needs, '
    "or that they are asking for help, instead."
)

# The owner reads every message on a phone and so do the donors: plain words only.
EASY_RULE = (
    "EASY ENGLISH: write English the way you talk to a 10-year-old. Only common everyday words, short "
    "sentences (12 words or fewer), no idioms and no fancy or poetic phrases. Every word you change must be a "
    "short word a child knows (help, give, sick, money, now, today, please). Never use words like: plight, "
    "dire, endure, devastating, grave, unimaginable, harrowing, battling, shutting down, pulling toward, "
    'slipping away, teetering, relentless. Say it plainly, for example: "He is very sick. His family has no '
    'money for the medicine." The one exception: the medical words, tests, months and money words the owner '
    "wrote (for example hydrocephalus, scan, August, antibiotics, lakhs) stay exactly as written; never swap "
    "them for simpler words."
)

# The case's own fact words (owner, 2026-12-01: a rewrite turned "hydrocephalus" into "fluid in his head" and lost
# the scan months). Every rewrite of a message must keep each of these that the message uses, word for word.
# DISEASE = the name of what is wrong; DETAIL = tests, treatment, body parts, months and money words.
_SUFFIX = r"[a-z]{3,}(?:cephalus|itis|osis|aemia|emia|oma|pathy|plegia|trophy|ectomy|plasty)"
DISEASE = re.compile(
    r"(?i)\b(?:"
    + _SUFFIX
    + r"|cancer|tumou?rs?|hernias?|pneumonia|sepsis|tuberculosis|tb|epilepsy|seizures?|"
    r"diabetes|jaundice|typhoid|dengue|malaria|cholera|asthma|paralysis|stroke|fractures?|burns|cerebral palsy|"
    r"autism|thalassa?emia|leuka?emia|kidney failure|heart defect|hole in (?:the|his|her) heart)\b"
)
DETAIL = re.compile(
    r"(?i)\b(?:scans?|mri|ct scan|x-?rays?|ultrasound|biopsy|icu|nicu|ventilator|oxygen|dialysis|chemo\w*|"
    r"radiotherapy|transplant|surger(?:y|ies)|operations?|antibiotics?|injections?|infections?|blood|platelets|"
    r"kidneys?|liver|heart|brain|lungs?|spine|january|february|march|april|may|june|july|august|september|"
    r"october|november|december|lakhs?|crores?)\b"
)


def _fact_key(word):
    w = re.sub(r"\s+", " ", word.lower())
    if w.endswith("ies"):
        return w[:-3] + "y"
    if w.endswith("s") and not w.endswith(("ss", "is", "us")) and len(w) > 3:
        return w[:-1]
    return w


def fact_words(text, detail=True):
    """{key: word as written} of the case's fact words in `text` (see DISEASE / DETAIL). "May" counts only with a
    month only after in / since / from / of / on / by / till (not "may help", not "May Allah")."""
    out = {}
    text = re.sub(
        r"[*_~]", " ", str(text or "")
    )  # _...MRI scan_ : a WhatsApp marker never hides a word
    for rx in (DISEASE, DETAIL) if detail else (DISEASE,):
        for m in rx.finditer(text):
            word = m.group(0)
            if word.lower() == "may" and not re.search(
                r"(?i)\b(?:in|since|from|of|on|by|till|until) $",
                str(text)[max(0, m.start() - 7) : m.start()],
            ):
                continue  # "may help" or "May Allah": not the month
            out.setdefault(_fact_key(word), word)
    return out


def lost_facts(source, text, skip_first=False, detail=True, skip_line=None):
    """The fact words of `source` that `text` dropped, as the owner wrote them ([] = every one kept). skip_first /
    skip_line (an index into the source's lines): that line becomes Urdu (Urdu + English), so its words are not asked
    for."""
    all_lines = str(source or "").replace("\r\n", "\n").split("\n")
    if skip_first and skip_line is None:
        skip_line = next((i for i, ln in enumerate(all_lines) if ln.strip()), None)
    want = fact_words("\n".join(ln for i, ln in enumerate(all_lines) if i != skip_line), detail)
    have = fact_words(text, detail)
    return [w for k, w in want.items() if k not in have]


def keep_rule(source, detail=True):
    """The prompt line that names the fact words a rewrite must keep ('' when the message has none)."""
    words = list(fact_words(source, detail).values())
    if not words:
        return ""
    return (
        "\nKEEP THE CASE FACTS WORD FOR WORD: these words from the owner's message must appear in every version, "
        "spelled exactly the same (never a simpler word instead, never left out), each with the same fact around "
        "it: " + ", ".join(words) + "."
    )


_WORD = re.compile(r"[A-Za-z]+(?:['’][A-Za-z]+)*")
# Too common to capitalise everywhere on their own; they keep their capitals only beside the same neighbour.
_SMALL = frozenset(
    "a an the in is of to and or at on it we he she be am are if so for my his her as by up only".split()
)


def _tokens(line):
    """(match, stem as written, lower-case key) of each English word of one line."""
    for m in _WORD.finditer(line):
        stem = re.sub(r"['’][sS]$", "", m.group(0))
        yield m, stem, stem.lower()


def _capitals(word, form):
    """`word` with a capital wherever `form` has one. Capitals are only added, never taken away."""
    return "".join(
        c.upper() if i < len(form) and form[i].isupper() else c for i, c in enumerate(word)
    )


def keep_caps(source, text):
    """The owner's capitals stay in what the AI writes: a word in CAPITALS (STILL), a capital inside a sentence
    (Water) or inside a word (JazzCash). A word the owner also writes small is capitalised only beside the same
    neighbour, as they wrote it."""
    lower, forms, pairs = set(), {}, {}
    for line in str(source or "").replace("\r\n", "\n").split("\n"):
        words = []
        for m, stem, key in _tokens(line):
            before = line[: m.start()]
            starts = not re.search(r"[A-Za-z0-9]", before) or re.search(
                r"[.!?:—–][^A-Za-z0-9]*$", before
            )
            keep = (
                (len(stem) > 1 and stem.isupper())
                or any(c.isupper() for c in stem[1:])
                or (stem[0].isupper() and not starts)
            )
            if stem[0].islower():
                lower.add(key)
            if keep and (
                key not in forms or sum(map(str.isupper, stem)) < sum(map(str.isupper, forms[key]))
            ):
                forms[key] = stem
            words.append((key, stem if keep else ""))
        for (a, fa), (b, fb) in zip(words, words[1:]):
            if fa or fb:
                pairs[(a, b)] = (fa, fb)
    everywhere = {k: f for k, f in forms.items() if k not in lower and k not in _SMALL}
    if not everywhere and not pairs:
        return text
    out = []
    for line in str(text or "").split("\n"):
        words = list(_tokens(line))
        new = [_capitals(m.group(0), everywhere.get(key, "")) for m, _, key in words]
        for i, ((_, _, a), (_, _, b)) in enumerate(zip(words, words[1:])):
            fa, fb = pairs.get((a, b), ("", ""))
            new[i], new[i + 1] = _capitals(new[i], fa), _capitals(new[i + 1], fb)
        for (m, _, _), word in reversed(list(zip(words, new))):
            line = line[: m.start()] + word + line[m.end() :]
        out.append(line)
    return "\n".join(out)


FANCY = re.compile(
    r"\b(plight|dire|endur\w*|devastat\w*|grave|unimaginabl\w*|harrowing|battling|shutting down|pulling\b.{0,20}\btoward|"
    r"slipping away|teeter\w*|relentless\w*|agoniz\w*|anguish\w*|perilous|precarious|unbearabl\w*|"
    # more hard or formal words the writers used instead of everyday ones (owner, 2026-12-02: "easy English words")
    r"deteriorat\w*|excruciat\w*|catastroph\w*|profound\w*|immense\w*|tremendous\w*|gravely|dwindl\w*|"
    r"jeopard\w*|imperil\w*|torment\w*|despair\w*|benevolen\w*|compassionate|assistance|financial|undergo\w*|"
    r"commence\w*|facilitat\w*|utiliz\w*|endeavou?r\w*|hence|thus|moreover|furthermore|nevertheless|"
    r"exorbitant|substantial|severe(?:ly)?|critically|imminent|dire(?:ly)?|vital|crucial|ailing|afflict\w*)\b",
    re.I,
)


def fancy_words(source, text):
    """Hard words a rewrite added that the owner's own message does not use (plain English only)."""
    have = {m.group(0).lower() for m in FANCY.finditer(str(source or ""))}
    return sorted({m.group(0).lower() for m in FANCY.finditer(str(text or ""))} - have)


def hard_reason(source, text):
    """'' when the owner's hard rules hold, else why not. Only phrases NOT already in the source count (except
    the word "gift", which is never allowed)."""
    m = NEVER.search(text)
    if m:
        return f'owner rule: never use "{m.group(0)}"'
    for m in BANNED.finditer(text):
        if m.group(0).lower() not in source.lower():
            return f'owner rule: never use "{m.group(0)}"'
    return ""


FACT_WORDS = re.compile(
    r"(?i)\b(mother|father|parents?|brother|sister|wife|husband|son|daughter|family|orphan|widow|"
    r"years?|months?|age|old|surgery|operation|cancer|tumou?r|kidney|heart|liver|brain|blood|"
    r"hospital|icu|ventilator|doctor|died|dead|death|passed|janazah|burial|accident|disease|ill|sick|"
    r"today|tonight|tomorrow|deadline|hours?|days?)\b"
)


def new_fact(source, phrase):
    """True when a quoted phrase holds something the source does not: a number, a capitalised name or
    place, or a case-fact word (family, age, illness, time). Plain rewording is not a new fact."""
    low = source.lower()
    if any(n not in source for n in re.findall(r"\d[\d,]*", phrase)):
        return True
    if any(w not in source for i, w in enumerate(re.findall(r"\b[A-Z][a-z]{2,}\b", phrase)) if i):
        return True
    return any(w.lower() not in low for w in FACT_WORDS.findall(phrase))


def corrections_block(corrections):
    items = [str(c).strip()[:200] for c in corrections or [] if str(c).strip()][:15]
    if not items:
        return ""
    return (
        "\n\nOWNER CORRECTIONS (the owner fixed these before; every version MUST follow them):\n"
        + "\n".join("- " + c for c in items)
    )


def review(chat, source, versions, examples=(), corrections=()):
    """Batched AI review. Returns a list of '' (keep) or a short reason (rewrite), one per version.
    Any invalid answer keeps all versions: code rules already passed and nothing is guessed."""
    import ai_call

    keep = [""] * len(versions)
    if not versions:
        return keep
    prompt = (
        "Review WhatsApp charity appeal versions against the OWNER'S approved style.\n"
        "Score each 1-5: owner = sounds like the owner's examples; natural = sounds like a real person,"
        " not a robot; calm = emotional but not over the top; follows = obeys every correction.\n"
        "Also copy, word for word, any phrase in a version that states a fact (a person, age, illness, place, date,"
        " amount or promise) that is NOT in the SOURCE; use an empty string when there is none.\n"
        'Answer ONLY JSON: {"scores":[{"i":0,"owner":5,"natural":5,"calm":5,"follows":5,"invented":"","reason":"short"}]}\n'
        + (
            "\nOWNER EXAMPLES:\n" + "\n---\n".join(e[:700] for e in list(examples)[:3])
            if examples
            else ""
        )
        + corrections_block(corrections)
        + "\n\nSOURCE:\n"
        + source[:1500]
        + "\n\nVERSIONS:\n"
        + "\n".join(f"[{i}]\n{v[:1500]}" for i, v in enumerate(versions))
    )
    try:
        data = ai_call.json_of(chat(prompt))
    except Exception:
        return keep
    for row in (data or {}).get("scores", []) if isinstance(data, dict) else []:
        try:
            i = int(row["i"])
            low = [k for k in ("owner", "natural", "calm", "follows") if int(row.get(k, 5)) < 4]
        except (KeyError, TypeError, ValueError):
            continue
        invented = str(row.get("invented") or "").strip()
        if (
            0 <= i < len(versions)
            and invented
            and invented.lower() in versions[i].lower()
            and invented.lower() not in source.lower()
            and new_fact(source, invented)
        ):
            keep[i] = 'review: new fact not in the source: "' + invented[:80] + '"'
            continue
        if 0 <= i < len(versions) and low:
            keep[i] = "review: " + (
                str(row.get("reason", "")).strip()[:120] or "low " + ", ".join(low)
            )
    return keep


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
    if NEVER.search(text) or BANNED.search(text):
        out.append("It uses a word the owner never uses.")
    return out
