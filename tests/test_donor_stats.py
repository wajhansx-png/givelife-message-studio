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


class Typed(unittest.TestCase):
    TODAY = datetime.date(2026, 12, 27)

    def test_a_row_is_checked(self):
        row = donor_stats.clean_entry(
            {"messaged": "1,000", "replied": 10, "custom": [{"name": " Said  later ", "n": "3"}]},
            self.TODAY,
        )
        self.assertEqual((row["messaged"], row["day"]), (1000, "2026-12-27"))
        self.assertEqual(row["custom"], [{"name": "Said later", "n": 3}])
        for bad in (
            {},
            {"messaged": 0},
            {"messaged": 5, "replied": 3, "left_seen": 3},
            {"messaged": 5, "donated": 6},
            {"messaged": -1},
            {"messaged": "abc"},
            {"messaged": True},
            {"messaged": 5, "day": "2027-01-01"},
            {"messaged": 5, "day": "soon"},
        ):
            with self.assertRaises(ValueError, msg=bad):
                donor_stats.clean_entry(bad, self.TODAY)


def case(ident, created, marks, current=False, left=25000):
    return {
        "id": ident,
        "name": ident.title(),
        "created_at": created,
        "current": current,
        "left": left,
        "marks": marks,
    }


class Counting(unittest.TestCase):
    """30 donors yesterday: 10 not seen, 8 left on seen, 7 replied, 3 reacted, 1 never arrived, 1 stopped."""

    def setUp(self):
        self.clock = Clock(NOON - DAY - 3600)
        self.stats = DonorStats(fixture.Store(), clock=self.clock, delay=0)
        self.donors, marks = {}, {}
        for i in range(30):
            phone = f"92300000{i:04d}"
            self.donors[f"d{i}"] = {"name": f"Donor {i:02d}", "phone": phone}
            marks[f"d{i}"] = {"dm_sent": True, "donated": i in (18, 19, 25), "amount": 1000}
            self.clock.at = NOON - 2 * DAY - 3600 if i == 29 else NOON - DAY - 3600
            self.stats.sent("now", phone, f"M{i}")
        self.clock.at = NOON
        for i in range(30):
            phone = self.donors[f"d{i}"]["phone"]
            if i == 29:
                continue  # no delivery tick, two days old
            self.stats.event(ack([f"M{i}"], phone, "delivered", NOON - 7200))
            if i >= 10:
                self.stats.event(ack([f"M{i}"], phone, "read", NOON - 7000))
            if 18 <= i < 25:
                self.stats.event(said(phone, NOON - 6000, body="yes"))
            if 25 <= i < 28:
                self.stats.event(
                    said(
                        phone,
                        NOON - 6000,
                        event="message.reaction",
                        reaction="❤",
                        reacted_message_id=f"M{i}",
                    )
                )
        self.cases = [case("now", NOON - 3 * DAY, marks, current=True)]

    def view(self, opted=frozenset()):
        return donor_stats.view(
            self.stats.data(), self.cases, self.donors, opted.__contains__, NOON
        )

    def test_every_person_is_counted_once(self):
        v = self.view({self.donors["d28"]["phone"]})
        c = v["counts"]
        self.assertEqual((c["messaged"], c["known"]), (30, 30))
        self.assertEqual(c["not_arrived"], 1)
        self.assertEqual(c["not_seen"], 10)
        self.assertEqual(c["answered"], 10)
        self.assertEqual((c["replied"], c["reacted"]), (7, 3))
        self.assertEqual(c["left_seen"], 30 - 1 - 10 - 10)
        self.assertEqual(c["saw"], c["left_seen"] + c["answered"])
        self.assertEqual(c["donated"], 3)
        self.assertEqual(c["answered_no_gift"], 7)
        self.assertEqual(c["stopped"], 1)
        self.assertEqual(v["rates"]["saw"], round(100 * c["saw"] / 30))
        for key in ("not_seen", "not_arrived", "left_seen", "answered_no_gift", "stopped"):
            self.assertEqual(len(v["lists"][key]), c[key], key)

    def test_today_waits_until_tomorrow(self):
        self.donors["new"] = {"name": "New", "phone": "923009000001"}
        self.cases[0]["marks"]["new"] = {"dm_sent": True}
        self.clock.at = NOON
        self.stats.sent("now", "923009000001", "N")
        v = self.view()
        self.assertEqual((v["counts"]["messaged"], v["later"], v["early"]), (30, 1, False))

    def test_a_first_day_shows_today_and_says_it_is_early(self):
        self.cases[0]["marks"] = {"new": {"dm_sent": True}}
        self.donors["new"] = {"name": "New", "phone": "923009000001"}
        self.clock.at = NOON
        self.stats.sent("now", "923009000001", "N")
        v = self.view()
        self.assertEqual((v["counts"]["messaged"], v["later"], v["early"]), (1, 0, True))

    def test_without_a_receipt_nothing_is_guessed(self):
        self.stats.data().pop("last_ack")
        for row in self.stats.data()["sends"]["now"].values():
            for key in "drep":
                row.pop(key, None)
        v = self.view()
        self.assertEqual((v["counts"]["known"], v["untracked"]), (0, 30))
        self.assertIsNone(v["rates"]["saw"])
        self.assertEqual(v["rates"]["donated"], 10)
        self.assertFalse(v["seen_works"])

    def test_typed_numbers_are_added(self):
        self.stats.add(
            "now",
            {
                "messaged": 10,
                "replied": 2,
                "reacted": 1,
                "left_seen": 4,
                "not_arrived": 1,
                "donated": 2,
                "rupees": 4000,
                "day": "2026-12-25",
                "custom": [{"name": "Said later", "n": 2}],
            },
        )
        v = self.view()
        self.assertEqual(v["counts"]["messaged"], 40)
        self.assertEqual(v["counts"]["not_seen"], 10 + 2)
        self.assertEqual(v["custom"], [{"name": "Said later", "n": 2}])
        entry = v["hand"][0]["id"]
        self.stats.add("now", {"messaged": 1, "day": "2026-12-25"}, entry)
        self.assertEqual(self.view()["counts"]["messaged"], 31)
        self.stats.delete(entry)
        self.assertEqual(self.view()["counts"]["messaged"], 30)

    def test_total_gives_the_money_raised(self):
        self.assertEqual(self.view()["money"], {"raised": 3000, "total": None, "left": 25000})
        with self.assertRaises(ValueError):
            self.stats.set_total("now", 100, 25000)
        self.stats.set_total("now", 71000, 25000)
        self.assertEqual(self.view()["money"], {"raised": 46000, "total": 71000, "left": 25000})

    def test_the_last_case_is_the_line_to_beat(self):
        marks = {}
        for i in range(25):
            self.donors[f"o{i}"] = {"name": f"Old {i}", "phone": f"92301000{i:04d}"}
            marks[f"o{i}"] = {"delivery": "Sent", "donated": i < 2, "amount": 500}
        self.cases.append(case("before", NOON - 40 * DAY, marks))
        v = self.view()
        self.assertEqual(
            v["previous"],
            {"name": "Before", "saw": None, "answered": None, "donated": 8},
        )
        self.assertEqual([c["id"] for c in v["cases"]], ["now", "before"])
        self.assertEqual(v["cases"][1]["raised"], 1000)

    def test_days(self):
        v = self.view()
        bars = {b["day"]: b for b in v["bars"]}
        self.assertEqual(len(v["bars"]), donor_stats.BARS)
        self.assertEqual((bars["2026-12-26"]["messaged"], bars["2026-12-26"]["answered"]), (29, 10))
        self.assertEqual(bars["2026-12-25"]["messaged"], 1)
        self.assertEqual(v["periods"]["3"]["verdict"], "few")  # nobody before those days
        self.assertEqual(v["periods"]["3"]["messaged"], 30)

    def test_better_and_worse(self):
        def period(answered, donated, messaged=100):
            return {
                "messaged": messaged,
                "known": messaged,
                "saw": 0,
                "answered": answered,
                "donated": donated,
            }

        self.assertEqual(donor_stats._verdict(period(30, 10), period(25, 10)), "better")
        self.assertEqual(donor_stats._verdict(period(25, 10), period(30, 10)), "worse")
        self.assertEqual(donor_stats._verdict(period(26, 10), period(25, 10)), "same")
        self.assertEqual(donor_stats._verdict(period(5, 1, 10), period(1, 0)), "few")

    def test_best_hour_needs_two_hours_to_compare(self):
        def people(hour, total, answered):
            at = datetime.datetime(2026, 12, 20, hour, 10, tzinfo=ZONE).timestamp()
            return [{"tracked": True, "at": at, "answered": i < answered} for i in range(total)]

        self.assertIsNone(donor_stats._best_hour(people(20, 30, 10)))
        self.assertEqual(
            donor_stats._best_hour(people(20, 20, 9) + people(10, 20, 4)),
            {"from": 20, "of100": 45},
        )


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
        self.assertEqual((status, seen["counts"]["messaged"], seen["counts"]["saw"]), (200, 1, 1))
        self.assertEqual(seen["lists"]["left_seen"][0]["name"], "Stats Donor")
        self.assertNotIn("923005550001", json.dumps(seen))  # names only, no numbers on this page

    def test_stats_need_the_key(self):
        self.assertEqual(self.ask("GET", "/stats", key=None)[0], 401)
        self.assertEqual(self.ask("POST", "/stats", {"action": "delete"}, key=None)[0], 401)

    def test_asked_to_stop_is_the_same_record_the_batches_obey_and_can_be_taken_off(self):
        app.donors().book.delivery(self.row["id"], "Sent")
        status, v = self.view({"action": "stop", "id": self.row["id"], "on": True})
        self.assertEqual((status, v["counts"]["stopped"]), (200, 1))
        self.assertTrue(app.is_opted_out("923005550001"))
        self.assertFalse((app.STORE.get("dm_daily") or {}).get("optouts"))  # never pauses the day
        status, v = self.view({"action": "stop", "id": self.row["id"], "on": False})
        self.assertEqual((status, v["counts"]["stopped"]), (200, 0))
        self.assertFalse(app.is_opted_out("923005550001"))

    def test_total_and_typed_numbers_over_the_network(self):
        status, v = self.view({"action": "total", "total": 71000})
        self.assertEqual((status, v["money"]["raised"]), (200, 46000))
        status, v = self.view({"action": "add", "entry": {"messaged": 4, "replied": 1}})
        self.assertEqual((status, v["counts"]["messaged"]), (200, 4))
        for bad in (
            {"action": "add", "entry": {"messaged": "x"}},
            {"action": "add", "case": "nobody", "entry": {"messaged": 1}},
            {"action": "edit", "entry": {"messaged": 1}},
            {"action": "total", "total": -5},
            {"action": "stop", "id": "nobody"},
            {"action": "dance"},
        ):
            status, answer = self.view(bad)
            self.assertEqual(status, 400, bad)
            self.assertIn("error", answer)


if __name__ == "__main__":
    unittest.main()
