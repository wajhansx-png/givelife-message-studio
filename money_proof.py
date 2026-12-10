"""Money proof: payment screenshots shown to a group so others see people are giving.

The phone reads each screenshot (amount, transaction ID, who received it), blurs the sender's name and number and
sends only the blurred picture; the clear one never leaves the phone. Here it is kept with its amount.

A proof rides on the next group post (sent just before it, so a later post does not push it up), once per group,
marked sent only when WhatsApp confirms (an unclear answer is never sent twice). Collage: 2 to 4 waiting proofs go
as one picture the phone made; One by one: one proof per post, oldest first. Older than 24 h drops "today", older
than 3 days stops, and at Rs 0 left no proof goes. The caption is the owner's wording (every word can be edited on the
page) or, by default, three lines that show others giving, how few people are still needed and that you can save a
life; the amount left is read at send time.
"""

import hashlib
import re
import time

import batch_media

KEY = "money_proof"
MAX = 20  # screenshots kept
DAY = 86400
STOP_AFTER = 3 * DAY
IMAGES = ("image/jpeg", "image/png", "image/webp")
_ID = re.compile("[a-f0-9]{32}")
MODES = ("collage", "single")

# Every caption does three things (owner, 2026-12-10): shows that others are giving, says only a few people are
# left ({ask} = "14 people giving Rs. 2,000", worked out from the amount left), and says you can save a life, so
# nobody relaxes. Easy words, short lines; never "gift" or "danger".
SINGLE = (
    "💚 *Rs. {amount} just came in{today}.* JazakAllah to this donor.\n🔴 *Rs. {left} LEFT.* Only {ask} can finish it.\n🤲 You can save a life. Be the next one.",
    "✅ *Someone sent Rs. {amount}{today}.* May Allah reward them.\n🔴 *Rs. {left} LEFT.* Just {ask} can finish it.\n🤲 You can save a life. Do not wait.",
    "💚 *Rs. {amount} received{today}.* Every rupee goes to the patient.\n🔴 *Rs. {left} LEFT.* Only {ask} can finish it.\n🤲 Your share can save a life.",
)
COLLAGE = (
    "💚 *{n} donors sent Rs. {amount}{today}.* JazakAllah to each of them.\n🔴 *Rs. {left} LEFT.* Only {ask} can finish it.\n🤲 You can save a life. Be the next one.",
    "✅ *Rs. {amount} came from {n} people{today}.* May Allah reward them.\n🔴 *Rs. {left} LEFT.* Just {ask} can finish it.\n🤲 You can save a life. Give today.",
    "💚 *{n} people gave Rs. {amount}{today}.* They did not wait.\n🔴 *Rs. {left} LEFT.* Only {ask} can finish it.\n🤲 Your share can save a life. Be next.",
)


def money(n):
    return f"{int(n):,}"


def ask(left):
    """How few people are still needed: "14 people giving Rs. 2,000" (a last small amount: "1 person giving Rs. 1,500")."""
    left = max(1, int(left or 0))
    if left <= 2000:
        return f"1 person giving Rs. {money(left)}"
    n = -(-left // 2000)
    return f"{n} people giving Rs. 2,000"


def _raw(store):
    raw = store.get(KEY) if store else None
    return raw if isinstance(raw, dict) else {}


def _clean(text, size=200):
    return re.sub(r"\s+", " ", str(text or "")).strip()[:size]


def _amount(value):
    try:
        n = int(re.sub(r"[^\d]", "", str(value)) or 0)
    except ValueError:
        n = 0
    if not 0 < n <= 10_000_000:
        raise ValueError("Type the amount (Rs.).")
    return n


def shots(store, now=None):
    """[{id, amount, at, line, sent}] the screenshots of the last 3 days, oldest first."""
    now = now or time.time()
    out = []
    for s in _raw(store).get("shots") or []:
        if (
            isinstance(s, dict)
            and _ID.fullmatch(str(s.get("id") or ""))
            and now - float(s.get("at") or 0) < STOP_AFTER
        ):
            out.append(s)
    return out[-MAX:]


def _save(store, **change):
    store.put(KEY, {**_raw(store), **change})


def mode(store):
    m = _raw(store).get("mode")
    return m if m in MODES else "collage"


def ours(store):
    return [n for n in _raw(store).get("ours") or [] if isinstance(n, str)]


def _norm_name(name):
    return re.sub(r"[^a-z]", "", str(name or "").lower())


def is_ours(store, name):
    key = _norm_name(name)
    return bool(key) and any(_norm_name(n) == key for n in ours(store))


def add(store, data_url, amount, tid="", now=None):
    """Save one blurred screenshot with its amount. Refuses the same payment twice."""
    now = now or time.time()
    amount = _amount(amount)
    if not isinstance(data_url, str) or not any(
        data_url.startswith("data:" + m + ";base64,") for m in IMAGES
    ):
        raise ValueError("Choose a screenshot (JPEG, PNG or WebP).")
    rows = shots(store, now)
    if len(rows) >= MAX:
        raise ValueError("You have 20 proofs. Remove one to add another.")
    tid_key = (
        hashlib.sha256(re.sub(r"\W", "", str(tid)).upper().encode()).hexdigest()[:24]
        if _clean(tid)
        else ""
    )
    pic_key = hashlib.sha256(data_url.encode()).hexdigest()[:24]
    for s in _raw(store).get("shots") or []:
        if isinstance(s, dict) and (
            (tid_key and s.get("tid") == tid_key) or s.get("pic") == pic_key
        ):
            raise ValueError("This payment is already added.")
    ident = batch_media.save(store, data_url)
    row = {
        "id": ident,
        "amount": amount,
        "at": now,
        "tid": tid_key,
        "pic": pic_key,
        "line": "",
        "sent": {},
    }
    _save(store, shots=rows + [row], collage=None)
    return ident


def _find(store, ident, now=None):
    rows = shots(store, now)
    at = next((i for i, s in enumerate(rows) if s["id"] == ident), None)
    if at is None:
        raise ValueError("That proof is gone. Open the page again.")
    return rows, at


def set_amount(store, ident, amount):
    rows, at = _find(store, ident)
    rows[at] = {**rows[at], "amount": _amount(amount)}
    _save(store, shots=rows)


def _text(value, size=700):
    """The owner's whole caption: every word editable, line breaks kept."""
    t = str(value or "").replace("\r\n", "\n").replace("\r", "\n")
    t = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", t)
    t = "\n".join(re.sub(r"[ \t]+", " ", ln).strip() for ln in t.split("\n"))
    return re.sub(r"\n{3,}", "\n\n", t).strip()[:size]


def _template(text, rows, left, now):
    """The owner's wording with today's numbers turned back into places to fill, so a new proof still counts right
    (donors, amount, left, today). A number they typed over stays exactly as they typed it."""
    total, rest = money(sum(s["amount"] for s in rows)), money(left or 0)
    text = text.replace(ask(left or 0), "{ask}")
    text = re.sub(
        r"(?<![\d,{])" + str(len(rows)) + r"(?![\d,}])(?=\s+(?:donors?|people|persons?)\b)",
        "{n}",
        text,
    )
    seen = []

    def number(m):
        word = m.group(0)
        if word == total and "amount" not in seen:
            seen.append("amount")
            return "{amount}"
        if word == rest and "left" not in seen:
            seen.append("left")
            return "{left}"
        return word

    text = re.sub(r"(?<![\d,{])\d[\d,]*\d(?![\d,}])|(?<![\d,{])\d(?![\d,}])", number, text)
    if all(now - float(s["at"]) < DAY for s in rows):
        text = re.sub(r" today\b", "{today}", text, count=1)
    return text


def set_text(store, ident, text, jid, left, now=None):
    """Change the whole caption (the words, the emojis, the numbers) for one proof (ident) or for the collage (ident
    empty). Empty = back to the automatic wording. The line added under it before is part of the text now."""
    now = now or time.time()
    text = _text(text)
    if text:
        nxt = due(store, jid, left, now)
        rows = [s for s in shots(store, now) if ident and s["id"] == ident]
        if not ident and nxt:
            rows = [s for s in shots(store, now) if s["id"] in nxt["of"]]
        if rows:
            text = _template(text, rows, left, now)
    if not ident:
        return _save(store, text=text, line="")
    rows, at = _find(store, ident)
    rows[at] = {**rows[at], "text": text, "line": ""}
    _save(store, shots=rows)


def set_line(store, ident, text):
    """The owner's own line under the caption: for one proof (ident) or for the collage (ident empty)."""
    text = _clean(text, 160)
    if not ident:
        return _save(store, line=text)
    rows, at = _find(store, ident)
    rows[at] = {**rows[at], "line": text}
    _save(store, shots=rows)


def remove(store, ident):
    rows, at = _find(store, ident)
    _save(store, shots=rows[:at] + rows[at + 1 :], collage=None)


def waiting(store, jid, now=None):
    """The proofs this group has not had yet, oldest first."""
    return [s for s in shots(store, now) if str(jid) not in (s.get("sent") or {})]


def collage_needs(store, jid, now=None):
    """The 2 to 4 newest waiting proofs the collage should show (the phone builds the picture), or []."""
    rows = waiting(store, jid, now)[-4:]
    return [s["id"] for s in rows] if len(rows) >= 2 else []


def set_collage(store, of, data_url, jid, now=None):
    """The collage picture the phone made for these proofs."""
    if not isinstance(of, list) or of != collage_needs(store, jid, now):
        raise ValueError("The proofs changed. Open the page again.")
    if not isinstance(data_url, str) or not data_url.startswith("data:image/jpeg;base64,"):
        raise ValueError("The collage could not be made.")
    ident = batch_media.save(store, data_url)
    _save(store, collage={"id": ident, "of": of})


def _caption(rows, left, line, count, now, own=""):
    total = sum(s["amount"] for s in rows)
    today = " today" if all(now - float(s["at"]) < DAY for s in rows) else ""
    vals = {
        "amount": money(total),
        "left": money(left),
        "n": len(rows),
        "today": today,
        "ask": ask(left),
    }
    if own:  # the owner's own wording: only these four places are filled
        text = own
        for key, val in vals.items():
            text = text.replace("{" + key + "}", str(val))
    else:
        words = COLLAGE if len(rows) > 1 else SINGLE
        text = words[count % len(words)].format(**vals)
    return text + ("\n" + line if line else "")


def due(store, jid, left, now=None):
    """What goes with this group's next post: {"id", "of", "caption"} or None."""
    now = now or time.time()
    if not store or left is None or int(left) <= 0:
        return None
    rows = waiting(store, jid, now)
    if not rows:
        return None
    raw = _raw(store)
    count = int(raw.get("count") or 0)
    collage = raw.get("collage") if isinstance(raw.get("collage"), dict) else None
    by = {s["id"]: s for s in rows}
    if (
        mode(store) == "collage"
        and collage
        and collage.get("of")
        and all(i in by for i in collage["of"])
    ):
        picked = [by[i] for i in collage["of"]]
        return {
            "id": collage["id"],
            "of": collage["of"],
            "caption": _caption(
                picked, left, raw.get("line") or "", count, now, raw.get("text") or ""
            ),
        }
    first = rows[0]
    return {
        "id": first["id"],
        "of": [first["id"]],
        "caption": _caption(
            [first], left, first.get("line") or "", count, now, first.get("text") or ""
        ),
    }


def sent(store, jid, proof, code):
    """After the send: SUCCESS = sent; an unclear answer = also never again (it may have gone); ERROR = try next post."""
    if code == "ERROR" or not store:
        return
    raw = _raw(store)
    rows = []
    for s in raw.get("shots") or []:
        if isinstance(s, dict) and s.get("id") in proof["of"]:
            s = {
                **s,
                "sent": {
                    **(s.get("sent") or {}),
                    str(jid): "ok" if code == "SUCCESS" else "unsure",
                },
            }
        rows.append(s)
    store.put(KEY, {**raw, "shots": rows, "count": int(raw.get("count") or 0) + 1})


def saved(store, ident):
    """The attachment id of a proof or the current collage (for the page), or None."""
    raw = _raw(store)
    if any(s["id"] == ident for s in shots(store)):
        return ident
    collage = raw.get("collage")
    return ident if isinstance(collage, dict) and collage.get("id") == ident else None


def view(store, jid, left, now=None):
    now = now or time.time()
    nxt = due(store, jid, left, now)
    raw = _raw(store)
    collage = raw.get("collage") if isinstance(raw.get("collage"), dict) else None
    if left is not None and int(left) <= 0:
        stop = "Rs. 0 left: proofs stop."
    elif not shots(store, now):
        stop = ""
    elif not nxt:
        stop = "Every proof went to the group."
    else:
        stop = ""
    return {
        "shots": [
            {
                "id": s["id"],
                "amount": s["amount"],
                "age_h": int((now - float(s["at"])) // 3600),
                "line": s.get("line") or "",
                "text": s.get("text") or "",
                "caption": _caption(
                    [s],
                    left or 0,
                    s.get("line") or "",
                    int(raw.get("count") or 0),
                    now,
                    s.get("text") or "",
                ),
                "sent": str(jid) in (s.get("sent") or {}),
            }
            for s in shots(store, now)
        ],
        "mode": mode(store),
        "line": raw.get("line") or "",
        "text": raw.get("text") or "",
        "ours": ours(store),
        "collage_needs": collage_needs(store, jid, now),
        "collage": collage,
        "next": nxt,
        "left": left,
        "stop": stop,
        "max": MAX,
    }


def act(store, body, jid, left, now=None):
    op = body.get("action")
    if op == "add":
        if body.get("receiver") and not is_ours(store, body["receiver"]):
            raise ValueError("Say first if this account is ours.")
        add(store, body.get("data"), body.get("amount"), body.get("tid") or "", now)
    elif op == "amount":
        set_amount(store, body.get("id"), body.get("amount"))
    elif op == "line":
        set_line(store, body.get("id") or "", body.get("text"))
    elif op == "text":
        set_text(store, body.get("id") or "", body.get("text"), jid, left, now)
    elif op == "remove":
        remove(store, body.get("id"))
    elif op == "mode":
        if body.get("value") not in MODES:
            raise ValueError("Choose Collage or One by one.")
        _save(store, mode=body["value"])
    elif op == "collage":
        set_collage(store, body.get("of"), body.get("data"), jid, now)
    elif op == "ours":
        name = _clean(body.get("name"), 80)
        if not _norm_name(name):
            raise ValueError("No name to save.")
        if not is_ours(store, name):
            _save(store, ours=(ours(store) + [name])[-20:])
    else:
        raise ValueError("Unknown action.")
    return view(store, jid, left, now)
