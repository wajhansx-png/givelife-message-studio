"""One page to run the whole case. Stubbed transport: nothing is ever sent."""

import datetime, time, unittest
from unittest.mock import patch

from test_manual_sends import app
import test_auto_controls as tac
import case_run

QUESTION = "Can you share this case in your class group?"


def stamp(ahead=0):
    """A message time. A reply is stamped a few seconds ahead: the send receipt is written just after the fake send,
    so a reply stamped in the same instant would (wrongly) look older than the message it answers."""
    now = datetime.datetime.now(datetime.timezone.utc)
    return (now + datetime.timedelta(seconds=ahead)).isoformat()


class Base(tac.Base):
    def setUp(self):
        super().setUp()
        app._WA.update(t=0.0)  # the shared WhatsApp status is cached: every test starts fresh
        self.cr = self.h.caserun
        self.h.set_follow_up(QUESTION)
        self.fast = patch.object(self.h.jobs, "_gap", return_value=0)
        self.shared, self.replies, self.share_result = [], {}, [None]

        def send_custom(body):
            outcome = self.share_result.pop(0) if self.share_result else None
            if isinstance(outcome, Exception):
                raise outcome
            self.shared.append((body["phone"], body["message"], body.get("poster")))
            return outcome or {
                "code": "SUCCESS",
                "results": {"message_id": "x%d" % len(self.shared)},
            }

        class CaseApp:
            # Scope this transport to this case. Other tests' background queues
            # must not be counted as GIKI sharing or consume its fake outcomes.
            def __getattr__(self, name):
                return send_custom if name == "send_custom" else getattr(app, name)

        self.cr.app = CaseApp()
        for name, fake in (
            # Text follow-ups use fake transport, just like the fixture's image DMs.
            (
                "send_custom_text",
                lambda *args, **kwargs: {"code": "SUCCESS", "results": {"message_id": "fake-text"}},
            ),
            ("recent_chats", lambda **_: [(p, "Person") for p in self.replies]),
            (
                "scan_messages",
                lambda jid, fresh=False: list(self.replies.get(jid.split("@")[0], [])),
            ),
        ):
            patcher = patch.object(app, name, fake)
            patcher.start()
            self.addCleanup(patcher.stop)
        self.addCleanup(self.cr._stop_engines)
        self.addCleanup(app.set_auto, False)

    def people(self, tops=2, giki=1):
        """tops Top donors, giki GIKI Top donors; returns (top ids, giki ids)."""
        out = []
        for i in range(tops + giki):
            row = self.h.book.add("Donor %02d" % i, "923001250%03d" % i)["donor"]
            self.h.book.update(row["id"], important=True)
            self.h.book.update(row["id"], top_donor=True)
            out.append(row["id"])
        data = self.h.book._load()
        for rec in data["records"]:
            if rec["id"] in out[tops:]:
                rec["group"] = "GIKI 1"
        self.h.book._save(data)
        return out[:tops], out[tops:]

    def phone(self, did):
        return self.h.book.resolve(did)["phone"]

    def approve(self):
        summary = self.cr.summary()
        self.assertEqual(summary["blockers"], [], summary["blockers"])
        return self.cr.start(summary["token"])

    def tick_until(self, check, n=300):
        for _ in range(n):
            self.cr.tick()
            if check():
                return True
            time.sleep(0.02)
        return False

    def state(self):
        return self.cr._read()

    def reply(self, did, text, mid):
        self.replies.setdefault(self.phone(did), []).append(
            {
                "id": mid,
                "content": text,
                "is_from_me": False,
                "timestamp": stamp(5),
                "media_type": "",
            }
        )


class Plan(Base):
    def test_the_defaults_match_the_plan_and_nothing_starts(self):
        self.people()
        v = self.cr.view()
        self.assertEqual(
            (v["status"], [r["key"] for r in v["rows"]]), ("idle", list(case_run.ROWS))
        )
        plan = self.state()["plan"]
        self.assertEqual(plan["group"]["every_minutes"], 45)
        self.assertEqual(
            (plan["top"]["gap_minutes"], plan["top"]["batch_size"], plan["top"]["rest_minutes"]),
            (5, 10, 20),
        )
        self.assertFalse(plan["important"]["enabled"])
        self.assertEqual((self.h.jobs.export_jobs()["jobs"], self.sent, self.shared), ([], [], []))
        self.assertFalse(app.auto_on())

    def test_saving_settings_never_starts_sending_and_bad_values_are_refused(self):
        top, _ = self.people()
        self.cr.set_plan({"group": {"every_minutes": 30}, "top": {"gap_minutes": 4}})
        self.assertEqual(self.state()["plan"]["group"]["every_minutes"], 30)
        self.assertEqual((self.h.jobs.export_jobs()["jobs"], self.sent), ([], []))
        self.assertFalse(app.auto_on())
        for bad in ({"group": {"every_minutes": 5}}, {"top": {"gap_minutes": 11}}, {"nope": {}}):
            with self.assertRaises(ValueError):
                self.cr.set_plan(bad)
        with self.assertRaises(ValueError):  # Important stays off until people are chosen
            self.cr.set_plan({"important": {"enabled": True}})
        self.cr.set_plan({"important": {"ids": top, "enabled": True}})
        self.assertTrue(self.state()["plan"]["important"]["enabled"])

    def test_one_person_in_several_lists_gets_one_request_and_giki_is_split_out(self):
        top, giki = self.people(tops=3, giki=2)
        done = self.h.book.add("Done Already", "923001259999")["donor"]
        self.h.book.update(done["id"], important=True)
        self.h.book.update(done["id"], top_donor=True)
        self.h.book.delivery(done["id"], "Sent")
        self.cr.set_plan({"important": {"ids": [top[0], top[1]], "enabled": True}})
        aud = self.cr.audiences(self.state()["plan"])
        self.assertEqual(
            sorted(aud["top"]), sorted(top)
        )  # Top comes first: Important adds nobody twice
        self.assertEqual(aud["important"], [])
        self.assertEqual(sorted(aud["giki1"]), sorted(giki))
        self.assertNotIn(done["id"], aud["top"] + aud["giki1"])  # already contacted


class Run(Base):
    def test_start_needs_the_exact_summary_and_runs_only_the_approved_people(self):
        top, giki = self.people(2, 1)
        with self.assertRaises(ValueError):
            self.cr.start("not-the-token")
        self.assertEqual((self.h.jobs.export_jobs()["jobs"], app.auto_on()), ([], False))
        self.approve()
        self.addCleanup(self.stop_everything)
        late = self.h.book.add("Late Donor", "923001258888")["donor"]  # added after approval
        self.h.book.update(late["id"], important=True)
        self.h.book.update(late["id"], top_donor=True)
        self.assertTrue(app.auto_on())
        self.assertEqual(app.ENGINE.summary()["pace_override"][0], 45)
        self.assertTrue(self.tick_until(lambda: len(self.sent) >= 1))
        jobs = self.h.jobs.export_jobs()["jobs"]
        job = jobs[0]
        self.assertEqual(
            (job["owner"], job["origin"], sorted(job["ids"])),
            ("case_giki1", "case_run", sorted(giki)),
        )
        self.assertNotIn(late["id"], job["ids"])
        self.assertTrue(all(late["id"] not in j["ids"] for j in jobs))
        # A one-person GIKI queue can finish before the first poll; Top may
        # already have started. Repeating Start must not create another queue.
        count = len(jobs)
        again = self.cr.start("anything")  # pressing Start twice never starts a second run
        self.assertEqual(again["status"], "running")
        self.assertEqual(len(self.h.jobs.export_jobs()["jobs"]), count)

    def test_rows_run_one_after_another_and_giki_sends_the_question(self):
        top, giki = self.people(2, 1)
        self.fast.start()
        self.addCleanup(self.fast.stop)
        self.approve()
        self.addCleanup(self.stop_everything)
        self.assertTrue(self.tick_until(lambda: len(self.h.jobs.export_jobs()["jobs"]) == 2))
        jobs = self.h.jobs.export_jobs()["jobs"]
        self.assertEqual([j["owner"] for j in jobs], ["case_giki1", "case_top"])
        self.assertEqual((jobs[0]["ids"], jobs[0]["follow_up"]), (giki, QUESTION))
        self.assertEqual(self.state()["rows"]["giki1"]["state"], "done")

    def test_pause_all_stops_everything_and_resume_never_repeats_anyone(self):
        self.people(3, 0)
        self.approve()
        self.addCleanup(self.stop_everything)
        self.assertTrue(self.tick_until(lambda: len(self.sent) >= 1))
        self.cr.pause()
        self.assertTrue(self.wait(lambda: not self.h.jobs.active))
        self.assertEqual((self.state()["status"], app.auto_on()), ("paused", False))
        sent_before = len(self.sent)
        self.cr.tick()
        time.sleep(0.2)
        self.assertEqual(len(self.sent), sent_before)  # nothing leaves while paused
        self.fast.start()
        self.addCleanup(self.fast.stop)
        self.cr.resume()
        self.assertTrue(self.tick_until(lambda: self.state()["rows"]["top"]["state"] == "done"))
        phones = [m["phone"] for m in self.sent]
        self.assertEqual(len(phones), len(set(phones)), "a person was messaged twice")
        self.assertEqual(len(phones), 3)

    def test_a_changed_plan_while_paused_needs_a_new_approval(self):
        self.people(2, 0)
        self.approve()
        self.addCleanup(self.stop_everything)
        with self.assertRaises(ValueError):
            self.cr.set_plan({"group": {"every_minutes": 60}})  # running: pause first
        self.cr.pause()
        self.cr.set_plan({"group": {"every_minutes": 60}})
        self.assertEqual((self.state()["status"], self.state()["approved"]), ("idle", None))

    def test_finish_asks_first_stops_everything_and_keeps_history(self):
        top, giki = self.people(1, 1)
        self.approve()
        self.addCleanup(self.stop_everything)
        ask = self.cr.finish(False)
        self.assertTrue(ask["confirm"])
        self.assertEqual(self.state()["status"], "running")  # asking changes nothing
        self.cr.finish(True)
        self.assertTrue(self.wait(lambda: not self.h.jobs.active))
        st = self.state()
        self.assertEqual(st["status"], "finished")
        self.assertFalse(app.auto_on())
        self.assertTrue(st["log"])
        with self.assertRaises(ValueError):
            self.cr.start(self.cr.summary()["token"])

    def test_a_restart_keeps_the_run_and_never_starts_a_second_job(self):
        self.people(2, 0)
        self.approve()
        self.addCleanup(self.stop_everything)
        self.assertTrue(self.tick_until(lambda: len(self.sent) >= 1))
        revived = case_run.CaseRun(app, self.h)
        self.assertEqual(revived.view()["status"], "running")
        for _ in range(5):
            revived.tick()
        self.assertEqual(len(self.h.jobs.export_jobs()["jobs"]), 1)

    def test_a_wording_change_after_approval_is_shown_to_the_owner(self):
        self.people(2, 1)
        self.approve()
        self.addCleanup(self.stop_everything)
        changed = lambda: [i for i in self.cr.view()["needs"] if i["type"] == "changed"]  # noqa: E731
        self.assertEqual(changed(), [])
        self.h.set_follow_up("A different question about sharing?")
        items = changed()
        self.assertEqual(len(items), 1)
        self.assertIn("share question", items[0]["title"])
        self.cr.need_act(items[0]["id"], "review")
        self.assertEqual(changed(), [])

    def test_a_disconnected_whatsapp_is_on_the_needs_you_list(self):
        self.people(2, 0)
        self.approve()
        self.addCleanup(self.stop_everything)
        self.status_connected = False
        app._WA.update(t=0.0)  # forget the cached "connected" answer
        items = {i["id"]: i for i in self.cr.view()["needs"]}
        self.assertEqual(items["whatsapp"]["actions"], ["reconnect"])


class OneRow(Base):
    """Each row switch is its own control: one row can start, join, pause or restart without touching the others."""

    def only(self, key):
        return {k: {"enabled": k == key} for k in case_run.ROWS}

    def test_start_says_up_front_when_donors_would_get_one_wording(self):
        self.people(3, 0)
        self.cr.set_plan(self.only("top"))
        with patch.object(self.h.messages, "_rotation_texts", return_value=["Only one wording"]):
            blockers = self.cr.summary()["blockers"]
        self.assertIn(
            "One donor message is not enough for a batch. Make 2 or more: Donors › Msgs › Generate 10 versions.",
            blockers,
        )
        self.assertEqual(self.cr.summary()["blockers"], [])  # 2+ versions: nothing in the way

    def test_a_row_the_sender_refuses_stops_with_the_reason_never_shows_sending(self):
        self.people(3, 0)
        self.cr.set_plan(self.only("top"))
        # the live store claims a request once (persist.claim): the sender takes the request, then refuses it (its
        # own text check), and a retry of the same request only hears "already tracked"
        store = self.h.jobs.store

        def claim(key, value):
            with store.lock:
                if key in store.data:
                    return False
                store.data[key] = value
                return True

        refuse = ValueError(
            "Save at least 2 different messages in Messages before starting this batch."
        )
        with (
            patch.object(store, "claim", claim, create=True),
            patch.object(self.h.jobs, "reserve", side_effect=refuse),
        ):
            self.approve()
            self.addCleanup(self.stop_everything)
            self.assertTrue(
                self.tick_until(lambda: self.state()["rows"]["top"]["state"] == "stopped")
            )
        row = self.state()["rows"]["top"]
        self.assertIn("2 different messages", row["error"])
        self.assertEqual((self.h.jobs.export_jobs()["jobs"], self.sent), ([], []))

    def test_starting_one_row_runs_only_that_row_and_the_others_stay_off(self):
        top, giki = self.people(2, 1)
        self.cr.set_plan(self.only("top"))
        self.approve()
        self.addCleanup(self.stop_everything)
        rows = self.state()["rows"]
        self.assertEqual({k: r["state"] for k, r in rows.items()}["giki1"], "off")
        self.assertEqual(rows["top"]["state"] in ("queued", "running"), True)
        with self.assertRaises(ValueError):  # a row that was never approved cannot just be started
            self.cr.row_op("giki1", "start")

    def test_important_sends_in_picker_order(self):
        self.people(3, 0)
        ids = [r["id"] for r in self.h.book.recipients("important")][::-1]
        plan = self.only("important")
        plan["important"]["ids"] = [ids[0], ids[1], ids[0], ids[2]]
        self.cr.set_plan(plan)
        self.fast.start()
        self.addCleanup(self.fast.stop)
        self.approve()
        self.addCleanup(self.stop_everything)
        self.assertTrue(self.wait(lambda: not self.h.jobs.active))
        self.assertEqual(
            [send["phone"].split("@")[0] for send in self.sent],
            [self.phone(i) for i in ids],
        )

    def test_important_without_people_is_refused_and_changes_nothing(self):
        self.people(2, 1)
        before = self.state()["plan"]
        with self.assertRaises(ValueError):
            self.cr.set_plan(self.only("important"))
        self.assertEqual(self.state()["plan"], before)

    def test_a_new_row_joins_only_after_its_own_summary_and_runs_after_the_others(self):
        top, giki = self.people(2, 1)
        self.h.book.update(
            giki[0], top_donor=False
        )  # an independent cohort, not already in Top's queue
        self.fast.start()
        self.addCleanup(self.fast.stop)
        self.cr.set_plan(self.only("top"))
        self.approve()
        self.addCleanup(self.stop_everything)
        s = self.cr.summary("giki1")
        self.assertEqual((s["blockers"], s["rows"]["giki1"]["count"]), ([], 1))
        with self.assertRaises(ValueError):
            self.cr.add_row("giki1", "not-the-token")
        self.assertEqual(self.state()["rows"]["giki1"]["state"], "off")
        self.cr.add_row("giki1", s["token"])
        self.assertTrue(self.tick_until(lambda: len(self.h.jobs.export_jobs()["jobs"]) == 2))
        jobs = self.h.jobs.export_jobs()["jobs"]
        self.assertEqual(
            [j["owner"] for j in jobs], ["case_top", "case_giki1"]
        )  # one DM queue at a time
        phones = [m["phone"] for m in self.sent]
        self.assertEqual(len(phones), len(set(phones)), "a person was messaged twice")
        with self.assertRaises(ValueError):  # a row that already joined cannot join twice
            self.cr.add_row("giki1", s["token"])

    def test_the_row_token_ignores_other_rows_sending_meanwhile(self):
        _, giki = self.people(3, 1)
        self.h.book.update(giki[0], top_donor=False)
        self.cr.set_plan(self.only("top"))
        self.approve()
        self.addCleanup(self.stop_everything)
        s = self.cr.summary("giki1")
        self.assertTrue(self.tick_until(lambda: len(self.sent) >= 1))  # Top sends someone
        self.assertEqual(self.cr.summary("giki1")["token"], s["token"])
        self.cr.add_row("giki1", s["token"])

    def test_pausing_one_row_leaves_the_others_and_it_can_start_again_alone(self):
        self.people(3, 0)
        self.cr.set_plan({"group": {"enabled": True}, "top": {"enabled": True}})
        self.cr.set_plan({"giki1": {"enabled": False}, "volunteers": {"enabled": False}})
        self.approve()
        self.addCleanup(self.stop_everything)
        self.assertTrue(self.tick_until(lambda: len(self.sent) >= 1))
        group_before = self.state()["rows"]["group"]["state"]
        self.cr.row_op("top", "pause")
        rows = self.state()["rows"]
        self.assertEqual((rows["top"]["state"], rows["group"]["state"]), ("paused", group_before))
        self.cr.pause()  # Pause all, then start only Top again
        self.assertEqual(self.state()["status"], "paused")
        self.cr.row_op("top", "start")
        st = self.state()
        self.assertEqual(st["status"], "running")
        self.assertIn(st["rows"]["top"]["state"], ("queued", "running"))
        self.assertEqual(st["rows"]["group"]["state"], "paused")  # the group row stays paused

    def test_a_row_cannot_start_while_whatsapp_is_disconnected(self):
        self.people(2, 0)
        self.cr.set_plan(self.only("top"))
        self.approve()
        self.addCleanup(self.stop_everything)
        self.cr.row_op("top", "pause")
        with patch.object(app, "wa_ok", return_value=False):
            with self.assertRaises(ValueError):
                self.cr.row_op("top", "start")
        self.assertEqual(self.state()["rows"]["top"]["state"], "paused")


class ExtrasForTopDonors(Base):
    """Top Donors / Important Donors can also send the case PDF and video after each poster + caption. They are the
    files saved for the groups; ticks are chosen in the Start question and go with it."""

    def saved(self, ok=True):
        return patch("group_extras.saved", lambda store, kind: ("a" * 32) if ok else None)

    def job(self):
        return (self.h.jobs.export_jobs()["jobs"] or [{}])[-1]

    def test_off_by_default_and_not_part_of_the_token(self):
        self.people()
        plan = self.state()["plan"]
        for key in ("top", "important"):
            self.assertEqual((plan[key]["pdf"], plan[key]["video"]), (False, False))
        before = self.cr.summary()["token"]
        with self.saved():
            self.cr.set_plan({"top": {"pdf": True}})
        self.assertEqual(self.cr.summary()["token"], before)

    def test_a_tick_with_no_saved_file_is_refused_in_plain_words(self):
        self.people()
        with self.saved(False):
            with self.assertRaisesRegex(ValueError, "No PDF is saved yet"):
                self.cr.set_plan({"top": {"pdf": True}})
            with self.assertRaisesRegex(ValueError, "No Video is saved yet"):
                self.cr.start(self.cr.summary()["token"], {"top": {"video": True}})
        self.assertEqual(self.cr.view()["status"], "idle")

    def test_ticks_chosen_at_start_reach_the_dm_job(self):
        self.people(tops=2, giki=0)
        token = self.cr.summary()["token"]
        with self.saved():
            self.cr.start(token, {"top": {"pdf": True, "video": True}})
            self.assertTrue(self.tick_until(lambda: self.job().get("pdf") is True))
        job = self.job()
        self.assertEqual((job.get("pdf"), job.get("video")), (True, True))
        self.assertTrue(
            self.state()["plan"]["top"]["pdf"]
        )  # remembered for the next Start question

    def test_one_tick_sends_only_that_one(self):
        self.people(tops=2, giki=0)
        token = self.cr.summary()["token"]
        with self.saved():
            self.cr.start(token, {"top": {"pdf": False, "video": True}})
            self.assertTrue(self.tick_until(lambda: self.job().get("video") is True))
        self.assertFalse(self.job().get("pdf"))

    def test_no_ticks_means_no_extras(self):
        self.people(tops=2, giki=0)
        self.approve()
        self.assertTrue(self.tick_until(lambda: bool(self.job())))
        self.assertFalse(self.job().get("pdf") or self.job().get("video"))

    def test_only_top_and_important_rows_take_ticks(self):
        self.people()
        with self.saved():
            for key in ("giki", "group", "volunteers"):
                with self.assertRaises(ValueError):
                    self.cr.start(self.cr.summary()["token"], {key: {"pdf": True}})
            with self.assertRaises(ValueError):
                self.cr.start(self.cr.summary()["token"], {"top": {"pdf": "yes"}})
        self.assertEqual(self.cr.view()["status"], "idle")


class LiveOutside(Base):
    """Something already ON outside the case run (the main page's Auto, a batch from the Donors page) is shown as ON
    on the Case page, and the Case page's switch turns that same thing OFF."""

    def row(self, key):
        return next(r for r in self.cr.view()["rows"] if r["key"] == key)

    def test_main_page_auto_on_shows_the_group_row_on(self):
        self.assertFalse(self.row("group")["live"])
        app.set_auto(True)
        self.assertTrue(self.row("group")["live"])  # idle case, Auto is on: no more "Off"
        app.set_auto(False)
        self.assertFalse(self.row("group")["live"])

    def test_switching_the_group_row_off_turns_the_main_pages_auto_off(self):
        app.set_auto(True)
        out = self.cr.act({"action": "live_off", "key": "group"})
        self.assertFalse(app.auto_on())
        self.assertFalse(next(r for r in out["rows"] if r["key"] == "group")["live"])

    def test_live_off_does_nothing_when_nothing_is_on(self):
        self.assertFalse(app.auto_on())
        self.cr.act({"action": "live_off", "key": "group"})
        self.assertFalse(app.auto_on())

    def test_a_donors_page_batch_shows_its_row_on_and_the_case_page_can_stop_it(self):
        class Jobs:
            active = "job1"
            cancelled = 0

            def status(self):
                return {"state": "Sending", "scope": "top"}

            def cancel(self):
                self.cancelled += 1
                self.active = None

        fake = Jobs()
        with patch.object(self.h, "jobs", fake):
            self.assertTrue(self.row("top")["live"])
            self.assertFalse(self.row("important")["live"])  # a different scope is not this row
            self.assertFalse(self.row("group")["live"])
            self.cr.act({"action": "live_off", "key": "top"})
            self.assertEqual(fake.cancelled, 1)
            self.assertFalse(self.row("top")["live"])

    def test_the_case_runs_own_running_row_is_not_double_reported(self):
        st = self.cr._read()
        st["rows"]["group"] = {"state": "running"}
        app.set_auto(True)
        self.assertFalse(self.cr._live_outside(st, "group"))  # the case run itself is running it

    def test_unknown_row_is_refused(self):
        with self.assertRaises(ValueError):
            self.cr.act({"action": "live_off", "key": "nope"})


class Giki(Base):
    def giki_waiting(self):
        top, giki = self.people(1, 1)
        self.fast.start()
        self.addCleanup(self.fast.stop)
        self.approve()
        self.addCleanup(self.stop_everything)
        self.assertTrue(self.tick_until(lambda: self.state()["giki"].get(self.phone(giki[0]))))
        return giki[0]

    def test_a_clear_yes_sends_the_poster_then_the_screenshot_request_then_the_share_request(self):
        did = self.giki_waiting()
        self.assertEqual(self.state()["giki"][self.phone(did)]["step"], "waiting")
        self.tick_until(lambda: False, 8)
        self.assertEqual(self.shared, [])  # silence is never agreement: nothing is sent
        self.reply(did, "Yes sure", "m1")
        self.assertTrue(self.tick_until(lambda: len(self.shared) >= 3))
        poster, shot, share = self.shared[:3]
        self.assertTrue(poster[2])  # poster with the GiveLife Group caption
        self.assertEqual(poster[1], app.get_message("group")["text"])
        self.assertIn("screenshot to 03097458815 after you donate", shot[1])
        self.assertIn("please share both messages above", share[1])
        self.assertTrue(share[1].startswith(("Donor", "Bhai", "Sister")))
        self.tick_until(lambda: False, 10)
        self.assertEqual(len(self.shared), 3)  # never repeated
        self.assertEqual(self.state()["giki"][self.phone(did)]["step"], "shared")

    @patch.object(app, "BLOCKED", set())
    @patch.object(app, "PENDING_OPTOUTS", set())
    def test_stop_in_inbox_prevents_next_share_even_when_block_save_fails(self):
        did = self.giki_waiting()
        self.reply(did, "Yes sure", "agree")
        self.assertTrue(self.tick_until(lambda: self.shared))
        count = len(self.shared)
        self.reply(did, "stop messaging me", "stop1")
        with patch.object(app, "optout", side_effect=RuntimeError("storage unavailable")):
            self.cr.tick()
        self.assertEqual(len(self.shared), count)
        self.assertIn(self.phone(did), self.state()["pending_optouts"])
        with patch.object(app, "recent_chats", return_value=[]):
            self.cr.tick()
        self.assertTrue(app.is_opted_out(self.phone(did)))
        self.assertEqual(self.state()["pending_optouts"], {})

    def test_an_unclear_reply_waits_for_the_owner_who_can_mark_agreed(self):
        did = self.giki_waiting()
        self.reply(did, "I will think and tell you, what is this about?", "m2")
        self.assertTrue(
            self.tick_until(lambda: self.state()["giki"][self.phone(did)]["step"] == "needs")
        )
        items = [i for i in self.cr.view()["needs"] if i["type"] == "giki_reply"]
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["actions"], ["agreed", "not_agreed", "reply"])
        self.tick_until(lambda: False, 8)
        self.assertEqual(self.shared, [])
        self.cr.need_act(items[0]["id"], "agreed")
        self.assertTrue(self.tick_until(lambda: len(self.shared) >= 1))

    def test_a_clear_no_stops_and_a_send_that_may_have_gone_is_never_retried(self):
        did = self.giki_waiting()
        self.reply(did, "No", "m3")
        self.assertTrue(
            self.tick_until(lambda: self.state()["giki"][self.phone(did)]["step"] == "declined")
        )
        self.assertEqual(self.shared, [])
        self.cr.need_act(next(iter(self.state()["needs"]), "x"), "dismiss") if self.state()[
            "needs"
        ] else None
        self.cr.giki_decide(self.phone(did), "agreed")
        self.share_result[:] = [{"code": "UNCERTAIN"}]
        self.assertTrue(
            self.tick_until(lambda: self.state()["giki"][self.phone(did)]["step"] == "uncertain")
        )
        count = len(self.shared)
        self.tick_until(lambda: False, 10)
        self.assertEqual(len(self.shared), count)  # no automatic retry
        self.assertTrue(
            [i for i in self.cr.view()["needs"] if i["id"].startswith("giki-uncertain")]
        )

    def test_a_refused_send_is_tried_again_and_goes_out_once(self):
        did = self.giki_waiting()
        self.reply(did, "ok", "m4")
        self.share_result[:] = [ValueError("Wait at least 3 minutes between DMs.")]
        self.assertTrue(self.tick_until(lambda: len(self.shared) >= 1))
        self.assertEqual(self.shared[0][1], app.get_message("group")["text"])
        self.assertEqual(self.state()["giki"][self.phone(did)]["shared"], 1)


class Money(Base):
    def claim(self):
        top, _ = self.people(2, 0)
        self.fast.start()
        self.addCleanup(self.fast.stop)
        self.approve()
        self.addCleanup(self.stop_everything)
        self.assertTrue(self.tick_until(lambda: len(self.sent) >= 1))
        sent_to = {m["phone"] for m in self.sent}
        did = next(i for i in top if self.phone(i) in sent_to)
        self.reply(did, "I have donated, sending the screenshot", "pay1")
        self.assertTrue(
            self.tick_until(lambda: [i for i in self.cr.view()["needs"] if i["type"] == "payment"])
        )
        return did, [i for i in self.cr.view()["needs"] if i["type"] == "payment"][0]

    def test_a_claim_is_only_a_claim_until_the_owner_confirms_and_it_counts_once(self):
        did, item = self.claim()
        self.assertEqual(item["actions"], ["check_payment", "not_paid"])
        left, row = app.read_left(), self.h.book.resolve(did)
        self.assertFalse(row.get("donated"))  # a claim is not money
        self.cr.need_act(item["id"], "check_payment", amount=2000)
        self.assertEqual(app.read_left(), left - 2000)
        row = self.h.book.resolve(did)
        self.assertEqual((row["donated"], row["amount"]), (True, 2000))
        with self.assertRaises(ValueError):
            self.cr.need_act(item["id"], "check_payment", amount=2000)  # no duplicate entry
        self.cr.tick()  # the prepared thank-you goes by itself
        self.assertEqual(app.read_left(), left - 2000)
        self.assertEqual([i for i in self.cr.view()["needs"] if i["type"] == "thank"], [])
        self.tick_until(lambda: False, 6)
        thanked = [p for p, m, _ in self.shared if "JazakAllah" in m]
        self.assertEqual(thanked, [self.phone(did)])  # once, to the donor who paid
        self.assertEqual(
            [i for i in self.cr.view()["needs"] if i["type"] == "payment"], []
        )  # seen once

    def test_a_donor_saved_under_a_family_word_is_still_read(self):
        # WhatsApp lists "Kashif Bhai" only when family names are kept: the case must still see his "Done"
        def chats(personal=False):
            return [(p, "Kashif Bhai") for p in self.replies] if personal else []

        with patch.object(app, "recent_chats", chats):
            did, item = self.claim()
        self.assertEqual(item["actions"], ["check_payment", "not_paid"])

    def test_donor_names_are_not_family_words(self):
        for name in (
            "Muhammad Ali",
            "Mohammad Giki",
            "Hammad",
            "Ammar Khan",
            "Babar Azam",
            "Hasnani",
            "Momina",
        ):
            self.assertIsNone(app.PERSONAL.search(name), name)
        for name in (
            "Ammi Jaan",
            "Abbu",
            "Ali Bhai",
            "Bhaijaan",
            "Wife",
            "Khala Ji",
            "Nani Amma",
            "Grandmother",
            "Aunty",
            "Jr Accounts",
            "Love ❤",
        ):
            self.assertIsNotNone(app.PERSONAL.search(name), name)

    def test_a_bad_amount_changes_nothing(self):
        did, item = self.claim()
        left = app.read_left()
        for bad in (0, -5, "2000", None, True):
            with self.assertRaises(ValueError):
                self.cr.need_act(item["id"], "check_payment", amount=bad)
        self.assertEqual(app.read_left(), left)


class Amount(Base):
    def test_the_amount_left_changes_from_the_page_and_bad_values_change_nothing(self):
        self.cr.act({"action": "left", "left": 18000})
        self.assertEqual(app.read_left(), 18000)
        self.assertEqual(self.cr.view()["case"]["left"], 18000)
        for bad in (-1, "5000", None, True, 10**9):
            with self.assertRaises(ValueError):
                self.cr.act({"action": "left", "left": bad})
        self.assertEqual(app.read_left(), 18000)
        self.assertTrue(any(c["current"] for c in self.cr.view()["cases"]))


def at(hour, minute=0, day=0):
    """A case clock stopped at this Pakistan time (day=1: tomorrow)."""
    pkt = case_run.team_rules.PKT
    d = datetime.datetime.now(pkt).date() + datetime.timedelta(days=day)
    when = datetime.datetime(d.year, d.month, d.day, hour, minute, tzinfo=pkt).timestamp()
    return lambda: when


class Hours(Base):
    """Sending hours and WhatsApp alerts to the owner. The owner's phone is a list here: nothing is sent."""

    def setUp(self):
        super().setUp()
        self.alerts = []
        told = patch.object(
            app, "owner_alert", lambda text, team=True: self.alerts.append(text) or True
        )
        told.start()
        self.addCleanup(told.stop)
        self.cr.clock = at(13)  # 1 PM: inside the team hours
        self.addCleanup(setattr, self.cr, "clock", time.time)
        # saved directly: switching alerts on through Settings sends a first message (its own test)
        app.STORE.put(case_run.SETTINGS, {"hours": "team", "alerts": True})

    def start_top(self, n=1):
        top, _ = self.people(n, 0)
        self.approve()
        self.addCleanup(self.stop_everything)
        self.assertTrue(self.tick_until(lambda: len(self.sent) >= 1))
        return top

    def claim(self, top, text, mid):
        did = next(i for i in top if self.phone(i) in {m["phone"] for m in self.sent})
        self.reply(did, text, mid)

    def test_windows_switch_at_exact_pakistan_time_boundaries(self):
        for hours, now, opens in (
            ("team", at(11, 59), at(12)),
            ("team", at(12), None),
            ("team", at(15, 30), at(18)),
            ("team", at(18), None),
            ("team", at(22, 30), at(12, day=1)),
            ("day", at(8, 59), at(9)),
            ("day", at(16), None),
            ("any", at(2), None),
        ):
            with self.subTest(hours=hours, now=now()):
                self.assertEqual(case_run.sending_opens(hours, now()), opens() if opens else 0)

    def test_selected_dm_gap_and_saved_hours_reach_every_batch_engine(self):
        self.cr.clock = at(15, 30)
        for jobs in (self.h.jobs, self.h.volunteers.jobs, self.h.giki.jobs, self.h.giki2.jobs):
            with self.subTest(engine=jobs.KEY):
                self.assertEqual(jobs.sending_opens(), at(18)())
                self.assertEqual(jobs._gap({"gap_seconds": 60}), 60)
                self.assertEqual(jobs._gap({"gap_seconds": 300, "origin": "case_run"}), 300)
        with patch("donor_delivery.random.uniform", return_value=12) as vary:
            self.assertEqual(
                self.h.jobs._gap({"gap_seconds": 300, "jitter": {"min": -15, "max": 15}}), 312
            )
            vary.assert_called_once_with(-15, 15)

    def test_standalone_batch_waits_at_the_boundary_and_can_resume(self):
        top, _ = self.people(1, 0)
        self.cr.clock = at(15, 30)
        self.h.jobs.start("selected", ids=top, gap_seconds=60, poster=True)
        self.addCleanup(self.h.jobs.cancel)
        self.assertTrue(
            self.wait(lambda: self.h.jobs.status().get("current") == "Waiting for sending hours")
        )
        self.assertEqual(self.sent, [])
        self.assertEqual(self.h.jobs.status()["next_at"], at(18)())
        self.cr.clock = at(18)
        self.assertTrue(self.wait(lambda: len(self.sent) == 1, 2))
        self.assertEqual(self.sent[0]["phone"], self.phone(top[0]))

    def test_automatic_and_scheduled_groups_recheck_hours_before_sending(self):
        with patch.object(app, "sending_opens", return_value=at(18)()):
            for manual, scheduled in ((False, False), (True, True)):
                with self.subTest(scheduled=scheduled):
                    job_id = app.start_send_job(
                        ["main"],
                        app.get_message("group")["text"],
                        manual=manual,
                        scheduled=scheduled,
                    )
                    self.assertTrue(self.wait(lambda: app.get_job(job_id).get("done")))
                    self.assertEqual(app.get_job(job_id)["results"][0]["code"], "OUTSIDE_HOURS")
                    self.assertEqual(self.sent, [])

    def test_group_timer_never_fires_early_or_while_closed(self):
        app.set_auto(True)
        scheduler = app.timed_scheduler()
        scheduler.clock = at(13)
        scheduler.command("send to main in 2 minutes")
        task = scheduler.tasks[0]
        self.assertEqual(task["due"], at(13, 2)())
        scheduler.clock = at(13, 1)
        scheduler.tick()
        self.assertEqual(task["state"], "pending")
        self.assertEqual(self.sent, [])
        scheduler.clock = at(13, 2)
        with patch.object(app, "sending_opens", return_value=at(18)()):
            scheduler.tick()
        self.assertEqual(task["state"], "pending")
        self.assertEqual(self.sent, [])
        with patch.object(app, "sending_opens", return_value=0):
            scheduler.tick()
            self.assertTrue(self.wait(lambda: len(self.sent) == 1))
            scheduler.tick()
        self.assertTrue(self.wait(lambda: app.get_job(task["job_id"]).get("done")))
        scheduler.tick()
        self.assertEqual(task["state"], "completed")
        self.assertEqual(len(self.sent), 1)

    def test_outside_the_hours_every_row_waits_and_starts_again_by_itself(self):
        self.start_top(3)
        self.cr.clock = at(16)  # 4 PM: the afternoon break
        self.cr.tick()
        self.assertTrue(self.wait(lambda: not self.h.jobs.active))
        st = self.state()
        self.assertTrue(st["night"])
        self.assertEqual(
            (st["rows"]["group"]["state"], st["rows"]["top"]["state"]), ("night", "night")
        )
        self.assertFalse(app.auto_on())
        sent = len(self.sent)
        for _ in range(3):
            self.cr.tick()
        time.sleep(0.2)
        self.assertEqual(len(self.sent), sent)  # nothing leaves outside the hours
        v = self.cr.view()
        self.assertEqual((v["night"], v["opens_at"]), (True, "6:00 PM"))
        self.assertEqual({r["key"]: r["action"] for r in v["rows"]}["top"], "pause")
        self.fast.start()
        self.addCleanup(self.fast.stop)
        self.cr.clock = at(18, 5)
        self.assertTrue(self.tick_until(lambda: self.state()["rows"]["top"]["state"] == "done"))
        self.assertFalse(self.state()["night"])
        self.assertTrue(app.auto_on())  # group posts are back on by themselves
        phones = [m["phone"] for m in self.sent]
        self.assertEqual(len(phones), len(set(phones)), "a person was messaged twice")
        self.assertEqual(len(phones), 3)

    def test_pause_all_at_night_stays_paused_and_resume_waits_for_the_hours(self):
        self.start_top(2)
        self.cr.clock = at(2)
        self.cr.tick()
        self.cr.pause()
        st = self.state()
        self.assertEqual(
            (st["status"], st["night"], st["rows"]["top"]["state"]), ("paused", False, "paused")
        )
        self.assertTrue(self.wait(lambda: not self.h.jobs.active))
        self.cr.resume()
        st = self.state()
        self.assertEqual(
            (st["status"], st["night"], st["rows"]["top"]["state"]), ("running", True, "night")
        )

    def test_needs_you_reaches_the_owner_once_numbered_and_waits_for_the_morning(self):
        top = self.start_top(2)
        self.claim(top, "I have donated, sending the screenshot", "pay1")
        self.assertTrue(self.tick_until(lambda: self.alerts))
        first = self.alerts[0]
        self.assertTrue(first.startswith("GiveLife Case: 1 thing needs you\n1) Donor 0"), first)
        self.assertIn('says they donated "I have donated, sending the screenshot"', first)
        self.assertIn("(reply 1 2000 or 1 no)", first)
        self.assertIn("Or open the Case page.", first)
        self.tick_until(lambda: False, 5)
        self.assertEqual(len(self.alerts), 1)  # told once
        self.cr.clock = at(23, 30)
        self.claim(top, "I have donated again, screenshot coming", "pay2")
        self.tick_until(lambda: False, 10)
        self.assertEqual(len(self.alerts), 1)  # alerts sleep at night
        self.cr.clock = at(8, 0, day=1)
        self.assertTrue(self.tick_until(lambda: len(self.alerts) == 2))
        self.assertTrue(
            self.alerts[1].startswith("GiveLife Case: 2 things need you"), self.alerts[1]
        )

    def test_whatsapp_off_is_told_after_five_minutes(self):
        self.start_top(1)
        self.status_connected = False
        app._WA.update(t=0.0)
        self.cr.tick()
        self.assertEqual(self.alerts, [])  # the watchdog reconnects first
        later = self.cr.clock() + case_run.WA_GRACE + 1
        self.cr.clock = lambda: later
        self.cr.tick()
        self.assertEqual(len(self.alerts), 1)
        self.assertIn("1) WhatsApp is disconnected", self.alerts[0])

    def test_a_short_day_summary_goes_once_at_half_past_ten(self):
        self.start_top(2)
        self.cr.clock = at(22, 31)
        self.cr.tick()
        self.cr.tick()
        days = [a for a in self.alerts if a.startswith("GiveLife Case: today")]
        self.assertEqual(len(days), 1)
        self.assertIn("\nTop Donors: 1 sent, 1 left\n", days[0])
        self.assertIn("Rs. 0 confirmed today", days[0])
        self.assertTrue(days[0].endswith("Sending starts again at 12:00 PM."), days[0])

    def test_starting_outside_the_hours_says_when_it_starts(self):
        self.people(1, 0)
        self.cr.clock = at(2)
        self.assertIn(
            "Outside sending hours now: it starts by itself at 12:00 PM.",
            self.cr.summary()["warnings"],
        )

    def test_settings_are_checked_and_alerts_can_be_switched_off(self):
        for bad in ({"hours": "night"}, {"alerts": "yes"}, {"nope": 1}, {}, None):
            with self.assertRaises(ValueError):
                self.cr.set_settings(bad)
        v = self.cr.set_settings({"hours": "day", "alerts": False})
        self.assertEqual(
            v["settings"], {"hours": "day", "alerts": False, "hours_text": "9 AM–10:30 PM"}
        )
        top = self.start_top(2)
        self.claim(top, "I have donated, sending the screenshot", "pay1")
        self.assertTrue(
            self.tick_until(lambda: [i for i in self.cr.view()["needs"] if i["type"] == "payment"])
        )
        self.cr.tick()
        self.assertEqual(self.alerts, [])


class Settles(Base):
    """Things that used to wait for a tap now settle by themselves."""

    def setUp(self):
        super().setUp()
        self.alerts = []
        told = patch.object(
            app, "owner_alert", lambda text, team=True: self.alerts.append(text) or True
        )
        told.start()
        self.addCleanup(told.stop)
        self.addCleanup(setattr, self.cr, "clock", time.time)

    def run_case(self):
        self.people(2, 0)
        self.approve()
        self.addCleanup(self.stop_everything)
        self.assertTrue(self.tick_until(lambda: len(self.sent) >= 1))

    def test_rs_0_stops_every_row_after_15_minutes_and_the_owner_gets_the_final_update(self):
        self.cr.set_settings({"alerts": True})
        self.run_case()
        self.cr.set_left(0)
        self.cr.tick()
        goal = next(i for i in self.cr.view()["needs"] if i["type"] == "goal")
        self.assertEqual(goal["actions"], ["finish", "keep_open"])
        self.assertIn("Every row stops at", goal["title"])
        self.assertEqual(self.state()["status"], "running")  # not yet: the owner has 15 minutes
        later = time.time() + case_run.GOAL_HOLD + 1
        self.cr.clock = lambda: later
        self.cr.tick()
        self.assertEqual(self.state()["status"], "finished")
        self.assertFalse(app.auto_on())
        self.assertTrue(self.wait(lambda: not self.h.jobs.active))
        self.assertTrue(
            self.alerts[-1].startswith("GiveLife Case: the amount is complete."), self.alerts
        )

    def test_keep_open_and_a_new_amount_stop_the_automatic_finish(self):
        self.run_case()
        self.cr.set_left(0)
        self.cr.tick()
        self.cr.need_act("goal", "keep_open")
        goal = next(i for i in self.cr.view()["needs"] if i["type"] == "goal")
        self.assertEqual(
            (goal["actions"], goal["title"]),
            (["finish"], "The amount is complete. The case stays open."),
        )
        later = time.time() + case_run.GOAL_HOLD + 1
        self.cr.clock = lambda: later
        self.cr.tick()
        self.assertEqual(self.state()["status"], "running")
        self.cr.set_left(5000)  # a new amount: the next Rs 0 counts again
        self.cr.tick()
        self.assertIsNone(self.state()["goal"])

    def test_a_finished_row_no_longer_waits_for_a_tap(self):
        self.fast.start()
        self.addCleanup(self.fast.stop)
        self.run_case()
        self.assertTrue(self.tick_until(lambda: self.state()["rows"]["top"]["state"] == "done"))
        self.assertEqual([i for i in self.cr.view()["needs"] if i["id"].startswith("done:")], [])

    def test_an_unsure_dm_found_in_the_chat_is_marked_sent_and_one_not_there_waits(self):
        top, _ = self.people(2, 0)
        sent_at = time.time()
        rows = {  # the first chat shows the poster; the second chat is empty
            self.phone(top[0]): [
                {"id": "o1", "is_from_me": True, "media_type": "image", "timestamp": stamp()}
            ],
            self.phone(top[1]): [],
        }
        with patch.object(
            app, "scan_messages", lambda jid, fresh=False: rows.get(jid.split("@")[0], [])
        ):
            job = {
                "poster": True,
                "receipts": [{"id": i, "state": "Uncertain", "time": sent_at} for i in top],
            }
            with patch.object(self.cr, "_job", return_value=job):
                self.cr._edit(
                    lambda s: s.update(
                        status="running", rows={"top": {"state": "done", "request_id": "r"}}
                    )
                )
                self.cr._check_unsure()
        st = self.state()
        self.assertIn("uncertain:" + top[0], st["resolved"])
        self.assertNotIn("uncertain:" + top[1], st["resolved"])
        self.assertEqual(sorted(st["chat_checked"]), sorted("uncertain:" + i for i in top))
        self.assertEqual(self.h.book.resolve(top[0])["delivery"], "Sent")


class Commands(Base):
    """Short commands from the owner's own WhatsApp. A fake chat: nothing is sent."""

    def setUp(self):
        super().setUp()
        self.alerts, self.n = [], 0
        told = patch.object(
            app, "owner_alert", lambda text, team=True: self.alerts.append((text, team)) or True
        )
        told.start()
        self.addCleanup(told.stop)
        app.STORE.put(case_run.SETTINGS, {"hours": "any", "alerts": True})
        self.owner = app.owner_jid().split("@")[0]
        # Alerts sleep from 11 PM to 8 AM (Pakistan) and the day summary goes at 10:30 PM: both are tested in Hours.
        # Here they are switched off, so these command tests give the same answer at any time of day.
        for name, value in (("ALERT_SLEEP", (24, 0)), ("DAY_SUMMARY", 24 * 60)):
            awake = patch.object(case_run, name, value)
            awake.start()
            self.addCleanup(awake.stop)

    def say(self, text, age=0, mine=False):
        """The owner writes `text` (age seconds ago); one tick reads it. Returns the newest reply (a reply goes to the
        owner only; an alert also goes to the team)."""
        self.n += 1
        when = datetime.datetime.fromtimestamp(
            self.cr.clock(), datetime.timezone.utc
        ) - datetime.timedelta(seconds=age)
        self.replies.setdefault(self.owner, []).append(
            {
                "id": "own%d" % self.n,
                "content": text,
                "is_from_me": mine,
                "timestamp": when.isoformat(),
                "media_type": "",
            }
        )
        self.cr.tick()
        return next((t for t, team in reversed(self.alerts) if not team), "")

    def run_case(self):
        top, _ = self.people(2, 0)
        self.approve()
        self.addCleanup(self.stop_everything)
        self.assertTrue(self.tick_until(lambda: len(self.sent) >= 1))
        return top

    def test_stop_start_status_and_the_amount_from_whatsapp(self):
        self.run_case()
        self.assertEqual(self.say("Stop"), "✓ Done: everything is paused. Send start to carry on.")
        self.assertEqual(self.state()["status"], "paused")
        self.assertTrue(self.wait(lambda: not self.h.jobs.active))
        self.assertEqual(self.say("start"), "✓ Done: sending again. Nobody gets a message twice.")
        self.assertEqual(self.state()["status"], "running")
        self.assertEqual(self.say("45k left"), "✓ Done: Rs. 45,000 left.")
        self.assertEqual(app.read_left(), 45000)
        status = self.say("status")
        self.assertTrue(status.startswith("GiveLife Case: sending\n"), status)
        self.assertIn("\nRs. 45,000 left", status)
        # replies go to the owner only, and a new amount is not a "wording changed" alert
        self.assertEqual({team for _, team in self.alerts}, {False})

    def test_an_answer_to_an_older_alert_never_reaches_a_different_donor(self):
        self.fast.start()
        self.addCleanup(self.fast.stop)
        gap = patch.object(case_run, "ALERT_GAP", 0)  # every new item is told at once
        gap.start()
        self.addCleanup(gap.stop)
        top = self.run_case()
        self.assertTrue(self.tick_until(lambda: len(self.sent) >= 2))
        self.reply(top[0], "I have donated", "payA")
        self.reply(top[1], "I have donated too", "payB")
        told = lambda: [t for t, team in self.alerts if team]  # noqa: E731
        self.assertTrue(self.tick_until(lambda: any("\n2) " in t for t in told())))
        one, two = self.state()["alerts"]["numbers"][:2]
        names = {i["id"]: i["name"] for i in self.cr.needs()}
        self.cr.need_act(one, "check_payment", amount=2000)  # item 1 handled on the Case page
        first = next(i for i in top if self.h.book.resolve(i)["name"] == names[one])
        self.reply(first, "I sent 500 more", "payA2")  # a new item while item 2 still waits
        self.assertTrue(self.tick_until(lambda: "\n3) " in told()[-1]))
        self.assertIn(f"\n2) {names[two]}", told()[-1])  # item 2 keeps its number
        # "2 1000" typed under the first alert: it reaches item 2's donor, never the new item
        self.assertTrue(self.say("2 1000").startswith(f"✓ Done: Rs. 1,000 from {names[two]}"))
        self.assertEqual(self.say("1 2000"), "Item 1 is already handled.")

    def test_commands_typed_the_way_a_phone_types_them(self):
        self.run_case()
        # a full stop or "!" from the keyboard never hides a command: "stop." must stop
        self.assertEqual(self.say("Stop."), "✓ Done: everything is paused. Send start to carry on.")
        self.assertEqual(self.state()["status"], "paused")
        self.assertEqual(self.say("Left: Rs 2 lakh"), "✓ Done: Rs. 200,000 left.")
        self.assertEqual(self.say("45k remaining."), "✓ Done: Rs. 45,000 left.")
        self.assertEqual(app.read_left(), 45000)

    def test_item_1_2000_confirms_the_money_and_the_thank_you_goes_by_itself(self):
        top = self.run_case()
        did = next(i for i in top if self.phone(i) in {m["phone"] for m in self.sent})
        self.reply(did, "I have donated, sending the screenshot", "pay1")
        self.assertTrue(self.tick_until(lambda: any("needs you" in t for t, _ in self.alerts)))
        left = app.read_left()
        reply = self.say("1 2,000")
        self.assertTrue(reply.startswith("✓ Done: Rs. 2,000 from Donor 0"), reply)
        self.assertEqual(app.read_left(), left - 2000)
        self.assertTrue(self.tick_until(lambda: any("JazakAllah" in m for _, m, _ in self.shared)))
        self.assertEqual(self.say("1 2000"), "Item 1 is already handled.")
        self.assertEqual(app.read_left(), left - 2000)  # counted once

    def test_old_own_repeated_and_chatty_messages_never_run(self):
        self.run_case()
        self.say("stop", age=case_run.COMMAND_AGE + 60)
        self.assertEqual(self.state()["status"], "running")  # too old: never carried out
        self.say("stop", mine=True)
        self.assertEqual(self.state()["status"], "running")  # GiveLife's own message
        before = len(self.alerts)
        self.say("thanks bhai, how is it going?")
        self.assertEqual(len(self.alerts), before)  # not a command: no reply
        self.say("stop")
        self.assertEqual(self.state()["status"], "paused")
        self.assertTrue(self.wait(lambda: not self.h.jobs.active))
        self.cr.resume()
        self.cr.tick()
        self.assertEqual(self.state()["status"], "running")  # the same "stop" never runs twice

    def test_wait_keeps_a_complete_case_open_and_mistakes_say_what_to_do(self):
        self.run_case()
        self.assertEqual(self.say("0 left"), "✓ Done: Rs. 0 left.")
        self.assertEqual(self.say("wait"), "✓ Done: the case stays open. Nothing stops by itself.")
        self.assertTrue(self.state()["goal"]["keep"])
        self.assertEqual(
            self.say("7 yes"), "Not done: there is no item 7. Send status for the list."
        )
        self.assertTrue(self.say("999999k left").startswith("Not done: "))
        self.assertEqual(self.say("help"), case_run.HELP)


class Gaps(Base):
    """Nothing is left without a clear next tap (page) or reply (WhatsApp)."""

    def setUp(self):
        super().setUp()
        self.alerts, self.n = [], 0
        told = patch.object(
            app, "owner_alert", lambda text, team=True: self.alerts.append((text, team)) or True
        )
        told.start()
        self.addCleanup(told.stop)
        self.addCleanup(setattr, self.cr, "clock", time.time)
        self.owner = app.owner_jid().split("@")[0]

    say = Commands.say

    def run_case(self, group=True):
        if not group:
            self.cr.set_plan({"group": {"enabled": False}})
        self.people(2, 0)
        self.approve()
        self.addCleanup(self.stop_everything)
        self.assertTrue(self.tick_until(lambda: len(self.sent) >= 1))

    def stop_top(self):
        self.cr._edit(lambda s: s["rows"]["top"].update(state="stopped", error="WhatsApp refused"))

    def test_everything_sent_is_told_once_and_ok_clears_it(self):
        self.fast.start()
        self.addCleanup(self.fast.stop)
        self.run_case(group=False)
        everything = lambda: [i for i in self.cr.view()["needs"] if i["type"] == "all_done"]
        self.assertTrue(self.tick_until(everything))
        self.assertEqual(everything()[0]["actions"], ["finish", "dismiss"])
        self.cr.need_act(everything()[0]["id"], "dismiss")
        self.assertEqual(everything(), [])

    def test_a_stopped_row_starts_again_from_its_item(self):
        self.run_case()
        self.stop_top()
        item = next(i for i in self.cr.view()["needs"] if i["type"] == "stopped")
        self.cr.need_act(item["id"], "restart")
        self.assertIn(self.state()["rows"]["top"]["state"], ("queued", "running"))
        self.assertEqual([i for i in self.cr.view()["needs"] if i["type"] == "stopped"], [])

    def test_whatsapp_yes_starts_a_stopped_row_and_finish_ends_the_case(self):
        self.run_case()
        self.stop_top()
        self.assertIn("(reply 1 yes to start it again)", self.say("status"))
        self.assertEqual(self.say("1 yes"), "✓ Done: item 1 started again.")
        self.assertIn(self.state()["rows"]["top"]["state"], ("queued", "running"))
        self.assertEqual(
            self.say("finish"), "✓ Done: the case is finished. Every row stopped. History is kept."
        )
        self.assertEqual(self.state()["status"], "finished")

    def test_with_no_case_running_a_command_gets_a_plain_answer(self):
        self.assertEqual(self.say("status"), case_run.IDLE)
        before = len(self.alerts)
        self.say("hello there")
        self.assertEqual(len(self.alerts), before)  # not a command: no reply
        self.assertEqual(self.say("30k left"), "✓ Done: Rs. 30,000 left.")  # the amount, any time

    def test_start_outside_the_hours_says_when_sending_starts(self):
        self.cr.set_settings({"alerts": True})
        self.run_case()
        self.say("stop")
        self.assertTrue(self.wait(lambda: not self.h.jobs.active))
        self.cr.set_settings({"hours": "team"})
        self.cr.clock = at(2)
        self.assertEqual(
            self.say("start"), "✓ Done: it starts by itself at 12:00 PM (sending hours)."
        )

    def test_turning_alerts_on_sends_a_first_message_with_the_commands(self):
        self.cr.set_settings({"alerts": False})
        self.cr.set_settings({"alerts": True})
        self.assertEqual(self.alerts, [(case_run.WELCOME + case_run.HELP, False)])
        self.cr.set_settings({"alerts": True})  # already on: nothing more
        self.assertEqual(len(self.alerts), 1)


class VerifyNeedsAMessage(Base):
    """Looks right means the owner read a message: an empty one can never be marked checked."""

    def blank(self, group="", dm=""):
        m = self.cr._messages()
        m["group"] = {"text": group, "digest": case_run._digest(group)}
        m["dm"] = {"text": dm, "digest": case_run._digest(dm)}
        return m

    def test_an_empty_message_cannot_be_marked_checked(self):
        with patch.object(self.cr, "_messages", return_value=self.blank("  ", "")):
            for name in ("group", "donor"):
                with self.assertRaises(ValueError):
                    self.cr.mark_checked(name)
            self.assertEqual(self.cr.checks()["group"], "check")
            self.assertEqual(self.cr.checks()["donor"], "check")

    def test_a_written_message_is_checked_then_changed_then_empty(self):
        with patch.object(self.cr, "_messages", return_value=self.blank("Help Sara", "Hi {name}")):
            self.cr.mark_checked("group")
            self.cr.mark_checked("donor")
            self.assertEqual((self.cr.checks()["group"], self.cr.checks()["donor"]), ("ok", "ok"))
        with patch.object(
            self.cr, "_messages", return_value=self.blank("Help Sara now", "Hi {name}")
        ):
            self.assertEqual(self.cr.checks()["group"], "again")  # changed since it was checked
            self.assertEqual(self.cr.checks()["donor"], "ok")
        with patch.object(self.cr, "_messages", return_value=self.blank("", "Hi {name}")):
            self.assertEqual(self.cr.checks()["group"], "check")  # emptied: nothing to be ok

    def test_problems_say_what_is_wrong_in_plain_words(self):
        with patch.object(self.cr, "_messages", return_value=self.blank("Help Sara", "Hello")):
            self.assertTrue(self.cr.problems("group"))  # not the shape of the PDF
            donor = self.cr.problems("donor")
            self.assertIn("The payment number is missing.", donor)
            self.assertIn("The line asking donors to reply Done is missing.", donor)
        good = "Brother, please help Sara.\n\n📲 *03097458815*\nEASYPAISA ONLY\n\nReply *Done* after donating."
        with patch.object(self.cr, "_messages", return_value=self.blank("", good)):
            self.assertEqual(self.cr.problems("donor"), [])
        with patch.object(self.cr, "_messages", return_value=self.blank("", "  ")):
            self.assertEqual(self.cr.problems("donor"), ["The message is empty."])
        with self.assertRaises(ValueError):
            self.cr.problems("volunteers")

    def test_the_problems_answer_comes_through_the_page_route(self):
        with patch.object(self.cr, "_messages", return_value=self.blank("Help Sara", "Hello")):
            out = self.cr.act({"action": "problems", "name": "donor"})
        self.assertEqual(set(out), {"problems"})
        self.assertTrue(out["problems"])


class Words(unittest.TestCase):
    def test_times_read_the_way_people_say_them(self):
        self.assertEqual(
            [case_run.clock_text(m) for m in (0, 9 * 60, 12 * 60 + 30, 22 * 60 + 30)],
            ["12:00 AM", "9:00 AM", "12:30 PM", "10:30 PM"],
        )

    def test_only_a_short_clear_yes_or_no_counts(self):
        for text in ("Yes", "yes sure", "ok", "Haan ji", "Jee zaroor"):
            self.assertEqual(case_run.agreement(text), "agree", text)
        for text in ("No", "nahi", "Not now"):
            self.assertEqual(case_run.agreement(text), "decline", text)
        for text in ("", "maybe", "Yes but not today", "who are you?", "ok " + "x" * 80):
            self.assertEqual(case_run.agreement(text), "unclear", text)


if __name__ == "__main__":
    unittest.main()
