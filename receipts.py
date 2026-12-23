"""Donation receipts (More -> Receipt): the owner fills a few fields, sees the receipt and sends it to the donor.

Every receipt is saved by itself while it is typed, with its own random number (GL-482731, never used twice). The page
draws the picture; here are the record, the number, the checks and the one send.

Money rules: a receipt says "Received", so it goes only after the owner said the money is in the account
(`checked`). The same transaction ID, or the same person, amount and day, is pointed out before a send. A receipt goes
once; an unclear answer from WhatsApp is never sent again by itself. A receipt that went out can no longer be changed:
it is cancelled (kept in the list) and a new one is made.
"""

import datetime
import re
import secrets
import threading
import time
import uuid

import batch_media

MONTHS = "receipt_months"  # ["2026-12", ...] the months that have receipts
MONTH = "receipts_"  # + "2026-12": {id: receipt}
PHOTOS = (
    "receipt_photos"  # {name key: attachment id} the child's photo, remembered for the next receipt
)
METHODS = ("", "Easypaisa", "JazzCash", "Bank", "Cash")
MAX_AMOUNT = 10_000_000
SHOWN = 200
BOOT = uuid.uuid4().hex
LOCK = threading.RLock()
PKT = datetime.timezone(datetime.timedelta(hours=5))
_ID = re.compile("[a-f0-9]{32}")
_NUMBER = re.compile(r"GL-\d{6}")
FREE = ("draft", "shared")  # not sent by WhatsApp yet


def _need(store):
    if not store:
        raise ValueError("Storage is unavailable. The receipt was not saved.")
    return store


def _today(now=None):
    return datetime.datetime.fromtimestamp(now or time.time(), PKT).date()


def _clean(text, size):
    return re.sub(r"\s+", " ", str(text or "")).strip()[:size]


def name_key(name):
    return re.sub(r"\W+", " ", str(name or "").casefold()).strip()


def _months(store):
    raw = store.get(MONTHS)
    return [m for m in raw if isinstance(m, str)] if isinstance(raw, list) else []


def _month(store, month):
    raw = store.get(MONTH + month)
    return raw if isinstance(raw, dict) else {}


def _all(store):
    """Every receipt, newest first. A send that was cut off by a restart is unclear, never "not sent"."""
    rows = [r for m in _months(store) for r in _month(store, m).values() if isinstance(r, dict)]
    for r in rows:
        if r.get("state") == "sending" and r.get("boot") != BOOT:
            r["state"] = "uncertain"
    return sorted(rows, key=lambda r: r.get("created") or 0, reverse=True)


def _find(store, ident):
    return next((r for r in _all(store) if r["id"] == ident), None)


def _put(store, row):
    month = row["month"]
    rows = _month(store, month)
    rows[row["id"]] = row
    store.put(MONTH + month, rows)
    months = _months(store)
    if month not in months:
        store.put(MONTHS, [*months, month])


def new_number(store, wanted=""):
    """A random number no receipt has. The page shows one before the first save; it is kept when still free."""
    used = {r.get("number") for r in _all(store)}
    if _NUMBER.fullmatch(str(wanted or "")) and wanted not in used:
        return wanted
    while True:
        number = f"GL-{secrets.randbelow(900_000) + 100_000}"
        if number not in used:
            return number


def _tid(value):
    return re.sub(r"\W", "", str(value or "")).upper()


def _phone(value):
    from donor_book import normalize_phone

    try:
        return normalize_phone(value)
    except ValueError:
        return ""


def _who(row):
    return row.get("donor_id") or _phone(row.get("phone")) or name_key(row.get("name"))


def twin(rows, row):
    """Another receipt for what looks like the same payment: {number, why}, or None."""
    others = [r for r in rows if r["id"] != row["id"] and r.get("state") != "void"]
    tid = _tid(row.get("tid"))
    if len(tid) >= 4:
        hit = next((r for r in others if _tid(r.get("tid")) == tid), None)
        if hit:
            return {"number": hit["number"], "why": "id"}
    hit = next(
        (
            r
            for r in others
            if r.get("amount") == row.get("amount")
            and r.get("date") == row.get("date")
            and _who(r) == _who(row)
            and not (tid and _tid(r.get("tid")))  # two different transaction IDs: two payments
        ),
        None,
    )
    return {"number": hit["number"], "why": "same"} if hit else None


def _public(row):
    keep = (
        "id number name from for amount date made method tid donor_id photo state sent_at checked"
    )
    out = {k: row.get(k) for k in keep.split()}
    phone = str(row.get("phone") or "")
    out["phone"] = phone if row["state"] in FREE else ("…" + phone[-4:] if phone else "")
    out["note"] = row.get("note") or ""
    return out


def _sum(rows):
    return {"n": len(rows), "sum": sum(int(r.get("amount") or 0) for r in rows)}


def view(store, query=""):
    """The list (newest first; a search looks at every receipt), what was given today and this month, a free number
    for the next receipt and the saved photos. Only receipts that went to a donor count as given."""
    if not store:
        return {"items": [], "next": "", "photos": {}, "today": _sum([]), "month": _sum([])}
    with LOCK:
        rows = _all(store)
        given = [r for r in rows if r.get("state") in ("sent", "shared", "uncertain")]
        day = _today().isoformat()
        q = name_key(query)
        found = [
            r
            for r in rows
            if not q
            or any(q in name_key(r.get(k)) for k in ("name", "from", "for", "number", "tid"))
            or q.replace(" ", "") == str(r.get("amount"))
        ]
        return {
            "items": [_public(r) for r in found[:SHOWN]],
            "next": new_number(store),
            "photos": photos(store),
            "today": _sum([r for r in given if r.get("date") == day]),
            "month": _sum([r for r in given if str(r.get("date"))[:7] == day[:7]]),
        }


def save(store, body, now=None):
    """Save what is typed. The page makes the id, so a save sent twice is still one receipt."""
    now = now or time.time()
    _need(store)
    ident = str(body.get("id") or "")
    if not _ID.fullmatch(ident):
        raise ValueError("Open a new receipt and try again.")
    name = _clean(body.get("name"), 60)
    if not name:
        raise ValueError("Type the donor's name.")
    amount = body.get("amount")
    if type(amount) is not int or not 0 < amount <= MAX_AMOUNT:
        raise ValueError("Type the amount (Rs.).")
    today = _today(now)
    try:
        date = datetime.date.fromisoformat(str(body.get("date") or today.isoformat()))
    except ValueError:
        raise ValueError("Choose the date.") from None
    if date > today:
        raise ValueError("The date is in the future.")
    method = body.get("method") or ""
    if method not in METHODS:
        raise ValueError("Choose how it was paid.")
    with LOCK:
        old = _find(store, ident)
        if old and old["state"] != "draft":
            raise ValueError("This receipt already went out. Use Fix a mistake.")
        row = {
            "id": ident,
            "number": old["number"] if old else new_number(store, body.get("number")),
            "month": old["month"] if old else today.isoformat()[:7],
            "created": old["created"] if old else now,
            "made": old["made"] if old else today.isoformat(),
            "state": "draft",
            "name": name,
            "from": _clean(body.get("from"), 60) or name,
            "for": _clean(body.get("for"), 60),
            "amount": amount,
            "date": date.isoformat(),
            "phone": _clean(body.get("phone"), 24),
            "donor_id": _clean(body.get("donor_id"), 64),
            "method": method,
            "tid": _clean(body.get("tid"), 40),
            "sends": (old or {}).get("sends", 0),
        }
        row["photo"] = photos(store).get(name_key(row["for"]), "")
        _put(store, row)
        return {"receipt": _public(row), "twin": twin(_all(store), row)}


def _ready(store, body):
    """The receipt that may go out now: the money was checked and it is not a second one for the same payment."""
    row = _find(_need(store), str(body.get("id") or ""))
    if not row:
        raise ValueError("This receipt is not saved yet. Try again.")
    if row["state"] == "void":
        raise ValueError("This receipt is cancelled.")
    if body.get("checked") is not True and not row.get("checked"):
        raise ValueError("Check that the money is in your account first.")
    same = twin(_all(store), row)
    if same and row["state"] == "draft" and body.get("twin_ok") is not True:
        raise ValueError(f"{same['number']} looks like the same payment.")
    return row


def shared(store, body, now=None):
    """The owner shared, saved or copied the picture: it is out, so it is locked and counted."""
    with LOCK:
        row = _ready(store, body)
        row["checked"] = row.get("checked") or now or time.time()
        if row["state"] == "draft":
            row["state"] = "shared"
        _put(store, row)
        return {"receipt": _public(row)}


def void(store, body):
    with LOCK:
        row = _find(_need(store), str(body.get("id") or ""))
        if not row:
            raise ValueError("This receipt is not there any more.")
        if row["state"] == "sending":
            raise ValueError("It is being sent now. Try again in a moment.")
        row["state"] = "void"
        _put(store, row)
        return {"receipt": _public(row)}


def caption(row):
    lines = [
        f"JazakAllah khair, {row['from']}. 💚",
        "",
        f"We received your *Rs {row['amount']:,}*" + (f" for {row['for']}." if row["for"] else "."),
        f"Your receipt: *{row['number']}*",
        "",
        "🤲 May Allah accept it from you.",
    ]
    return "\n".join(lines)


def send(app, body):
    """Send the picture to the donor, once. Not sent = it can be sent again; unclear = only when the owner says so."""
    store = _need(app.STORE)
    picture = body.get("picture")
    if not isinstance(picture, str) or not picture.startswith(
        ("data:image/jpeg;base64,", "data:image/png;base64,")
    ):
        raise ValueError("The picture is not ready. Try again.")
    with LOCK:
        row = _ready(store, body)
        before = row["state"]
        if before == "sending":
            raise ValueError("It is being sent now.")
        if before in ("sent", "uncertain") and body.get("again") is not True:
            raise ValueError(
                "It was already sent."
                if before == "sent"
                else "Check the WhatsApp chat first. It may have arrived."
            )
        phone = _phone(row.get("phone"))
        if not phone and row.get("donor_id"):
            donor = app.donors().book.resolve(row["donor_id"])
            phone = (donor.get("phone") or "") if donor["id"] == row["donor_id"] else ""
        if not phone:
            raise ValueError("Add the donor's WhatsApp number.")
        turn = int(row.get("sends") or 0) + 1
        media = batch_media.save(store, picture)
        if not store.claim(f"receipt_send_{row['id']}_{turn}", {"at": time.time()}):
            raise ValueError("It is being sent now.")
        row.update(state="sending", boot=BOOT, sends=turn, note="")
        row["checked"] = row.get("checked") or time.time()
        _put(store, row)
    state, note = "uncertain", "Not confirmed. Check the WhatsApp chat before you send it again."
    try:
        result = app.send_custom(
            {
                "target": "phone",
                "phone": phone,
                "message": caption(row),
                "attachment": media,
                "poster": False,
                "kind": "donation_receipt",
            }
        )
        if isinstance(result, dict) and result.get("code") == "SUCCESS":
            state, note = "sent", ""
    except (ValueError, app.SendStopped) as exc:  # refused before anything left the app
        state, note = before, "Not sent. " + (str(exc) or "Sending is stopped.")[:200]
    except Exception:
        pass
    finally:
        _forget(app, media)
        with LOCK:
            row = _find(store, row["id"]) or row
            row.update(state=state, note=note)
            if state == "sent":
                row["sent_at"] = time.time()
            _put(store, row)
    donated = False
    if state == "sent" and body.get("mark_donated") is True and row.get("donor_id"):
        donated = _mark_donated(app, row)
    return {"receipt": _public(row), "donated": donated}


def _forget(app, media):
    """The picture is drawn again from the record at any time: the sent copy is not kept."""
    try:
        path = batch_media.load(app.STORE, media, app.ATT)[0]
        app.STORE.put("batch_media_" + media, {})
        path.unlink(missing_ok=True)
    except Exception:
        pass


def _mark_donated(app, row):
    """Donated for this case, only when the owner chose it; a donor already marked keeps their amount."""
    try:
        book = app.donors().book
        if book.resolve(row["donor_id"]).get("donated"):
            return False
        book.update(row["donor_id"], donated=True, amount=row["amount"])
        return True
    except Exception:
        return False


def photos(store):
    raw = store.get(PHOTOS) if store else None
    return (
        {k: v for k, v in raw.items() if isinstance(v, str) and _ID.fullmatch(v)}
        if isinstance(raw, dict)
        else {}
    )


def set_photo(store, body):
    """The child's photo for this name, used on every next receipt for it. Older receipts keep the photo they had."""
    key = name_key(_clean(body.get("for"), 60))
    if not key:
        raise ValueError("Type who it is for first.")
    picture = body.get("picture")
    if not isinstance(picture, str) or not picture.startswith("data:image/jpeg;base64,"):
        raise ValueError("Choose a photo.")
    ident = batch_media.save(_need(store), picture)
    with LOCK:
        store.put(PHOTOS, {**photos(store), key: ident})
        return {"photos": photos(store)}


def photo_id(store, ident):
    """An id the page may open: a saved child's photo or one on a receipt; anything else is refused."""
    if not store or not _ID.fullmatch(str(ident or "")):
        return None
    if ident in photos(store).values() or any(r.get("photo") == ident for r in _all(store)):
        return ident
    return None


def act(app, body):
    action = body.get("action")
    if action == "save":
        return save(app.STORE, body)
    if action == "send":
        return send(app, body)
    if action == "shared":
        return shared(app.STORE, body)
    if action == "void":
        return void(app.STORE, body)
    if action == "photo":
        return set_photo(app.STORE, body)
    raise ValueError("Unknown receipt action.")
