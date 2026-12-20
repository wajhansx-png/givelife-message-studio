"""Volunteers: people who help share the case. A name and a private number, one message the owner writes, and the same
safe batch sending as donors (gaps, saved receipts, never twice) but with their own list, their own records and no appeal rules."""

from persist import atomic_write
import re, threading, time
from donor_book import DonorBook, normalize_phone
from donor_delivery import DonorDelivery


class VolunteerBook(DonorBook):
    KEY = "volunteer_book"
    FILE = "volunteer-book.json"

    @staticmethod
    def queue_key(r):
        """The owner's dragged order first (1..N), then everyone as before; DM all sends in the order shown."""
        return DonorBook.pinned_key(r) + DonorBook.queue_key(r)


class VolunteerDelivery(DonorDelivery):
    KEY = "volunteer_delivery"
    FILE = "volunteer-delivery.json"
    KIND = "volunteer_batch"
    CLAIM = "volunteer_batch_request_"
    NAMES_AT_SEND = True
    REPAIR_AFTER_RESTART = (
        True  # the greeting comes from the list at each send, so a restart can carry on
    )

    def _fresh_caption(self, job, index):
        # Volunteer text uses the volunteer greeting path, not donor template personalization.
        if "custom_template" in job:
            return job["custom_template"]
        return super()._fresh_caption(job, index)


class Volunteers:
    MESSAGE_KEY = "volunteer_message"
    MESSAGE_FILE = "volunteer-message.txt"
    BOOK = VolunteerBook
    DELIVERY = VolunteerDelivery
    LINE = ""  # "" = the main WhatsApp; another list (the Giki one) names its own WhatsApp line
    MAX = 4000
    START_DELAYS = (0, 300, 600, 900, 1800, 3600, 7200)

    def __init__(self, app, eligible):
        self.app = app
        self.book = self.BOOK(app.DATA, app.STORE)
        self.lock = threading.RLock()
        line = self.LINE
        self.jobs = self.DELIVERY(
            app.DATA,
            app.STORE,
            self.book,
            lambda body: app.send_custom(
                {
                    **body,
                    # a ticked PDF / video after the DM keeps its own kind; everything else is a volunteer DM
                    "kind": "dm_extra"
                    if body.get("kind") == "dm_extra"
                    else VolunteerDelivery.KIND,
                    **({"line": line} if line else {}),
                }
            ),
            self.message,
            (lambda: app.line_ok(line)) if line else app.wa_ok,
            lambda: app.on_hold(),
            eligible,
            self.first_name,
        )
        if hasattr(app, "send_chat"):
            self.jobs.chat_scope = lambda: app.send_chat(line)
        if line:  # a list on its own WhatsApp (Giki) checks the chat before anything is sent again
            self.jobs.peek = lambda body: app.newest_sent({**body, "line": line})
            self.jobs.seen = lambda body, after: app.sent_after({**body, "line": line}, after)
        self.path = app.DATA / self.MESSAGE_FILE

    @staticmethod
    def first_name(label):
        first = re.sub(r"[^\w\s'-]", " ", str(label)).split()
        return (first[0].capitalize() if first else ""), "Brother"

    def pace(self, body):
        """How DM all is spread out: the gap, the batch size and the rests. The main volunteers keep their fixed pace."""
        return {"gap_seconds": body.get("gap_seconds", 180), "chunk": 20}

    def case_text(self):
        """The case message DM Case sends, read at the moment of the click."""
        return self.app.get_message("group")["text"]

    def case_extras(self):
        """{"pdf": bool, "video": bool} sent after DM Case. The main volunteers send none."""
        return {}

    def message(self):
        text = self.app.STORE.get(self.MESSAGE_KEY) if self.app.STORE else None
        if text is None and self.path.exists():
            text = self.path.read_text(encoding="utf-8")
        return text if isinstance(text, str) else ""

    def set_message(self, text):
        if not isinstance(text, str) or len(text) > self.MAX:
            raise ValueError(f"Write the message in at most {self.MAX:,} characters.")
        text = text.replace("\r\n", "\n").strip()
        if self.app.STORE:
            self.app.STORE.put(self.MESSAGE_KEY, text)
        atomic_write(self.path, text)
        return {"message": text}

    def view(self, query=""):
        out = self.book.list("all", query)
        out["message"] = self.message()
        out["delivery"] = self.jobs.status()
        return out

    def mutate(self, body):
        action = body.get("action")
        if action == "add":
            name = str(body.get("name", "")).strip()
            if not name:
                raise ValueError("Write the volunteer's name.")
            phone = body.get("phone", "")
            if not str(phone).strip():
                raise ValueError("Add their WhatsApp number so the message can reach them.")
            if normalize_phone(phone) == normalize_phone(self.app.OWNER_PHONE):
                raise ValueError("This is your connected account.")
            return self.book.add(name, phone, source="Volunteer")
        if action == "update":
            return self.book.update(
                body.get("id", ""),
                expected_updated_at=body.get("expected_updated_at"),
                **{k: v for k, v in body.items() if k == "name"},
            )
        if action == "delete":
            return self.book.delete(body.get("id", ""))
        if action == "restore":
            return self.book.restore(body.get("id", ""))
        if action == "order":
            return self.book.set_list_order(body.get("ids"))
        if action == "message":
            return self.set_message(body.get("text"))
        if action == "stop":
            return self.jobs.cancel()
        if action == "send_case" or action == "send_one" and "text" in body:
            text = self.case_text() if action == "send_case" else body.get("text")
            maximum = 8000 if action == "send_case" else self.MAX
            if not isinstance(text, str) or not text.strip() or len(text) > maximum:
                raise ValueError(
                    "The current case message is empty or too long. Edit it before sending."
                    if action == "send_case"
                    else f"Write the message for volunteers first (up to {maximum:,} characters)."
                )
            return self.jobs.start(
                "selected",
                body.get("gap_seconds", 180),
                ids=[self.book.resolve(body.get("id", ""))["id"]],
                limit=1,
                request_id=body.get("request_id"),
                poster=action == "send_case",
                skip_contacted=False,
                custom_template=text,
                **(self.case_extras() if action == "send_case" else {}),
            )
        if action in ("send_all", "send_one"):
            if not self.message().strip():
                raise ValueError(
                    "Write the message for volunteers first (the box under the list), then send."
                )
            if action == "send_one":
                return self.jobs.start(
                    "selected",
                    body.get("gap_seconds", 180),
                    ids=[self.book.resolve(body.get("id", ""))["id"]],
                    limit=1,
                    request_id=body.get("request_id"),
                    poster=False,
                    skip_contacted=False,
                )
            delay = body.get("delay_seconds", 0)
            if type(delay) is not int or delay not in self.START_DELAYS:
                raise ValueError("Choose Send now, 5, 10, 15, 30 minutes, 1 hour or 2 hours.")
            pace = self.pace(body)
            with self.lock:
                rid = body.get("request_id")
                old = next(
                    (
                        j
                        for j in self.jobs.export_jobs()["jobs"]
                        if rid and j.get("request_id") == rid
                    ),
                    None,
                )
                if old:
                    if (
                        old.get("start_delay_seconds", 0) != delay
                        or old.get("poster") != bool(body.get("poster", True))
                        or old.get("gap_seconds") != pace["gap_seconds"]
                    ):
                        raise ValueError(
                            "This request was already used for another volunteer batch. Check its delivery status."
                        )
                    return {
                        "job": self.jobs._public(old),
                        "reply": "This volunteer batch is already tracked. Its original send time is unchanged.",
                    }
                result = self.jobs.start(
                    "all",
                    pace["gap_seconds"],
                    limit=None,
                    chunk=pace["chunk"],
                    **({"rests": pace["rests"]} if "rests" in pace else {}),
                    request_id=rid,
                    poster=bool(body.get("poster", True)),
                    skip_contacted=bool(body.get("skip_contacted", True)),
                    hold_until=time.time() + delay if delay else None,
                )
                self.jobs._update(result["job"]["id"], start_delay_seconds=delay)
            if delay:
                result["reply"] = (
                    f"Volunteer DMs scheduled to start in {delay // 60} minutes. The saved message and poster choice are queued; you can close the app."
                )
            return result
        raise ValueError("Unknown volunteer action.")
