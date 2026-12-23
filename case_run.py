"""One page to run the whole case. A saved, approved plan that is driven through the EXISTING engines.

Nothing here has its own sending loop: Group Auto, the donor DM engine and the volunteer DM engine do every send, so
their guards (opt-outs, gaps, receipts, restart recovery, "never repeat a person") all stay in force.
- Saving the plan never sends. "Start" needs the token of the exact summary the owner saw.
- The approved audience, timing and wording are stored; a restart or a later donor import cannot change them.
- Only one DM queue runs at a time (an engine rule), so approved DM rows run one after another.
- GIKI: DM + saved question first; after a clear "yes" the poster, the screenshot request and the share request.
  An unclear reply waits in "Needs you". Silence is never agreement. An uncertain send is never retried by itself.
- A payment claim is only a claim. Confirming it records the money and the amount left once.
- Sending hours: outside them every row stops between people and starts again by itself.
- Alerts: what waits in "Needs you" reaches the owner's WhatsApp (one numbered message, never at night)."""

import copy, datetime, hashlib, json, re, threading, time

import autopilot, case_setup, dm_composer, group_extras, message_rules, reply_intent, team_rules
from donor_book import normalize_phone

KEY = "case_run"
GIKI_GROUPS = {"giki1": "giki 1", "giki2": "giki 2"}
ROWS = ("group", "giki1", "giki2", "top", "volunteers", "important")
DM_ORDER = ("giki1", "giki2", "top", "volunteers", "important")
EXTRA_ROWS = (
    "top",
    "important",
)  # DM rows that can also send the case PDF / video after each poster + caption
EXTRA_FLAGS = ("pdf", "video")
MSG_OF = {  # which saved messages each row sends
    "group": ("group",),
    "top": ("dm",),
    "giki1": ("dm", "question"),
    "giki2": ("dm", "question"),
    "volunteers": ("volunteers",),
    "important": ("dm",),
}
TITLES = {
    "group": "GiveLife Group",
    "top": "Top Donors",
    "giki1": "GIKI 1",
    "giki2": "GIKI 2",
    "volunteers": "Volunteers",
    "important": "Important Donors",
}
DEFAULTS = {
    "group": {"enabled": True, "every_minutes": 45},
    "top": {
        "enabled": True,
        "gap_minutes": 5,
        "batch_size": 10,
        "rest_minutes": 20,
        "pdf": False,
        "video": False,
    },
    "giki1": {"enabled": True, "gap_minutes": 5, "batch_size": 10, "rest_minutes": 20},
    "giki2": {"enabled": True, "gap_minutes": 5, "batch_size": 10, "rest_minutes": 20},
    "volunteers": {"enabled": True, "gap_minutes": 5, "batch_size": 10, "rest_minutes": 15},
    "important": {
        "enabled": False,
        "gap_minutes": 8,
        "batch_size": 10,
        "rest_minutes": 20,
        "pdf": False,
        "video": False,
        "ids": [],
    },
}
RANGE = {
    "every_minutes": (15, 1440),
    "gap_minutes": (1, 10),
    "batch_size": (1, 20),
    "rest_minutes": (1, 120),
}
RUNNING = ("Starting", "Sending", "Waiting")
AGREE = re.compile(
    r"(?i)^\W*(yes|yeah|yep|yup|ok(?:ay)?|sure|haan|han|ji|jee|g|theek|thik|zaroor|bilkul|of course|will do)\b"
)
DECLINE = re.compile(r"(?i)^\W*(no|nope|nahi|nahin|na|not now|sorry)\b")
GIKI_SHARES = 3  # poster + caption, screenshot request, share request
SETTINGS = "case_run_settings"  # sending hours and alerts: one choice for every case
HOURS = {  # when the case may send: Pakistan time, minutes after midnight
    "team": team_rules.WORK_WINDOWS,  # the team rule: 12:00-3:30 PM and 6:00-10:30 PM
    "day": ((9 * 60, 22 * 60 + 30),),
    "any": ((0, 24 * 60),),
}
HOURS_TEXT = {
    "team": "Team hours",
    "day": "9 AM–10:30 PM",
    "any": "Any time",
}  # short, for Settings
ALERT_GAP = 20 * 60  # at most one alert message every 20 minutes
ALERT_SLEEP = (23, 8)  # alerts wait for the morning
WA_GRACE = 5 * 60  # a dropped WhatsApp link is reconnected by the watchdog first
DAY_SUMMARY = 22 * 60 + 30  # the day summary goes at 10:30 PM
# at Rs 0 every row stops by itself after 15 minutes, unless the owner keeps the case open
GOAL_HOLD = 15 * 60
COMMANDS = "case_run_commands"  # the owner's WhatsApp commands already read
COMMAND_AGE = 10 * 60  # an older command is never carried out
HELP = (
    "GiveLife Case commands:\n"
    "status · stop · start\n"
    "45k left = the amount left\n"
    "1 2000 = item 1 paid Rs. 2,000 · 1 no = not received\n"
    "2 yes · 2 no = answer item 2\n"
    "wait = keep a complete case open\n"
    "finish = end the case (every row stops)"
)
IDLE = "GiveLife Case: no case is running now. Start one on the Case page."
WORDS = ("status", "?", "stop", "pause", "start", "resume", "wait", "finish")
# "45k left", "Rs 45000 left", "2 lakh left", "45k remaining", "left 45k"
LEFT_RE = re.compile(
    r"(?:rs\.? ?)?(\d+(?:\.\d+)?) ?(k|lakh|lac)? (?:left|remaining)"
    r"|(?:left|remaining):? (?:rs\.? ?)?(\d+(?:\.\d+)?) ?(k|lakh|lac)?"
)
ANSWER_RE = re.compile(r"(\d{1,3}) (yes|no|(?:rs\.? ?)?(\d+(?:\.\d+)?) ?(k)?)")
WELCOME = "GiveLife Case: alerts are on. They reach you here.\n\n"
ANSWERS = {  # (item type, word) -> what the owner's "yes" / "no" means
    ("payment", "no"): ("not_paid", "not received"),
    ("giki_reply", "yes"): ("agreed", "agreed"),
    ("giki_reply", "no"): ("not_agreed", "not agreed"),
    ("uncertain", "yes"): ("mark_sent", "marked sent"),
    ("uncertain", "no"): ("mark_not_sent", "marked not sent"),
    ("giki_uncertain", "yes"): ("giki_checked", "checked"),
    ("stopped", "yes"): ("restart", "started again"),
    ("changed", "yes"): ("review", "noted: the new words are fine"),
}
HINTS = {
    "payment": "reply {n} 2000 or {n} no",
    "giki_reply": "reply {n} yes or {n} no",
    "uncertain": "reply {n} yes if it went, {n} no if not",
    "giki_uncertain": "reply {n} yes when you checked WhatsApp",
    "goal": "reply wait to keep it open",
    "stopped": "reply {n} yes to start it again",
    "changed": "reply {n} yes if the new words are fine",
    "all_done": "reply finish to end the case",
}


def _digest(text):
    return hashlib.sha256(str(text or "").encode("utf-8")).hexdigest()[:16]


def sending_opens(hours, at):
    """Return zero inside the Pakistan-time window, or the next opening timestamp."""
    now = datetime.datetime.fromtimestamp(at, team_rules.PKT)
    minute = now.hour * 60 + now.minute
    windows = HOURS[hours]
    if any(start <= minute < end for start, end in windows):
        return 0
    midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
    opening = next((start for start, _ in windows if start > minute), 1440 + windows[0][0])
    return (midnight + datetime.timedelta(minutes=opening)).timestamp()


def clock_text(minute):
    """'12:00 PM' for minutes after midnight."""
    h, m = divmod(int(minute) % (24 * 60), 60)
    return f"{h % 12 or 12}:{m:02d} {'AM' if h < 12 else 'PM'}"


def at_text(ts):
    """'6:15 PM' for a moment in time, Pakistan time."""
    when = datetime.datetime.fromtimestamp(ts, team_rules.PKT)
    return clock_text(when.hour * 60 + when.minute)


def _count(n, word):
    return f"{n} {word}{'' if n == 1 else 's'}"


def _wording(text):
    """A digest of the words only: amounts and counts in a message change by themselves when money comes."""
    return _digest(re.sub(r"\d[\d,.]*", "#", str(text or "")))


def _checked_words(text):
    """What stays the same when money comes: the words and the phone numbers, not the amounts and the counts."""
    return _digest(
        re.sub(
            r"\d[\d,.]*",
            lambda m: m[0] if len(re.sub(r"\D", "", m[0])) >= 10 else "#",
            str(text or ""),
        )
    )


def _numbered(numbers, items):
    """Each item keeps the number it was first told with for the whole case, and a number is never reused: "2 1000"
    typed under an older alert reaches that same donor, or says it is already handled, never a different donor."""
    numbers = list(numbers or [])
    numbers += [i["id"] for i in items[:6] if i["id"] not in numbers]
    return numbers


def _alertable(items):
    """What is worth a WhatsApp alert: a thank-you goes by itself (only one that could not go counts), and a wording
    change counts only when it is a change of words (an older approval also counted amount changes)."""
    return [
        i
        for i in items
        if (i["type"] != "thank" or i.get("note")) and (i["type"] != "changed" or i.get("wording"))
    ]


def _kind(item):
    """A Needs-you item's kind for answers from WhatsApp (a GIKI share that may have gone is its own kind)."""
    return "giki_uncertain" if item["id"].startswith("giki-") else item["type"]


def _rupees(number, unit):
    """'45' + 'k' -> 45000, '2' + 'lakh' -> 200000. Refuses what is not a sensible amount."""
    value = round(float(number) * {"k": 1000, "lakh": 100000, "lac": 100000}.get(unit or "", 1))
    if not 0 <= value <= 100000000:
        raise ValueError("Write an amount from 0 to 100,000,000.")
    return value


def agreement(text):
    """'agree' only for a short, clear yes; 'decline' for a clear no; everything else is the owner's call."""
    t = str(text or "").strip()
    if len(t) > 60:
        return "unclear"
    if AGREE.match(t) and not re.search(
        r"(?i)\b(but|not|nahi|nahin|nhi|no|nope|na|never|dont|don'?t|can'?t|cannot|stop|later|baad|abhi\s+nahi)\b",
        t,
    ):
        return "agree"
    if DECLINE.match(t) and not AGREE.search(t):
        return "decline"
    return "unclear"


class CaseRun:
    def __init__(self, app, hub, clock=time.time):
        self.app, self.hub, self.clock = app, hub, clock
        self.lock = threading.RLock()
        self.worker = threading.Lock()

    # ------------------------------------------------------------------ saved state (one record per case)
    def _cid(self):
        return self.hub.cases._load()["current"]

    def _blank(self):
        return {
            "status": "idle",
            "plan": copy.deepcopy(DEFAULTS),
            "approved": None,
            "rows": {},
            "starts": 0,
            "giki": {},
            "needs": {},
            "resolved": [],
            "seen": [],
            "payments": {},
            "checks": {},
            "log": [],
            "cursor": 0,
            "finished": None,
            "night": False,
            "alerts": {},
            "goal": None,
            "chat_checked": [],
            "look": False,
        }

    def _read(self):
        store = self.app.STORE
        raw = (store.get(KEY) if store else None) or {}
        st = raw.get(self._cid()) if isinstance(raw, dict) else None
        blank = self._blank()
        if not isinstance(st, dict):
            return blank
        blank.update(st)
        if "giki" in blank["plan"]:
            # The old merged row cannot authorize either new cohort. Stop only
            # this case's jobs and require the owner to review the new audiences.
            legacy = blank["plan"].pop("giki")
            for row in blank["rows"].values():
                self._cancel_row(row)
            if blank["rows"].get("group", {}).get("state") in ("running", "queued"):
                self.app.set_auto(False)
            for key in GIKI_GROUPS:
                blank["plan"][key] = {**DEFAULTS[key], **legacy, "enabled": False}
            blank.update(
                approved=None,
                rows={},
                status="finished" if blank["status"] == "finished" else "idle",
            )
            for f in blank["giki"].values():
                if f.get("step") not in ("shared", "declined", "uncertain"):
                    f["step"] = "cancelled"
            self._log(
                blank,
                "GIKI 1 and GIKI 2 are now separate. Review the audience before starting again.",
            )
            self._write(blank)
        for key, base in DEFAULTS.items():
            blank["plan"][key] = {**base, **(blank["plan"].get(key) or {})}
        return blank

    def _write(self, st):
        store = self.app.STORE
        if not store:
            raise ValueError("Persistent storage is unavailable. Nothing was saved.")
        raw = store.get(KEY)
        raw = dict(raw) if isinstance(raw, dict) else {}
        st["log"] = st["log"][-60:]
        st["seen"] = st["seen"][-2000:]
        st["resolved"] = st["resolved"][-300:]
        st["chat_checked"] = st["chat_checked"][-300:]
        done = [k for k, v in st["needs"].items() if v["state"] != "open"]
        for k in done[:-100]:
            st["needs"].pop(k, None)
        raw[self._cid()] = st
        store.put(KEY, raw)

    def _edit(self, fn):
        with self.lock:
            st = self._read()
            out = fn(st)
            self._write(st)
            return out

    def _log(self, st, text):
        st["log"].append({"at": self.clock(), "text": text})

    # ------------------------------------------------------------------ the plan (saving never sends)
    def set_plan(self, changes):
        if not isinstance(changes, dict):
            raise ValueError("Choose plan settings to save.")

        def apply(st):
            if st["status"] == "running":
                raise ValueError("The plan is running. Pause all first, then change it.")
            if st["status"] == "finished":
                raise ValueError("This case is finished. Start a new case to plan again.")
            plan = st["plan"]
            for key, raw in changes.items():
                if key not in ROWS or not isinstance(raw, dict):
                    raise ValueError("Unknown plan row.")
                row = dict(plan[key])
                for name, value in raw.items():
                    if name == "enabled":
                        if type(value) is not bool:
                            raise ValueError("Use on or off for " + TITLES[key] + ".")
                        row["enabled"] = value
                    elif name == "ids" and key == "important":
                        if not isinstance(value, list) or len(value) > 1000:
                            raise ValueError("Choose the Important donors again.")
                        row["ids"] = [str(i) for i in value]
                    elif name in EXTRA_FLAGS and key in EXTRA_ROWS:
                        if type(value) is not bool:
                            raise ValueError("Use on or off for " + name + ".")
                        if value:
                            self.app.dm_extras_check(name == "pdf", name == "video")
                        row[name] = value
                    elif name in RANGE and name in DEFAULTS[key]:
                        lo, hi = RANGE[name]
                        if type(value) not in (int, float) or isinstance(value, bool):
                            raise ValueError(f"{TITLES[key]}: enter a number for {name}.")
                        if not lo <= value <= hi:
                            raise ValueError(f"{TITLES[key]}: choose {lo} to {hi}.")
                        row[name] = int(value)
                    else:
                        raise ValueError("Unknown setting for " + TITLES[key] + ".")
                if key == "important" and row["enabled"] and not row["ids"]:
                    raise ValueError("Select the Important donors first, then turn this row on.")
                plan[key] = row
            if st["status"] == "paused":
                st["approved"], st["status"] = None, "idle"  # a changed plan needs a new approval
                self._log(st, "Plan changed while paused: approve it again to continue.")

        self._edit(apply)
        return self.view()

    def _apply_extras(self, extras):
        """The PDF / video ticks chosen in the Start question: {row: {"pdf": bool, "video": bool}}. Saved on the plan
        (they are shown in that question itself, so they are not part of its token)."""
        if extras is None:
            return
        if not isinstance(extras, dict):
            raise ValueError("Choose PDF and Video with on or off.")
        for key, flags in extras.items():
            if key not in EXTRA_ROWS or not isinstance(flags, dict):
                raise ValueError("PDF and Video can be added for Top Donors and Important Donors.")
            if any(name not in EXTRA_FLAGS or type(v) is not bool for name, v in flags.items()):
                raise ValueError("Choose PDF and Video with on or off.")
        for key, flags in extras.items():
            self.app.dm_extras_check(flags.get("pdf"), flags.get("video"))

        def apply(st):
            for key, flags in extras.items():
                st["plan"][key].update(flags)

        self._edit(apply)

    # ------------------------------------------------------------------ who would be messaged, and with what
    def _excluded(self, row):
        try:
            return bool(self.hub.exclusion_reason(normalize_phone(row["phone"])))
        except Exception:
            return True

    def _fresh(self, book, row):
        return not book.contacted(row) and row.get("delivery") not in ("Uncertain", "Sending")

    def audiences(self, plan):
        """Ids per row. A person in several lists is in the first one only (donation request once per case)."""
        book, seen, out = self.hub.book, set(), {k: [] for k in ROWS}
        top = book.recipients("top")
        all_rows = book.recipients("all")
        cohorts = {
            key: sorted(
                (
                    r
                    for r in all_rows
                    if " ".join(str(r.get("group") or "").casefold().split()) == name
                ),
                key=book.group_key,
            )
            for key, name in GIKI_GROUPS.items()
        }
        eligible = {r["id"]: r for r in book.recipients("important")}
        chosen = [eligible[i] for i in plan["important"].get("ids", []) if i in eligible]
        # Specific enabled cohorts claim their people first. An OFF cohort does not
        # subtract anybody from Top; Top still includes every eligible Top donor.
        for key, rows in (*cohorts.items(), ("top", top), ("important", chosen)):
            if not plan[key]["enabled"]:
                continue
            for r in rows:
                phone = normalize_phone(r["phone"])
                if phone in seen or not self._fresh(book, r) or self._excluded(r):
                    continue
                seen.add(phone)
                out[key].append(r["id"])
        if plan["volunteers"]["enabled"]:
            vb = self.hub.volunteers.book
            out["volunteers"] = [r["id"] for r in vb.recipients("all") if self._fresh(vb, r)]
        return out

    def _messages(self):
        a = self.app
        group = str(a.get_message("group")["text"] or "")
        dm = str(a.get_message("dm")["text"] or "")
        try:  # the donor engine sends the saved donor base when the owner set one, not the draft
            bank = self.hub.messages.get()
            if bank.get("mode") == "custom" and str(bank.get("origin") or "").strip():
                dm = str(bank["origin"])
        except Exception:
            pass
        follow = str(self.hub.follow_up_text() or "")
        vol = str(self.hub.volunteers.message() or "")
        poster = (a.DATA / "poster.jpg").exists() or (a.DATA / "poster.mp4").exists()
        return {
            "group": {"text": group, "digest": _digest(group)},
            "dm": {"text": dm, "digest": _digest(dm)},
            "question": {"text": follow, "digest": _digest(follow)},
            "volunteers": {"text": vol, "digest": _digest(vol)},
            "poster": poster,
        }

    def _dm_busy(self):
        h, a = self.hub, self.app
        return bool(
            h.jobs.active
            or h.volunteers.jobs.active
            or a.CAMPAIGN.get("running")
            or getattr(a.ENGINE, "dm_running", False)
            or getattr(getattr(h, "thanks", None), "active", False)
        )

    def checks(self, st=None, messages=None):
        """Prepare checklist. A kind is 'Check again' when its wording changed after it was checked."""
        st = st or self._read()
        m = messages or self._messages()
        saved = st["checks"]

        def kind(name, text):
            c = saved.get(name)
            if not str(text or "").strip():  # nothing written: nothing to check
                return "check"
            if not c:
                return "check"
            digest, words = self._check_marks(name, m)
            # the amounts and counts change by themselves when money comes: the same words stay checked
            return "ok" if c.get("digest") == digest or c.get("words") == words else "again"

        return {
            "case": "ok" if self.app.read_left() > 0 else "check",
            "poster": "ok" if m["poster"] or self._video_leads() else "check",
            "group": kind("group", m["group"]["text"]),
            "donor": kind("donor", m["dm"]["text"]),
        }

    def _video_leads(self):
        """The case video carries the message text (Poster and files), so no poster picture is needed."""
        store = self.app.STORE
        return bool(store and group_extras.lead(store, "group"))

    @staticmethod
    def _check_marks(name, m):
        """(digest of the exact text, digest of its words without the amounts) of what Looks right / Done approves."""
        if name == "group":
            return m["group"]["digest"], _checked_words(m["group"]["text"])
        return (
            _digest(m["dm"]["digest"] + m["question"]["digest"]),
            _digest(_checked_words(m["dm"]["text"]) + _checked_words(m["question"]["text"])),
        )

    def problems(self, name):
        """Plain reasons a message does not follow the owner's rules ([] = fine). The group message goes through the same
        PDF self-check the app always uses; the donor message must carry the payment number and the Reply Done line.
        Looks right shows them, then still lets the owner keep the message (a second tap): the owner decides."""
        if name not in ("group", "donor"):
            raise ValueError("Choose group or donor messages.")
        m = self._messages()
        if name == "group":
            text = m["group"]["text"]
            return message_rules.problems(text, left=self.app.read_left(), exact=False)
        text = m["dm"]["text"]
        if not text.strip():
            return ["The message is empty."]
        out = []
        if not re.search(r"\b03\d{9}\b", text):
            out.append("The payment number is missing.")
        if not re.search(r"(?i)reply\s*\*?_?done", text):
            out.append("The line asking donors to reply Done is missing.")
        return out

    def mark_checked(self, name, show=True):
        if name not in ("group", "donor"):
            raise ValueError("Choose group or donor messages.")
        m = self._messages()
        if not str((m["group"] if name == "group" else m["dm"])["text"] or "").strip():
            raise ValueError("Write the message first, then tap Looks right.")
        digest, words = self._check_marks(name, m)
        mark = {"digest": digest, "words": words, "at": self.clock()}
        self._edit(lambda st: st["checks"].__setitem__(name, mark))
        return self.view() if show else None

    def first_look(self, on=None):
        """A case made from one pasted message: the owner reads its donor message once before the first donor DM."""
        if on is None:
            return bool(self._read()["look"])
        return self._edit(lambda st: st.__setitem__("look", bool(on)))

    def summary(self, key=None):
        """What Start would do. With a row key: what turning on ONE more row of a running case would do."""
        st = self._read()
        plan = st["plan"]
        if key is not None:
            if key not in ROWS:
                raise ValueError("Choose a row.")
            plan = copy.deepcopy(plan)
            plan[key]["enabled"] = True
        aud = self.audiences(plan)
        if key in (*GIKI_GROUPS, "top", "important") and st["approved"]:
            # Joining a running case must not steal a person from a queue the
            # owner already approved, even if that queue has not sent yet.
            reserved = {
                ident
                for other, row in st["rows"].items()
                if other != key and other != "volunteers" and row["state"] != "off"
                for ident in st["approved"]["ids"].get(other, [])
            }
            aud[key] = [ident for ident in aud[key] if ident not in reserved]
        m = self._messages()
        blockers, warnings = [], []
        left = self.app.read_left()
        if st["status"] == "finished":
            blockers.append("This case is finished. Start a new case.")
        if left <= 0:
            blockers.append("The case is complete (Rs. 0 left).")
        if not self.app.wa_ok():
            blockers.append("WhatsApp is disconnected. Reconnect it first.")
        if self.app.on_hold():
            blockers.append("Sending is on hold. Resume it first.")
        if key is None and st["status"] != "paused" and self._dm_busy():
            blockers.append(
                "A DM queue is sending now. Stop it first: two queues never run together."
            )
        if plan["group"]["enabled"] and not m["group"]["text"].strip():
            blockers.append("The GiveLife Group message is empty.")
        dm_rows = [k for k in ("giki1", "giki2", "top", "important") if plan[k]["enabled"]]
        if dm_rows and not m["dm"]["text"].strip():
            blockers.append("The donor message is empty.")
        elif any(
            (key is None or k == key)
            and len(aud[k]) > 1
            and int(plan[k].get("batch_size") or 1) > 1
            for k in dm_rows
        ):
            # the sender never gives one wording to a whole batch: say so here, not after Start
            try:
                few = len(self.hub.messages._rotation_texts()) < 2
            except Exception:
                few = True
            if few:
                blockers.append(
                    "One donor message is not enough for a batch. Make 2 or more: Donors › Msgs › Generate 10 versions."
                )
        if any(plan[k]["enabled"] for k in GIKI_GROUPS) and not m["question"]["text"].strip():
            blockers.append("Write the share question first (Messages → Follow-Up Message).")
        if plan["volunteers"]["enabled"] and not m["volunteers"]["text"].strip():
            warnings.append(
                "No saved volunteer share message: volunteers get the case and poster only."
            )
        if (
            not any(plan[k]["enabled"] and aud[k] for k in DM_ORDER)
            and not plan["group"]["enabled"]
        ):
            blockers.append("Nobody is selected and no group is on.")
        if key is not None and key != "group" and not aud[key]:
            blockers.append(f"No one is waiting in {TITLES[key]}.")
        for name, label in (("group", "Group messages"), ("donor", "Donor messages")):
            if self.checks(st, m)[name] != "ok":
                warnings.append(f"{label}: check again before you start.")
        hours = self.settings()["hours"]
        if not self.in_hours(hours):
            warnings.append(
                f"Outside sending hours now: it starts by itself at {self._opens(hours)}."
            )
        rows = {}
        for key in ROWS:
            rows[key] = {
                "title": TITLES[key],
                "enabled": plan[key]["enabled"],
                "count": len(aud[key]) if key != "group" else None,
                "plan": {k: v for k, v in plan[key].items() if k not in ("enabled", "ids")},
            }
        names, by = {}, {r["id"]: r["name"] for r in self.hub.book.recipients("all")}
        for key in ("giki1", "giki2", "top", "important"):
            names[key] = [by.get(i, "") for i in aud[key]][:40]
        names["volunteers"] = [
            r["name"]
            for r in self.hub.volunteers.book.recipients("all")
            if r["id"] in aud["volunteers"]
        ][:40]
        plain = copy.deepcopy(
            plan
        )  # the PDF / video ticks are chosen in the Start question, not part of its token
        for r in plain.values():
            for name in EXTRA_FLAGS:
                r.pop(name, None)
        body = {
            "case": self._cid(),
            "plan": plain,
            "aud": aud,
            "msg": {k: m[k]["digest"] for k in ("group", "dm", "question", "volunteers")},
            "left": left,
        }
        if key is not None:  # one row only: other rows sending meanwhile must not change this token
            body = {
                "case": body["case"],
                "row": key,
                "plan": plain[key],
                "aud": aud[key],
                "msg": {k: body["msg"][k] for k in MSG_OF[key]},
            }
        token = _digest(json.dumps(body, sort_keys=True))
        return {
            "token": token,
            "rows": rows,
            "names": names,
            "messages": {k: m[k]["text"][:400] for k in ("group", "dm", "question", "volunteers")},
            "blockers": blockers,
            "warnings": warnings,
            "audiences": aud,
            "msg": {k: m[k]["digest"] for k in ("group", "dm", "question", "volunteers")},
            "words": {k: _wording(m[k]["text"]) for k in ("group", "dm", "question", "volunteers")},
        }

    # ------------------------------------------------------------------ run control
    def start(self, token, extras=None):
        with self.lock:
            st = self._read()
            if st["status"] == "running":
                return self.view()
            if st["status"] == "paused" and st["approved"]:
                return self.resume()
            self._apply_extras(extras)
            st = self._read()
            s = self.summary()
            if s["blockers"]:
                raise ValueError(s["blockers"][0])
            if token != s["token"]:
                raise ValueError("The plan changed since you looked at it. Review it again.")
            plan = copy.deepcopy(st["plan"])
            st["approved"] = {
                "at": self.clock(),
                "token": token,
                "plan": plan,
                "ids": s["audiences"],
                "msg": s["msg"],
                "words": s["words"],
                "left": self.app.read_left(),
            }
            st["starts"] += 1
            st["status"] = "running"
            st["rows"] = {
                k: {
                    "state": "queued"
                    if plan[k]["enabled"] and (k == "group" or s["audiences"][k])
                    else "off",
                    "starts": 0,
                }
                for k in ROWS
            }
            self._log(st, "Case started with the approved plan.")
            self._write(st)
        self.tick(quick=True)
        return self.view()

    def _stop_engines(self):
        """Stop every automatic sender. A message already sent cannot be recalled; one being sent finishes."""
        a, h = self.app, self.hub
        try:
            if a.auto_on():
                a.set_auto(False)
        except Exception:
            pass
        for jobs in (h.jobs, h.volunteers.jobs):
            try:
                if jobs.active:
                    jobs.cancel()
            except Exception:
                pass
        for part in (getattr(h, "thanks", None),):
            try:
                if part and part.active:
                    part.stop()
            except Exception:
                pass
        try:
            if h.auto.status()["enabled"]:
                h.auto.disable("Paused with the case.")
        except Exception:
            pass

    def pause(self):
        with self.lock:
            st = self._read()
            if st["status"] != "running":
                return self.view()
            self._stop_engines()
            st.update(status="paused", night=False)
            for row in st["rows"].values():
                if row["state"] in ("running", "queued", "night"):
                    row["state"] = "paused"
            self._log(st, "Pause all: no more sends. Messages already sent stay sent.")
            self._write(st)
        return self.view()

    def resume(self):
        with self.lock:
            st = self._read()
            if st["status"] != "paused" or not st["approved"]:
                raise ValueError("Nothing is paused.")
            if not self.app.wa_ok():
                raise ValueError("WhatsApp is disconnected. Reconnect it first.")
            if self.app.on_hold():
                raise ValueError("Sending is on hold. Resume it first.")
            st["status"] = "running"
            for row in st["rows"].values():
                if row["state"] == "paused":
                    row.update(state="queued", starts=row.get("starts", 0) + 1, job=None)
            self._log(st, "Resumed. Nobody already contacted is repeated.")
            self._write(st)
        self.tick(quick=True)
        return self.view()

    def row_op(self, key, op):
        """Pause or start ONE approved row. Starting a row of a paused case runs only that row; the rest stay paused."""
        if key not in ROWS or op not in ("pause", "start"):
            raise ValueError("Choose a row and Start or Pause.")
        with self.lock:
            st = self._read()
            row = st["rows"].get(key)
            if st["status"] not in ("running", "paused") or not row or row["state"] == "off":
                raise ValueError("Start this row first: it was not approved yet.")
            if op == "pause":
                if row["state"] in ("paused", "stopped", "done"):
                    return self.view()
                if key == "group":
                    self.app.set_auto(False)
                else:
                    self._cancel_row(row)
                row["state"] = "paused"
            elif row["state"] in ("paused", "stopped"):
                if not self.app.wa_ok():
                    raise ValueError("WhatsApp is disconnected. Reconnect it first.")
                if self.app.on_hold():
                    raise ValueError("Sending is on hold. Resume it first.")
                row.update(state="queued", starts=row.get("starts", 0) + 1, job=None, error="")
                if st["status"] == "paused":
                    st["status"] = "running"
                    self._log(st, f"{TITLES[key]} started again; the other rows stay paused.")
            self._write(st)
        self.tick(quick=True)
        return self.view()

    def add_row(self, key, token, extras=None):
        """One more row joins a running or paused case after ITS OWN summary is approved. Other rows are untouched."""
        if key not in ROWS:
            raise ValueError("Choose a row.")
        with self.lock:
            st = self._read()
            if st["status"] not in ("running", "paused") or not st["approved"]:
                raise ValueError("Start the case first.")
            row = st["rows"].get(key)
            if row and row["state"] != "off":
                raise ValueError(f"{TITLES[key]} is already part of this case.")
            self._apply_extras(extras)
            st = self._read()
            s = self.summary(key)
            if s["blockers"]:
                raise ValueError(s["blockers"][0])
            if token != s["token"]:
                raise ValueError("The plan changed since you looked at it. Review it again.")
            ap = st["approved"]
            st["plan"][key]["enabled"] = True
            ap["plan"][key] = copy.deepcopy(st["plan"][key])
            ap["ids"][key] = s["audiences"][key]
            used = {
                m
                for k, r in st["rows"].items()
                if k != key and r["state"] != "off"
                for m in MSG_OF[k]
            }
            for name in MSG_OF[key]:
                if name not in used:
                    ap["msg"][name] = s["msg"][name]
                    if "words" in ap:  # an approval saved before word checks keeps the old check
                        ap["words"][name] = s["words"][name]
            joins = key == "group" or bool(s["audiences"][key])
            state = ("queued" if st["status"] == "running" else "paused") if joins else "off"
            st["rows"][key] = {"state": state, "starts": 1 if joins else 0}
            self._log(st, f"{TITLES[key]} added to the case.")
            self._write(st)
        self.tick(quick=True)
        return self.view()

    def finish(self, confirm=False):
        st = self._read()
        done = self._confirmed()
        if confirm is not True:
            return {
                "confirm": True,
                "confirmed": done,
                "left": self.app.read_left(),
                "view": self.view(),
            }
        with self.lock:
            st = self._read()
            self._stop_engines()
            try:
                self.app.ENGINE.set_pace(None, None)
            except Exception:
                pass
            for f in st["giki"].values():
                if f["step"] in ("waiting", "agreed", "needs") and f.get("shared", 0) < GIKI_SHARES:
                    f["step"] = "cancelled"
            for row in st["rows"].values():
                if row["state"] in ("running", "queued", "paused", "night"):
                    row["state"] = "done"
            st.update(status="finished", finished=self.clock(), night=False)
            st["drafts"] = self._drafts(done)
            self._log(st, "Case finished. History is kept.")
            self._write(st)
        return self.view()

    def _confirmed(self):
        recs = self.hub.book._load()["records"]
        return int(
            sum(
                float(r.get("amount") or 0)
                for r in recs
                if r.get("donated") and not r.get("deleted")
            )
        )

    def _drafts(self, came):
        try:
            return {
                "update": self.app.update_text(came, self.app.read_left()),
                "thanks": self.app.thank_text(),
            }
        except Exception:
            return {}

    # ------------------------------------------------------------------ engines: start one row, follow its job
    def _cancel_row(self, row):
        jobs = self.hub.volunteers.jobs if row.get("engine") == "volunteers" else self.hub.jobs
        try:
            if jobs.active and jobs.active == row.get("job"):
                jobs.cancel()
        except Exception:
            pass

    def _job(self, row):
        jobs = self.hub.volunteers.jobs if row.get("engine") == "volunteers" else self.hub.jobs
        for j in reversed(jobs.export_jobs().get("jobs", [])):
            if row.get("request_id") and j.get("request_id") == row["request_id"]:
                return j
        return None

    def _start_row(self, st, key):
        if key not in DM_ORDER:
            raise ValueError("Choose a valid DM row. Nothing sent.")
        a, h = self.app, self.hub
        ap, row = st["approved"], st["rows"][key]
        cfg = ap["plan"][key]
        book = h.volunteers.book if key == "volunteers" else h.book
        by = {r["id"]: r for r in book.recipients("all")}
        ids = [i for i in ap["ids"][key] if i in by and self._fresh(book, by[i])]
        for i in ids:
            try:
                normalize_phone(by[i]["phone"])
                if key in GIKI_GROUPS and (
                    " ".join(str(by[i].get("group") or "").casefold().split()) != GIKI_GROUPS[key]
                ):
                    raise ValueError("Cohort changed")
            except ValueError:
                row.update(
                    state="stopped",
                    error="Recipient no longer matches this DM row. Review the audience.",
                )
                self._log(st, f"Refused mismatched recipient for {TITLES[key]}.")
                return
        if key != "volunteers":
            ids = [i for i in ids if not self._excluded(by[i])]
        if not ids:
            row.update(state="done", note="Nobody left to message.")
            return
        rid = f"case-{self._cid()[:8]}-{st['starts']}-{key}-{row.get('starts', 0)}"
        plan = dict(
            ids=ids,
            chunk=int(cfg["batch_size"]),
            gap_seconds=float(cfg["gap_minutes"]) * 60,
            rests=[float(cfg["rest_minutes"]) * 60],
            skip_contacted=False,
            request_id=rid,
            owner="case_" + key,
            origin="case_run",
        )
        try:
            if key == "volunteers":
                case = a.get_message("group")["text"]
                share = (h.volunteers.message() or "").strip()
                h.volunteers.jobs.start(
                    "selected", poster=True, custom_template=case, follow_up=share or None, **plan
                )
                row["engine"] = "volunteers"
            else:
                follow = (h.follow_up_text() or "").strip() if key in GIKI_GROUPS else ""
                extra = {n: bool(cfg.get(n)) for n in EXTRA_FLAGS} if key in EXTRA_ROWS else {}
                a.dm_extras_check(
                    extra.get("pdf"), extra.get("video")
                )  # a ticked file must still be saved
                h.jobs.start(
                    "selected",
                    poster=h.prefs().get("poster", True),
                    follow_up=follow or None,
                    **extra,
                    **plan,
                )
                row["engine"] = "donors"
        except ValueError as e:
            row.update(error=str(e)[:200], tries=row.get("tries", 0) + 1)
            if row["tries"] >= 40:
                row["state"] = "stopped"
            return  # stays queued: it is tried again on the next tick
        row["request_id"] = rid
        job = self._job(row)
        if not job:
            # An earlier try of this same request failed after the sender reserved it, so it can never start (the
            # sender only answers "already tracked"). Say why instead of showing the row as sending; switching the
            # row on again starts a new request.
            row.update(
                state="stopped", error=row.get("error") or "It could not start. Switch it on again."
            )
            self._log(st, f"{TITLES[key]} could not start: {row['error']}")
            return
        row.update(state="running", error="", tries=0, job=job.get("id"))

    def _follow(self, st, key, row):
        job = self._job(row)
        if not job:
            if self.clock() - row.get("started_at", self.clock()) > 120:
                row["state"] = (
                    "queued"  # the start was lost before it was saved: ids are filtered again
                )
            return
        state = job.get("state", "")
        row["job"] = job.get("id")
        if state in RUNNING or (state == "Interrupted" and job.get("auto", True)):
            row["state"] = "running"
        elif state in ("Completed", "Nothing sent"):
            row["state"] = "done"
        elif state == "Stopped":
            row.update(state="stopped", error=str(job.get("error") or "")[:200])
        if key in GIKI_GROUPS:
            self._giki_sync(st, job, key)

    def _group_tick(self, st):
        row, a = st["rows"]["group"], self.app
        if row["state"] == "queued":
            every = int(st["approved"]["plan"]["group"]["every_minutes"])
            now = a.ENGINE.summary()
            a.ENGINE.set_pace(every, now.get("freelance_every") or 60)
            a.set_auto(True)
            row["state"] = "running"
        elif row["state"] == "running" and not a.auto_on():
            row["state"] = (
                "paused"  # switched off elsewhere: we never switch it back on by ourselves
            )

    def _advance(self, st):
        if st["status"] != "running" or not st["approved"]:
            return
        if self._night(st):
            return
        if st["rows"].get("group", {}).get("state") in ("queued", "running"):
            self._group_tick(st)
        for key in DM_ORDER:
            row = st["rows"].get(key)
            if row and row["state"] == "running":
                self._follow(st, key, row)
        if self.app.read_left() <= 0:
            return
        if any(st["rows"][k]["state"] == "running" for k in DM_ORDER if k in st["rows"]):
            return
        if self._dm_busy():
            return
        for key in DM_ORDER:
            row = st["rows"].get(key)
            if row and row["state"] == "queued":
                row["started_at"] = self.clock()
                self._start_row(st, key)
                if row["state"] == "running":
                    self._follow(st, key, row)
                break

    # ------------------------------------------------------------------ GIKI sharing
    def _giki_sync(self, st, job, key):
        by = {r["id"]: r for r in self.hub.book.recipients("all")}
        for rec in job.get("receipts", []):
            r = by.get(rec.get("id"))
            if rec.get("state") != "Sent" or not r:
                continue
            phone = normalize_phone(r["phone"])
            st["giki"].setdefault(
                phone,
                {
                    "row": key,
                    "step": "waiting",
                    "at": rec.get("time") or self.clock(),
                    "id": r["id"],
                    "name": r["name"],
                    "shared": 0,
                    "seen": [],
                },
            )

    def giki_decide(self, phone, decision):
        if decision not in ("agreed", "not_agreed"):
            raise ValueError("Choose Agreed or Not agreed.")

        def apply(st):
            f = st["giki"].get(phone)
            if not f or f["step"] in ("agreed", "shared", "cancelled"):
                raise ValueError("That person is already handled.")
            f["step"] = "agreed" if decision == "agreed" else "declined"
            for item in st["needs"].values():
                if item.get("phone") == phone and item["type"] == "giki_reply":
                    item["state"] = "done"

        self._edit(apply)
        return self.view()

    def _donor(self, did):
        try:
            return self.hub.book.resolve(did) if did else None
        except Exception:
            return None

    def _address(self, row):
        name = str(row.get("dm_name") or "").strip()
        title = {"Sister": "Sister", "Neutral": "Neutral"}.get(row.get("dm_salutation"), "Brother")
        return dm_composer.greeting(name, title) if name else "Bhai"

    def _send(self, phone, text, poster=False, kind="volunteer_flow"):
        """('ok'|'retry'|'uncertain', note). A refusal means nothing was sent; anything unclear is never retried."""
        try:
            r = self.app.send_custom(
                {"target": "phone", "phone": phone, "message": text, "kind": kind, "poster": poster}
            )
        except ValueError as e:
            return ("blocked" if "opted out" in str(e) or "blocked" in str(e) else "retry"), str(e)[
                :160
            ]
        except Exception:
            return "uncertain", "Send not confirmed. Check WhatsApp before retrying."
        if (r or {}).get("code") == "SUCCESS":
            return "ok", ""
        return "uncertain", "Send not confirmed. Check WhatsApp before retrying."

    def _flow(self, checked=None):
        """At most one share message per tick (the DM guard keeps its own gap). Reserved before sending."""
        st = self._read()
        if st["status"] != "running" or st["night"] or not self.in_hours():
            return
        for phone, f in st["giki"].items():
            if checked is not None and phone not in checked:
                continue
            if f.get("row") not in GIKI_GROUPS or st["rows"].get(f["row"], {}).get("state") in (
                "paused",
                "off",
                "stopped",
            ):
                continue
            if f["step"] != "agreed" or f.get("inflight") is not None or f["shared"] >= GIKI_SHARES:
                continue
            n = f["shared"]
            row = self._donor(f.get("id")) or {}
            if n == 0:
                text, poster = self.app.get_message("group")["text"], True
            elif n == 1:
                text, poster = (
                    f"Please send a screenshot to {autopilot.ACCOUNT} after you donate.",
                    False,
                )
            else:
                text, poster = f"{self._address(row)}, please share both messages above.", False
            self._edit(lambda s: s["giki"][phone].__setitem__("inflight", n))
            result, note = self._send(phone, text, poster)

            def done(s):
                g = s["giki"][phone]
                g["inflight"] = None
                if result == "ok":
                    g["shared"] = n + 1
                    if g["shared"] >= GIKI_SHARES:
                        g["step"] = "shared"
                elif result == "uncertain":
                    g["step"] = "uncertain"
                    g["note"] = note
                elif result == "blocked":
                    g["step"] = "declined"
                    g["note"] = note

            self._edit(done)
            return

    # ------------------------------------------------------------------ replies: GIKI answers, claims, questions
    def _participants(self, st):
        out, books = {}, (self.hub.book, self.hub.volunteers.book)
        names = {}
        for b in books:
            for r in b.recipients("all"):
                names[r["id"]] = r
        for row in st["rows"].values():
            job = self._job(row) if row.get("request_id") else None
            for rec in (job or {}).get("receipts", []):
                r = names.get(rec.get("id"))
                if rec.get("state") == "Sent" and r:
                    out[normalize_phone(r["phone"])] = {
                        "at": rec.get("time") or 0,
                        "name": r["name"],
                        "id": r["id"],
                    }
        return out

    def _retry_optouts(self, st):
        for phone, mid in list(st.get("pending_optouts", {}).items()):
            try:
                self.app.optout(phone)
            except Exception:
                continue
            del st["pending_optouts"][phone]
            st["seen"].append(mid)

    def _scan(self):
        st = self._read()
        if st["status"] != "running":
            return
        people = self._participants(st)
        if not people:
            return
        try:
            # every donor this case messaged, whatever name they are saved under (a "Done" from "Ali Bhai" counts)
            chats = [p for p, _ in self.app.recent_chats(personal=True) if p in people]
        except Exception:
            return
        chats = list(
            dict.fromkeys(
                chats
                + [
                    phone
                    for phone, entry in st["giki"].items()
                    if entry.get("step") == "agreed" and phone in people
                ]
            )
        )
        if not chats:
            return
        start = st["cursor"] % len(chats)
        batch = (chats[start:] + chats[:start])[:6]
        events = []
        checked = set()
        for phone in batch:
            try:
                msgs = self.app.scan_messages(phone + "@s.whatsapp.net", fresh=True)
                checked.add(phone)
            except Exception:
                continue
            info = people[phone]
            for m in msgs:
                mid = m.get("id")
                if (
                    not mid
                    or m.get("is_from_me")
                    or mid in st["seen"]
                    or autopilot._stamp(m) < info["at"]
                ):
                    continue
                events.append(
                    (
                        phone,
                        info,
                        mid,
                        str(m.get("content") or ""),
                        m.get("media_type", ""),
                        msgs,
                        m,
                    )
                )

        def apply(s):
            s["cursor"] = start + len(batch)
            for phone, info, mid, text, media, msgs, m in events:
                if mid in s["seen"]:
                    continue
                s["seen"].append(mid)
                try:
                    last = autopilot._last_ours(msgs, m)
                except Exception:
                    last = ""
                label, _ = reply_intent.classify(text, media, last)
                f = s["giki"].get(phone)
                if label == "opt_out":
                    try:
                        self.app.optout(phone)
                    except Exception:
                        s["seen"].remove(mid)
                        s.setdefault("pending_optouts", {})[phone] = mid
                    if f:
                        f["step"] = "declined"
                    continue
                if label in ("donated", "both"):
                    self._need(
                        s,
                        f"pay:{mid}",
                        "payment",
                        f"{info['name']} says they donated",
                        text,
                        phone,
                        info,
                        ["check_payment", "not_paid"],
                        mid,
                    )
                    continue
                if f and f["step"] == "waiting":
                    verdict = agreement(text)
                    if verdict == "agree":
                        f["step"] = "agreed"
                    elif verdict == "decline":
                        f["step"] = "declined"
                    else:
                        f["step"] = "needs"
                        self._need(
                            s,
                            f"giki:{mid}",
                            "giki_reply",
                            f"{info['name']}: GIKI reply is unclear",
                            text,
                            phone,
                            info,
                            ["agreed", "not_agreed", "reply"],
                            mid,
                        )
                elif label == "question":
                    self._need(
                        s,
                        f"q:{mid}",
                        "question",
                        f"{info['name']} asked a question",
                        text,
                        phone,
                        info,
                        ["reply", "dismiss"],
                        mid,
                    )

        self._edit(apply)
        return checked

    def _need(self, st, nid, kind, title, text, phone, info, actions, mid=None):
        st["needs"].setdefault(
            nid,
            {
                "id": nid,
                "type": kind,
                "title": title,
                "text": text[:300],
                "phone": phone,
                "donor_id": info.get("id"),
                "name": info.get("name"),
                "claim": mid,
                "at": self.clock(),
                "actions": actions,
                "state": "open",
            },
        )

    # ------------------------------------------------------------------ Needs you
    def needs(self, st=None, messages=None):
        st = st or self._read()
        items = [dict(i) for i in st["needs"].values() if i["state"] == "open"]
        running = st["status"] in ("running", "paused")
        if running and not self.app.wa_ok():
            items.append(
                {
                    "id": "whatsapp",
                    "type": "whatsapp",
                    "title": "WhatsApp is disconnected",
                    "actions": ["reconnect"],
                }
            )
        for key, row in st["rows"].items():
            job = self._job(row) if row.get("request_id") else None
            for rec in (job or {}).get("receipts", []):
                nid = "uncertain:" + str(rec.get("id"))
                if rec.get("state") == "Uncertain" and nid not in st["resolved"]:
                    items.append(
                        {
                            "id": nid,
                            "type": "uncertain",
                            "title": "A delivery is uncertain. Check WhatsApp before retrying.",
                            "donor_id": rec.get("id"),
                            "actions": ["mark_sent", "mark_not_sent"],
                        }
                    )
            if (
                row["state"] == "stopped"
                and row.get("error")
                and (f"stopped:{key}:{row.get('starts', 0)}") not in st["resolved"]
            ):
                items.append(
                    {
                        "id": f"stopped:{key}:{row.get('starts', 0)}",
                        "type": "stopped",
                        "title": f"{TITLES[key]} stopped: {row['error']}",
                        "actions": ["review"],
                    }
                )
        ap = st["approved"] or {}
        if running and ap.get("msg"):
            m = messages or self._messages()
            texts = {k: v["text"] for k, v in m.items() if isinstance(v, dict)}
            words = ap.get("words")
            # only a change of words counts: amounts change by themselves when money comes
            if words:
                now = {k: _wording(t) for k, t in texts.items()}
                changed = [k for k, d in words.items() if now.get(k) != d]
            else:
                now = {k: _digest(t) for k, t in texts.items()}
                changed = [k for k, d in ap["msg"].items() if now.get(k) != d]
            names = {
                "group": "group message",
                "dm": "donor message",
                "question": "share question",
                "volunteers": "volunteer message",
            }
            if changed:
                nid = "changed:" + _digest(",".join(k + now.get(k, "") for k in changed))
                if nid not in st["resolved"]:
                    items.append(
                        {
                            "id": nid,
                            "type": "changed",
                            "title": "Wording changed after you approved: "
                            + ", ".join(names[k] for k in changed),
                            "actions": ["review"],
                            "wording": bool(words),
                        }
                    )
        for phone, f in st["giki"].items():
            if f["step"] == "uncertain":
                items.append(
                    {
                        "id": "giki-uncertain:" + phone,
                        "type": "uncertain",
                        "title": f"{f['name']}: share message not confirmed",
                        "phone": phone,
                        "actions": ["giki_checked"],
                    }
                )
        if running and self.app.read_left() <= 0:
            goal = st["goal"] or {"at": self.clock(), "keep": False}
            stops = at_text(goal["at"] + GOAL_HOLD)
            items.append(
                {
                    "id": "goal",
                    "type": "goal",
                    "title": "The amount is complete. The case stays open."
                    if goal["keep"] or st["status"] == "paused"
                    else f"The amount is complete. Every row stops at {stops}.",
                    "actions": ["finish"] if goal["keep"] else ["finish", "keep_open"],
                }
            )
        active = [r for r in st["rows"].values() if r["state"] in ("running", "queued", "night")]
        done = sorted(k for k, r in st["rows"].items() if r["state"] == "done")
        if st["status"] == "running" and done and not active and self.app.read_left() > 0:
            nid = "all_done:" + ",".join(done)  # another row finishing later is told again
            if nid not in st["resolved"]:
                items.append(
                    {
                        "id": nid,
                        "type": "all_done",
                        "title": "Everything is sent. Switch on more rows, or finish the case.",
                        "actions": ["finish", "dismiss"],
                    }
                )
        return items

    def need_act(self, nid, op, amount=None, text=None):
        st = self._read()
        item = st["needs"].get(nid)
        if op == "check_payment":
            return self._pay(nid, amount)
        if op in ("agreed", "not_agreed"):
            if not item:
                raise ValueError("That item is already handled.")
            return self.giki_decide(item["phone"], op)
        if op == "reply" or op == "send_thanks":
            if not item or not str(text or "").strip():
                raise ValueError("Write the message first.")
            if (
                item.get("sending")
                and not item.get("note")
                and self.clock() - item["sending"] < 300
            ):
                raise ValueError("This thank-you is already going by itself.")
            res, note = self._send(item["phone"], str(text).strip(), kind="owner_text")
            if res != "ok":
                raise ValueError(note or "Not sent. Nothing was changed.")
            if (
                item["type"] == "giki_reply"
            ):  # a reply keeps the question open: their next answer is read again
                self._edit(lambda s: s["giki"].get(item["phone"], {}).update(step="waiting"))
            return self._resolve(nid)
        if op == "keep_open":
            return self.keep_open()
        if op == "restart":  # "stopped:<row>:<n>": start that row again
            part = nid.split(":")
            if len(part) != 3 or part[0] != "stopped":
                raise ValueError("That item is already handled.")
            self.row_op(part[1], "start")
            return self._resolve(nid)
        if op in (
            "not_paid",
            "dismiss",
            "review",
            "mark_sent",
            "mark_not_sent",
            "giki_checked",
            "reconnect",
            "finish",
        ):
            if op == "reconnect":
                try:
                    self.app.api("/app/reconnect")
                except Exception:
                    raise ValueError("Could not reconnect from here. Tap WhatsApp.") from None
                return self.view()
            if op == "finish":
                return self.finish(False)
            if op in ("mark_sent", "mark_not_sent"):
                did = nid.split(":", 1)[1]
                try:
                    self.hub.book.delivery(did, "Sent" if op == "mark_sent" else "Not contacted")
                except Exception:
                    pass
            if op == "giki_checked":
                self._edit(
                    lambda s: s["giki"].get(nid.split(":", 1)[1], {}).update(step="declined")
                )
            return self._resolve(nid)
        raise ValueError("Choose one of the actions shown.")

    def _resolve(self, nid):
        def apply(st):
            if nid in st["needs"]:
                st["needs"][nid]["state"] = "done"
            elif nid not in st["resolved"]:
                st["resolved"].append(nid)

        self._edit(apply)
        return self.view()

    # ------------------------------------------------------------------ money: confirmed once, left updated once
    def _pay(self, nid, amount):
        if (
            type(amount) not in (int, float)
            or isinstance(amount, bool)
            or not 1 <= amount <= 100000000
            or amount != amount
        ):
            raise ValueError("Enter the amount you received.")
        amount = int(amount)
        with self.lock:
            st = self._read()
            item = st["needs"].get(nid)
            if not item or item["type"] != "payment" or item["state"] != "open":
                raise ValueError("That payment was already handled.")
            claim = item["claim"]
            pay = st["payments"].get(claim)
            if not pay:
                rec = self._donor(item.get("donor_id"))
                before = float(rec.get("amount") or 0) if rec and rec.get("donated") else 0.0
                left = self.app.read_left()
                pay = st["payments"][claim] = {
                    "amount": amount,
                    "donor_id": rec["id"] if rec else None,
                    "total": before + amount,
                    "left": max(0, left - amount),
                    "at": self.clock(),
                }
                self._write(
                    st
                )  # targets are fixed first, so a retry after a crash cannot add twice
            if pay.get("donor_id"):
                self.hub.book.update(pay["donor_id"], donated=True, amount=pay["total"])
            if self.app.read_left() != pay["left"]:
                self.app.set_left(pay["left"])
            st = self._read()
            item = st["needs"][nid]
            item["state"] = "done"
            greet = self._address(self._donor(item.get("donor_id")) or {})
            thanks = f"{greet},\n\n{self.app.thank_text()}"
            st["needs"]["thank:" + claim] = {
                "id": "thank:" + claim,
                "type": "thank",
                "title": f"Thank {item['name']}",
                "text": thanks,
                "phone": item["phone"],
                "donor_id": item.get("donor_id"),
                "name": item["name"],
                "claim": claim,
                "at": self.clock(),
                "actions": ["send_thanks", "dismiss"],
                "state": "open",
            }
            self._write(st)
        return self.view()

    # ------------------------------------------------------------------ the page
    def tick(self, quick=False):
        """Called every few seconds. Follows the engines, starts the next approved row, reads replies."""
        if not self.worker.acquire(blocking=False):
            return
        try:
            st = self._read()
            if not quick and st.get("pending_optouts"):
                self._edit(self._retry_optouts)
            if st["status"] == "running":
                self._edit(self._advance)
            if quick:  # a tap only starts the next row; reading chats (slow WhatsApp calls) is the background loop's job
                return
            if st["status"] == "running":
                self._flow(self._scan() or set())
                self._thank()
                self._goal()
            self._check_unsure()
            self._commands()
            self._tell_owner()
        finally:
            self.worker.release()

    # ------------------------------------------------------------------ the owner's WhatsApp: short commands
    def _commands(self):
        """Commands the owner sends from their own WhatsApp to the GiveLife number. Each gets a reply. Only that chat
        is read, a command older than 10 minutes never runs, and each message runs at most once."""
        store = self.app.STORE
        if not store:
            return
        try:
            msgs = self.app.scan_messages(self.app.owner_jid())
        except Exception:
            return
        seen = list((store.get(COMMANDS) or {}).get("seen", []))
        for m in sorted(msgs, key=autopilot._stamp):
            mid = m.get("id")
            if not mid or m.get("is_from_me") or mid in seen:
                continue
            seen.append(mid)
            # saved before it runs: a crash never runs it twice
            store.put(COMMANDS, {"seen": seen[-200:]})
            if self.clock() - autopilot._stamp(m) <= COMMAND_AGE:
                reply = self.command(str(m.get("content") or ""))
                if reply:
                    self.app.owner_alert(reply, team=False)

    def command(self, text):
        """One owner command -> the reply ('' = not a command)."""
        t = " ".join(str(text).lower().replace(",", "").split())
        # "stop." / "Stop!" / "45k left." are the same command ("?" alone is status)
        t = t.rstrip(".!?") or t
        try:
            if t in ("help", "commands"):
                return HELP
            m = LEFT_RE.fullmatch(t)
            if m:  # the amount can be set with or without a running case
                left = _rupees(m[1] or m[3], m[2] or m[4])
                self.set_left(left)
                return f"✓ Done: Rs. {left:,} left."
            if self._read()["status"] not in ("running", "paused"):
                return IDLE if t in WORDS or ANSWER_RE.fullmatch(t) else ""
            if t in ("status", "?"):
                return self._status_text()
            if t in ("stop", "pause"):
                self.pause()
                return "✓ Done: everything is paused. Send start to carry on."
            if t in ("start", "resume"):
                self.resume()
                if not self.in_hours():  # the rows wait for the hours (set on the next tick)
                    return f"✓ Done: it starts by itself at {self._opens(self.settings()['hours'])} (sending hours)."
                return "✓ Done: sending again. Nobody gets a message twice."
            if t == "wait":
                self.keep_open()
                return "✓ Done: the case stays open. Nothing stops by itself."
            if t == "finish":
                self.finish(True)
                return "✓ Done: the case is finished. Every row stopped. History is kept."
            m = ANSWER_RE.fullmatch(t)
            if m:
                return self._answer(int(m[1]), m[2], m[3], m[4])
        except ValueError as e:
            return f"Not done: {e}"
        return ""

    def _answer(self, n, word, number, thousand):
        numbers = self._read()["alerts"].get("numbers") or []
        if not 1 <= n <= len(numbers):
            return f"Not done: there is no item {n}. Send status for the list."
        item = next((i for i in self.needs() if i["id"] == numbers[n - 1]), None)
        if not item:
            return f"Item {n} is already handled."
        if number is None:
            op, done = ANSWERS.get((_kind(item), word), (None, ""))
            if not op:
                return f"Not done: item {n} needs the Case page."
            self.need_act(item["id"], op)
            return f"✓ Done: item {n} {done}."
        if item["type"] != "payment":
            return f"Not done: item {n} is not a payment."
        amount = _rupees(number, thousand)
        self.need_act(item["id"], "check_payment", amount=amount)
        return (
            f"✓ Done: Rs. {amount:,} from {item['name']}. The thank-you goes by itself. "
            f"Rs. {self.app.read_left():,} left."
        )

    def _status_text(self):
        st = self._read()
        hours = self.settings()["hours"]
        state = {"running": "sending", "paused": "paused"}.get(st["status"], st["status"])
        if st["status"] == "running" and st["night"]:
            state = f"waiting for sending hours, starts at {self._opens(hours)}"
        lines = [f"GiveLife Case: {state}", *self._row_lines(st)]
        lines.append(f"Rs. {self.app.read_left():,} left")
        items = _alertable(self.needs(st))
        numbers = _numbered(st["alerts"].get("numbers"), items)
        if items:
            lines += self._item_lines(items, numbers)
        self._edit(lambda s: s["alerts"].update(numbers=numbers))
        return "\n".join(lines)

    # ------------------------------------------------------------------ settles by itself
    def _thank(self):
        """After the owner confirms money, the prepared thank-you goes by itself, once, in sending hours. A send that
        may have gone is never repeated: it waits for the owner."""
        st = self._read()
        if st["night"] or not self.in_hours():
            return
        item = next(
            (
                i
                for i in st["needs"].values()
                if i["type"] == "thank" and i["state"] == "open" and not i.get("sending")
            ),
            None,
        )
        if not item:
            return
        nid = item["id"]
        now = self.clock()
        # reserved first: a crash never sends it twice
        self._edit(lambda s: s["needs"][nid].update(sending=now))
        result, note = self._send(item["phone"], item["text"], kind="owner_text")

        def done(s):
            it = s["needs"][nid]
            if result == "ok":
                it["state"] = "done"
                self._log(s, f"Thank-you sent to {it['name']}.")
            elif result == "blocked":
                it["state"] = "done"
                self._log(s, f"No thank-you for {it['name']}: {note}")
            elif result == "retry" and it.get("tries", 0) < 2:
                # refused, so nothing went: it is tried again later
                it.update(sending=0, tries=it.get("tries", 0) + 1)
            else:
                it["note"] = note or "Not sent. Send it yourself."

        self._edit(done)

    def keep_open(self):
        """The owner keeps a complete case open: nothing stops by itself until the amount changes."""
        self._edit(lambda s: s.__setitem__("goal", {"at": self.clock(), "keep": True}))
        return self.view()

    def _goal(self):
        """Rs 0 (only money the owner confirmed, or an amount the owner set): every row stops by itself after
        15 minutes, unless the owner keeps the case open. The final update is prepared and sent to the owner."""
        st = self._read()
        if self.app.read_left() > 0:
            if st["goal"]:
                self._edit(lambda s: s.__setitem__("goal", None))
            return
        if not st["goal"]:
            self._edit(lambda s: s.__setitem__("goal", {"at": self.clock(), "keep": False}))
            return
        if st["goal"]["keep"] or self.clock() - st["goal"]["at"] < GOAL_HOLD:
            return
        view = self.finish(True)
        self._edit(lambda s: self._log(s, "Rs. 0 left: every row stopped by itself."))
        if self.settings()["alerts"]:
            update = (view.get("drafts") or {}).get("update")
            text = "GiveLife Case: the amount is complete. Every row stopped by itself."
            if update:
                text += (
                    "\n\nFinal update for the group (forward it when you are ready):\n\n" + update
                )
            self.app.owner_alert(text)

    def _check_unsure(self):
        """An unsure DM is looked up once in the chat: the poster (or text) is there from around that time = marked
        sent, as the owner's "It was sent". Not there or cannot tell = it waits for the owner. Nothing is sent again."""
        st = self._read()
        if st["status"] not in ("running", "paused"):
            return
        checked, found = [], []
        for row in st["rows"].values():
            job = self._job(row) if row.get("request_id") else None
            for rec in (job or {}).get("receipts", []):
                nid = "uncertain:" + str(rec.get("id"))
                if (
                    rec.get("state") != "Uncertain"
                    or nid in st["resolved"]
                    or nid in st["chat_checked"]
                ):
                    continue
                checked.append(nid)
                donor = self._donor(rec.get("id"))
                if (
                    donor
                    and rec.get("time")
                    and self._went(donor["phone"], rec["time"], job.get("poster", True))
                ):
                    found.append((nid, rec["id"]))
        if not checked:
            return
        for _, did in found:
            try:
                self.hub.book.delivery(did, "Sent")
            except Exception:
                pass

        def apply(s):
            s["chat_checked"] += checked
            for nid, _ in found:
                if nid not in s["resolved"]:
                    s["resolved"].append(nid)
                self._log(s, "An unsure DM was found in the chat: marked sent.")

        self._edit(apply)

    def _went(self, phone, when, poster):
        try:
            msgs = self.app.scan_messages(normalize_phone(phone) + "@s.whatsapp.net", fresh=True)
        except Exception:
            return False
        return any(
            m.get("is_from_me")
            and (not poster or m.get("media_type") == "image")
            and when - 15 * 60 <= autopilot._stamp(m) <= when + 120
            for m in msgs
        )

    # ------------------------------------------------------------------ sending hours and alerts (one choice for all cases)
    def settings(self):
        store = self.app.STORE
        raw = store.get(SETTINGS) if store else None
        raw = raw if isinstance(raw, dict) else {}
        return {
            "hours": raw.get("hours") if raw.get("hours") in HOURS else "team",
            "alerts": raw.get("alerts") is not False,
        }

    def set_settings(self, changes):
        if not isinstance(changes, dict) or not changes or set(changes) - {"hours", "alerts"}:
            raise ValueError("Choose a setting to change.")
        if "hours" in changes and changes["hours"] not in HOURS:
            raise ValueError("Choose sending hours from the list.")
        if "alerts" in changes and not isinstance(changes["alerts"], bool):
            raise ValueError("Choose alerts on or off.")
        store = self.app.STORE
        if not store:
            raise ValueError("Persistent storage is unavailable. Nothing was saved.")
        turned_on = changes.get("alerts") is True and not self.settings()["alerts"]
        store.put(SETTINGS, {**self.settings(), **changes})
        if turned_on:  # a first message: where alerts arrive, and what can be replied
            self.app.owner_alert(WELCOME + HELP, team=False)
        self.tick(quick=True)  # new hours apply at once
        return self.view()

    def _now(self):
        return datetime.datetime.fromtimestamp(self.clock(), team_rules.PKT)

    def _minute(self):
        now = self._now()
        return now.hour * 60 + now.minute

    def in_hours(self, hours=None):
        return not sending_opens(hours or self.settings()["hours"], self.clock())

    def _opens(self, hours):
        """When sending starts again, as the owner reads it: '6:00 PM'."""
        minute = self._minute()
        starts = sorted(a for a, _ in HOURS[hours])
        return clock_text(next((a for a in starts if a > minute), starts[0]))

    def _group_off(self):
        try:
            if self.app.auto_on():
                self.app.set_auto(False)
        except Exception:
            pass

    def _night(self, st):
        """Outside the sending hours every row stops between people (as Pause all does) and starts again by itself
        when the hours come back. Nobody already contacted is repeated. True while sending waits."""
        if self.in_hours():
            if st["night"]:
                st["night"] = False
                for row in st["rows"].values():
                    if row["state"] == "night":
                        row.update(state="queued", starts=row.get("starts", 0) + 1, job=None)
                self._log(st, "Sending hours: started again by itself.")
            return False
        for key, row in st["rows"].items():
            if row["state"] in ("running", "queued"):
                if key == "group":
                    self._group_off()
                else:
                    self._cancel_row(row)
                row["state"] = "night"
            if row["state"] == "night" and key in GIKI_GROUPS and row.get("request_id"):
                # the person being finished when sending stopped still joins GIKI sharing
                job = self._job(row)
                if job:
                    self._giki_sync(st, job, key)
        if not st["night"]:
            st["night"] = True
            self._log(st, "Outside sending hours: everything waits and starts again by itself.")
        return True

    def _tell_owner(self):
        """WhatsApp to the owner: what waits in Needs you (one numbered message, at most every 20 minutes; at night it
        waits for the morning) and a short day summary at 10:30 PM. WhatsApp off counts after 5 minutes."""
        st = self._read()
        if st["status"] not in ("running", "paused") or not self.settings()["alerts"]:
            return
        now, minute = self.clock(), self._minute()
        old = {"sent": [], "last": 0, "wa_down": 0, "day": "", **st["alerts"]}
        al = copy.deepcopy(old)
        items = _alertable(self.needs(st))
        down = any(i["type"] == "whatsapp" for i in items)
        al["wa_down"] = (al["wa_down"] or now) if down else 0
        if down and now - al["wa_down"] < WA_GRACE:
            items = [i for i in items if i["type"] != "whatsapp"]
        ids = [i["id"] for i in items]
        al["sent"] = [
            i for i in al["sent"] if i in ids
        ]  # an item that comes back later is told again
        awake = ALERT_SLEEP[1] * 60 <= minute < ALERT_SLEEP[0] * 60
        if (
            awake
            and now - al["last"] >= ALERT_GAP
            and set(ids) - set(al["sent"])
            and self.app.owner_alert(self._alert_text(items, _numbered(al.get("numbers"), items)))
        ):
            # "1 2000" answers item 1 (the numbers stay with their items for the whole case)
            al.update(sent=ids, last=now, numbers=_numbered(al.get("numbers"), items))
        day = self._now().date().isoformat()
        if (
            DAY_SUMMARY <= minute < ALERT_SLEEP[0] * 60
            and al["day"] != day
            and self.app.owner_alert(self._day_text(st, items))
        ):
            al["day"] = day
        if al != old:
            self._edit(lambda s: s.__setitem__("alerts", al))

    def _alert_text(self, items, numbers):
        head = (
            f"GiveLife Case: {_count(len(items), 'thing')} need{'s' if len(items) == 1 else ''} you"
        )
        lines = [head, *self._item_lines(items, numbers)]
        lines.append(f"Rs. {self.app.read_left():,} left. Or open the Case page.")
        return "\n".join(lines)

    def _item_lines(self, items, numbers):
        """Numbered (each item keeps its number), at most 6, each with how to answer it from WhatsApp."""
        lines = []
        for it in items[:6]:
            n = numbers.index(it["id"]) + 1
            who = ""
            if it["type"] == "uncertain" and it.get("donor_id"):
                who = ((self._donor(it["donor_id"]) or {}).get("name") or "") + ": "
            quote = f' "{it["text"][:80]}"' if it.get("text") else ""
            hint = HINTS.get(_kind(it), "")
            hint = f" ({hint.format(n=n)})" if hint else ""
            lines.append(f"{n}) {who}{it['title']}{quote}{hint}")
        if len(items) > 6:
            lines.append(f"…and {len(items) - 6} more on the Case page")
        return lines

    def _row_lines(self, st):
        m, lines = self._messages(), []
        for key in ROWS:
            row = st["rows"].get(key)
            if not row or row["state"] == "off":
                continue
            v = self._row_view(st, key, {}, m)
            if key == "group":
                lines.append(f"{TITLES[key]}: {_count(v['sent'], 'post')} today")
            elif row["state"] == "done":
                lines.append(f"{TITLES[key]}: done, {v['sent']} sent")
            else:
                lines.append(f"{TITLES[key]}: {v['sent']} sent, {v['left'] or 0} left")
        return lines

    def _day_text(self, st, items):
        lines = ["GiveLife Case: today", *self._row_lines(st)]
        start = self._now().replace(hour=0, minute=0, second=0, microsecond=0).timestamp()
        came = sum(p["amount"] for p in st["payments"].values() if p.get("at", 0) >= start)
        lines.append(f"Rs. {came:,} confirmed today · Rs. {self.app.read_left():,} left")
        if items:
            lines.append(
                f"{_count(len(items), 'thing')} wait{'s' if len(items) == 1 else ''} for you."
            )
        hours = self.settings()["hours"]
        if st["status"] == "paused":
            lines.append("Paused: nothing sends until you resume.")
        elif hours != "any":
            lines.append(f"Sending starts again at {self._opens(hours)}.")
        return "\n".join(lines)

    def _live_outside(self, st, key):
        """Is this row's engine already ON, started from the main page (Auto) or the Donors page instead of by this
        case run? The Case page shows it as ON, so it never says Off about something that is sending."""
        if (st["rows"].get(key) or {}).get("state") == "running":
            return False  # this case run is running it itself
        try:
            if key == "group":
                return bool(self.app.auto_on())
            if key not in ("top", "important", "volunteers"):
                return False
            jobs = self.hub.volunteers.jobs if key == "volunteers" else self.hub.jobs
            if not jobs.active:
                return False
            s = jobs.status()
            if s.get("state") not in ("Sending", "Waiting", "Starting"):
                return False
            return key == "volunteers" or s.get("scope") == key
        except Exception:
            return False

    def live_off(self, key):
        """Switch OFF what is already on outside this case run: the same switch the main page / Donors page use."""
        if key not in ROWS:
            raise ValueError("Choose a row.")
        with self.lock:
            st = self._read()
            if self._live_outside(st, key):
                if key == "group":
                    self.app.set_auto(False)
                else:
                    (self.hub.volunteers.jobs if key == "volunteers" else self.hub.jobs).cancel()
        return self.view()

    def _row_view(self, st, key, aud, m=None):
        plan, ap, row = st["plan"][key], st["approved"], st["rows"].get(key)
        m = m or self._messages()
        out = {
            "live": self._live_outside(st, key),
            "key": key,
            "title": TITLES[key],
            "enabled": plan["enabled"],
            "state": (row or {}).get("state", "idle"),
            "plan": {k: v for k, v in plan.items() if k not in ("enabled", "ids")},
            "has_msg": bool(
                m[{"group": "group", "volunteers": "volunteers"}.get(key, "dm")]["text"].strip()
            ),
            "sent": 0,
            "left": None,
            "next_at": None,
            "note": (row or {}).get("error") or (row or {}).get("note") or "",
        }
        if key == "group":
            s = self.app.ENGINE.summary()
            out["sent"] = s.get("posts_today", 0)
            nxt = [
                n.get("due_at")
                for n in (self.app.ENGINE.status().get("next") or [])
                if n.get("due_at")
            ]
            out["next_at"] = min(nxt) if nxt and out["state"] == "running" else None
        else:
            job = self._job(row) if row and row.get("request_id") else None
            ids = ap["ids"][key] if ap else aud.get(key, [])
            if job:
                seen = {r.get("id") for r in job.get("receipts", [])}
                out["sent"] = (job.get("previous_sent") or 0) + (job.get("sent") or 0)
                out["left"] = len([i for i in job.get("ids", []) if i not in seen])
                out["next_at"] = (
                    (job.get("next_at") or job.get("next_batch_at"))
                    if out["state"] == "running"
                    else None
                )
            else:
                out["left"] = len(ids) if plan["enabled"] else 0
        if key in GIKI_GROUPS:
            people = [f for f in st["giki"].values() if f.get("row") == key]
            steps = [f["step"] for f in people]
            out["giki"] = {
                "waiting": steps.count("waiting"),
                "agreed": steps.count("agreed"),
                "shared": steps.count("shared"),
                "needs": steps.count("needs") + steps.count("uncertain"),
                "declined": steps.count("declined"),
                "people": [{"name": f["name"], "step": f["step"]} for f in people[:60]],
            }
        action = "review"
        if out["state"] in ("running", "night"):
            action = "pause"
        elif out["state"] in ("paused", "stopped", "queued") and st["status"] == "running":
            action = "start"
        elif st["status"] in ("finished", "paused") or not plan["enabled"]:
            action = "review" if plan["enabled"] else "none"
        out["action"] = action
        return out

    def view(self):
        st = self._read()
        aud = self.audiences(st["plan"]) if st["status"] in ("idle", "paused") else {}
        reg = self.hub.cases._load()
        cur = next((c for c in reg["cases"] if c["id"] == reg["current"]), {})
        m = self._messages()
        status = st["status"]
        cfg = self.settings()
        night = status == "running" and st["night"]
        return {
            "status": status,
            "settings": {**cfg, "hours_text": HOURS_TEXT[cfg["hours"]]},
            "night": night,
            "opens_at": self._opens(cfg["hours"]) if night else None,
            "case": {
                "id": reg["current"],
                "name": cur.get("name", ""),
                "left": self.app.read_left(),
                "confirmed": self._confirmed(),
            },
            "whatsapp": bool(self.app.wa_ok()),
            "rows": [self._row_view(st, k, aud, m) for k in ROWS],
            "needs": self.needs(st, m),
            "checks": self.checks(st, m),
            "written": case_setup.written(m["group"]["text"]),
            "look": bool(st["look"]),
            "approved": bool(st["approved"]),
            "plan_ids": {"important": list(st["plan"]["important"].get("ids") or [])},
            "log": st["log"][-8:],
            "drafts": st.get("drafts"),
            "payment": {"number": autopilot.ACCOUNT},
            "cases": [
                {"id": c["id"], "name": c["name"], "current": c["id"] == reg["current"]}
                for c in reg["cases"]
            ],
            "deleted_cases": self.hub.cases.deleted(),
        }

    def set_left(self, left):
        """The amount still needed, changed from the case page (same path as the amount chip)."""
        if type(left) not in (int, float) or isinstance(left, bool) or left != left:
            raise ValueError("Enter the amount still needed, in rupees.")
        if not 0 <= left <= 100000000:
            raise ValueError("Enter an amount from 0 to 100,000,000.")
        self.app.set_left(int(left))
        return self.view()

    def act(self, body):
        op = body.get("action")
        if op == "plan":
            return self.set_plan(body.get("plan"))
        if op == "summary":
            return self.summary(body.get("key"))
        if op == "add_row":
            return self.add_row(body.get("key"), body.get("token"), body.get("extras"))
        if op == "live_off":
            return self.live_off(body.get("key"))
        if op == "start":
            return self.start(body.get("token"), body.get("extras"))
        if op == "resume":
            return self.resume()
        if op == "pause":
            return self.pause()
        if op == "row":
            return self.row_op(body.get("key"), body.get("op"))
        if op == "finish":
            return self.finish(body.get("confirm"))
        if op == "problems":
            return {"problems": self.problems(body.get("name"))}
        if op == "check":
            return self.mark_checked(body.get("name"))
        if op == "left":
            return self.set_left(body.get("left"))
        if op == "settings":
            return self.set_settings(body.get("settings"))
        if op == "need":
            return self.need_act(
                body.get("id"), body.get("op"), body.get("amount"), body.get("text")
            )
        raise ValueError("Unknown action.")
