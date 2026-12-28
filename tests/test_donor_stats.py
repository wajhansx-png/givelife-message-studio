"""Stats: seen, reactions and replies from the gateway's signed events, the counts the page shows, typed numbers,
the case total and "Asked to stop". No WhatsApp is reachable and nothing is sent."""

import datetime
import hashlib
import hmac
import json
import unittest
from unittest.mock import patch

from test_security_attacks import Attacks, app, fixture

import donor_stats
from donor_stats import ZONE, DonorStats

NOON = datetime.datetime(2026, 12, 27, 12, 0, tzinfo=ZONE).timestamp()
DAY = 86400
OWN = "923009998888@s.whatsapp.net"


def stamp(at):
    return datetime.datetime.fromtimestamp(at, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def ack(ids, phone, kind="read", at=NOON, **more):
    return {
        "event": "message.ack",
        "device_id": OWN,
        "timestamp": stamp(at),
        "payload": {
            "ids": ids,
            "chat_id": phone + "@s.whatsapp.net",
            "from": phone + "@s.whatsapp.net",
            "receipt_type": kind,
            **more,
        },
    }


def said(phone, at=NOON, event="message", **more):
    return {
        "event": event,
        "device_id": OWN,
        "payload": {
            "chat_id": phone + "@s.whatsapp.net",
            "from": phone + "@s.whatsapp.net",
            "timestamp": stamp(at),
            "is_from_me": False,
            **more,
        },
    }


class Clock:
    def __init__(self, at=NOON):
        self.at = at

    def __call__(self):
        return self.at


class Events(unittest.TestCase):
    def setUp(self):
        self.clock = Clock(NOON - 3600)
        self.store = fixture.Store()
        self.stats = DonorStats(self.store, clock=self.clock, delay=0)
        self.stats.sent("c1", "923001111111", "M1")
        self.clock.at = NOON

    def row(self, phone="923001111111"):
        return self.stats.data()["sends"]["c1"][phone]

    def test_delivered_then_read(self):
        self.stats.event(ack(["M1"], "923001111111", "delivered", NOON - 100))
        self.assertIn("d", self.row())
        self.assertNotIn("r", self.row())
        self.stats.event(ack(["M1"], "923001111111", "read", NOON))
        self.assertEqual(self.row()["r"], round(NOON))
        self.assertEqual(self.store.get(donor_stats.KEY)["sends"]["c1"]["923001111111"], self.row())

    def test_reaction_and_reply(self):
        self.stats.event(
            said("923001111111", event="message.reaction", reaction="👍", reacted_message_id="M1")
        )
        self.stats.event(said("923001111111", body="done", id="X"))
        self.assertIn("e", self.row())
        self.assertIn("p", self.row())

    def test_a_reaction_taken_back_is_not_a_reaction(self):
        self.stats.event(
            said("923001111111", event="message.reaction", reaction="", reacted_message_id="M1")
        )
        self.assertNotIn("e", self.row())

    def test_groups_own_messages_and_own_receipts_count_for_nothing(self):
        group = said("923001111111", body="hello")
        group["payload"]["chat_id"] = "120363000000000000@g.us"
        self.stats.event(group)
        self.stats.event(said("923001111111", body="hi", is_from_me=True))
        mine = ack(["M1"], "923001111111")
        mine["payload"]["from"] = OWN
        self.stats.event(mine)
        self.assertEqual(set(self.row()), {"t", "i"})

    def test_a_reply_from_the_hidden_address_is_found_after_a_receipt_showed_it(self):
        receipt = ack(["M1"], "923001111111", "delivered", from_lid="777@lid")
        self.stats.event(receipt)
        reply = said("923001111111", body="ok")
        reply["payload"].update(chat_id="777@lid")
        reply["payload"]["from"] = "777@lid"
        self.stats.event(reply)
        self.assertIn("p", self.row())

    def test_a_reply_weeks_later_or_from_a_stranger_belongs_to_nothing(self):
        self.clock.at = NOON + 30 * DAY
        self.stats.event(said("923001111111", NOON + 30 * DAY, body="salam"))
        self.stats.event(said("923002222222", body="salam"))
        self.assertNotIn("p", self.row())
        self.assertNotIn("923002222222", self.stats.data()["sends"]["c1"])

    def test_nonsense_is_ignored(self):
        for body in (
            None,
            [],
            "x",
            {"event": "message"},
            {"event": "message.ack", "payload": {"ids": 7, "receipt_type": "read"}},
            {"event": "message.ack", "payload": {"ids": [{}], "receipt_type": "nope"}},
            {"event": 5, "payload": {}},
            {"event": "message", "payload": {"chat_id": 4, "from": [], "timestamp": {}}},
        ):
            self.stats.event(body)
        self.assertEqual(set(self.row()), {"t", "i"})

    def test_a_second_send_keeps_the_first_time_and_adds_its_id(self):
        first = self.row()["t"]
        self.stats.sent("c1", "923001111111", "M2")
        self.assertEqual(self.row()["t"], first)
        self.stats.event(ack(["M2"], "923001111111"))
        self.assertIn("r", self.row())

    def test_events_are_written_together_a_little_later(self):
        stats = DonorStats(self.store, clock=self.clock, delay=60)
        stats.sent("c2", "923003333333", "Z")
        self.assertNotIn("c2", self.store.get(donor_stats.KEY)["sends"])
        stats.flush()
        self.assertIn("c2", self.store.get(donor_stats.KEY)["sends"])


class Gateway(unittest.TestCase):
    def test_only_a_body_signed_with_our_key_is_read(self):
        raw = b'{"event":"message"}'
        good = "sha256=" + hmac.new(b"k", raw, hashlib.sha256).hexdigest()
        self.assertTrue(donor_stats.signed(raw, good, "k"))
        for header, secret in ((None, "k"), ("", "k"), (good, "other"), (good, ""), ("é", "k")):
            self.assertFalse(donor_stats.signed(raw, header, secret))

    def test_connect_sets_the_webhook_once_and_leaves_a_stranger_alone(self):
        written = []
        state = {}

        def patch_(body):
            written.append(body)
            state.update(body)

        for _ in range(3):
            self.assertTrue(donor_stats.connect("u", "s", lambda: state, patch_))
        self.assertEqual(len(written), 1)
        self.assertEqual(written[0]["webhook_events"], donor_stats.EVENTS)
        self.assertFalse(
            donor_stats.connect("u", "s", lambda: {"webhook_url": "https://else"}, patch_)
        )
        self.assertEqual(len(written), 1)


def case(ident, created, marks, current=False, left=25000):
    return {
        "id": ident,
        "name": ident.title(),
        "created_at": created,
        "current": current,
        "left": left,
        "marks": marks,
    }


class Team(unittest.TestCase):
    def setUp(self):
        self.clock = Clock()
        self.store = fixture.Store()
        self.stats = DonorStats(self.store, clock=self.clock, delay=0)
        self.stats.add_mate(" Ali  Khan ")
        self.ali = self.stats.data()["team"][0]

    def type(self, day="2026-12-27", mate=None, **numbers):
        self.stats.type_day(mate or self.ali["id"], day, numbers, lambda _: "c1")

    def test_a_link_opens_one_person_until_they_are_removed(self):
        key = self.stats.link_key(self.ali)
        self.assertEqual(self.stats.by_key(key)["name"], "Ali Khan")
        for wrong in ("", None, key[:-1], key + "0", self.ali["id"], self.ali["id"] + "-", "é", 5):
            self.assertIsNone(self.stats.by_key(wrong), wrong)
        self.assertNotIn(key, json.dumps(self.store.get(donor_stats.KEY)))  # never stored
        self.stats.add_mate("Sara")
        self.assertNotEqual(self.stats.link_key(self.stats.data()["team"][1]), key)
        self.type(messaged=3)
        self.stats.remove_mate(self.ali["id"])
        self.assertIsNone(self.stats.by_key(key))
        self.assertEqual([m["name"] for m in self.stats.team()], ["Sara"])
        self.assertEqual(donor_stats._typed(self.stats.data())[0]["messaged"], 3)  # numbers stay
        with self.assertRaises(ValueError):
            self.type(messaged=1)

    def test_names_are_checked(self):
        for bad in ("", None, "x" * 31, "ali khan"):
            with self.assertRaises(ValueError, msg=bad):
                self.stats.add_mate(bad)

    def test_saving_twice_changes_only_that_persons_own_day(self):
        self.stats.add_mate("Sara")
        sara = self.stats.data()["team"][1]["id"]
        self.type(messaged=5, answered=2)
        self.type(messaged=4, mate=sara)
        self.type(messaged="6", answered=2, donated=9)  # money can come from people of other days
        rows = donor_stats._typed(self.stats.data())
        self.assertEqual(sorted(r["messaged"] for r in rows), [4, 6])
        self.assertEqual(rows[0]["donated"], 9)

    def test_numbers_and_days_are_checked(self):
        for bad in (
            {"messaged": 5, "answered": 3, "left_seen": 3},
            {"messaged": -1},
            {"messaged": "abc"},
            {"messaged": True},
            {"messaged": 5001},
            {"messaged": [1]},
        ):
            with self.assertRaises(ValueError, msg=bad):
                self.type(**bad)
        for day in ("2026-12-28", "2026-12-19", "soon", None, {}):
            with self.assertRaises(ValueError, msg=day):
                self.type(day, messaged=1)
        self.type("2026-12-20", messaged=1)
        with self.assertRaises(ValueError):
            self.stats.type_day(self.ali["id"], "2026-12-27", [], lambda _: "c1")


class Money(unittest.TestCase):
    def setUp(self):
        self.clock = Clock()
        self.stats = DonorStats(fixture.Store(), clock=self.clock, delay=0)

    def day(self, day="2026-12-27", where="c1"):
        return self.stats.data()["money"].get(where, {}).get(day, 0)

    def test_what_the_amount_goes_down_is_raised_that_day(self):
        self.stats.raised("c1", 45000, 40000)
        self.stats.raised("c1", 40000, 38000)
        self.assertEqual(self.day(), 7000)
        self.clock.at += DAY
        self.stats.raised("c1", 38000, 37000)
        self.stats.raised("c2", 9000, 8000)
        self.assertEqual((self.day("2026-12-28"), self.day("2026-12-28", "c2")), (1000, 1000))
        self.assertEqual(self.day(), 7000)

    def test_a_typing_mistake_put_right_leaves_nothing(self):
        for wrong in (4500, 400000):
            self.stats = DonorStats(fixture.Store(), clock=self.clock, delay=0)
            self.stats.raised("c1", 45000, wrong)
            self.clock.at += 600
            self.stats.raised("c1", wrong, 44000)
            self.assertEqual(self.day(), 1000)

    def test_more_money_needed_later_takes_nothing_back(self):
        self.stats.raised("c1", 45000, 40000)
        self.clock.at += 7200
        self.stats.raised("c1", 40000, 60000)
        self.assertEqual(self.day(), 5000)


class Counting(unittest.TestCase):
    """The open case began yesterday: 10 donors, 3 answered, 2 left on seen, 1 never reached, 4 not seen; and one
    answered today. The case before ran two weeks ago."""

    def setUp(self):
        self.clock = Clock(NOON - 40 * DAY)
        self.stats = DonorStats(fixture.Store(), clock=self.clock, delay=0)
        self.stats.data()
        self.donors, marks = {}, {}
        self.clock.at = NOON - DAY - 3600
        for i in range(10):
            phone = f"92300000{i:04d}"
            self.donors[f"d{i}"] = {"name": f"Donor {i:02d}", "phone": phone}
            marks[f"d{i}"] = {"dm_sent": True}
            if i in (0, 5):
                marks[f"d{i}"].update(donated=True, donated_at=NOON, amount=1000)
            self.stats.sent("now", phone, f"M{i}")
            if i < 9:
                self.stats.event(ack([f"M{i}"], phone, "delivered", self.clock.at))
            if i < 5:
                self.stats.event(ack([f"M{i}"], phone, "read", self.clock.at + 9))
            if i < 2:
                self.stats.event(said(phone, self.clock.at + 20, body="yes"))
        self.clock.at = NOON
        liked = said(
            "923000000002", NOON, "message.reaction", reaction="❤", reacted_message_id="M2"
        )
        self.stats.event(liked)
        self.cases = [case("now", NOON - 2 * DAY, marks, current=True)]

    def view(self, opted=frozenset()):
        data = self.stats.data()
        return donor_stats.view(data, self.cases, self.donors, opted.__contains__, NOON)

    def numbers(self, row):
        return [row[k] for k in donor_stats.NUMBERS]

    def test_each_person_is_in_one_line_on_the_day_they_were_messaged(self):
        yesterday, today = self.view()["days"][-2:]
        self.assertEqual(self.numbers(yesterday), [0, 0, 10, 3, 2, 5, 0])
        self.assertEqual(self.numbers(today), [0, 2, 0, 0, 0, 0, 0])  # the money came today
        self.assertEqual((today["day"], len(self.view()["days"])), ("2026-12-27", 15))

    def test_team_app_and_older_rows_are_added(self):
        self.stats.add_mate("Ali")
        ali = self.stats.data()["team"][0]["id"]
        typed = {"messaged": 5, "answered": 2, "left_seen": 1, "donated": 1}
        self.stats.type_day(ali, "2026-12-26", typed, lambda _: "now")
        old = {"messaged": 4, "replied": 1, "reacted": 1, "left_seen": 1, "not_arrived": 1}
        self.stats.data()["hand"].append(
            {"id": "h", "case": "now", "day": "2026-12-26", "donated": 0, "rupees": 500, **old}
        )
        v = self.view()
        self.assertEqual(self.numbers(v["days"][-2]), [0, 1, 19, 7, 4, 8, 0])
        self.assertEqual(self.numbers(v["cases"][0]["run"][1]), [0, 3, 19, 7, 4, 8, 0])
        self.assertEqual(v["hand"], [{"id": "h", "day": "2026-12-26", "messaged": 4}])

    def test_before_the_app_counted_a_number_is_not_known_never_zero(self):
        self.stats.data().update(since="2026-12-27", last_ack=0)
        for row in self.stats.data()["sends"]["now"].values():
            for key in "drep":
                row.pop(key, None)
        yesterday, today = self.view()["days"][-2:]
        self.assertEqual(self.numbers(yesterday), [None, None, 10, None, None, None, 10])
        self.assertEqual(self.numbers(today), [0, 2, 0, 0, 0, 0, 0])
        run = self.view()["cases"][0]["run"]
        self.assertEqual((run[0]["donated"], run[1]["donated"], run[1]["raised"]), (None, 2, None))

    def test_a_donation_without_a_day_is_counted_from_the_day_the_app_began(self):
        self.stats.data()["since"] = "2026-12-27"
        self.cases[0]["marks"]["d5"].pop("donated_at")
        v = self.view()
        self.assertEqual(v["days"][-1]["donated"], 1)
        self.assertEqual([r["donated"] for r in v["cases"][0]["run"][:2]], [None, 2])
        self.assertEqual(v["cases"][0]["run"][1]["raised"], 1000)  # what that donor is marked with

    def test_a_case_is_a_running_total_beside_the_same_day_of_another(self):
        marks = {f"d{i}": {"dm_sent": True, "last_sent_at": NOON - 14 * DAY} for i in range(3)}
        self.cases.append(case("before", NOON - 15 * DAY, marks, left=0))
        self.stats.data()["money"] = {
            "before": {"2026-12-13": 3000, "2026-12-14": 1000},
            "now": {"2026-12-26": 5000, "2026-12-27": 2000},
        }
        v = self.view()
        self.assertEqual((v["case"]["day"], v["case"]["first"]), (2, 1))
        now, before = v["cases"]
        self.assertEqual([r["raised"] for r in now["run"][:2]], [5000, 7000])
        self.assertEqual([r["raised"] for r in before["run"]], [3000] + [4000] * 6)
        self.assertEqual(before["run"][0]["messaged"], 3)
        self.assertEqual(v["days"][0]["raised"], 3000)  # Day and Week count all cases

    def test_a_long_case_shows_its_last_seven_days(self):
        self.stats.data()["money"] = {"now": {"2026-12-08": 1000, "2026-12-27": 2000}}
        v = self.view()
        self.assertEqual((v["case"]["day"], v["case"]["first"]), (20, 14))
        self.assertEqual([r["raised"] for r in v["cases"][0]["run"]], [1000] * 6 + [3000])

    def test_nothing_yet(self):
        self.cases = [case("fresh", NOON, {}, current=True)]
        v = self.view()
        self.assertEqual((v["cases"], v["people"], v["case"]["day"]), ([], [], 1))

    def test_names(self):
        people = {p["name"]: p for p in self.view({"923000000005"})["people"]}
        self.assertEqual(len(people), 10)
        self.assertEqual(people["Donor 00"]["how"], "Replied")
        self.assertEqual(people["Donor 02"]["how"], "Reacted")
        self.assertEqual(
            (people["Donor 05"]["gave"], people["Donor 05"]["stopped"]), ("2026-12-27", True)
        )
        self.assertFalse(people["Donor 09"]["arrived"])
        self.assertTrue(people["Donor 08"]["arrived"])

    def test_which_case_the_typed_messages_were_for(self):
        at = datetime.datetime.now(ZONE).replace(hour=12).timestamp()
        cases = {
            "current": "a",
            "cases": [
                {"id": "a", "created_at": at - 9 * DAY},
                {"id": "b", "created_at": at - 3 * DAY},
            ],
        }
        day = donor_stats.day_of
        self.assertEqual(donor_stats.case_of(cases, day(at)), "a")
        self.assertEqual(donor_stats.case_of(cases, day(at - DAY)), "b")
        self.assertEqual(donor_stats.case_of(cases, day(at - 5 * DAY)), "a")
        self.assertEqual(donor_stats.case_of(cases, day(at - 50 * DAY)), "a")


class OnTheServer(Attacks):
    def setUp(self):
        super().setUp()
        app._STATS = None
        hub = app.donors()
        self.row = hub.book.add("Stats Donor", "923005550001")["donor"]

    def post(self, body, secret=None, header=None):
        raw = json.dumps(body).encode()
        secret = secret or app.stats().secret()
        header = header or "sha256=" + hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
        return self.ask("POST", "/wa-hook", raw, key=None, X_Hub_Signature_256=header)

    def view(self, body=None):
        status, _, text = self.ask("POST" if body else "GET", "/stats", body)
        return status, json.loads(text)

    def test_a_sent_dm_is_followed_and_the_gateway_needs_its_signature(self):
        result = {"code": "SUCCESS", "results": {"message_id": "ABC"}}
        with patch.object(app, "_send_custom", return_value=result):
            app.send_custom({"kind": "donor_batch", "target": "phone", "phone": "923005550001"})
            app.send_custom({"kind": "volunteer_batch", "target": "phone", "phone": "923005550002"})
        app.donors().book.delivery(self.row["id"], "Sent")
        sends = next(iter(app.stats().data()["sends"].values()))
        self.assertEqual(list(sends), ["923005550001"])
        now = app.time.time()
        status, _, _ = self.post(ack(["ABC"], "923005550001", "read", now), secret="wrong")
        self.assertEqual(status, 403)
        status, _, _ = self.ask("POST", "/wa-hook", b"{}", key=None)
        self.assertEqual(status, 403)
        self.assertNotIn("r", sends["923005550001"])
        status, _, _ = self.post(ack(["ABC"], "923005550001", "read", now))
        self.assertEqual(status, 200)
        status, seen = self.view()
        today = seen["days"][-1]
        self.assertEqual((status, today["messaged"], today["left_seen"]), (200, 1, 1))
        self.assertEqual(seen["people"][0]["name"], "Stats Donor")
        self.assertNotIn("923005550001", json.dumps(seen))  # names only, no numbers on this page

    def test_stats_need_the_key(self):
        self.assertEqual(self.ask("GET", "/stats", key=None)[0], 401)
        self.assertEqual(self.ask("POST", "/stats", {"action": "delete"}, key=None)[0], 401)

    def test_asked_to_stop_is_the_same_record_the_batches_obey_and_can_be_taken_off(self):
        app.donors().book.delivery(self.row["id"], "Sent")
        status, v = self.view({"action": "stop", "id": self.row["id"], "on": True})
        self.assertEqual((status, v["people"][0]["stopped"]), (200, True))
        self.assertTrue(app.is_opted_out("923005550001"))
        self.assertFalse((app.STORE.get("dm_daily") or {}).get("optouts"))  # never pauses the day
        status, v = self.view({"action": "stop", "id": self.row["id"], "on": False})
        self.assertEqual((status, v["people"][0]["stopped"]), (200, False))
        self.assertFalse(app.is_opted_out("923005550001"))

    def test_the_money_and_the_day_of_a_donation_are_kept_by_themselves(self):
        cases = app.donors().cases
        cases._save(cases._load())  # as on the live site: the list of cases is in the database
        old = app.read_left()
        app.set_left(old - 5000)
        app.donors().book.update(self.row["id"], donated=True, amount=5000)
        today = self.view()[1]["days"][-1]
        self.assertEqual((today["raised"], today["donated"]), (5000, 1))
        with patch.object(app.donor_stats.DonorStats, "raised", side_effect=OSError):
            app.set_left(old - 6000)  # Stats never stops the amount
        self.assertEqual(app.read_left(), old - 6000)

    def mate(self, key, body=None, **headers):
        raw = json.dumps(body).encode() if body is not None else None
        method = "POST" if body is not None else "GET"
        status, _, text = self.ask(method, "/team-day", raw, key=None, X_Team_Link=key, **headers)
        return status, json.loads(text)

    def test_a_teammate_types_their_own_day_and_sees_nothing_else(self):
        app.donors().book.delivery(self.row["id"], "Sent")
        self.view({"action": "mate", "name": "Ali"})
        _, v = self.view({"action": "mate", "name": "Sara"})
        ali, sara = v["team"]
        entry = {"messaged": 5, "answered": 2, "left_seen": 1, "donated": 1}
        status, page = self.mate(ali["key"], {"day": v["today"], "entry": entry, "id": sara["id"]})
        self.assertEqual((status, page["days"]), (200, {v["today"]: entry}))
        self.assertEqual(set(page), {"name", "today", "days"})
        self.assertEqual(self.mate(sara["key"])[1]["days"], {})
        _, v = self.view()
        self.assertEqual(v["days"][-1]["messaged"], 6)  # the app's own one and the five
        self.assertEqual(self.ask("GET", "/stats", key="Bearer " + ali["key"])[0], 401)
        status, _ = self.mate(
            ali["key"], {"day": v["today"], "entry": {"messaged": 1, "answered": 2}}
        )
        self.assertEqual(status, 400)
        self.view({"action": "unmate", "id": ali["id"]})
        self.assertEqual(self.mate(ali["key"])[0], 401)
        self.assertEqual(self.view()[1]["days"][-1]["messaged"], 6)

    def test_attacks_on_the_open_team_address(self):
        _, v = self.view({"action": "mate", "name": "Ali"})
        key, today = v["team"][0]["key"], v["today"]
        for bad in ([], 5, "x", {}, {"day": today}, {"day": today, "entry": {"messaged": {}}},
                    {"day": "' OR '1'='1", "entry": {"messaged": 1}},
                    {"day": today, "entry": {"messaged": "1e9"}}):  # fmt: skip
            self.assertEqual(self.mate(key, bad)[0], 400, bad)
        self.assertEqual(self.mate(key, {"day": today, "x": "a" * 3000})[0], 403)
        evil = self.mate(
            key, {"day": today, "entry": {"messaged": 1}}, Origin="https://evil.example"
        )
        self.assertEqual(evil[0], 403)
        self.assertEqual(self.mate(key)[1]["days"], {})
        guesser = "203.0.113.77"
        with patch.object(app, "WRONG_LINKS", app.GuessLimit(tries=30)):
            seen = [self.mate(f"{key[:-4]}{n:04d}", X_Forwarded_For=guesser)[0] for n in range(32)]
            self.assertEqual(seen, [401] * 30 + [429] * 2)
            self.assertEqual(self.mate(key, X_Forwarded_For=guesser)[0], 429)
            self.assertEqual(self.mate(key, X_Forwarded_For="198.51.100.9")[0], 200)

    def test_refusals_on_the_page(self):
        for bad in (
            {"action": "mate", "name": ""},
            {"action": "unmate", "id": "nobody"},
            {"action": "type", "id": "nobody", "day": "2026-12-27", "entry": {"messaged": 1}},
            {"action": "stop", "id": "nobody"},
            {"action": "dance"},
        ):
            status, answer = self.view(bad)
            self.assertEqual(status, 400, bad)
            self.assertIn("error", answer)


if __name__ == "__main__":
    unittest.main()
