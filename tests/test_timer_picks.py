"""The Timer time the owner picks stays picked (database) until another time is picked or it is deselected."""

import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

import persist
import server


class TimerPicksTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        store = persist.SqliteStore(str(Path(self.tmp.name) / "t.db"))
        store.initialize()
        self.patch = mock.patch.object(server, "STORE", store)
        self.patch.start()

    def tearDown(self):
        self.patch.stop()
        self.tmp.cleanup()

    def test_pick_stays_until_changed_or_deselected(self):
        self.assertEqual(server.timer_picks(), {})
        server.set_timer_pick("main", 30)
        server.set_timer_pick("free", 15)
        self.assertEqual(server.timer_picks(), {"main": 30, "free": 15})
        server.set_timer_pick("main", 60)  # a new time replaces the old one
        self.assertEqual(server.timer_picks()["main"], 60)
        server.set_timer_pick("free")  # deselect
        self.assertEqual(server.timer_picks(), {"main": 60})

    def test_the_newest_time_counts_for_its_groups(self):
        server.set_timer_pick("all", 420)
        self.assertEqual({server.group_timer_gap(k) for k in server.GROUPS}, {420})
        server.set_timer_pick("main", 45)  # GiveLife its own time: the others keep theirs
        self.assertEqual(server.timer_picks(), {"free": 420, "main": 45})
        server.set_timer_pick("uet", 60)
        self.assertEqual(
            [server.group_timer_gap(k) for k in ("main", "uet", "fiverr")], [45, 60, 420]
        )
        server.set_timer_pick("all", 120)  # one time for all again
        self.assertEqual(server.timer_picks(), {"all": 120})


class OneTimerPerGroupTests(unittest.TestCase):
    """Two timers never send the message to the same group."""

    class Sched:
        def __init__(self):
            self.lock, self.tasks = threading.RLock(), []

        def cancel_task(self, task):
            task["state"] = "cancelled"

        def add(self, scope, keys, due):
            server.free_from_timers(self, keys)
            task = {"id": scope, "scope": scope, "targets": list(keys), "due": due, "delay": 60}
            self.tasks.append({**task, "state": "pending", "action": "send"})

        def waits(self):
            return {k: t["targets"] for k, t in server.group_timers(self).items()}

    def test_a_new_timer_takes_its_groups_from_the_old_ones(self):
        s, free = self.Sched(), list(server.FREELANCE)
        s.tasks.append(
            {"id": "typed", "targets": ["main"], "due": 5, "state": "pending", "action": "send"}
        )  # written in Chat: not one of the Timer's
        s.add("all", list(server.GROUPS), 10)
        s.add("uet", ["uet"], 20)
        self.assertEqual(s.waits()["all"], [k for k in server.GROUPS if k != "uet"])
        s.add("main", ["main"], 30)
        self.assertEqual(
            s.waits(), {"free": [k for k in free if k != "uet"], "uet": ["uet"], "main": ["main"]}
        )
        self.assertEqual(server.group_timers(s)["free"]["due_at"], 10)  # the rest keeps its time
        s.add("free", free, 40)
        self.assertEqual(s.waits(), {"main": ["main"], "free": free})
        s.add("all", list(server.GROUPS), 50)
        self.assertEqual(s.waits(), {"all": list(server.GROUPS)})
        self.assertEqual(s.tasks[0]["state"], "pending")  # Chat's own schedule is left alone


if __name__ == "__main__":
    unittest.main()
