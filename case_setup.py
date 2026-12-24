"""Case setup (the page behind the case name): one pasted message becomes the whole case (owner, 2026-12-23).

The page (case-setup.js) has one blue button that says the next thing: Paste message -> Add poster -> Done. `new` reads
the name and the money left from the pasted message, saves the message exactly as pasted, makes the donor message from the
owner's OWN words (a greeting line and a closing ask are added, no word is invented) and fills in the volunteer message.
What cannot be read is asked for (`need`) and nothing is created until it is known. No AI is needed for any of this, and
nothing here ever sends a message.
"""

import re

import autopilot
import caption_facts
import dm_composer
import draft_workflow
import message_styles
import style_fix

MAX_TEXT = 10000
MAX_LEFT = 100_000_000
VOLUNTEERS = (
    "Please share this case in your groups and on your status today.\n\nJazakAllah \U0001f90d"
)
OPENING = "Brother, please read this once."  # the greeting becomes "Ali Bhai," / "Sana Sister," at the send
ASK = "*Will you be one of them?* \U0001f932"
DONE_LINE = "Reply *Done* after donating."
# the starter text of a case nobody has written for yet (server.build_group / build_dm)
STARTER = re.compile(
    r"Please review the case details (?:and help if you can|before donating)\.", re.I
)
_MARKS = re.compile(r"[*_~`]")
_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩٬", "01234567890123456789,")


def written(text):
    """True when the owner has a message here (not nothing, not the starter text of an empty case)."""
    return bool(str(text or "").strip()) and not STARTER.search(str(text))


def _flat(text):
    """The words as they read: no stars, Urdu digits as digits, a straight apostrophe."""
    text = _MARKS.sub("", str(text or "")).replace("\r\n", "\n").translate(_DIGITS)
    return text.replace("’", "'").replace("‘", "'")


# --- the money left -------------------------------------------------------------------------------------------------
_SUM = (
    r"(?:(?:rs|pkr|rupees|rupee)\.?\s*)?(?<![\d,.])(?P<n>\d[\d,]*(?:\.\d+)?)(?![\d,]*\d)\s*"
    r"(?P<u>k|thousand|hazar|hazaar|ہزار|lakhs?|lacs?|لاکھ)?(?![A-Za-z\d])"
    r"(?:\s*(?:rs|pkr|rupees|rupee|rupay|rupaye|rupey|روپے|روپیہ|/-)\.?)?"
)
_STILL = (
    r"(?:baqi|baaqi|baki|bakaya|reh|rehte|rehti|chahiye|chahiyen|chahie|chahye|chaiye|chaheye|darkar|zaroorat|zarurat|"
    r"kam|need|needed|required|remaining|balance|left|short|pending|due|to\s+go|to\s+raise|باقی|درکار|چاہیے|چاہئے|چاہییں|"
    r"چاہئیں|ضرورت|رہ\s+گئے|کم)"
)
_AFTER = re.compile(
    r"(?i)"
    + _SUM
    + r"(?:\s+(?:ki|ke|ka|abhi|still|more|is|are|hi|only|urgently|sirf|bhi|کی|ابھی|اور|صرف)){0,3}\s+"
    + _STILL
    + r"(?![A-Za-z])"
)
_THEN = (
    r"(?:\s+(?:of|is|are|hai|hain|amount|raqam|for|ab|abhi|another|about|around|just|only|sirf|ہے|ہیں|رقم)){0,3}"
    r"\s*[:=–-]?\s*"
)
_BEFORE = re.compile(r"(?i)(?<![A-Za-z])(?:" + _STILL + r"|needs|requires?)" + _THEN + _SUM)
_TOTAL = re.compile(
    r"(?i)(?<![A-Za-z])(?:target|goal|total|sirf|only|just|still|صرف|ٹارگٹ)" + _THEN + _SUM
)
_ANY = re.compile(r"(?i)" + _SUM)
_PER = re.compile(
    r"(?i)^\W*(?:every|per|daily|each|a\s+(?:day|week|month)|roz|rozana|monthly|fi)\b"
)
_GIVERS = re.compile(
    r"(?i)\b(?:people|persons?|donors?|each|giving|donat\w*|contribut\w*|log|logon|afrad|bande|banday)\b|افراد|لوگ|بندے"
)


def _rupees(match):
    number = float(match["n"].replace(",", "") or 0)
    unit = (match["u"] or "").lower()
    if unit in ("k", "thousand", "hazar", "hazaar", "ہزار"):
        number *= 1000
    elif unit:
        number *= 100000
    return int(number) if number == int(number) and 0 < number <= MAX_LEFT else 0


def read_money(text):
    """The rupees still needed, or None when the message does not say it clearly (then the page asks)."""
    flat = _flat(text)
    lines = [
        ln for ln in flat.split("\n") if not re.search(r"(?<!\d)(?:\+?92|0)3\d{2}[\s-]?\d{7}", ln)
    ]

    def gift(value, line):  # "30 people giving Rs. 2,000 needed": what one person gives
        return value <= 5000 and _GIVERS.search(line)

    for pattern in (_AFTER, _BEFORE, _TOTAL):
        for line in lines:
            for m in pattern.finditer(line):
                value = _rupees(m)
                if value >= 500 and not gift(value, line) and not _PER.match(line[m.end() :]):
                    return value
    # nothing says "left": one single amount in the whole message is the amount
    found = set()
    for line in lines:
        for m in _ANY.finditer(line):
            value = _rupees(m)
            money = re.search(r"(?i)\brs\b|\brs\.|pkr|rupe|rupa|روپ|/-", m[0]) or m["u"]
            if (
                value >= 3000
                and money
                and not gift(value, line)
                and not _PER.match(line[m.end() :])
            ):
                found.add(value)
    return found.pop() if len(found) == 1 else None


# --- the name -------------------------------------------------------------------------------------------------------
_MALE = """abdul abdullah abdur abid abrar adeel adil adnan affan afzal ahad ahmad ahmed ahsan aijaz ajmal akbar akram ali
    amir ammar amjad anas anees anwar aoun aon aqeel arham arif arish arsalan arshad asad asghar ashfaq ashraf asif aslam ata
    atif awais ayaan ayan azaan azam azan azhar aziz babar basit bilal burhan danial daniyal danish daud dawood ehsan
    ehtisham fahad fahim faisal faizan farhan farooq fawad ghulam habib hadi haider hamid hamza hanzala haris haroon
    hasan hashim hasnain hassan hayyan huzaifa hussain hussnain ibrahim iftikhar ihtehsam ihtesham ikhtisham ikram ilyas
    imad imran imtiaz inam inayat irfan irshad ishaq ishfaq ismail israr jabir jaffar jahanzeb jalal jamal jameel jamil
    javed junaid kabir kaleem kamal kamran kareem karim kashif khalid khalil khizar khurram luqman mahad majid maqsood
    mateen mehmood mehran mohsin moiz mubashir mudassar muhammad mohammad mujahid mukhtar munir murtaza musa mustafa
    muzammil nabeel nadeem naeem naveed nasir nauman noman nouman obaid omar omer osama qasim rafay rafiq raheel rahim
    ramzan rashid rauf raza rayyan rehan rehman riaz rizwan saad sabir sadiq saeed safdar saif sajid sajjad salman sameer
    sami saqib sarfraz sarmad shafiq shahbaz shahid shahzad shahzaib shakeel shakir shan sharjeel shaukat shayan shehzad
    shehryar sheraz shoaib sohail subhan sufyan suleman sulaiman sultan taha tahir taimoor talha tanveer tariq tauseef
    tayyab umair umar umer usama usman uzair wahab wajid waleed waqar waqas waseem yahya yaqoob yaseen yasir younas
    younis yousaf yousuf yusuf zafar zahid zaid zain zakir zaman zarar zayan zeeshan zohaib zubair zulfiqar""".split()
KNOWN = (
    set(_MALE)
    | dm_composer.FEMALE_NAMES
    | set(
        "areesha anabia inaya hoorain zunaisha syed syeda sayed mirza sheikh malik rana raja gul bibi khan".split()
    )
)
# Words that start with a capital and are not the person: how a sentence begins, places, months, religion, medicine.
_STOP = set(
    """a about above abdomen able account after again age ago aid all allah almost alone already also although always am
    amount an and another any anyone anything april are around as ask at august aunt away baba baby back be bear because
    become bed before began behind being believe below best bill bills bleeding blood body bone bones born both boy brain
    break breath breathe breathing bring broken brother brothers build burial but buy by call can cancer cannot care case
    chance chest chemotherapy child childhood children city click close cochlear come complete condition contribute copy
    cost costs could count country cry crying cure daily dad daughter day days dead deadly dear death december delay
    despite details dialysis did died diseases disease do doctor doctors does doing done donate donated donating donation
    donations donor donors don't down dr drop drugs due dua duas during each early easypaisa eid eight either eleven else
    emergency end enough er even ever every everyone everything expenses eye eyes face faith families family father fear
    february fees few fight fighting final financial find first five food for forget forward foundation four friday friend
    friends from full fund funds funeral further gave get getting gift girl give givelife giving go god going gone good
    grave great group had half hand hands happens has hasn't have having he head heal health hear heart hello help helped
    helping helpless her here hers herself hi high him himself his hole home hope hopes hospital hospitals hour hours
    house how however humanity husband hydrocephalus i icu if ill illness imagine immediate in india infant infection
    injured innocent inside insha inshallah instead into is islam islamabad islamic it its itself janazah january
    jazakallah jazzcash july june just kafan karachi keep kidney kidneys kind know labour labourer lady lahore lakhs last
    late left leg legs less let life like link listen little live liver lives living long look lord losing lose loss lost
    love lungs lying machine madam make man many march may maybe me medical medicine medicines member men message mercy
    messenger might minute mom moment monday money month months more morning mosque most mother move mr mrs ms much multan
    muslim muslims must my name near need needed needs needy never new newborn next night nine no nobody none nor nos not
    note nothing november now number nurse nurses october of off old on once one ones only open operation or orphan orphans
    other others our out over oxygen pain pakistan paralysis paralyzed parent parents part pass passed patient patients
    pay paying payment peace people per person peshawar phone pipe place please poor post power pray prayer prayers
    problem promise prophet proof pull punjab pure put quran quetta rain rawalpindi rate reach read real really remaining
    remember reply report reports request required rest results reward rickshaw right rs rupees sadaqah sadqa safe said
    salary same saturday save saved saving say says scan school second see seeing seen seizures send september serious seven
    severe shaheed share sharing she shelter shunt shut sick sindh since single sir sister sisters sit six sky sleep slowly
    small smile so some somebody someone something son soon spina bifida spine spinal spread stage stand start started
    status step still stomach stop story strength struggle struggling such suffering sunday support surah surgery swollen
    take takes tears tell ten test tests thalassemia than thank thanks that the their them then there these they thing
    think third this those though three through thursday time tiny to today together tomorrow tonight too total touch
    treatment tuesday tumor tumour turn twelve two uncle under until up update upon urgent urgently us use valve
    ventilator verified very via victim video wait waiting wants ward was watch water way we wednesday week weeks weight
    were what whatever when where whether which while who whoever whole whose why widow wife will wish with within without
    woman women words work world worse worst would wound wrong year years yes yesterday yet you young your yours zakat zero
    cmh pims nicu picu mri ct ecg assalam alaikum assalamualaikum aoa salam walaikum bismillah subhanallah alhamdulillah
    mashallah ameen aameen ramadan ramzan muharram hazrat rasool nabi hadith bukhari muslim tirmidhi
    meningitis leukemia leukaemia tuberculosis hepatitis pneumonia encephalitis cerebral palsy autism epilepsy diabetes
    lymphoma sarcoma neuroblastoma sma dmd muscular dystrophy hemophilia haemophilia jaundice sepsis malaria dengue typhoid
    polio hernia appendicitis atrophy congenital vsd asd tetralogy fallot marrow transplant syndrome down cleft burn burns
    accident ambulance amputation anemia anaemia bacterial fracture infections injection injections intensive kidney lung
    ortho paralysed premature prosthetic rare stroke swelling ulcer vaccine viral vomiting wheelchair""".split()
)
_TITLE = {
    "baby",
    "little",
    "master",
    "mr",
    "mrs",
    "ms",
    "miss",
    "haji",
    "hafiz",
    "sister",
    "brother",
    "young",
}
_LEAD = re.compile(
    r"(?i)\b(?:name\s+is|named|called|naam(?:\s+hai)?|save|saving|help|helping|for|about|support|sponsor|meet|child|baby|"
    r"infant|newborn|little|son|daughter|boy|girl|patient|orphan|widow|old|bacha|bachay|bache|bachi|masoom|naam)\s*[:,-]?\s*$"
)
_NAME_LABEL = re.compile(
    r"(?im)^\W*(?:patient(?:'s)?\s+)?(?:name|naam|case|patient)\s*[:=-]\s*([A-Za-z][A-Za-z' -]{1,40})"
)
_VERB = re.compile(
    r"(?i)^\s+(?:is|was|has|had|needs?|cannot|can't|can|will|won't|would|suffers?|suffered|suffering|fights?|fighting|lost|"
    r"lives?|life|deserves?|may|might|could|died|passed|still|does|doesn't|did|goes|went|came|lies|lay|waits?|sits?|turned|"
    r"weighs|cries|depends|and|aur|ko|ki|ka|ke|kay|kii|hai|hain|ne|bhi|abhi|aj|aaj|sirf|k)\b"
)
_AGE = re.compile(
    r"(?i)^\s*(?:\(\s*\d{1,2}\s*\)|[,(–-]?\s*(?:is\s+|aged?\s+)?\d{1,2}[\s-]*"
    r"(?:years?|yrs?|months?|days?|weeks?|saal|sala|mahine|y/?o)\b)"
)
_NOT_PATIENT = re.compile(
    r"(?i)\b(?:father|mother|dad|mom|wife|husband|uncle|aunt|dr|doctor|prof|professor|imam|walid|walida|abbu|ammi|behan|"
    r"(?:his|her|their|uski|uska|us\s+k[ai])\s+(?:\w+\s+)?(?:brother|sister|bhai))\.?\s*,?\s*$"
)
_AT = re.compile(r"(?i)\b(?:at|in|near|from)\s+$")  # at Shaukat Khanum, in Swat: a place
_PLACE = re.compile(
    r"(?i)^\s+(?:hospital|hospitals|university|foundation|clinic|road|city|district|trust|medical|centre|center|town|colony|"
    r"institute|welfare|bank|laborator\w+|lab)\b"
)
_WORD = re.compile(r"[A-Za-z][A-Za-z]*(?:[-'][A-Za-z]+)*")


def _story(text):
    """The lines about the person: without the payment, the verse, the amount-only lines and the app's own lines."""
    out = []
    for line in _flat(text).split("\n"):
        s = line.strip()
        if not s or re.match(r"[—–-]\s*(?:[\w.]+\s*){1,4}$", s):  # a signature: — Wajdan Khan
            continue
        if re.search(
            r"(?i)easy\s?paisa|jazz\s?cash|sada\s?pay|naya\s?pay|\biban\b|account|foundation|click to copy|reply\s+done|"
            r"(?<!\d)(?:\+?92|0)3\d{2}[\s-]?\d{7}|surah|sahih|sunan|allah says|prophet",
            s,
        ):
            continue
        letters = re.findall(r"[A-Za-z]", s)
        if len(letters) > 7 and sum(c.isupper() for c in letters) > 0.7 * len(letters):
            s = " ".join(w[:1] + w[1:].lower() for w in s.split(" "))  # SAVE AHMED TODAY
        out.append(s)
    return out


def read_name(text):
    """The person the message is about, or "" when it is not clear (then the page asks)."""
    label = _NAME_LABEL.search("\n".join(_story(text)))
    if label:
        words = [w for w in label[1].split() if w.casefold() not in _TITLE]
        if words and words[0].casefold() not in _STOP:
            return " ".join(w[:1].upper() + w[1:] for w in words[:3])
    lines = _story(text)
    lower = {w for ln in lines for w in re.findall(r"\b[a-z]{3,}\b", ln)}
    score, shown, sure = {}, {}, set()
    for line in lines:
        words = list(_WORD.finditer(line))
        capitals = sum(w[0][0].isupper() for w in words)
        headline = len(words) > 3 and capitals > 0.6 * len(words)  # Every Word Has A Capital Here
        i = 0
        while i < len(words):
            run = []
            while i < len(words):
                w = words[i][0]
                base = re.sub(r"(?i)'s?$", "", w)
                key = base.casefold()
                named = key in KNOWN and key not in _STOP
                capital = base[:1].isupper() and len(base) > 1 and key not in _STOP
                gap = run and line[run[-1].end() : words[i].start()].strip(" ")
                if not (named or capital) or gap or (run and run[-1][0].endswith(("'s", "'"))):
                    break
                if capital and not named and key in lower:
                    break  # the same word in small letters elsewhere: an ordinary word, not a name
                run.append(words[i])
                i += 1
                if len(run) == 3:
                    break
            if not run:
                i += 1
                continue
            before, after = line[: run[0].start()], line[run[-1].end() :]
            own = run[-1][0].endswith(("'s", "'"))
            name = " ".join(re.sub(r"(?i)'s?$", "", m[0]) for m in run)
            key = name.split()[0].casefold()
            inside = before.strip() and not re.search(r"[.!?:]\W*$", before.strip())
            signs = (
                (4, own),
                (4, _LEAD.search(before)),
                (3, _AGE.match(after)),
                (4, key in KNOWN),
                (2, inside and not headline and name[0].isupper()),  # a capital inside a sentence
            )
            points = 1 + sum(n for n, seen in signs if seen)
            if points > 1:
                sure.add(key)  # "Treatment is ..." alone is how a sentence begins, not a person
            if _VERB.match(after):
                points += 3
            if _NOT_PATIENT.search(before):
                points -= 7
            if _AT.search(before):
                points -= 7
            if _PLACE.match(after):
                points -= 9
            score[key] = score.get(key, 0) + points
            name = " ".join(w[:1].upper() + w[1:] for w in name.split())
            if len(name) > len(shown.get(key, "")):
                shown[key] = name
    for key in [
        k for k in score if " " not in shown[k]
    ]:  # "Hadi" is "Syed Abdul Hadi" said shortly
        whole = next(
            (k for k in shown if k != key and key in shown[k].casefold().split()[1:]), None
        )
        if whole in score:
            score[whole] += score.pop(key)
            sure.add(whole) if key in sure else None
    score = {k: n for k, n in score.items() if k in sure and n >= 4}
    if not score:
        return ""
    return shown[max(score, key=lambda k: score[k])][:60]  # the first one wins a tie


# --- the donor message ----------------------------------------------------------------------------------------------
_GREETS = re.compile(
    r"(?i)^\W*(?:(?:dear|respected|my)\s+)?(?:brothers?|bhai|sisters?|friends?|assalam\S*|as-?salam\S*|salam|aoa|hi|hello|hey|dear)\b"
)
_HELP = re.compile(r"(?i)\b\d[\d,]*\s+(?:\w+\s+){0,2}(?:people|persons?|donors?|log|afrad)\b")


def donor_text(text, left, saved=()):
    """The donor message: the owner's own words, with a line that greets the donor, an ask after the help line and the
    line to reply. Only when the message lacks something every DM must have (paragraphs, amount, payment) is that added."""
    body = str(text or "").replace("\r\n", "\n").strip()
    parts = re.split(r"\n[ \t]*\n+", body)
    if not _GREETS.match(_flat(body)):
        parts.insert(0, OPENING)
    at = max((i for i, p in enumerate(parts) if _HELP.search(_flat(p))), default=None)
    if at is not None and "one of them" not in body.casefold():
        parts.insert(at + 1, ASK)
    out = "\n\n".join(parts)
    if not dm_composer.complete(out):
        out = style_fix.fix(out, left=left, saved=saved, kind="dm")["text"]
    if not re.search(r"(?i)reply\W*done", _flat(out)):
        out += "\n\n" + DONE_LINE
    return out


def _words_only(text):
    return re.sub(r"\s+", " ", re.sub(r"\d[\d,]*", "#", str(text or ""))).strip()


def _saved(app):
    """The owner's saved messages, where the payment lines are copied from."""
    return app.get_message("group")["text"], app.get_message("dm")["text"]


def _donor(app, hub, group):
    """(what donors get, True when it is not saved yet: made from the group message, Done saves it)."""
    items = [r for r in hub.messages.get().get("items") or [] if isinstance(r, dict)]
    text = str(items[0].get("text") or "") if items else ""
    if written(text):
        return text, False
    if not written(group):
        return "", False
    return donor_text(group, app.read_left(), _saved(app)), True


def _why_not(text):
    """Why a donor message cannot go out as it is, in plain words ("" = it can)."""
    if not str(text or "").strip() or dm_composer.complete(text):
        return ""
    if dm_composer.unverified_medical_claim(text):
        return "The line about paralysis is blocked in donor messages. Change that line."
    return "It is too short for donors. Add a few words about the case."


def _set_donor(app, hub, text):
    hub.messages.set_base(text)
    app.save_draft("dm", hub.messages.get()["items"][0]["text"])


# --- every text a message had: ‹ 2/4 › on its tools ------------------------------------------------------------------
MOST = 20  # texts kept per message


def _plain(text):
    return re.sub(r"\s+", " ", str(text or "")).strip()


def _shelf(hub):
    return "case_texts:" + str(hub.cases._load()["current"])


def _kept(app, hub):
    """The texts that this case's messages had on this page: {"group": [...], "donor": [...]}, oldest first."""
    kept = app.STORE.get(_shelf(hub)) if app.STORE else None
    return kept if isinstance(kept, dict) else {}


def _texts(app, hub, kind, now, kept):
    """Every text of this message with today's amount, `now` among them: first what was kept on this page, then the
    versions that are saved with it (Generate, or written by the app itself)."""
    now_shown = caption_facts.current(app, now)
    out = {}
    gone = set()
    if kind == "group":
        bank = app.focus_bank()
        more = bank.versions_of("group", now)
        # 5 at a time: a new set takes the place of the last one here too
        gone = {
            _plain(caption_facts.current(app, t)) for t in bank.progress("group", now)["gone"]
        } - {_plain(caption_facts.current(app, t)) for t in more}
    else:
        saved = [r["text"] for r in hub.messages.get()["items"] if isinstance(r.get("text"), str)]
        more = (
            saved
            if saved and _plain(caption_facts.current(app, saved[0])) == _plain(now_shown)
            else []
        )
    for text in [*(kept.get(kind) or []), now, *more]:
        text = caption_facts.current(app, text)
        out.setdefault(_plain(text), text)
    out[_plain(now_shown)] = now_shown
    texts = [t for key, t in out.items() if key and (key not in gone or t == now_shown)]
    while len(texts) > MOST:
        texts.remove(next(t for t in texts if t != now_shown))
    return texts


def _changed(app, texts, how, was, text):
    """The list after a change. "new" (New text, English, Paste ...): added at the end. "edit": it takes the place of the
    text that was changed. "undo": the text that is left goes away. "pick" (‹ ›): the list stays as it is."""
    was, text = (caption_facts.current(app, t) for t in (was, text))
    old, new = _plain(was), _plain(text)
    if old == new:
        return texts
    known = any(_plain(t) == new for t in texts)
    if how in ("new", "pick"):
        return texts if known else [*texts, text]
    if how == "undo" and known:
        return [t for t in texts if _plain(t) != old]
    return [text if _plain(t) == old else t for t in texts if _plain(t) != new]


def _keep(app, hub, kind, texts):
    if app.STORE:
        app.STORE.put(_shelf(hub), {**_kept(app, hub), kind: texts[-MOST:]})


# --- what the page shows --------------------------------------------------------------------------------------------
_MOBILE = re.compile(r"(?<!\d)(?:\+?92|0)(3\d{2})[\s-]?(\d{7})(?!\d)")


def _payment_note(text):
    """ "" = the owner's account number is in the message; "none" = no number at all; else the other number."""
    numbers = ["0" + a + b for a, b in _MOBILE.findall(_flat(text))]
    if not numbers:
        return "none"
    return "" if autopilot.ACCOUNT in numbers else numbers[0]


def _cases(hub):
    reg = hub.cases._load()
    out = []
    for c in reg["cases"]:
        now = c["id"] == reg["current"]
        m = re.search(r"^LEFT:\s*(\d+)", (c.get("snapshot") or {}).get("state", ""), re.M)
        out.append(
            {"id": c["id"], "name": c["name"], "current": now, "left": int(m[1]) if m else None}
        )
    return reg, out


def view(app):
    """Everything the page shows, in one answer. The texts carry today's amount, the way they are sent."""
    hub = app.donors()
    left = app.read_left()
    reg, cases = _cases(hub)
    for c in cases:
        if c["current"]:
            c["left"] = left
    raw = str(app.get_message("group")["text"] or "")
    group = caption_facts.current(app, raw) if written(raw) else ""
    donor, made = _donor(app, hub, raw)
    donor = caption_facts.current(app, donor) if donor else ""
    checks = hub.caserun.checks()
    kept = _kept(app, hub)
    groups = _texts(app, hub, "group", raw, kept) if group else []
    donors = _texts(app, hub, "donor", donor, kept) if donor else []
    import group_extras

    writing = app.focus_bank().progress("group", raw) if group else {}
    return {
        "case": next(
            ({"id": c["id"], "name": c["name"], "left": left} for c in cases if c["current"]), {}
        ),
        "cases": cases,
        "deleted": hub.cases.deleted(),
        "texts": {
            "group": group,
            "donor": donor,
            # the same words a donor called Ali gets
            "donor_shown": dm_composer.personalize(donor, "Ali", "Brother") if donor else "",
            "volunteers": str(hub.volunteers.message() or "").strip() or VOLUNTEERS,
            "question": hub.follow_up_text(),
        },
        "versions": {  # ‹ 2/4 ›: only when there is another one
            "group": groups if len(groups) > 1 else [],
            "donor": donors if len(donors) > 1 else [],
            "donor_shown": [dm_composer.personalize(t, "Ali", "Brother") for t in donors]
            if len(donors) > 1
            else [],
        },
        "making": writing.get(
            "making"
        ),  # the 5 new texts that are being written now: {"done": 2, "of": 5}
        "making_error": writing.get("error", ""),
        "donor_made": made,
        "donor_problem": _why_not(donor),
        "payment": _payment_note(group) if group else "",
        "files": {**group_extras.view(app.STORE), "poster_kind": app.poster_file_kind()},
        "checks": checks,
        "ready": left > 0 and all(checks[k] == "ok" for k in ("poster", "group", "donor")),
        "look": hub.caserun.first_look(),  # the donor message was never on the owner's screen
    }


def money_lines(app, left):
    """The lines of the group message that change with the money, as they read with `left`."""
    now = app.read_left()
    text = str(app.get_message("group")["text"] or "")
    if not written(text) or not 0 < left <= MAX_LEFT:
        return {"left": left, "lines": []}
    text = caption_facts.current(app, text)
    # two very different amounts: a line that is the same for both does not depend on the money
    a, b = (
        draft_workflow.update_amount(text, now, n).split("\n") for n in (now + 7000, now + 91000)
    )
    new = draft_workflow.update_amount(text, now, left).split("\n")
    lines = [new[i] for i in range(min(len(a), len(b), len(new))) if a[i] != b[i]]
    return {"left": left, "lines": lines}


# --- what the page does ---------------------------------------------------------------------------------------------
def _text(value, what="Paste your message first."):
    if not isinstance(value, str) or not value.strip():
        raise ValueError(what)
    text = value.replace("\r\n", "\n").strip()
    if len(text) > MAX_TEXT:
        raise ValueError("The message is too long (10,000 letters at most).")
    return text


def _name(value):
    return re.sub(r"\s+", " ", str(value or "")).strip()[:60]


def _left(value):
    if value in (None, ""):
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value:
        raise ValueError("Type the money left, in rupees.")
    if not 0 < value <= MAX_LEFT:
        raise ValueError("Type an amount from 1 to 100,000,000.")
    return int(value)


def _facts(body, text):
    """(name, left, what is still missing)."""
    name = _name(body.get("name")) or read_name(text)
    left = _left(body.get("left")) or read_money(text)
    return name, left, [k for k, v in (("name", name), ("left", left)) if not v]


def new(app, body):
    """A pasted message starts a new case. The case before it is saved whole (Cases.new)."""
    text = _text(body.get("text"))
    name, left, need = _facts(body, text)
    if need:
        return {"need": need, "name": name, "left": left}
    hub = app.donors()
    with hub.cases.lock:  # two taps never make two cases
        others = _cases(hub)[1]
        twin = next((c for c in others if c["name"].casefold() == name.casefold()), None)
        if twin and body.get("again") is not True:
            return {
                "same": twin,
                "name": name,
                "left": left,
            }  # the same child again: the owner chooses
        if twin:
            taken = {c["name"].casefold() for c in others}
            name = next(
                n for n in (f"{name[:56]} {i}" for i in range(2, 999)) if n.casefold() not in taken
            )
        saved = _saved(app)
        hub.cases.new(name, left, keep_lists=True)
        _save_group(app, text)
        _from_group(app, hub, text, left, saved)
        _fill_volunteers(hub)
        hub.caserun.first_look(True)
    return view(app)


def _save_group(app, text, keep=None):
    bank = app.focus_bank()
    # the bank still holds the last case's text: the open case's own text goes in first
    bank.get("group")
    bank.save("group", text, keep=keep)


def _from_group(app, hub, text, left, saved):
    donor = donor_text(text, left, saved)
    if dm_composer.complete(donor):
        _set_donor(app, hub, donor)
    else:
        app.save_draft("dm", donor)  # shown with the reason; the donor check stays open


def _fill_volunteers(hub):
    if not str(hub.volunteers.message() or "").strip():
        hub.volunteers.set_message(VOLUNTEERS)


def _follows(donor, old, left, saved):
    """The donor message is still the group message `old` with a greeting: nobody wrote another one for donors."""
    # the second one is how the app mirrors the group message elsewhere (focus_bank)
    own = (donor_text(old, left, saved), "Brother, " + old)
    return _words_only(donor) in [_words_only(t) for t in own]


def follow(app, old):
    """The group message was changed on another screen (it was `old`): the donor message goes with it, as on this page."""
    hub, new_text = app.donors(), str(app.get_message("group")["text"] or "")
    if new_text == old or not written(old) or not written(new_text) or app.read_left() <= 0:
        return
    if hub.messages.get().get("mode") != "custom":
        return  # the plain mirror (focus_bank) keeps this one in step
    donor, _ = _donor(app, hub, old)
    left, saved = app.read_left(), _saved(app)
    if donor and _follows(donor, old, left, saved):
        _from_group(app, hub, new_text, left, saved)


def message(app, body):
    """One message changed. The donor message follows the group message while it is still the owner's group words.
    `how`: what happened to the text (see `_changed`); `same`: it is the same message in other words."""
    hub, kind = app.donors(), body.get("kind")
    how = body.get("how") if body.get("how") in ("new", "undo", "pick") else "edit"
    if kind == "volunteers":
        hub.volunteers.set_message(_text(body.get("text"), "Write the message first."))
        return view(app)
    if kind == "question":
        hub.set_follow_up(str(body.get("text") or ""))
        return view(app)
    text = _text(body.get("text"), "Write the message first.")
    if kind == "donor":
        if not dm_composer.complete(text):
            fixed = style_fix.fix(text, left=app.read_left(), saved=_saved(app), kind="dm")["text"]
            if not dm_composer.complete(fixed):
                raise ValueError(_why_not(fixed))
            text = fixed
        was = _donor(app, hub, str(app.get_message("group")["text"] or ""))[0]
        texts = _texts(app, hub, "donor", was, _kept(app, hub)) if was else []
        _set_donor(app, hub, text)
        _keep(app, hub, "donor", _changed(app, texts, how, was, text))
        return view(app)
    if kind != "group":
        raise ValueError("Choose the group, donor or volunteer message.")
    left, saved = app.read_left(), _saved(app)
    old = str(app.get_message("group")["text"] or "")
    donor, made = _donor(app, hub, old)
    follows = made or not donor or _follows(donor, old, left, saved)
    custom = hub.messages.get().get("mode") == "custom"
    app.focus_bank().get("group")  # the open case's own text and versions
    texts = _texts(app, hub, "group", old, _kept(app, hub)) if written(old) else []
    _save_group(app, text, keep="back" if how in ("undo", "pick") else body.get("same") is True)
    _keep(app, hub, "group", _changed(app, texts, how, old, text) if texts else [text])
    if isinstance(body.get("donor"), str) and body["donor"].strip():  # Undo: both as they were
        _set_donor(app, hub, body["donor"])
    elif follows:
        _from_group(app, hub, text, left, saved)
    elif not custom:
        app.save_draft("dm", donor)  # the owner's own donor message is never written over
    _fill_volunteers(hub)
    said = read_money(text)
    out = view(app)
    if said and said != left and how in ("new", "edit"):
        out["said"] = said  # the message states another amount: the page asks which one is right
    return out


def write(app, body):
    """No message: the owner says what happened and gets a message back. Nothing is saved; `new` saves it."""
    words = _text(body.get("words"), "Say or type what happened first.")[:4000]
    name, left, need = _facts(body, words)
    if need:
        return {"need": need, "name": name, "left": left}
    out = {"name": name, "left": left, "by": "ai"}
    try:
        out["text"] = app.message_style(
            {
                "kind": "group",
                "style": "en",
                "case_details": f"Name: {name}\nMoney left: Rs. {left:,}\n{words}",
            },
            left=left,
        )["text"]
    except (RuntimeError, ValueError) as e:
        if "already being written" in str(e):
            raise ValueError("A message is already being written. Wait a moment.")
        # the AI did not answer: the owner's own words in the usual layout, so the case can go on
        draft = f"{name} needs your help. \U0001f494\n\n{words}"
        out["text"] = (
            style_fix.fix(draft, left=left, saved=_saved(app))["text"] + "\n\n" + DONE_LINE
        )
        out["by"] = "words"
    return out


def more(app):
    """New text: 5 new versions of the group message, one after the other in the background. They take the place of the
    last 5; the owner's own text stays."""
    raw = str(app.get_message("group")["text"] or "")
    if not written(raw):
        raise ValueError("Paste your message first.")
    if app.assistant.client() is None:
        raise ValueError("AI is not connected. Your message is unchanged.")
    bank = app.focus_bank()
    row = bank.get("group")
    if row.get("source") != raw or not row.get("revision"):
        bank.save("group", raw, mirror=False)
    bank.generate("group", fresh=True)
    return view(app)


def add_payment(app):
    """The owner's payment lines at the end of the group message (it had none)."""
    text = str(app.get_message("group")["text"] or "")
    if not written(text):
        raise ValueError("Paste your message first.")
    if _payment_note(text) == "none":
        block = message_styles.payment_block(app.get_message("dm")["text"])
        return message(app, {"kind": "group", "text": text.rstrip() + "\n\n" + block})
    return view(app)


def done(app):
    """The owner saw the case and tapped Done: the messages count as checked. Nothing is sent."""
    hub = app.donors()
    raw = str(app.get_message("group")["text"] or "")
    donor, made = _donor(app, hub, raw)
    if made and dm_composer.complete(donor):
        _set_donor(app, hub, donor)
    _fill_volunteers(hub)
    if written(raw):
        hub.caserun.mark_checked("group", show=False)
    if donor and dm_composer.complete(donor):
        hub.caserun.mark_checked("donor", show=False)
        _versions(app, hub)
    return view(app)


def _versions(app, hub):
    """A batch never sends one wording to many people, so the other wordings are written now, in the background."""
    try:
        bank = hub.messages.get()
        busy = (bank.get("generation") or {}).get("state") == "Generating"
        if bank.get("mode") == "custom" and len(bank.get("items") or []) < 2 and not busy:
            if app.assistant.client() is not None:
                hub.messages.start_regeneration()
    except Exception:
        pass  # best effort: Done never fails because of it


def act(app, body):
    """One tap on the page. Its saves are the owner's own, so another tap meanwhile never makes them "an older one"."""
    guard = getattr(app, "OWNER_GUARD", None)
    before = getattr(guard, "revision", None)
    if guard is not None:
        guard.revision = None
    try:
        return _act(app, body)
    finally:
        if guard is not None:
            guard.revision = before


def _act(app, body):
    op = body.get("action")
    hub = app.donors()
    if op == "new":
        return new(app, body)
    if op == "message":
        return message(app, body)
    if op == "write":
        return write(app, body)
    if op == "more":
        return more(app)
    if op == "pay":
        return add_payment(app)
    if op == "done":
        return done(app)
    if op == "seen":
        hub.caserun.first_look(False)
        return view(app)
    if op == "left":
        hub.caserun.set_left(body.get("left"))
        return view(app)
    if op == "open":
        hub.cases.switch(body.get("id"))
    elif op == "rename":
        hub.cases.rename(body.get("id"), body.get("name"))
    elif op == "delete":
        hub.cases.delete(body.get("id"))
    elif op == "restore":
        hub.cases.restore(body.get("id"))
    else:
        raise ValueError("Unknown case setup action.")
    return view(app)
