"""Donation receipts: saved by themselves, a number used once, sent once. Fake gateway: nothing is ever sent."""

import base64, sys, threading, unittest, uuid
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import receipts as rc  # noqa: E402
import test_manual_sends  # noqa: E402,F401  (temporary data folder and import path)
from test_manual_sends import app  # noqa: E402
from test_poster_set import Store as BaseStore  # noqa: E402

PIC = "data:image/jpeg;base64," + base64.b64encode(b"\xff\xd8\xff" + b"1" * 300).decode()


class Store(BaseStore):
    def claim(self, key, value):
        if self.get(key) is not None:
            return False
        self.put(key, value)
        return True


class Book:
    def __init__(self, **row):
        self.row, self.marked = {"id": "d1", "phone": "923007654321", **row}, []

    def resolve(self, _):
        return dict(self.row)

    def update(self, ident, **changes):
        self.marked.append((ident, changes))


class App:
    SendStopped = app.SendStopped
    ATT = app.ATT

    def __init__(self, answer=None):
        self.STORE, self.sent, self.answer = Store(), [], answer or {"code": "SUCCESS"}
        self.book = Book()

    def donors(self):
        return type("Hub", (), {"book": self.book})()

    def send_custom(self, body):
        self.sent.append(body)
        if isinstance(self.answer, BaseException):
            raise self.answer
        return self.answer


def form(**more):
    return {
        "id": uuid.uuid4().hex,
        "name": "Ali Raza",
        "from": "Ali",
        "for": "Ikhtisham",
        "amount": 2000,
        "phone": "0300 1234567",
        **more,
    }


class Saving(unittest.TestCase):
    def setUp(self):
        self.s = Store()

    def test_typing_updates_one_receipt_and_the_number_stays(self):
        f = form(number="GL-123456")
        a = rc.save(self.s, f)["receipt"]
        b = rc.save(self.s, {**f, "amount": 5000, "number": "GL-999999"})["receipt"]
        self.assertEqual((a["number"], b["number"]), ("GL-123456", "GL-123456"))
        items = rc.view(self.s)["items"]
        self.assertEqual([(r["amount"], r["state"]) for r in items], [(5000, "draft")])

    def test_a_number_is_never_used_twice(self):
        first = rc.save(self.s, form(number="GL-123456"))["receipt"]
        second = rc.save(self.s, form(number="GL-123456"))["receipt"]
        self.assertNotEqual(first["number"], second["number"])
        self.assertRegex(second["number"], r"^GL-\d{6}$")
        with patch.object(rc.secrets, "randbelow", side_effect=[23456, 23456, 7]):
            self.assertEqual(rc.new_number(self.s), "GL-100007")  # 123456 is taken

    def test_today_by_default_and_bad_fields_are_refused(self):
        self.assertEqual(rc.save(self.s, form())["receipt"]["date"], rc._today().isoformat())
        for bad in (
            {"name": " "},
            {"amount": 0},
            {"amount": "2000"},
            {"amount": True},
            {"date": "2999-01-01"},
            {"date": "x"},
            {"method": "Crypto"},
            {"id": "../x"},
        ):
            with self.assertRaises(ValueError, msg=bad):
                rc.save(self.s, form(**bad))
        self.assertEqual(len(rc.view(self.s)["items"]), 1)

    def test_the_same_payment_is_pointed_out(self):
        first = rc.save(self.s, form(tid="TX 4455-66"))["receipt"]
        self.assertEqual(
            rc.save(self.s, form(name="Omar", phone="", tid="tx445566"))["twin"],
            {"number": first["number"], "why": "id"},
        )
        self.assertEqual(rc.save(self.s, form(phone="+92 300 1234567"))["twin"]["why"], "same")
        self.assertIsNone(rc.save(self.s, form(amount=2500))["twin"])
        self.s = Store()
        rc.save(self.s, form(tid="FIRST1122"))
        self.assertIsNone(rc.save(self.s, form(tid="OTHER9988"))["twin"])  # two real payments

    def test_search_and_totals_count_only_what_went_out(self):
        a = rc.save(self.s, form())["receipt"]
        rc.save(self.s, form(name="Sara", amount=700))
        rc.shared(self.s, {"id": a["id"], "checked": True})
        v = rc.view(self.s)
        self.assertEqual((v["today"], v["month"]), ({"n": 1, "sum": 2000}, {"n": 1, "sum": 2000}))
        self.assertEqual([r["name"] for r in rc.view(self.s, "sara")["items"]], ["Sara"])
        self.assertEqual([r["name"] for r in rc.view(self.s, "700")["items"]], ["Sara"])
        self.assertEqual(rc.view(self.s, a["number"])["items"][0]["id"], a["id"])
        rc.void(self.s, {"id": a["id"]})
        self.assertEqual(rc.view(self.s)["month"]["sum"], 0)

    def test_the_photo_is_remembered_for_the_child(self):
        ident = rc.set_photo(self.s, {"for": "Ikhtisham", "picture": PIC})["photos"]["ikhtisham"]
        self.assertEqual(rc.save(self.s, form(**{"for": "ikhtisham "}))["receipt"]["photo"], ident)
        self.assertEqual(rc.photo_id(self.s, ident), ident)
        self.assertIsNone(rc.photo_id(self.s, "a" * 32))


class Sending(unittest.TestCase):
    def setUp(self):
        self.a = App()

    def ready(self, **more):
        return rc.save(self.a.STORE, form(**more))["receipt"]["id"]

    def send(self, ident, **more):
        return rc.send(self.a, {"id": ident, "picture": PIC, "checked": True, **more})

    def test_it_goes_once_with_its_picture_and_is_then_locked(self):
        i = self.ready()
        r = self.send(i)["receipt"]
        self.assertEqual((r["state"], r["phone"]), ("sent", "…4567"))
        body = self.a.sent[0]
        self.assertEqual((body["phone"], body["kind"]), ("923001234567", "donation_receipt"))
        self.assertIn("*Rs 2,000* for Ikhtisham", body["message"])
        self.assertIn(r["number"], body["message"])
        self.assertFalse(
            app.completed_case_appeal(body["message"])
        )  # goes when the case is done too
        with self.assertRaisesRegex(ValueError, "already sent"):
            self.send(i)
        with self.assertRaisesRegex(ValueError, "already went out"):
            rc.save(self.a.STORE, form(id=i, amount=9))
        self.assertEqual(len(self.a.sent), 1)
        self.send(i, again=True)
        self.assertEqual(len(self.a.sent), 2)

    def test_not_before_the_money_is_checked(self):
        i = self.ready()
        with self.assertRaisesRegex(ValueError, "in your account"):
            rc.send(self.a, {"id": i, "picture": PIC})
        with self.assertRaisesRegex(ValueError, "in your account"):
            rc.shared(self.a.STORE, {"id": i})
        self.assertEqual(self.a.sent, [])

    def test_the_same_payment_needs_a_second_yes(self):
        self.ready(tid="ABC12345")
        i = self.ready(tid="abc12345")
        with self.assertRaisesRegex(ValueError, "same payment"):
            self.send(i)
        self.assertEqual(self.send(i, twin_ok=True)["receipt"]["state"], "sent")

    def test_an_unclear_answer_is_never_sent_again_by_itself(self):
        for answer in ({"code": "UNCERTAIN"}, {"code": "ERROR"}, OSError("cut")):
            self.a = App(answer)
            i = self.ready()
            self.assertEqual(self.send(i)["receipt"]["state"], "uncertain")
            with self.assertRaisesRegex(ValueError, "may have arrived"):
                self.send(i)
            self.assertEqual(len(self.a.sent), 1)

    def test_refused_before_it_left_can_be_sent_again(self):
        for answer in (ValueError("WhatsApp is disconnected."), app.SendStopped()):
            self.a.answer = answer
            i = self.ready(amount=len(self.a.sent) + 1)
            r = self.send(i)["receipt"]
            self.assertEqual(r["state"], "draft")
            self.assertIn("Not sent.", r["note"])
            self.a.answer = {"code": "SUCCESS"}
            self.assertEqual(self.send(i)["receipt"]["state"], "sent")

    def test_a_restart_in_the_middle_is_unclear(self):
        i = self.ready()
        row = rc._find(self.a.STORE, i)
        rc._put(self.a.STORE, {**row, "state": "sending", "boot": "before"})
        self.assertEqual(rc.view(self.a.STORE)["items"][0]["state"], "uncertain")
        with self.assertRaisesRegex(ValueError, "may have arrived"):
            self.send(i)

    def test_two_taps_at_once_send_one(self):
        i = self.ready()
        gate, started = threading.Event(), threading.Event()

        def slow(body):
            self.a.sent.append(body)
            started.set()
            gate.wait(5)
            return {"code": "SUCCESS"}

        self.a.send_custom = slow
        t = threading.Thread(target=self.send, args=(i,))
        t.start()
        started.wait(5)
        with self.assertRaisesRegex(ValueError, "being sent"):
            self.send(i)
        with self.assertRaisesRegex(ValueError, "being sent"):
            rc.void(self.a.STORE, {"id": i})
        gate.set()
        t.join(5)
        self.assertEqual(len(self.a.sent), 1)

    def test_a_saved_donor_uses_the_saved_number_and_is_marked_only_when_asked(self):
        i = self.ready(donor_id="d1", phone="")
        self.assertFalse(self.send(i)["donated"])
        self.assertEqual(self.a.sent[0]["phone"], "923007654321")
        self.assertEqual(self.a.book.marked, [])
        i = self.ready(donor_id="d1", phone="", amount=3000)
        self.assertTrue(self.send(i, mark_donated=True)["donated"])
        self.assertEqual(self.a.book.marked, [("d1", {"donated": True, "amount": 3000})])
        self.a.book.row["donated"] = True
        i = self.ready(donor_id="d1", phone="", amount=4000)
        self.assertFalse(self.send(i, mark_donated=True)["donated"])  # their amount is kept

    def test_no_number_or_cancelled_sends_nothing(self):
        with self.assertRaisesRegex(ValueError, "WhatsApp number"):
            self.send(self.ready(phone="0300"))
        i = self.ready(amount=10)
        rc.void(self.a.STORE, {"id": i})
        with self.assertRaisesRegex(ValueError, "cancelled"):
            self.send(i)
        self.assertEqual(self.a.sent, [])


if __name__ == "__main__":
    unittest.main()
