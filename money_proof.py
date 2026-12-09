"""Money proof: payment screenshots shown to a group so others see people are giving.

The phone reads each screenshot (amount, transaction ID, who received it), blurs the sender's name and number and
sends only the blurred picture; the clear one never leaves the phone. Here it is kept with its amount.

A proof rides on the next group post (sent just before it, so a later post does not push it up), once per group,
marked sent only when WhatsApp confirms (an unclear answer is never sent twice). Collage: 2 to 4 waiting proofs go
as one picture the phone made; One by one: one proof per post, oldest first. Older than 24 h drops "today", older
than 3 days stops, and at Rs 0 left no proof goes. The caption is fixed wording; the amount left is read at send time.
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

SINGLE = (
    "💚 *Rs. {amount} just came in{today}.* JazakAllah to this donor.\n🔴 *Rs. {left} LEFT.* Your share can finish it.",
    "✅ *Someone sent Rs. {amount}{today}.* May Allah reward them.\n🔴 *Rs. {left} LEFT.* Be the next one.",
    "💚 *Rs. {amount} received{today}.* Every rupee goes to the patient.\n🔴 *Rs. {left} LEFT.*",
)
COLLAGE = (
    "💚 *{n} donors sent Rs. {amount}{today}.* JazakAllah to each of them.\n🔴 *Rs. {left} LEFT.* Your share can finish it.",
    "✅ *Rs. {amount} came from {n} people{today}.* May Allah reward them.\n🔴 *Rs. {left} LEFT.* Be the next one.",
)


def money(n):
    return f"{int(n):,}"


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


def _caption(rows, left, line, count, now):
    total = sum(s["amount"] for s in rows)
    today = " today" if all(now - float(s["at"]) < DAY for s in rows) else ""
    words = COLLAGE if len(rows) > 1 else SINGLE
    text = words[count % len(words)].format(
        amount=money(total), left=money(left), n=len(rows), today=today
    )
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
            "caption": _caption(picked, left, raw.get("line") or "", count, now),
        }
    first = rows[0]
    return {
        "id": first["id"],
        "of": [first["id"]],
        "caption": _caption([first], left, first.get("line") or "", count, now),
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
                "sent": str(jid) in (s.get("sent") or {}),
            }
            for s in shots(store, now)
        ],
        "mode": mode(store),
        "line": raw.get("line") or "",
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
