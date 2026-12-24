from storage_crypto import ValueCipher
from pathlib import Path
import sqlite3
import json
import os, queue, sys, threading, time
from collections import OrderedDict
from contextlib import contextmanager, nullcontext

try:
    import psycopg
    from psycopg.types.json import Jsonb
except ImportError:  # local preview without the cloud database
    psycopg = Jsonb = None


def atomic_write(path, text):
    """Write a state file so a crash or restart mid-write can never leave a truncated file:
    the new content goes to a temporary file first, then replaces the old one in one step."""
    path = Path(path)
    tmp = path.with_name(f"{path.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    try:
        tmp.write_text(text, encoding="utf-8")
        os.replace(tmp, path)
    finally:
        try:
            tmp.unlink()
        except OSError:
            pass


# A connection that died silently (network drop to the far database) must fail within about a minute, never hang
# for ever: a hung call can hold the send lock (every send waits) and a pool slot (6 hung = "Database is busy").
# Client-side TCP settings only, so they work through any Supabase pooler.
KEEPALIVE = {
    "keepalives": 1,
    "keepalives_idle": 30,
    "keepalives_interval": 10,
    "keepalives_count": 3,
    "tcp_user_timeout": 60000,  # ms an unacknowledged write may wait
}


class Memory:
    """What the app server read or wrote stays here as text, so one tap does not ask a far database for the same row
    again and again (measured: 28 times for one changed message). Right because the app server is the only writer of
    its rows while it runs: the launcher imports before it starts, and a second copy waits for the lease. Every read
    hands out a fresh copy, and a row counts as known only after the database has taken it."""

    ONE, ALL = 4_000_000, 24_000_000  # bytes; a bigger row (a picture) is never kept

    def __init__(self):
        self.lock, self.rows, self.size = threading.Lock(), OrderedDict(), 0
        self.turns, self.marks = [threading.RLock() for _ in range(64)], [0] * 64

    def look(self, key):
        """(known, text). Known without a text = there is no such row."""
        with self.lock:
            if key not in self.rows:
                return False, None
            self.rows.move_to_end(key)
            return True, self.rows[key]

    def mark(self, key):
        with self.lock:
            return self.marks[hash(key) % 64]

    def keep(self, key, text, mark):
        """What a read brought. Thrown away when the row was written meanwhile: it may be the old one."""
        with self.lock:
            if mark == self.marks[hash(key) % 64]:
                self._set(key, text)

    @contextmanager
    def writing(self, key):
        """One write of a row at a time, so the last one here is the last one in the database. The writer says what the
        row is now; a write that failed, or did not say, makes the next read ask the database."""
        with self.turns[hash(key) % 64]:
            now = []
            try:
                yield now.append
            finally:
                with self.lock:
                    self.marks[hash(key) % 64] += 1
                    self._forget(key)
                    if now:
                        self._set(key, now[-1])

    def _set(self, key, text):
        self._forget(key)
        size = self._bytes(key, text)
        if size > self.ONE:
            return
        self.rows[key] = text
        self.size += size
        while self.size > self.ALL:
            self._forget(next(iter(self.rows)))  # the one not used for the longest time

    def _forget(self, key):
        if key in self.rows:
            self.size -= self._bytes(key, self.rows.pop(key))

    @staticmethod
    def _bytes(key, text):
        return sys.getsizeof(key) + sys.getsizeof(text) + 100


class Remembers:
    memory = None

    def remember(self):
        """Only for the app server, the one writer (see Memory). The launcher and the tools ask the database."""
        self.memory = Memory()
        return self

    def _writing(self, key):
        return self.memory.writing(key) if self.memory else nullcontext()

    def _same(self, key, text):
        """The database has exactly this already: nothing to send."""
        return self.memory.look(key) == (True, text)


def jsonb_text(value):
    """The text a JSONB column gives back for `value`: every key a string, the shortest key first."""

    def order(pairs):
        names = lambda pair: (len(pair[0].encode()), pair[0].encode())
        return dict(sorted(dict(pairs).items(), key=names))

    text = json.dumps(value)
    if isinstance(value, str) or len(text) > Memory.ONE:
        return text
    return json.dumps(json.loads(text, object_pairs_hook=order))


class CloudStore(Remembers):
    def __init__(self, uri):
        self.uri = uri
        self._pool = queue.LifoQueue(maxsize=6)
        self._slots = threading.BoundedSemaphore(6)
        self._pending, self._wlock, self._retrying = {}, threading.RLock(), False

    @contextmanager
    def connection(self):
        if not self._slots.acquire(timeout=10):
            raise RuntimeError("Database is busy. Try again shortly.")
        db = None
        try:
            try:
                db = self._pool.get_nowait()
            except queue.Empty:
                pass
            if db is None or db.closed:
                db = psycopg.connect(self.uri, connect_timeout=15, autocommit=True, **KEEPALIVE)
            try:
                yield db
            except Exception:
                db.close()
                db = None
                while True:
                    try:
                        self._pool.get_nowait().close()
                    except queue.Empty:
                        break
                raise
        finally:
            if db is not None and not db.closed:
                self._pool.put_nowait(db)
            self._slots.release()

    def initialize(self):
        with self.connection() as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS givelife_studio_state (key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())"
            )

    def get(self, key, default=None):
        memory = self.memory
        if memory:
            known, text = memory.look(key)
            if known:
                return default if text is None else json.loads(text)
            mark = memory.mark(key)
        for attempt in range(2):
            try:
                with self.connection() as db:
                    row = db.execute(
                        "SELECT value FROM givelife_studio_state WHERE key=%s", (key,)
                    ).fetchone()
                break
            except psycopg.OperationalError:
                if attempt:
                    raise
        if memory:
            memory.keep(key, json.dumps(row[0]) if row else None, mark)
        return row[0] if row else default

    def get_many(self, keys):
        memory, known, marks = self.memory, {}, {}
        if memory:
            for key in dict.fromkeys(keys):
                here, text = memory.look(key)
                if not here:
                    marks[key] = memory.mark(key)
                elif text is not None:
                    known[key] = json.loads(text)
            keys = marks
            if not keys:
                return known
        for attempt in range(2):
            try:
                with self.connection() as db:
                    rows = db.execute(
                        "SELECT key,value FROM givelife_studio_state WHERE key = ANY(%s)",
                        (list(keys),),
                    ).fetchall()
                break
            except psycopg.OperationalError:
                if attempt:
                    raise
        found = dict(rows)
        for key, mark in marks.items():
            memory.keep(key, json.dumps(found[key]) if key in found else None, mark)
        return {**known, **found}

    def put(self, key, value):
        with self._writing(key) as now:
            text = jsonb_text(value) if now else None
            if not now or not self._same(key, text):
                with self.connection() as db:
                    db.execute(
                        "INSERT INTO givelife_studio_state (key,value) VALUES (%s,%s) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value, updated_at=NOW()",
                        (key, Jsonb(value)),
                    )
            if now:
                now(text)

    def seed(self, key, value):
        with self._writing(key), self.connection() as db:
            db.execute(
                "INSERT INTO givelife_studio_state (key,value) VALUES (%s,%s) ON CONFLICT(key) DO NOTHING",
                (key, Jsonb(value)),
            )

    def claim(self, key, value):
        """Reserve one occurrence across overlapping deploy processes, without replacing its owner."""
        with self._writing(key), self.connection() as db:
            row = db.execute(
                "INSERT INTO givelife_studio_state (key,value) VALUES (%s,%s) ON CONFLICT(key) DO NOTHING RETURNING key",
                (key, Jsonb(value)),
            ).fetchone()
        return row is not None

    def lease_acquire(self, key, owner, ttl):
        """Take or refresh a single-owner lease. True if `owner` holds it now.
        Uses the database clock, so instances with different clocks agree."""
        with self._writing(key), self.connection() as db:
            row = db.execute(
                "INSERT INTO givelife_studio_state AS s (key,value) VALUES (%s,%s) "
                "ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value, updated_at=NOW() "
                "WHERE s.value->>'owner'=%s OR s.updated_at < NOW() - %s::float8 * INTERVAL '1 second' "
                "RETURNING key",
                (key, Jsonb({"owner": owner}), owner, float(ttl)),
            ).fetchone()
        return row is not None

    def lease_release(self, key, owner):
        with self._writing(key), self.connection() as db:
            db.execute(
                "UPDATE givelife_studio_state SET updated_at=to_timestamp(0) WHERE key=%s AND value->>'owner'=%s",
                (key, owner),
            )

    def put_retry(self, key, value, every=15):
        """put(), but a failed write is kept (latest value per key wins) and retried in
        the background until the database accepts it. Still raises so callers can report it."""
        with self._wlock:
            try:
                self.put(key, value)
            except Exception:
                self._pending[key] = value
                if not self._retrying:
                    self._retrying = True
                    threading.Thread(
                        target=self._retry_loop, args=(every,), daemon=True, name="db-retry"
                    ).start()
                raise
            self._pending.pop(key, None)  # a newer successful write supersedes older ones

    @property
    def pending_writes(self):
        return len(self._pending)

    def _retry_loop(self, every):
        try:
            while True:
                time.sleep(every)
                for key in list(self._pending):
                    with self._wlock:
                        if key not in self._pending:
                            continue
                        try:
                            self.put(key, self._pending[key])
                        except Exception:
                            break
                        self._pending.pop(key, None)
                with self._wlock:
                    if not self._pending:
                        self._retrying = False
                        return
        finally:
            self._retrying = (
                False  # if this thread ever dies, the next failed write starts a new one
            )

    def restore(self, data, root):
        self.initialize()
        for file, key in [
            ("drafts.json", "drafts"),
            ("state.md", "campaign"),
            ("variant-state.json", "variants"),
        ]:
            seed = (
                (root / file).read_text(encoding="utf-8")
                if (root / file).exists()
                else '{"index":0}'
            )
            self.seed(key, seed)
            (data / file).write_text(self.get(key), encoding="utf-8")


class SqliteStore(Remembers):
    """Zero-dependency, thread-safe, crash-resilient store when cloud Postgres/Neon is absent.
    Preserves all knowledge, drafts, notes, and leases across restarts."""

    def __init__(self, db_path):
        self.db_path = str(db_path)
        self.cipher = ValueCipher()
        self._lock = threading.RLock()
        self._pending = {}

    @contextmanager
    def _conn(self):
        conn = sqlite3.connect(self.db_path, timeout=30.0, check_same_thread=False)
        try:
            conn.execute("PRAGMA secure_delete=ON")
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA synchronous=NORMAL")
            with conn:
                yield conn
        finally:
            conn.close()

    def initialize(self):
        with self._lock, self._conn() as conn:
            conn.execute(
                "CREATE TABLE IF NOT EXISTS givelife_studio_state ("
                "key TEXT PRIMARY KEY, "
                "value TEXT NOT NULL, "
                "updated_at REAL NOT NULL)"
            )
            # Automatic recovery: restore existing assistant-knowledge, drafts, etc.
            self._recover_records(conn)
            migrated = False
            if self.cipher.key:
                for key, raw in conn.execute("SELECT key,value FROM givelife_studio_state"):
                    # Leases must stay readable by the atomic ownership predicates.
                    try:
                        lease = (
                            set(json.loads(raw)) == {"owner"}
                            if isinstance(json.loads(raw), dict)
                            else False
                        )
                    except (ValueError, TypeError):
                        lease = False
                    if self.cipher.encrypted(raw):
                        self.cipher.decode(raw, key)  # reject a wrong key before serving anything
                    elif not lease:
                        migrated = True
                        conn.execute(
                            "UPDATE givelife_studio_state SET value=? WHERE key=?",
                            (self.cipher.encode(raw, key), key),
                        )
        if self.cipher.key and migrated:
            # Remove old plaintext cells, freelist pages and WAL remnants after migration.
            with self._lock, sqlite3.connect(self.db_path) as conn:
                conn.execute("VACUUM")
                conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")

    def _recover_records(self, conn):
        try:
            parent = Path(self.db_path).parent
            # 1. Recover assistant-knowledge
            row = conn.execute(
                "SELECT 1 FROM givelife_studio_state WHERE key='assistant_knowledge'"
            ).fetchone()
            if not row:
                for cand in (
                    parent / "assistant-knowledge.json",
                    parent.parent / "assistant-knowledge.json",
                ):
                    if cand.exists():
                        raw = cand.read_text(encoding="utf-8").strip()
                        if raw:
                            conn.execute(
                                "INSERT INTO givelife_studio_state (key, value, updated_at) VALUES (?, ?, ?)",
                                ("assistant_knowledge", raw, time.time()),
                            )
                            break
        except Exception:
            pass

    @staticmethod
    def _value(text):
        try:
            return json.loads(text)
        except Exception:
            return text

    def get(self, key, default=None):
        memory = self.memory
        if memory:
            known, text = memory.look(key)
            if known:
                return default if text is None else self._value(text)
            mark = memory.mark(key)
        with self._lock, self._conn() as conn:
            row = conn.execute(
                "SELECT value FROM givelife_studio_state WHERE key=?", (key,)
            ).fetchone()
            text = self.cipher.decode(row[0], key) if row else None
        if memory:
            memory.keep(key, text, mark)
        return default if text is None else self._value(text)

    def get_many(self, keys):
        memory, texts, marks = self.memory, {}, {}
        if memory:
            for key in dict.fromkeys(keys):
                here, text = memory.look(key)
                if not here:
                    marks[key] = memory.mark(key)
                elif text is not None:
                    texts[key] = text
            keys = marks
        if keys:
            with self._lock, self._conn() as conn:
                q = ",".join("?" for _ in keys)
                rows = conn.execute(
                    f"SELECT key, value FROM givelife_studio_state WHERE key IN ({q})", list(keys)
                ).fetchall()
                found = {k: self.cipher.decode(v, k) for k, v in rows}
            for key, mark in marks.items():
                memory.keep(key, found.get(key), mark)
            texts.update(found)
        return {key: self._value(text) for key, text in texts.items()}

    def put(self, key, value):
        text = json.dumps(value, ensure_ascii=False) if not isinstance(value, str) else value
        with self._lock, self._writing(key) as now:
            if not now or not self._same(key, text):
                raw = self.cipher.encode(text, key)
                with self._conn() as conn:
                    conn.execute(
                        "INSERT INTO givelife_studio_state (key, value, updated_at) VALUES (?, ?, ?) "
                        "ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
                        (key, raw, time.time()),
                    )
            if now:
                now(text)

    def seed(self, key, value):
        raw = json.dumps(value, ensure_ascii=False) if not isinstance(value, str) else value
        raw = self.cipher.encode(raw, key)
        now = time.time()
        with self._lock, self._writing(key), self._conn() as conn:
            conn.execute(
                "INSERT INTO givelife_studio_state (key, value, updated_at) VALUES (?, ?, ?) "
                "ON CONFLICT(key) DO NOTHING",
                (key, raw, now),
            )

    def claim(self, key, value):
        raw = json.dumps(value, ensure_ascii=False) if not isinstance(value, str) else value
        raw = self.cipher.encode(raw, key)
        now = time.time()
        with self._lock, self._writing(key), self._conn() as conn:
            try:
                conn.execute(
                    "INSERT INTO givelife_studio_state (key, value, updated_at) VALUES (?, ?, ?)",
                    (key, raw, now),
                )
                return True
            except sqlite3.IntegrityError:
                return False

    def lease_acquire(self, key, owner, ttl=45):
        now = time.time()
        raw = json.dumps({"owner": owner})
        with self._lock, self._writing(key), self._conn() as conn:
            row = conn.execute(
                "SELECT value, updated_at FROM givelife_studio_state WHERE key=?", (key,)
            ).fetchone()
            if not row:
                conn.execute(
                    "INSERT INTO givelife_studio_state (key, value, updated_at) VALUES (?, ?, ?)",
                    (key, raw, now),
                )
                return True
            cur_val, updated_at = row
            try:
                cur_owner = json.loads(cur_val).get("owner")
            except Exception:
                cur_owner = None
            if cur_owner == owner or (now - updated_at) >= float(ttl):
                conn.execute(
                    "UPDATE givelife_studio_state SET value=?, updated_at=? WHERE key=?",
                    (raw, now, key),
                )
                return True
            return False

    def lease_release(self, key, owner):
        with self._lock, self._writing(key), self._conn() as conn:
            conn.execute(
                "UPDATE givelife_studio_state SET updated_at=0 WHERE key=? AND value LIKE ?",
                (key, f'%"owner": "{owner}"%'),
            )

    def put_retry(self, key, value, every=15):
        """put(), but a failed write (disk briefly full or locked) is kept and retried in the background."""
        with self._lock:
            try:
                self.put(key, value)
            except Exception:
                self._pending[key] = value
                if not getattr(self, "_retrying", False):
                    self._retrying = True
                    threading.Thread(
                        target=self._retry_loop, args=(every,), daemon=True, name="db-retry"
                    ).start()
                raise
            self._pending.pop(key, None)

    @property
    def pending_writes(self):
        return len(self._pending)

    def _retry_loop(self, every):
        try:
            while True:
                time.sleep(every)
                with self._lock:
                    for key in list(self._pending):
                        try:
                            self.put(key, self._pending[key])
                        except Exception:
                            break
                        self._pending.pop(key, None)
                    if not self._pending:
                        return
        finally:
            self._retrying = False

    def restore(self, data, root):
        self.initialize()
        for file, key in [
            ("drafts.json", "drafts"),
            ("state.md", "campaign"),
            ("variant-state.json", "variants"),
        ]:
            seed = (
                (root / file).read_text(encoding="utf-8")
                if (root / file).exists()
                else '{"index":0}'
            )
            self.seed(key, seed)
            (data / file).write_text(str(self.get(key) or seed), encoding="utf-8")


def configured_store():
    uri = os.environ.get("DB_URI")
    if uri:
        return CloudStore(uri)
    # Resilient local persistent SQLite store when Neon/cloud Postgres was removed
    data_dir = Path(os.environ.get("DATA_DIR", Path(__file__).resolve().parent / "data"))
    data_dir.mkdir(parents=True, exist_ok=True)
    db_file = data_dir / "studio_state.sqlite"
    store = SqliteStore(db_file)
    store.initialize()
    return store
