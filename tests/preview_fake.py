import re

"""Local full-stack preview. Every WhatsApp request goes to a fake server."""

import os, sys, tempfile, json, threading, shutil, time
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from email.parser import BytesParser
from email.policy import default

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
events = []
incoming = []
events_lock = threading.Lock()


def record(item):
    with events_lock:
        events.append(item)
        EVENTS.write_text(json.dumps(events, ensure_ascii=False), encoding="utf-8")


# Extra WhatsApp devices (the Giki line). The main device is always linked. A new device becomes linked a moment
# after its pairing code or QR was asked for (FAKE_LINK_DELAY seconds), like a person finishing the steps.
DEVICES = {"fake-device": {"linked": True}}
PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
    "0000000d49444154789c63f8ffff3f0005fe02fea7d6d6a50000000049454e44ae426082"
)


def device_linked(name):
    row = DEVICES.get(name)
    if not row:
        return False
    at = row.get("pending")
    if (
        not row.get("linked")
        and at
        and time.time() - at >= float(os.environ.get("FAKE_LINK_DELAY", "1.5"))
    ):
        row["linked"] = True
    return bool(row.get("linked"))


class FakeWhatsApp(BaseHTTPRequestHandler):
    def response(self, data, status=200):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        # FAKE_WA_DELAY=0.4 makes every WhatsApp call slow like a remote bridge; FAKE_WA_LOG=file counts the calls
        if os.environ.get("FAKE_WA_LOG"):
            with open(os.environ["FAKE_WA_LOG"], "a") as f:
                f.write(self.path.split("?")[0] + "\n")
        if os.environ.get("FAKE_WA_DELAY"):
            time.sleep(float(os.environ["FAKE_WA_DELAY"]))
        parts = self.path.split("?")[0].strip("/").split("/")
        if parts[0] == "statics":
            self.send_response(200)
            self.send_header("Content-Type", "image/png")
            self.send_header("Content-Length", str(len(PNG)))
            self.end_headers()
            return self.wfile.write(PNG)
        if parts[0] == "devices":
            if len(parts) == 1:
                return self.response(
                    {
                        "code": "SUCCESS",
                        "results": [{"id": d, "state": "x"} for d in DEVICES] or None,
                    }
                )
            name = parts[1]
            if name not in DEVICES:
                return self.response(
                    {"code": "INTERNAL_SERVER_ERROR", "message": "device " + name + " not found"},
                    500,
                )
            up = device_linked(name)
            if len(parts) == 2:
                jid = "923009998888:12@s.whatsapp.net" if up and name != "fake-device" else ""
                return self.response({"code": "SUCCESS", "results": {"id": name, "jid": jid}})
            if parts[2] == "status":
                return self.response(
                    {"code": "SUCCESS", "results": {"is_connected": up, "is_logged_in": up}}
                )
            if parts[2] == "login":
                DEVICES[name]["pending"] = time.time()
                link = "http://127.0.0.1:" + str(self.server.server_port) + "/statics/qrcode/qr.png"
                return self.response(
                    {"code": "SUCCESS", "results": {"qr_link": link, "qr_duration": 30}}
                )
        if "/status" in self.path:
            return self.response(
                {"code": "SUCCESS", "results": {"is_connected": True, "is_logged_in": True}}
            )
        if "/messages" in self.path:
            return self.response({"results": {"data": list(incoming)}})
        if "/chats" in self.path or "/contacts" in self.path:
            return self.response(
                {
                    "results": {
                        "data": [
                            {
                                "id": "923001234567@s.whatsapp.net",
                                "name": "Jr Accounts",
                                "is_group": False,
                            }
                        ]
                    }
                }
            )
        return self.response({"results": []})

    def do_POST(self):
        raw = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        fields = {}
        if "multipart/form-data" in self.headers.get("Content-Type", ""):
            msg = BytesParser(policy=default).parsebytes(
                (
                    "Content-Type: "
                    + self.headers["Content-Type"]
                    + "\r\nMIME-Version: 1.0\r\n\r\n"
                ).encode()
                + raw
            )
            for part in msg.iter_parts():
                name = part.get_param("name", header="content-disposition")
                if name != "image":
                    fields[name] = part.get_payload(decode=True).decode("utf-8")
        else:
            try:
                fields = json.loads(raw)
            except Exception:
                fields = {}
        parts = self.path.split("?")[0].strip("/").split("/")
        if parts[0] == "devices":
            if len(parts) == 1:
                DEVICES.setdefault(str(fields.get("device_id")), {})
                return self.response({"code": "SUCCESS", "message": "Device added", "results": {}})
            name = parts[1]
            if name not in DEVICES:
                return self.response(
                    {"code": "INTERNAL_SERVER_ERROR", "message": "device " + name + " not found"},
                    500,
                )
            if parts[2:] == ["login", "code"]:
                DEVICES[name]["pending"] = time.time()
                return self.response({"code": "SUCCESS", "results": {"pair_code": "ABCD-EFGH"}})
            if parts[2:] == ["logout"]:
                DEVICES[name].update(linked=False, pending=None)
                return self.response({"code": "SUCCESS", "message": "Logout requested"})
            if parts[2:] == ["reconnect"]:
                return self.response({"code": "SUCCESS"})
        item = {"path": self.path, "fields": fields, "time": time.time()}
        device = self.headers.get("X-Device-Id")
        if device and device != "fake-device":
            item["device"] = device  # a send from the Giki WhatsApp says so
        record(item)
        self.response(
            {"code": "SUCCESS", "results": {"message_id": "fake-message-" + str(len(events))}}
        )

    def log_message(self, *args):
        pass


class PreviewHTTPServer(ThreadingHTTPServer):
    request_queue_size = 128
    daemon_threads = True
    block_on_close = False


fake = PreviewHTTPServer(("127.0.0.1", 0), FakeWhatsApp)
threading.Thread(target=fake.serve_forever, daemon=True).start()
os.environ.pop("DB_URI", None)
os.environ.pop("RENDER_EXTERNAL_URL", None)
os.environ.pop("DEEPSEEK_API_KEY", None)
os.environ.setdefault("GIKI_TEST_PEOPLE", "0")  # Ahmad test / Zain test are not in a preview
os.environ.setdefault("NOTES_PASSWORD", "test-preview-only-pin")
os.environ.update(
    GOWA_URL="http://127.0.0.1:" + str(fake.server_port),
    UI_ACCESS_KEY="manual-fix-preview-key",
    WHATSAPP_DEVICE_ID="fake-device",
)
folder = tempfile.TemporaryDirectory()
EVENTS = Path(folder.name) / "manual-preview-events.json"
os.environ["DATA_DIR"] = folder.name
for name in ("drafts.json", "state.md"):
    shutil.copyfile(ROOT / name, Path(folder.name) / name)
poster = ROOT.parent / "cloud-service/poster.jpg"
(Path(folder.name) / "poster.jpg").write_bytes(
    poster.read_bytes() if poster.exists() else b"fake-poster"
)
import server


from persist import SqliteStore


class Store(SqliteStore):
    def __init__(self):
        super().__init__(Path(folder.name) / "preview.sqlite")
        self.initialize()


server.STORE = Store().remember()  # as on the live server
server.ARCHIVE_BEHIND = True  # as on the live server
server.STORE.put(
    "case_run_settings", {"hours": "any", "alerts": False}
)  # fake WhatsApp: any hour is fine
server.set_left(25000)
server.ENGINE.s["dm_enabled"] = False
type(server.donors().team).JITTER = (0, 0)
if "--donors" in sys.argv:
    for i in range(int(os.environ.get("DEMO_DONORS", "20"))):  # DEMO_DONORS=600 for a long list
        row = server.donors().book.add("Demo donor " + str(i + 1), "1555" + str(1230000 + i))[
            "donor"
        ]
        if i < 3:
            server.donors().book.update(row["id"], important=True)
if "--giki" in sys.argv:
    # Fake Top donors plus a fake named group, to check the "GIKI Donors" heading at every width.
    book = server.donors().book
    for i in range(14):
        row = book.add("Demo donor " + str(i + 1), "1555" + str(1230000 + i))["donor"]
        book.update(row["id"], important=True)
        book.update(row["id"], top_donor=True)
        if i < 5:
            book.update(row["id"], normal_amount=(5 - i) * 1000)
    for i in range(3):  # name-only donors, waiting for their numbers (use "Add numbers")
        row = book.add("Name only Giki " + str(i + 1), "")["donor"]
        book.update(row["id"], important=True)
        book.update(row["id"], top_donor=True)
    data = book._load()
    for n, r in enumerate([x for x in data["records"] if x["top_donor"]][5:], 1):
        r["group"], r["group_order"] = "GIKI", 15 - n
    book._save(data)
if "--draft-task" in sys.argv:
    text = "*A short charity reminder.*\nYousuf needs treatment. *Rs. 25,000 left.* 💔\n*03097458815* EASYPAISA ONLY (Wajdan Khan)"
    server.chat_callbacks(
        "Make a message for givelife without poster only 3 lines", revision=server.OWNER_REVISION
    )["set_message"](kind="group", text=text)
if "--fake-ai" in sys.argv:
    # Scripted writer for the four message buttons only: every other feature still sees "AI not connected".
    import itertools

    _n = itertools.count()
    _URDU = [
        "ایک مجبور باپ کی فریاد سنیے",
        "گھر کے دروازے پر دستک ہے",
        "آج آپ کا ہاتھ ایک گھر بچا سکتا ہے",
        "یہ قرض اب برداشت سے باہر ہے",
        "ایک چھوٹی سی مدد بڑا بوجھ ہلکا کر دے گی",
        "اس باپ کے آنسو ہمیں پکارتے ہیں",
    ]
    _ENG = [
        "A helpless father needs you today",
        "One door knock after another",
        "Your small donation can lift this weight",
        "This debt is now too heavy",
        "Help before this family breaks",
        "A father is asking for more time",
    ]
    _URDU_TAIL = [
        "آج",
        "ابھی",
        "فوراً",
        "پلیز",
        "دل سے",
        "اللہ کے نام پر",
        "فی الحال",
        "مل کر",
        "اب",
        "یہاں",
        "سب مل کر",
        "ہمت کریں",
        "جلدی",
        "دعا کے ساتھ",
        "اس ہفتے",
        "آخری بار",
    ]
    _ENG_TAIL = [
        "today",
        "now",
        "please",
        "together",
        "quickly",
        "with love",
        "this week",
        "for Allah",
        "right away",
        "step up",
        "be kind",
        "stand with us",
        "before night",
        "as one",
        "within hours",
        "from the heart",
    ]
    _STORY = [
        "People keep coming to the house for the borrowed money. The father has nothing to give them.",
        "The family is worried and tired. They need help to pay what is left.",
        "The loan was taken for a sad and urgent need. Now the family cannot pay it back.",
        "Neighbours are asking for their money. The father feels helpless.",
        "Each day the worry grows. A little help from many people can end it.",
        "The family trusts that good people will stand with them.",
    ]
    _VERSES = ["q34_39", "q2_261", "h_muslim_2699", "q2_245", "h_tirmidhi_2616", "q5_2"]
    _HELP = [
        "this helpless father",
        "this tired family",
        "this worried father",
        "this family",
        "this home",
        "this father",
    ]

    _KEEP = {
        "rs",
        "left",
        "only",
        "easypaisa",
        "jazzcash",
        "wajdan",
        "khan",
        "givelife",
        "foundation",
        "account",
        "reply",
        "done",
    }
    _POOL = {
        "english": "please help this little family today and share this message with everyone who can give".split(),
        "urdu": "براہ کرم آج اس چھوٹے خاندان کی مدد کریں اور یہ پیغام سب کو بھیجیں".split(),
    }

    def _rewrite(prompt, i):
        # The in-place rewrite (English / Urdu + English / Trigger on the message on screen): same lines, numbers,
        # emojis and markers; every word of each prose line replaced, in the language the button asks for.
        import dm_variants

        src = prompt.split("<<<SOURCE\n", 1)[1].split("\nSOURCE>>>", 1)[0]
        mode = (
            "ur_en"
            if "SAME MESSAGE, URDU + ENGLISH" in prompt
            else "en"
            if "SAME MESSAGE, IN EASY ENGLISH" in prompt
            else None
        )
        out, first, n = [], True, i
        for line in src.split("\n"):
            if (
                not line.strip()
                or dm_variants.is_fixed_line(line)
                or re.search(r"(?i)reply|^\s*(brother|sister)\b|\{", line)
            ):
                out.append(line)
                first = first and not line.strip()
                continue
            lang = dm_variants._lang(line)
            target = (
                "urdu"
                if (mode == "ur_en" and first)
                else "english"
                if mode in ("en", "ur_en")
                else ("urdu" if lang == "urdu" else "english")
            )
            pool = _POOL[target]

            def swap(m):
                nonlocal n
                if m.group(0).lower() in _KEEP:
                    return m.group(0)
                n += 1
                return pool[n % len(pool)]

            out.append(re.sub(r"[^\W\d_]+", swap, line))
            first = False
        return "\n".join(out)

    def _fake_raw(api, system, tools, messages, **k):
        i = next(_n)
        prompt = messages[-1]["content"]
        if "Return ONLY a JSON array" in prompt and "<<<SOURCE" in prompt:
            return {"content": json.dumps([_rewrite(prompt, i)], ensure_ascii=False)}
        urdu = "in URDU (Urdu script)" in messages[-1]["content"]
        hooks = _URDU if urdu else _ENG
        tail = (_URDU_TAIL if urdu else _ENG_TAIL)[
            (i // 6) % 16
        ]  # 96 different openings, so a long test day never runs out
        return {
            "content": json.dumps(
                {
                    "hook": tail + " " + hooks[i % 6],
                    "story": _STORY[(i * 5 + 1) % 6],
                    "help": _HELP[i % 6],
                    "verse": _VERSES[(i * 3 + 2) % 6],
                    "concept": "scripted %d" % i,
                },
                ensure_ascii=False,
            )
        }

    _real_style = server.message_style

    def _style_with_fake_ai(body, **more):
        client, raw = server.assistant.client, server.assistant._chat_raw
        server.assistant.client, server.assistant._chat_raw = (lambda: object()), _fake_raw
        try:
            return _real_style(body, **more)
        finally:
            server.assistant.client, server.assistant._chat_raw = client, raw

    server.message_style = _style_with_fake_ai

    # New text in Case setup: 5 new group messages, one every half second (only this one line changes)
    import case_setup
    import dm_variants
    import focus_bank as _fb
    import quality

    _FIVE = [
        "His family has no money for it.",
        "The treatment costs more than he earns.",
        "There is no money at home for the treatment.",
        "He has nothing left to pay with.",
        "His pay is not enough for the treatment.",
        "They cannot pay for it on their own.",
        "The family has sold what it had.",
        "He asks for help with the treatment.",
        "No one at home can pay for it.",
        "The money at home is finished.",
        "They need help to pay the doctors.",
        "He tried, but he cannot pay it alone.",
        "What he earns goes on food.",
        "The doctors wait for the money.",
        "He has asked everyone he knows.",
        "The hospital bill is too much for him.",
        "He sold his bike and it was not enough.",
        "Nobody in the family can lend him more.",
        "He prays that someone helps.",
        "The cost is far above his pay.",
        "All they saved is spent.",
        "He cannot do this without help.",
    ]
    _five, _more, _write = itertools.count(), case_setup.more, _fb.FocusBank._generate

    def _with_ai(run, *args):
        kept = server.assistant.client, dm_variants.assistant.client, quality.review
        server.assistant.client = dm_variants.assistant.client = lambda: object()
        quality.review = lambda chat, source, passed, *a, **k: [None] * len(passed)
        try:
            return run(*args)
        finally:
            server.assistant.client, dm_variants.assistant.client, quality.review = kept

    def _rounds(self, api, source, avoid, need, *a, **k):
        import re
        import time

        for _ in range(need):
            time.sleep(0.5)
            yield [re.sub(r"(imam\.).*", r"\1 " + _FIVE[next(_five) % len(_FIVE)], source, count=1)]

    _reason = _fb.reject_reason
    _fb.reject_reason = lambda s, t, e=(), novelty=True: _reason(s, t, e, novelty=False)
    _fb.FocusBank._rounds = _rounds
    _fb.FocusBank._generate = lambda self, *a: _with_ai(_write, self, *a)
    case_setup.more = lambda app: _with_ai(_more, app)
# No engine/background AI loops are started. The only sends are explicit preview actions.
server.Handler.log_message = lambda *a: None
original_get = server.Handler.do_GET
original_post = server.Handler.do_POST


def preview_get(self):
    if self.path == "/mobile-preview":
        return self.reply((ROOT / "tests/mobile_preview.html").read_bytes(), "text/html")
    if "--test-api" in sys.argv and self.path == "/__test/events":
        if not self.authorized():
            return self.reply({"error": "Access key required"}, status=401)
        return self.reply({"events": events})
    return original_get(self)


def stats_demo():
    """Made-up numbers of two weeks for the Stats page: donor DMs and what became of them, donations, money, a team of
    three and the case before this one. Fixed counts per day, so the tests know every sum."""
    hub, stats, now = server.donors(), server.stats(), time.time()
    cases = hub.cases._load()
    case, before = cases["current"], "case-before"
    day_of = server.donor_stats.day_of
    noon = now - (now + 5 * 3600) % 86400 + 43200  # 12:00 in Pakistan
    start = noon if noon < now else now - 60

    def iso(back):
        return day_of(now - back * 86400).isoformat()

    stats.flush()
    data = stats.data()
    data.update(last_ack=round(now), since=iso(30), sends={case: {}, before: {}})
    data["money"] = {case: {}, before: {}}
    # days ago -> messaged, answered, left on seen, donated, rupees
    plan = {14: (6, 1, 2, 0, 3000), 13: (6, 1, 2, 1, 3000), 12: (6, 2, 1, 0, 2000), 11: (6, 2, 2, 1, 4000),
            10: (6, 1, 2, 1, 3000), 9: (6, 1, 2, 0, 4000), 8: (6, 2, 2, 1, 3000),
            7: (6, 1, 2, 0, 0), 6: (6, 1, 2, 1, 3000), 5: (6, 3, 2, 1, 5000), 4: (6, 1, 3, 0, 2000),
            3: (6, 3, 1, 2, 6000), 2: (6, 4, 2, 1, 4000), 1: (6, 2, 3, 1, 4000), 0: (5, 2, 2, 1, 9000)}  # fmt: skip
    marks, n = {}, 0
    for back, (count, answered, seen, donated, rupees) in plan.items():
        where = case if back < 7 else before
        data["money"][where][iso(back)] = rupees
        for i in range(count):
            n += 1
            phone = server.norm_phone("0300%07d" % n)
            hub.book.add("Sample Donor %02d" % n, phone)
            at = round(start - back * 86400)
            row = data["sends"][where][phone] = {"t": at, "i": ["demo-%d" % n], "d": at + 5}
            if i < answered + seen:
                row["r"] = at + 9
            if i < answered:
                row["p" if i % 3 else "e"] = at + 20
            marks[phone] = (where, at, i < donated)
    records, old = hub.book._load(), {}
    for record in records["records"]:
        found = record.get("phone") and marks.get(server.norm_phone(record["phone"]))
        if not found:
            continue
        where, at, gave = found
        done = {"delivery": "Sent", "dm_sent": True, "last_sent_at": at}
        if gave:
            done.update(donated=True, donated_at=at, amount=2000)
        if where == case:
            record.update(done)
        else:
            old[record["id"]] = done
    hub.book._save(records)
    cases["cases"][0]["created_at"] = now - 6 * 86400
    cases["cases"].append(
        {
            "id": before,
            "name": "Sample case",
            "created_at": now - 14 * 86400,
            "snapshot": {"state": "LEFT: 0", "donors": old},
        }
    )
    hub.cases._save(cases)
    data["team"], data["typed"] = [], {}
    for name in ("Ali", "Sara", "Omar"):
        stats.add_mate(name)
    for mate in data["team"]:
        mate["since"] = iso(30)
        days = data["typed"][mate["id"]] = {}
        for back in range(15):
            if mate["name"] == "Omar" and back in (0, 3):
                continue  # has not typed today, and forgot one day
            row = {"messaged": 2, "answered": 1, "left_seen": 0, "donated": 0}
            days[iso(back)] = {**row, "case": case if back < 7 else before}
    stats._ids = None
    stats.flush()


def preview_post(self):
    if "--test-api" in sys.argv and self.path == "/__test/shutdown":
        if not self.authorized():
            return self.reply({"error": "Access key required"}, status=401)
        self.reply({"ok": True})
        threading.Thread(target=self.server.shutdown, daemon=True).start()
        return
    if "--test-api" in sys.argv and self.path == "/__test/seed":
        if not self.authorized():
            return self.reply({"error": "Access key required"}, status=401)
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
        if body.get("reset_notes"):
            # Reset only test database, never production. Keep browser security sessions.
            for key in server.notes_store.PAGES.values():
                server.STORE.put(key, {"html": "", "revision": 0, "updated_at": 0})
        if "reply" in body:
            server.chat_add("app", str(body["reply"]), turn_id="test-reply-" + str(time.time()))
        if "group" in body:
            server.save_draft("group", str(body["group"]))
        if "incoming" in body:
            incoming.append(
                {
                    "id": "in-" + str(len(incoming) + 1),
                    "content": str(body["incoming"]),
                    "is_from_me": False,
                    "timestamp": __import__("datetime")
                    .datetime.now(__import__("datetime").timezone.utc)
                    .isoformat(),
                }
            )
        if body.get("stats_demo"):
            stats_demo()
        if body.get("team_tick"):
            server.donors().team.tick()
        if body.get("team_demo"):
            import uuid as _u

            t = server.donors().team
            d = t._load()
            now = time.time()
            d["member"] = {"name": "Bilal Ahmed", "phone": "923001234567", "since": now}
            d["tasks"] = []
            d["feed"] = []
            d["plan"] = None
            long = "Update the donors sheet with every confirmed donation, check the totals twice and message the owner a photo of the final page"
            for i, (n, st) in enumerate(body["team_demo"]):
                for k in range(n):
                    tid = _u.uuid4().hex
                    d["tasks"].append(
                        {
                            "id": tid,
                            "no": len(d["tasks"]) + 1,
                            "text": (long if k % 2 else "Post the caption in group %d" % (k + 1)),
                            "start_at": now - 3600,
                            "due_at": now + 3600 * (k + 1),
                            "status": st,
                            "created_at": now,
                            "attempts": 1,
                            "next_try": 0,
                            "asked_at": now - 3000,
                            "reminded": False,
                            "checked": False,
                            "final_sent": False,
                            "acked": True,
                            "proof": k % 2 == 0,
                            "proof_asked": False,
                            "blocked_replied": False,
                            "report_text": "done, please check it",
                            "reported_at": now - 60,
                            "verified_at": None,
                            "jit": 9,
                        }
                    )
            for k in range(6):
                d["feed"].append(
                    {
                        "id": "e%d" % k,
                        "at": now - k * 60,
                        "kind": "update",
                        "text": "Bilal: working on the sheet now, almost there, will send a photo soon %d"
                        % k,
                        "task": None,
                    }
                )
            t._save()
        return self.reply({"ok": True})
    return original_post(self)


server.Handler.do_GET = preview_get
server.Handler.do_POST = preview_post
port = int(sys.argv[sys.argv.index("--port") + 1]) if "--port" in sys.argv else 3003
http = PreviewHTTPServer(("127.0.0.1", port), server.Handler)
print(
    f"Local fake-WhatsApp preview: http://127.0.0.1:{port}/ (no real messages possible)", flush=True
)
http.serve_forever()
