"""A stop for anyone who guesses a key or a PIN: only so many different wrong ones per client, then a pause."""

import hashlib
import secrets
import threading
import time


class GuessLimit:
    """Kept in memory only, as salted fingerprints, for a limited number of clients. A value tried again and again
    (a phone with an old saved key) is one guess; with no value given, every try counts."""

    def __init__(self, tries, window=600, clients=2000):
        self.tries, self.window, self.clients = tries, window, clients
        self._salt = secrets.token_bytes(16)
        self._seen = {}  # client -> {fingerprint of the value: when it was tried}
        self._lock = threading.Lock()

    def _recent(self, client):
        edge = time.monotonic() - self.window
        return {mark: at for mark, at in self._seen.get(client, {}).items() if at > edge}

    def blocked(self, client):
        with self._lock:
            return len(self._recent(client)) >= self.tries

    def claim(self, client, value=None):
        """Count this try. False = too many already. Counted before the value is checked, so many tries sent at the
        same moment cannot slip through together."""
        value = secrets.token_bytes(16) if value is None else str(value).encode("utf-8", "replace")
        mark = hashlib.sha256(self._salt + value).digest()
        with self._lock:
            recent = self._recent(client)
            if len(recent) >= self.tries:
                return False
            recent[mark] = time.monotonic()
            self._seen.pop(
                client, None
            )  # the newest client goes to the end; the oldest leaves first
            self._seen[client] = recent
            while len(self._seen) > self.clients:
                del self._seen[next(iter(self._seen))]
            return True

    def forget(self, client):
        with self._lock:
            self._seen.pop(client, None)
