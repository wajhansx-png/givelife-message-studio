"""More posters for group posts: they take turns, so a group does not see the same picture every time.

Poster 1 is the picture the group post already sends (the Poster, or the extra photo when the video carries the text).
The owner adds more (2 to 10). Each group keeps its own turn, like a shuffle bag in your order: every poster once per
round, never the same one twice in a row. The turn moves on only after WhatsApp confirms the send (`sent`), so a failed
send tries the same poster next time. Sends are already one at a time (`serialized_send`), so a pick cannot be taken
twice. With no added posters nothing changes. The files are kept by batch_media (type and size checked).
"""

import re

import batch_media

KEY = "poster_set"
MAX = 9  # added posters; with poster 1 that makes 10
FIRST = "first"  # poster 1: the picture the group post already sends
_ID = re.compile("[a-f0-9]{32}")
IMAGES = ("image/jpeg", "image/png", "image/webp")


def _raw(store):
    raw = store.get(KEY) if store else None
    return raw if isinstance(raw, dict) else {}


def items(store):
    """[{id, name}] the added posters, in the owner's order."""
    out, seen = [], set()
    for row in _raw(store).get("items") or []:
        if (
            isinstance(row, dict)
            and _ID.fullmatch(str(row.get("id") or ""))
            and row["id"] not in seen
        ):
            seen.add(row["id"])
            out.append({"id": row["id"], "name": str(row.get("name") or "Poster")[:120]})
    return out[:MAX]


def _turns(raw):
    turns = raw.get("turns")
    return turns if isinstance(turns, dict) else {}


def pool(store):
    """Every poster in send order: poster 1 first, then the added ones."""
    return [FIRST] + [row["id"] for row in items(store)]


def _front(raw, ids):
    front = raw.get("front")
    if not isinstance(front, dict) or front.get("id") not in ids:
        return None, []
    done = front.get("done")
    return front["id"], [j for j in done if isinstance(j, str)] if isinstance(done, list) else []


def pick(store, jid):
    """The poster this group gets next: FIRST or an added poster's id. Nothing is saved here."""
    ids = pool(store)
    if len(ids) == 1:
        return FIRST
    raw = _raw(store)
    turn = _turns(raw).get(str(jid)) or {}
    last = turn.get("last") if turn.get("last") in ids else None
    front, done = _front(raw, ids)
    if front and str(jid) not in done and front != last:
        return front
    used = [i for i in turn.get("used") or [] if i in ids]
    left = [i for i in ids if i not in used and i != last]
    if not left:  # the round is over: a new one, never starting with the one just sent
        left = [i for i in ids if i != last]
    return left[0]


def sent(store, jid, ident):
    """WhatsApp confirmed this group got this poster: its turn moves on."""
    ids = pool(store)
    if not store or ident not in ids:
        return
    raw = _raw(store)
    turns = dict(_turns(raw))
    turn = turns.get(str(jid)) or {}
    used = [i for i in turn.get("used") or [] if i in ids]
    used = used + [ident] if ident not in used else [ident]
    if set(ids) <= set(used):
        used = []  # every poster went once: the next round starts
    turns[str(jid)] = {"used": used, "last": ident}
    front, done = _front(raw, ids)
    new = {**raw, "turns": turns}
    if front == ident and str(jid) not in done:
        new["front"] = {"id": front, "done": done + [str(jid)]}
    store.put(KEY, new)


def _save_items(store, rows):
    raw = _raw(store)
    store.put(KEY, {**raw, "items": rows[:MAX]})


def add(store, data_url, name=""):
    """Save one more poster (a picture). It goes last."""
    if len(items(store)) >= MAX:
        raise ValueError("You have 10 posters. Remove one to add another.")
    if not isinstance(data_url, str) or not any(
        data_url.startswith("data:" + m + ";base64,") for m in IMAGES
    ):
        raise ValueError("Choose a picture (JPEG, PNG or WebP).")
    ident = batch_media.save(store, data_url)  # checks the real file type and the 15 MB limit
    if MEDIA_FOLDER is not None:
        batch_media.shrink_later(
            store, ident, MEDIA_FOLDER
        )  # sent on many posts: make it smaller once
    clean = re.sub(r"[\r\n\t]+", " ", str(name or "Poster")).strip()[:120] or "Poster"
    _save_items(store, items(store) + [{"id": ident, "name": clean}])
    return ident


def replace(store, ident, data_url, name=""):
    """A new picture in this poster's place (same number in the order)."""
    rows = items(store)
    at = next((i for i, r in enumerate(rows) if r["id"] == ident), None)
    if at is None:
        raise ValueError("That poster is gone. Open the page again.")
    if not isinstance(data_url, str) or not any(
        data_url.startswith("data:" + m + ";base64,") for m in IMAGES
    ):
        raise ValueError("Choose a picture (JPEG, PNG or WebP).")
    new = batch_media.save(store, data_url)
    if MEDIA_FOLDER is not None:
        batch_media.shrink_later(store, new, MEDIA_FOLDER)
    rows[at] = {
        "id": new,
        "name": re.sub(r"[\r\n\t]+", " ", str(name or rows[at]["name"])).strip()[:120] or "Poster",
    }
    _save_items(store, rows)
    return new


def remove(store, ident):
    rows = items(store)
    if not any(r["id"] == ident for r in rows):
        raise ValueError("That poster is gone. Open the page again.")
    _save_items(store, [r for r in rows if r["id"] != ident])


def set_order(store, ids):
    """The added posters in a new order (drag to reorder). Poster 1 stays first."""
    rows = items(store)
    have = [r["id"] for r in rows]
    if not isinstance(ids, list) or sorted(map(str, ids)) != sorted(have):
        raise ValueError("Send every poster once.")
    by = {r["id"]: r for r in rows}
    _save_items(store, [by[i] for i in ids])


def make_next(store, ident):
    """This poster goes next in every group (once each), then the turns carry on."""
    if ident != FIRST and ident not in pool(store):
        raise ValueError("That poster is gone. Open the page again.")
    store.put(KEY, {**_raw(store), "front": {"id": ident, "done": []}})


def saved(store, ident):
    """The attachment id of an added poster, or None."""
    return ident if any(r["id"] == ident for r in items(store)) else None


def view(store, jid=None):
    """What the page shows: the added posters and which one goes next to `jid` (the main group)."""
    return {"items": items(store), "next": pick(store, jid) if jid else FIRST, "max": MAX + 1}


def act(store, body, jid=None):
    op = body.get("action")
    if op == "add":
        add(store, body.get("data"), body.get("name"))
    elif op == "replace":
        replace(store, body.get("id"), body.get("data"), body.get("name"))
    elif op == "remove":
        remove(store, body.get("id"))
    elif op == "order":
        set_order(store, body.get("order"))
    elif op == "next":
        make_next(store, body.get("id"))
    elif op == "clear":  # a new case: the old case's posters go, poster 1 stays
        store.put(KEY, {})
    else:
        raise ValueError("Unknown action.")
    return view(store, jid)


MEDIA_FOLDER = None  # set by the app (its attachments folder); tests leave it off
