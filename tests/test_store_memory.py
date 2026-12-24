"""The app server remembers the rows it read or wrote, so a tap does not ask a far database for the same row again and
again. These tests say when it may answer by itself and when it must ask."""

import json
import random
import tempfile
import threading
import time
import types
import unittest
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch

import persist


class Postgres:
    """The four statements of CloudStore on a dict of JSON texts. Every statement is one trip."""

    closed = False

    def __init__(self):
        self.rows, self.trips, self.lock = {}, [], threading.Lock()
        self.down = self.lost = False
        self.reading = self.written = lambda key: None

    def execute(self, sql, args=None):
        key = args[0]
        self.trips.append((sql.split()[0], key if isinstance(key, str) else tuple(key)))
        if self.down:
            raise OSError("database down")
        if sql.startswith("SELECT value"):
            found = [json.loads(self.rows[key])] if key in self.rows else None
            self.reading(key)  # the answer is on its way: whatever happens now came later
            return types.SimpleNamespace(fetchone=lambda: found)
        if sql.startswith("SELECT key"):
            found = [(k, json.loads(self.rows[k])) for k in key if k in self.rows]
            return types.SimpleNamespace(fetchall=lambda: found)
        time.sleep(random.random() / 2000)
        with self.lock:
            fresh = key not in self.rows
            if fresh or "DO UPDATE" in sql:
                self.rows[key] = persist.jsonb_text(args[1])
        self.written(key)  # it is in the database, the writer has not heard it yet
        if self.lost:
            raise OSError("written, but the answer never came")
        return types.SimpleNamespace(fetchone=lambda: (key,) if fresh else None)


class Cloud(persist.CloudStore):
    def __init__(self, db):
        super().__init__("postgres://unused")
        self.db = db

    @contextmanager
    def connection(self):
        yield self.db


class MemoryTests(unittest.TestCase):
    def setUp(self):
        fake = types.SimpleNamespace(OperationalError=ConnectionError)
        for name, value in (("psycopg", fake), ("Jsonb", lambda value: value)):
            p = patch.object(persist, name, value)
            p.start()
            self.addCleanup(p.stop)
        self.db = Postgres()
        self.store = Cloud(self.db).remember()

    def asked(self):
        out, self.db.trips = self.db.trips, []
        return out

    def test_a_row_is_read_once_and_every_reader_gets_a_copy_of_its_own(self):
        self.db.rows["cases"] = '{"list": [1]}'
        self.store.get("cases")["list"].append(2)  # a caller that changes what it got
        self.assertEqual(self.store.get("cases"), {"list": [1]})
        self.store.get("cases")["list"].append(3)
        self.assertEqual(self.store.get("cases"), {"list": [1]})
        self.assertEqual(self.asked(), [("SELECT", "cases")])

    def test_a_written_row_is_known_exactly_as_the_database_gives_it_back(self):
        value = {"longer": (1, 2.0), "b": {7: "seven", "äa": None}, "a": "اردو 💔", "c": True}
        self.store.put("row", value)
        value["b"]["later"] = 1  # changed after it was saved: not saved
        mine, theirs = self.store.get("row"), Cloud(self.db).get("row")
        self.assertEqual(json.dumps(mine), json.dumps(theirs))
        self.assertEqual(list(mine), ["a", "b", "c", "longer"])  # as JSONB keeps them
        self.assertEqual(mine["b"], {"7": "seven", "äa": None})
        self.assertEqual([t[0] for t in self.asked()], ["INSERT", "SELECT"])  # the other one asked

    def test_what_the_database_has_already_is_not_sent_again(self):
        for value in (
            {"a": 1, "b": [1]},
            {"b": [1], "a": 1},
            {"a": 1, "b": [2]},
            {"a": 1, "b": [1]},
        ):
            self.store.put("row", value)
        self.assertEqual(len(self.asked()), 3)
        self.assertEqual(json.loads(self.db.rows["row"]), {"a": 1, "b": [1]})

    def test_after_a_failed_write_the_database_is_asked(self):
        self.store.put("row", "old")
        self.db.down = True
        with self.assertRaises(OSError):
            self.store.put("row", "new")
        self.db.down = False
        self.assertEqual(self.store.get("row"), "old")
        self.db.lost = True  # it was written, only the answer was lost
        with self.assertRaises(OSError):
            self.store.put("row", "new")
        self.db.lost = False
        self.assertEqual(self.store.get("row"), "new")

    def test_a_missing_row_is_remembered_until_it_is_there(self):
        for _ in range(3):
            self.assertEqual(self.store.get("claim", "nobody"), "nobody")
        self.assertEqual(len(self.asked()), 1)
        self.assertTrue(self.store.claim("claim", {"by": "me"}))
        self.assertEqual(self.store.get("claim"), {"by": "me"})
        self.assertFalse(self.store.claim("claim", {"by": "you"}))
        self.assertEqual(self.store.get("claim"), {"by": "me"})
        self.assertIsNone(self.store.get("seed"))
        self.store.seed("seed", "first")
        self.store.seed("seed", "second")
        self.assertEqual(self.store.get("seed"), "first")
        self.store.put("nothing", None)  # a row that says null is there: not the default
        self.assertIsNone(self.store.get("nothing", "default"))

    def test_a_read_that_was_overtaken_by_a_write_is_not_kept(self):
        self.db.rows["row"] = '"old"'

        def written_meanwhile(key):
            self.db.reading = lambda key: None
            self.store.put("row", "new")

        self.db.reading = written_meanwhile
        self.assertEqual(self.store.get("row"), "old")  # what this reader was given
        self.assertEqual(self.store.get("row"), "new")
        self.assertEqual(self.store.get_many(["row"]), {"row": "new"})

    def test_two_writers_of_one_row_take_turns(self):
        first, answer = threading.Event(), threading.Event()

        def slow_answer(key):
            if not first.is_set():
                first.set()
                answer.wait(5)

        self.db.written = slow_answer
        writers = [threading.Thread(target=self.store.put, args=("row", t)) for t in ("one", "two")]
        writers[0].start()
        self.assertTrue(first.wait(5))
        writers[1].start()
        time.sleep(0.05)
        answer.set()
        [w.join(5) for w in writers]
        self.assertEqual(self.db.rows["row"], '"two"')
        self.assertEqual(self.store.get("row"), "two")

    def test_many_writers_and_readers_end_with_what_the_database_has(self):
        def work(n):
            r = random.Random(n)
            for i in range(120):
                key = f"row{r.randrange(3)}"
                r.choice(
                    [lambda: self.store.put(key, {"by": n, "i": i}), lambda: self.store.get(key)]
                )()

        threads = [threading.Thread(target=work, args=(n,)) for n in range(8)]
        [t.start() for t in threads]
        [t.join(30) for t in threads]
        self.assertFalse(any(t.is_alive() for t in threads))
        for key in ("row0", "row1", "row2"):
            self.assertEqual(self.store.get(key), json.loads(self.db.rows[key]))

    def test_get_many_asks_only_for_the_rows_it_does_not_know(self):
        self.db.rows.update(a="1", b="2", c="3")
        self.store.get("a")
        self.asked()
        for _ in range(2):
            self.assertEqual(self.store.get_many(["a", "b", "none"]), {"a": 1, "b": 2})
        self.assertIsNone(self.store.get("none"))
        self.assertEqual(self.store.get("b"), 2)
        self.assertEqual(self.asked(), [("SELECT", ("b", "none"))])

    def test_a_picture_is_not_kept_and_the_oldest_rows_make_room(self):
        with patch.object(persist.Memory, "ONE", 5000), patch.object(persist.Memory, "ALL", 9000):
            self.store.put("picture", "x" * 6000)
            self.assertEqual(len(self.store.get("picture")), 6000)
            self.assertEqual(len(self.store.get("picture")), 6000)
            self.assertEqual([t[0] for t in self.asked()], ["INSERT", "SELECT", "SELECT"])
            for i in range(5):
                self.store.put(f"row{i}", "y" * 2500)
                self.store.get("row0")  # in use: stays
            self.assertLessEqual(self.store.memory.size, 9000)
            self.asked()
            self.assertEqual(len(self.store.get("row0") + self.store.get("row4")), 5000)
            self.assertEqual(self.asked(), [])
            self.assertEqual(len(self.store.get("row1")), 2500)
            self.assertEqual(len(self.asked()), 1)

    def test_only_the_app_server_remembers(self):
        with tempfile.TemporaryDirectory() as folder:
            with patch.dict("os.environ", {"DATA_DIR": folder, "DB_URI": ""}):
                self.assertIsNone(persist.configured_store().memory)  # the launcher, the tools
        code = (Path(persist.__file__).parent / "server.py").read_text(encoding="utf-8")
        self.assertIn("\nSTORE = configured_store().remember()", code)


class LocalFileTests(unittest.TestCase):
    """The same memory on the local file (previews and tests run on it)."""

    def setUp(self):
        scope = tempfile.TemporaryDirectory()
        self.addCleanup(scope.cleanup)
        self.path = Path(scope.name) / "studio.sqlite"
        self.store = persist.SqliteStore(self.path).remember()
        self.store.initialize()

    def test_it_answers_exactly_like_the_file(self):
        values = {
            "dict": {"b": (1, 2), "a": {3: "💔"}},
            "text": "not json *at all*",
            "json text": '{"group": "words"}',
            "number text": "12",
            "none": None,
            "empty": "",
        }
        for key, value in values.items():
            self.store.put(key, value)
        file = persist.SqliteStore(self.path)
        for key in [*values, "missing"]:
            self.assertEqual(self.store.get(key, "?"), file.get(key, "?"), key)
        self.assertEqual(
            self.store.get_many([*values, "missing"]), file.get_many([*values, "missing"])
        )
        self.assertTrue(self.store.claim("missing", {"by": "me"}))
        self.assertEqual(self.store.get("missing"), {"by": "me"})

    def test_writers_of_both_kinds_never_wait_for_each_other_for_ever(self):
        def plain():
            [self.store.put(f"row{i % 5}", i) for i in range(150)]

        def retried():
            [self.store.put_retry(f"row{i % 5}", i) for i in range(150)]

        threads = [
            threading.Thread(target=f, daemon=True) for f in (plain, retried, plain, retried)
        ]
        [t.start() for t in threads]
        [t.join(30) for t in threads]
        self.assertFalse(any(t.is_alive() for t in threads), "the store hangs")
        file = persist.SqliteStore(self.path)
        for i in range(5):
            self.assertEqual(self.store.get(f"row{i}"), file.get(f"row{i}"))


if __name__ == "__main__":
    unittest.main()
