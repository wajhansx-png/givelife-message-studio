"""Stats: the numbers of each day and each case. Nothing here ever sends anything.

The app counts by itself: who got a donor DM, what each one did with it (answered, left on seen, not seen), who donated
and the money raised (every drop of the amount still left). The team adds only what they sent from their own phones: one
record per teammate and day, through a personal link. Everything is added together, nothing replaces anything.

"Seen" and answers come from the WhatsApp gateway's webhook (server.py /wa-hook). They, the day of a donation and the
money of a day exist only from the day the app began to keep them; before that a number is None, never 0."""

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
FIX_TIME = (
    3600  # changes of the amount this close together are one change (a typing mistake put right)
)
DAYS_SENT = 14  # finished days the page gets: a week and the week before
CASE_DAYS = 7  # days of a case drawn at once
TEAM_DAYS = 7  # a teammate can still type or change the last week
TEAM_SIZE = 20
TYPED = ("messaged", "answered", "left_seen", "donated")
NUMBERS = ("raised", "donated", "messaged", "answered", "left_seen", "not_seen", "unknown")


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


def clean_entry(raw):
    """One teammate's numbers of one day, checked. Refusals are in words they can read."""
    if not isinstance(raw, dict):
        raise ValueError("Type the numbers first.")
    entry = {k: _number(raw.get(k), "Use whole numbers only.", 5000) for k in TYPED}
    if entry["answered"] + entry["left_seen"] > entry["messaged"]:
        raise ValueError(
            "Answered and Left on seen are more than Messaged. "
            "Put a late answer on the day you wrote to them (‹)."
        )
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
                    ("hand", []),  # typed by the owner before the team had links
                    ("team", []),
                    ("typed", {}),  # {teammate: {day: numbers}}
                    ("money", {}),  # {case: {day: rupees raised}}
                ):
                    if not isinstance(self._data.get(name), type(empty)):
                        self._data[name] = empty
                if not self._data.get("since"):  # the first day whose money and donations are known
                    self._data["since"] = day_of(self.clock()).isoformat()
                    self._later()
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

    def raised(self, case, old, new):
        """The amount still left changed: what it went down is the money raised that day. Changes within an hour count
        as one, so a typing mistake that is put right leaves nothing behind."""
        with self.lock:
            data, now = self.data(), self.clock()
            step = data.get("step")
            if not step or step["case"] != case or now - step["at"] > FIX_TIME:
                step = {"case": case, "day": day_of(now).isoformat(), "from": old, "got": 0}
            got = max(0, step["from"] - new)
            days = data["money"].setdefault(case, {})
            days[step["day"]] = days.get(step["day"], 0) + got - step["got"]
            data["step"] = {**step, "got": got, "at": now}
            self._later()

    # --- the team's own numbers
    def _mate(self, ident):
        found = next(
            (m for m in self.data()["team"] if m["id"] == ident and not m.get("gone")), None
        )
        if not found:
            raise ValueError("That teammate was not found.")
        return found

    def link_key(self, mate):
        """What the personal link carries. Made from our secret, so it is never stored."""
        code = hmac.new(self.secret().encode(), ("team:" + mate["id"]).encode(), hashlib.sha256)
        return mate["id"] + "-" + code.hexdigest()[:40]

    def by_key(self, key):
        """The teammate this link belongs to, or None (wrong, made up or removed)."""
        with self.lock:
            for mate in self.data()["team"]:
                right = self.link_key(mate).encode()
                if hmac.compare_digest(right, str(key).encode("utf-8", "replace")):
                    return None if mate.get("gone") else mate
        return None

    def add_mate(self, name):
        name = " ".join(str(name or "").split())
        if not 1 <= len(name) <= 30:
            raise ValueError("Type the name, up to 30 letters.")
        with self.lock:
            here = [m for m in self.data()["team"] if not m.get("gone")]
            if any(m["name"].lower() == name.lower() for m in here):
                raise ValueError("This name is already in the team.")
            if len(here) >= TEAM_SIZE:
                raise ValueError(f"The team can have {TEAM_SIZE} people.")
            since = day_of(self.clock()).isoformat()
            self.data()["team"].append({"id": uuid.uuid4().hex[:12], "name": name, "since": since})
            self.flush()

    def remove_mate(self, ident):
        """Their link stops working at once. The numbers they typed stay."""
        with self.lock:
            self._mate(ident)["gone"] = True
            self.flush()

    def type_day(self, ident, day, raw, case_on):
        """One teammate's numbers of one day. Saved again = that day of theirs changed, nothing else.
        case_on(day): the case those messages were for."""
        entry, today = clean_entry(raw), day_of(self.clock())
        try:
            day = datetime.date.fromisoformat(str(day or ""))
        except ValueError:
            raise ValueError("Choose the day.") from None
        if not 0 <= (today - day).days <= TEAM_DAYS:
            raise ValueError("Only today and the last 7 days can be changed.")
        with self.lock:
            days = self.data()["typed"].setdefault(self._mate(ident)["id"], {})
            old = days.get(day.isoformat())
            days[day.isoformat()] = {**entry, "case": old["case"] if old else case_on(day)}
            self.flush()

    def week_of(self, mate):
        """What this teammate typed, today and the last 7 days: {day: numbers}."""
        first = (day_of(self.clock()) - datetime.timedelta(days=TEAM_DAYS)).isoformat()
        with self.lock:
            return {
                day: {k: row[k] for k in TYPED}
                for day, row in self.data()["typed"].get(mate["id"], {}).items()
                if day >= first
            }

    def team(self):
        """The team as the owner's page shows it."""
        with self.lock:
            return [
                {
                    "id": m["id"],
                    "name": m["name"],
                    "since": m["since"],
                    "key": self.link_key(m),
                    "days": self.week_of(m),
                }
                for m in self.data()["team"]
                if not m.get("gone")
            ]

    def delete(self, ident):
        """Take away numbers the owner typed before the team had links."""
        with self.lock:
            data = self.data()
            data["hand"] = [x for x in data["hand"] if x["id"] != ident]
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


def _person(mark, row, now, last_ack):
    """What the app knows of one donor in one case. did = the one thing they did with the message; "unknown" when it
    was sent before the app followed messages."""
    row = row or {}
    stamp = row.get("t") or mark.get("last_sent_at") or 0
    reached = any(row.get(k) for k in "drep")
    if row.get("e") or row.get("p"):
        did = "answered"
    elif row.get("r"):
        did = "left_seen"
    elif row.get("t") and (reached or last_ack >= row["t"] - 30):
        did = "not_seen"
    else:
        did = "unknown"
    sent = bool(mark.get("dm_sent") or mark.get("delivery") == "Sent")
    gave = mark.get("donated_at") if mark.get("donated") else None
    return {
        "at": stamp if sent else 0,
        "sent": sent,
        "day": day_of(stamp).isoformat() if sent and stamp else None,
        "did": did,
        "arrived": reached or did != "not_seen" or now - stamp <= ARRIVE_WAIT,
        "how": "Replied" if row.get("p") else "Reacted" if row.get("e") else "",
        "seen_at": row.get("r"),
        "donated": bool(mark.get("donated")),
        "gave": day_of(gave).isoformat() if gave else None,
        "amount": float(mark.get("amount") or 0),
    }


def _typed(data):
    """Everything typed by hand, in one form: the team's days and the owner's older rows."""
    rows = [{**row, "day": day} for days in data["typed"].values() for day, row in days.items()]
    for old in data["hand"]:
        rows.append(
            {
                "case": old["case"],
                "day": old["day"],
                "messaged": old["messaged"],
                "answered": old["replied"] + old["reacted"],
                "left_seen": old["left_seen"],
                "donated": old["donated"],
            }
        )
    return rows


def _ledger(people, typed, money):
    """The numbers of each day: {day: {number: how many}}. A message counts on the day it was sent, also when the
    answer came later; a donation and the money count on the day they came."""
    days = {}

    def add(day, key, n):
        row = days.setdefault(day, dict.fromkeys(NUMBERS, 0))
        row[key] += n

    for p in people:
        if p["day"]:
            add(p["day"], "messaged", 1)
            add(p["day"], p["did"], 1)
        if p["gave"]:
            add(p["gave"], "donated", 1)
    for row in typed:
        for key in TYPED:
            add(row["day"], key, row[key])
        add(row["day"], "not_seen", row["messaged"] - row["answered"] - row["left_seen"])
    for log in money:
        for day, rupees in log.items():
            add(day, "raised", rupees)
    return days


def _known(row, counting):
    """The numbers as the page shows them: None = the app cannot know. counting = the app already kept the money and
    the day of each donation."""
    out = dict(row)
    if not counting:
        out["raised"] = out["raised"] or None
        out["donated"] = out["donated"] or None
    if out["unknown"] and out["unknown"] == out["messaged"]:
        out["answered"] = out["left_seen"] = out["not_seen"] = None
    return out


def _run(case, people, typed, data, first, count):
    """A case as a running total: the numbers up to the end of its days first … first + count - 1.
    Day 1 = the first message or the first money."""
    log = data["money"].get(case["id"], {})
    days = _ledger(people, typed, [log])
    begin, end = min(days), max(days)
    counting = min(data["since"], end)  # money and donations without a day came before this one
    base = {"donated": sum(p["donated"] and not p["gave"] for p in people), "raised": 0}
    total = data["totals"].get(case["id"])
    if total and case["left"] is not None:
        base["raised"] = max(0, total - case["left"] - sum(log.values()))
    elif begin < data["since"]:
        old = [e["rupees"] for e in data["hand"] if e["case"] == case["id"]]
        base["raised"] = round(sum(p["amount"] for p in people if p["donated"] and not p["gave"]))
        base["raised"] += sum(old)
    out = []
    for number in range(first, first + count):
        day = datetime.date.fromisoformat(begin) + datetime.timedelta(days=number - 1)
        day = day.isoformat()
        whole = dict.fromkeys(NUMBERS, 0)
        for at, row in days.items():
            if at <= day:
                for key in NUMBERS:
                    whole[key] += row[key]
        ready = day >= counting
        if ready:
            for key, n in base.items():
                whole[key] += n
        whole = _known(whole, ready)
        if begin < data["since"] and not whole["raised"]:
            whole["raised"] = None  # an older case whose money the app never saw
        out.append(whole)
    return out


def _begin(case, people, typed, data):
    """The first day anything happened in this case, or None."""
    return min(_ledger(people, typed, [data["money"].get(case["id"], {})]), default=None)


def view(data, cases, donors, opted_out, now):
    """Everything the page shows.

    cases: [{id, name, created_at, current, left, marks: {donor id: the case's marks}}]
    donors: {donor id: {name, phone}} of the people still in the list
    opted_out(phone): True when this person asked not to be messaged."""
    last_ack = data.get("last_ack", 0)
    today = day_of(now)
    week = (today - datetime.timedelta(days=TEAM_DAYS)).isoformat()
    current = next((c for c in cases if c["current"]), None)
    if current is None:
        raise ValueError("No case is open.")
    typed = _typed(data)
    everyone, names = {}, []
    for case in cases:
        sends = data["sends"].get(case["id"], {})
        found = everyone[case["id"]] = []
        for ident, mark in case["marks"].items():
            donor = donors.get(ident)
            if donor is None:
                continue
            p = _person(mark, sends.get(donor["phone"]), now, last_ack)
            if not p["sent"] and not p["donated"]:
                continue
            found.append(p)
            if case["current"] or max(p["day"] or "", p["gave"] or "") >= week:
                names.append(
                    {
                        "id": ident,
                        "name": donor["name"],
                        "current": case["current"],
                        "stopped": bool(donor["phone"] and opted_out(donor["phone"])),
                        **{k: v for k, v in p.items() if k != "amount"},
                    }
                )

    ledger = _ledger(
        [p for found in everyone.values() for p in found], typed, data["money"].values()
    )
    nothing = dict.fromkeys(NUMBERS, 0)
    days = []
    for back in range(DAYS_SENT, -1, -1):
        day = (today - datetime.timedelta(days=back)).isoformat()
        days.append({"day": day, **_known(ledger.get(day, nothing), day >= data["since"])})

    hand = {c["id"]: [t for t in typed if t["case"] == c["id"]] for c in cases}
    begin = {c["id"]: _begin(c, everyone[c["id"]], hand[c["id"]], data) for c in cases}
    number = 1
    if begin[current["id"]]:
        number = (today - datetime.date.fromisoformat(begin[current["id"]])).days + 1
    first = max(1, number - CASE_DAYS + 1)
    runs = [
        {
            "id": case["id"],
            "name": case["name"],
            "current": case["current"],
            "run": _run(case, everyone[case["id"]], hand[case["id"]], data, first, CASE_DAYS),
        }
        for case in sorted(cases, key=lambda c: -c["created_at"])
        if begin[case["id"]]
    ]
    return {
        "today": today.isoformat(),
        "case": {"id": current["id"], "name": current["name"], "day": number, "first": first},
        "days": days,
        "cases": runs,
        "people": sorted(names, key=lambda p: (-p["at"], p["name"].lower())),
        "app_today": sum(
            p["day"] == today.isoformat() for found in everyone.values() for p in found
        ),
        "seen_works": bool(last_ack),
        "hand": [{k: e[k] for k in ("id", "day", "messaged")} for e in reversed(data["hand"])],
    }


def case_of(cases, day):
    """The case that messages of this day were for: the open one today, else the newest that had begun by then."""
    current = next(c for c in cases["cases"] if c["id"] == cases["current"])
    if day >= day_of(time.time()):
        return current["id"]
    begun = [c for c in cases["cases"] if day_of(c.get("created_at") or 0) <= day]
    return max(begun, key=lambda c: c.get("created_at") or 0, default=current)["id"]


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
