"""Stats: what happened to each donor DM of a case (arrived, seen, reacted, replied, donated), the numbers the owner
types by hand, and the total a case needs. Nothing here ever sends anything.

"Seen", reactions and replies come from the WhatsApp gateway's webhook (server.py /wa-hook), so they exist only from the
day this went live. Who was messaged and who donated come from the donor list, so old cases have those too."""

import datetime
import hashlib
import hmac
import threading
import time
import uuid

KEY = "donor_stats"
ZONE = datetime.timezone(datetime.timedelta(hours=5))
CASES_KEPT = 20
PEOPLE_PER_CASE = 4000
IDS_PER_PERSON = 6
ANSWER_WINDOW = 14 * 86400  # a reply or reaction later than this belongs to no message
ARRIVE_WAIT = 86400  # no delivery tick after a day = did not arrive
FEW = 20  # fewer messaged than this is too few to compare
FIELDS = ("messaged", "donated", "replied", "reacted", "left_seen", "not_arrived", "stopped")
PERIODS = (3, 7)
BARS = 8  # days drawn, today included


def _digits(jid):
    """The phone number behind a WhatsApp address ("92300…@s.whatsapp.net", with or without a device part)."""
    text = str(jid or "")
    if text.endswith("@lid"):
        return ""
    head = text.split("@")[0].split(":")[0]
    return head if head.isdigit() else ""


def _lid(jid):
    text = str(jid or "")
    return text.split("@")[0].split(":")[0] + "@lid" if text.endswith("@lid") else ""


def _when(value, fallback):
    try:
        return datetime.datetime.fromisoformat(str(value).replace("Z", "+00:00")).timestamp()
    except (TypeError, ValueError, OverflowError):
        return fallback


def day_of(at):
    return datetime.datetime.fromtimestamp(at, ZONE).date()


def _number(value, words, top=100_000):
    if value in (None, ""):
        return 0
    if type(value) is bool:
        raise ValueError(words)
    try:
        number = int(str(value).replace(",", "").strip())
    except (TypeError, ValueError, OverflowError):
        raise ValueError(words) from None
    if not 0 <= number <= top:
        raise ValueError(words)
    return number


def clean_entry(raw, today):
    """A typed row, checked. Refusals are in words the owner can read."""
    if not isinstance(raw, dict):
        raise ValueError("Type the numbers first.")
    entry = {k: _number(raw.get(k), "Use whole numbers only.") for k in FIELDS}
    entry["rupees"] = _number(raw.get("rupees"), "Use whole rupees only.", 100_000_000)
    try:
        day = datetime.date.fromisoformat(str(raw.get("day") or today.isoformat()))
    except ValueError:
        raise ValueError("Choose the day.") from None
    if day > today:
        raise ValueError("The day cannot be in the future.")
    entry["day"] = day.isoformat()
    if not entry["messaged"]:
        raise ValueError("Type how many were messaged.")
    if (
        sum(entry[k] for k in ("replied", "reacted", "left_seen", "not_arrived"))
        > entry["messaged"]
    ):
        raise ValueError(
            "Replied, Reacted, Left on seen and Did not arrive add up to more than Messaged."
        )
    if entry["donated"] > entry["messaged"] or entry["stopped"] > entry["messaged"]:
        raise ValueError("A number is bigger than Messaged.")
    custom = []
    for row in (raw.get("custom") if isinstance(raw.get("custom"), list) else [])[:3]:
        if not isinstance(row, dict):
            continue
        name = " ".join(str(row.get("name") or "").split())[:30]
        count = _number(row.get("n"), "Use whole numbers only.")
        if name:
            custom.append({"name": name, "n": count})
    entry["custom"] = custom
    return entry


class DonorStats:
    def __init__(self, store, clock=time.time, delay=5.0):
        self.store = store
        self.clock = clock
        self.delay = delay  # events come in bursts: one write after them, not one for each
        self.lock = threading.RLock()
        self._data = None
        self._ids = None
        self._timer = None

    # --- storage
    def data(self):
        with self.lock:
            if self._data is None:
                raw = self.store.get(KEY) if self.store else None
                self._data = raw if isinstance(raw, dict) else {}
                for name, empty in (
                    ("sends", {}),
                    ("totals", {}),
                    ("lids", {}),
                    ("hand", []),
                ):
                    if not isinstance(self._data.get(name), type(empty)):
                        self._data[name] = empty
            return self._data

    def flush(self):
        with self.lock:
            if self._timer:
                self._timer.cancel()
                self._timer = None
            if self.store and self._data is not None:
                self.store.put(KEY, self._data)

    def _later(self):
        if not self.delay:
            return self.flush()
        if not self._timer:
            self._timer = threading.Timer(self.delay, self.flush)
            self._timer.daemon = True
            self._timer.start()

    def secret(self):
        """The key the gateway signs its events with. Made once and kept."""
        with self.lock:
            data = self.data()
            if not data.get("secret"):
                data["secret"] = uuid.uuid4().hex + uuid.uuid4().hex
                self.flush()
            return data["secret"]

    # --- what happened
    def _index(self):
        if self._ids is None:
            self._ids = {
                ident: (case, phone)
                for case, people in self.data()["sends"].items()
                for phone, row in people.items()
                for ident in row.get("i", [])
            }
        return self._ids

    def sent(self, case, phone, message_id=None):
        """A donor DM of this case went. The first send is the one that counts."""
        phone = str(phone or "")
        if not case or not phone.isdigit():
            return
        with self.lock:
            sends = self.data()["sends"]
            people = sends.setdefault(str(case), {})
            row = people.get(phone)
            if row is None:
                if len(people) >= PEOPLE_PER_CASE:
                    return
                row = people[phone] = {"t": round(self.clock())}
                while len(sends) > CASES_KEPT:  # the oldest case goes first
                    sends.pop(next(iter(sends)))
                    self._ids = None
            if message_id and isinstance(message_id, str):
                ids = row.setdefault("i", [])
                if message_id not in ids and len(ids) < IDS_PER_PERSON:
                    ids.append(message_id)
                    self._index()[message_id] = (str(case), phone)
            self._later()

    def _latest(self, phones, at):
        """The newest message to any of these numbers from before `at`."""
        best = None
        for people in self.data()["sends"].values():
            for phone in phones:
                row = people.get(phone)
                if row and row["t"] <= at + 30 and at - row["t"] <= ANSWER_WINDOW:
                    if best is None or row["t"] > best["t"]:
                        best = row
        return best

    def _row(self, ident):
        found = self._index().get(ident)
        return self.data()["sends"].get(found[0], {}).get(found[1]) if found else None

    def event(self, body):
        """One event from the gateway. Anything that is not about a person's own chat is ignored."""
        if not isinstance(body, dict) or not isinstance(body.get("payload"), dict):
            return
        kind, p = body.get("event"), body["payload"]
        if kind not in ("message", "message.reaction", "message.ack"):
            return
        chat = str(p.get("chat_id") or "")
        if p.get("is_from_me") is True or chat.endswith(("@g.us", "@newsletter", "@broadcast")):
            return
        own = _digits(body.get("device_id"))
        if own and _digits(p.get("from")) == own:  # the owner's own phone read something
            return
        now = self.clock()
        at = min(_when(p.get("timestamp") or body.get("timestamp"), now), now + 60)
        lids = [x for x in (_lid(chat), _lid(p.get("from")), _lid(p.get("from_lid"))) if x]
        with self.lock:
            data = self.data()
            phones = [x for x in (_digits(p.get("from")), _digits(chat)) if x]
            phones += [data["lids"][x] for x in lids if x in data["lids"]]
            changed = False
            if kind == "message.ack":
                receipt = p.get("receipt_type")
                if receipt not in ("delivered", "read", "played"):
                    return
                if at - data.get("last_ack", 0) > 30:
                    data["last_ack"] = round(at)
                    changed = True
                ids = p.get("ids") if isinstance(p.get("ids"), list) else []
                rows = []
                for ident in ids[:200]:
                    if isinstance(ident, str) and (row := self._row(ident)) is not None:
                        rows.append(row)
                        for lid in lids:  # their replies may come from this hidden address
                            if len(data["lids"]) < 4000:
                                data["lids"][lid] = self._index()[ident][1]
                if not rows:  # a message saved without its id: matched by the chat
                    row = self._latest(phones, at)
                    if row is not None and not row.get("i"):
                        rows.append(row)
                for row in rows:
                    for key in ("d",) if receipt == "delivered" else ("d", "r"):
                        if not row.get(key):
                            row[key] = round(at)
                            changed = True
            else:
                if kind == "message.reaction" and not p.get("reaction"):
                    return  # a reaction taken back
                row = None
                if kind == "message.reaction":
                    row = self._row(str(p.get("reacted_message_id") or ""))
                if row is None:
                    row = self._latest(phones, at)
                key = "e" if kind == "message.reaction" else "p"
                if row is not None and not row.get(key):
                    row[key] = round(at)
                    changed = True
            if changed:
                self._later()

    # --- what the owner types
    def add(self, case, raw, ident=None):
        entry = clean_entry(raw, day_of(self.clock()))
        with self.lock:
            hand = self.data()["hand"]
            if ident:
                old = next((x for x in hand if x["id"] == ident), None)
                if not old:
                    raise ValueError("Those numbers were not found.")
                old.update(entry)
            else:
                if len(hand) >= 500:
                    raise ValueError("Delete some old typed numbers first.")
                hand.append({"id": uuid.uuid4().hex[:12], "case": str(case), **entry})
            self.flush()

    def delete(self, ident):
        with self.lock:
            data = self.data()
            data["hand"] = [x for x in data["hand"] if x["id"] != ident]
            self.flush()

    def set_total(self, case, total, left):
        total = _number(total, "Type the total in rupees.", 100_000_000)
        with self.lock:
            totals = self.data()["totals"]
            if not total:
                totals.pop(str(case), None)
            elif total < left:
                raise ValueError(
                    f"The total cannot be less than what is still left (Rs. {left:,})."
                )
            else:
                totals[str(case)] = total
            self.flush()


# --- the WhatsApp gateway
EVENTS = "message,message.reaction,message.ack"


def signed(raw, header, secret):
    """True only for a body the gateway signed with our key."""
    if not secret or not isinstance(header, str):
        return False
    want = "sha256=" + hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
    return hmac.compare_digest(want.encode(), header.encode("utf-8", "replace"))


def connect(url, secret, get, patch):
    """Ask the gateway to report this device's events to us. True = it does. A webhook somebody else set is left
    alone. get() reads the device's webhook, patch(body) writes it."""
    now = get() or {}
    have = now.get("webhook_url") or ""
    if have and have != url:
        return False
    want = {"webhook_url": url, "webhook_secret": secret, "webhook_events": EVENTS}
    if any(now.get(k) != v for k, v in want.items()):
        patch(want)
    return True


# --- the numbers


def _empty():
    return dict.fromkeys(
        (*FIELDS, "known", "saw", "answered", "answered_no_gift", "not_seen", "rupees"), 0
    )


def _person(mark, row, now, last_ack):
    """One messaged donor as flags."""
    row = row or {}
    flags = {k: bool(row.get(k)) for k in ("d", "r", "e", "p")}
    sent = row.get("t")
    tracked = bool(sent) and (any(flags.values()) or last_ack >= sent - 30)
    saw = flags["r"] or flags["e"] or flags["p"]
    stamp = sent or mark.get("last_sent_at") or 0
    return {
        "at": stamp,
        "tracked": tracked,
        "saw": saw,
        "replied": flags["p"],
        "reacted": flags["e"] and not flags["p"],
        "answered": flags["p"] or flags["e"],
        "donated": bool(mark.get("donated")),
        "not_arrived": tracked and not any(flags.values()) and now - sent > ARRIVE_WAIT,
        "seen_at": row.get("r"),
        "stopped": False,
    }


def _state(person):
    """The one list this person is in, or "" when there is nothing to follow up."""
    if not person["tracked"]:
        return ""
    if person["not_arrived"]:
        return "not_arrived"
    if not person["saw"]:
        return "not_seen"
    if not person["answered"]:
        return "left_seen"
    return "" if person["donated"] else "answered_no_gift"


def _count(people, hand):
    total = _empty()
    for person in people:
        total["messaged"] += 1
        total["donated"] += person["donated"]
        total["stopped"] += person["stopped"]
        if not person["tracked"]:
            continue
        total["known"] += 1
        for key in ("saw", "answered", "replied", "reacted"):
            total[key] += person[key]
        state = _state(person)
        if state:
            total[state] += 1
    for entry in hand:
        answered = entry["replied"] + entry["reacted"]
        saw = answered + entry["left_seen"]
        for key in FIELDS:
            total[key] += entry[key]
        total["rupees"] += entry["rupees"]
        total["known"] += entry["messaged"]
        total["saw"] += saw
        total["answered"] += answered
        total["answered_no_gift"] += max(0, answered - entry["donated"])
        total["not_seen"] += entry["messaged"] - saw - entry["not_arrived"]
    return total


def _of_100(part, base):
    return round(100 * part / base) if base else None


def _rates(counts):
    return {
        "saw": _of_100(counts["saw"], counts["known"]),
        "answered": _of_100(counts["answered"], counts["known"]),
        "donated": _of_100(counts["donated"], counts["messaged"]),
    }


def _verdict(now, before):
    """Better, worse or the same, from who answered and who donated."""
    if now["messaged"] < FEW or before["messaged"] < FEW:
        return "few"
    a, b = _rates(now), _rates(before)
    change = sum(a[k] - b[k] for k in ("answered", "donated") if None not in (a[k], b[k]))
    return "better" if change >= 4 else "worse" if change <= -4 else "same"


def _between(people, hand, first, last):
    rows = [p for p in people if p["at"] and first <= day_of(p["at"]) <= last]
    typed = [e for e in hand if first.isoformat() <= e["day"] <= last.isoformat()]
    return _count(rows, typed)


def _best_hour(people):
    """The two hours of the day whose messages got the most answers. Silent until two such hours can be compared."""
    buckets = {}
    for person in people:
        if person["tracked"]:
            hour = datetime.datetime.fromtimestamp(person["at"], ZONE).hour // 2 * 2
            sent, answered = buckets.get(hour, (0, 0))
            buckets[hour] = (sent + 1, answered + person["answered"])
    usable = {h: _of_100(a, s) for h, (s, a) in buckets.items() if s >= 10}
    if len(usable) < 2 or not max(usable.values()):
        return None
    best = max(usable, key=lambda h: usable[h])
    return {"from": best, "of100": usable[best]}


def view(data, cases, donors, opted_out, now):
    """Everything the page shows.

    cases: [{id, name, created_at, current, left, marks: {donor id: the case's marks}}]
    donors: {donor id: {name, phone}} of the people still in the list
    opted_out(phone): True when this person asked not to be messaged (only asked for the open case)."""
    last_ack = data.get("last_ack", 0)
    today = day_of(now)
    current = next((c for c in cases if c["current"]), None)
    if current is None:
        raise ValueError("No case is open.")

    def people_of(case, ask):
        sends = data["sends"].get(case["id"], {})
        out = []
        for ident, mark in case["marks"].items():
            donor = donors.get(ident)
            if donor is None or not (mark.get("dm_sent") or mark.get("delivery") == "Sent"):
                continue
            person = _person(mark, sends.get(donor["phone"]), now, last_ack)
            person.update(id=ident, name=donor["name"], amount=float(mark.get("amount") or 0))
            if ask and donor["phone"]:
                person["stopped"] = bool(opted_out(donor["phone"]))
            out.append(person)
        return out

    def hand_of(case):
        return [e for e in data["hand"] if e["case"] == case["id"]]

    everyone = {c["id"]: people_of(c, c["current"]) for c in cases}
    people, hand = everyone[current["id"]], hand_of(current)

    # This case: people messaged before today have had time to answer
    settled = [p for p in people if not p["at"] or day_of(p["at"]) < today]
    old_hand = [e for e in hand if e["day"] < today.isoformat()]
    early = not settled and not old_hand
    base = people if early else settled
    counts = _count(base, hand if early else old_hand)
    later = 0 if early else len(people) - len(settled)

    custom = {}
    for entry in hand:
        for row in entry.get("custom", []):
            custom[row["name"]] = custom.get(row["name"], 0) + row["n"]

    def money(case, found, typed):
        total = data["totals"].get(case["id"])
        marked = sum(p["amount"] for p in found if p["donated"]) + sum(e["rupees"] for e in typed)
        if total and case["left"] is not None:
            return max(0, total - case["left"]), total
        return (round(marked) or None), total

    table = []
    for case in sorted(cases, key=lambda c: -c["created_at"]):
        found, typed = everyone[case["id"]], hand_of(case)
        whole = _count(found, typed)
        if not whole["messaged"] and not case["current"]:
            continue
        table.append(
            {
                "id": case["id"],
                "name": case["name"],
                "current": case["current"],
                "created_at": case["created_at"],
                "messaged": whole["messaged"],
                "raised": money(case, found, typed)[0],
                "rates": _rates(whole),
                "known": whole["known"],
            }
        )
    previous = next(
        (
            row
            for row in table
            if row["created_at"] < current["created_at"] and row["messaged"] >= FEW
        ),
        None,
    )
    line = None
    if previous:
        line = {"name": previous["name"], **previous["rates"]}
        if previous["known"] < FEW:
            line["saw"] = line["answered"] = None

    periods = {}
    for days in PERIODS:
        first = today - datetime.timedelta(days=days)
        span = (people, hand, first, today - datetime.timedelta(days=1))
        recent = _between(*span)
        before = _between(
            people,
            hand,
            first - datetime.timedelta(days=days),
            first - datetime.timedelta(days=1),
        )
        periods[str(days)] = {
            "verdict": _verdict(recent, before),
            "rates": _rates(recent),
            "before": _rates(before),
            "messaged": recent["messaged"],
        }
    bars = []
    for back in range(BARS - 1, -1, -1):
        day = today - datetime.timedelta(days=back)
        got = _between(people, hand, day, day)
        bars.append(
            {"day": day.isoformat(), "messaged": got["messaged"], "answered": got["answered"]}
        )

    lists = {k: [] for k in ("not_seen", "not_arrived", "left_seen", "answered_no_gift", "stopped")}
    for person in sorted(base, key=lambda p: (-(p["at"] or 0), p["name"].lower())):
        row = {
            "id": person["id"],
            "name": person["name"],
            "at": person["at"] or None,
            "seen_at": person["seen_at"],
            "stopped": person["stopped"],
        }
        if state := _state(person):
            lists[state].append(row)
        if person["stopped"]:
            lists["stopped"].append(row)

    raised, total = money(current, people, hand)
    return {
        "today": today.isoformat(),
        "case": {"id": current["id"], "name": current["name"]},
        "money": {"raised": raised, "total": total, "left": current["left"]},
        "counts": counts,
        "rates": _rates(counts),
        "later": later,
        "early": early and bool(people),
        "untracked": len([p for p in base if not p["tracked"]]),
        "seen_works": bool(last_ack),
        "previous": line,
        "custom": [{"name": k, "n": v} for k, v in custom.items()],
        "lists": lists,
        "periods": periods,
        "bars": bars,
        "best_hour": _best_hour(people),
        "cases": table,
        "hand": [e for e in reversed(hand)],
    }


def gather(cases, book, left, phone_of):
    """The cases and donors as view() wants them, from the app's case list and donor book.
    left = what the open case still needs; phone_of = a saved number as WhatsApp writes it."""
    registry = cases._load()
    records = [r for r in book._load()["records"] if not r.get("deleted")]
    donors = {
        r["id"]: {"name": r["name"], "phone": phone_of(r["phone"]) if r.get("phone") else ""}
        for r in records
    }
    live = {r["id"]: r for r in records}
    out = []
    for case in registry["cases"]:
        current = case["id"] == registry["current"]
        snap = case.get("snapshot") or {}
        out.append(
            {
                "id": case["id"],
                "name": case["name"],
                "created_at": case.get("created_at") or 0,
                "current": current,
                "left": left if current else cases._summary(snap).get("left"),
                "marks": live if current else (snap.get("donors") or {}),
            }
        )
    return out, donors
