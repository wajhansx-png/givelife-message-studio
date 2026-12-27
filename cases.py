"""Cases: each case (for example "Yousuf") keeps its own amount, captions, stars, donated marks, DM-sent marks and batch history.
Closing one saves it; a new case starts from zero; any saved case can be opened again. Donor and volunteer names and numbers are shared."""

from persist import atomic_write
import base64, json, re, threading, time, uuid


class Cases:
    KEY = "cases"
    DELETED = "cases_deleted"  # the backup list: a deleted case is kept whole and can be restored
    BACKUP = "case_backup:"  # one stored copy per deleted case (its snapshot can be large)
    # The marks a new case may carry over (who is Important, who is a Top donor, and their order).
    LIST_FIELDS = ("important", "important_order", "top_donor", "top_order")

    def __init__(self, app, hub):
        self.app = app
        self.hub = hub
        self.lock = threading.RLock()

    # --- registry
    def _load(self):
        raw = self.app.STORE.get(self.KEY) if self.app.STORE else None
        if raw is None and (self.app.DATA / "cases.json").exists():
            raw = json.loads((self.app.DATA / "cases.json").read_text(encoding="utf-8"))
        if not isinstance(raw, dict) or not raw.get("cases"):
            cid = uuid.uuid4().hex
            raw = {
                "current": cid,
                "cases": [
                    {"id": cid, "name": "Current case", "created_at": time.time(), "snapshot": None}
                ],
            }
            self._save(raw)
        return raw

    def _save(self, data):
        if self.app.STORE:
            self.app.STORE.put(self.KEY, data)
        atomic_write(self.app.DATA / "cases.json", json.dumps(data, ensure_ascii=False))

    # --- what a case holds
    def _capture(self):
        h = self.hub
        a = self.app
        return {
            "state": (a.DATA / "state.md").read_text(encoding="utf-8-sig"),
            "drafts": a.DRAFT.read_text(encoding="utf-8") if a.DRAFT.exists() else "",
            "donors": h.book.export_case_fields(),
            "volunteers": h.volunteers.book.export_case_fields(),
            "jobs": h.jobs.export_jobs(),
            "vjobs": h.volunteers.jobs.export_jobs(),
            **(
                {
                    "giki": h.giki.book.export_case_fields(),
                    "gjobs": h.giki.jobs.export_jobs(),
                    **(
                        {
                            "giki2": h.giki2.book.export_case_fields(),
                            "g2jobs": h.giki2.jobs.export_jobs(),
                        }
                        if getattr(h, "giki2", None)
                        else {}
                    ),
                }
                if getattr(h, "giki", None)
                else {}
            ),
            "bank": a.STORE.get("donor_messages") if a.STORE else None,
            "wording": a.STORE.get("focus_wording") if a.STORE else None,
            "poster_b64": (a.STORE.get("poster_b64") if a.STORE else None)
            or (
                base64.b64encode((a.DATA / "poster.jpg").read_bytes()).decode()
                if (a.DATA / "poster.jpg").exists()
                else ""
            ),
            "poster_video_b64": a.STORE.get("poster_video_b64") if a.STORE else "",
            "poster_kind": a.STORE.get("poster_kind") if a.STORE else "image",
            "group_extras": a.STORE.get("group_extras") if a.STORE else None,
            "papers_b64": (a.STORE.get("papers_b64", []) if a.STORE else None)
            or [
                base64.b64encode(p.read_bytes()).decode()
                for p in sorted((a.DATA / "papers").glob("*.jpg"))
            ],
            "saved_at": time.time(),
        }

    def _summary(self, snap):
        m = re.search(r"^LEFT:\s*(\d+)", snap.get("state", ""), re.M)
        donors = snap.get("donors", {})
        return {
            "left": int(m[1]) if m else None,
            "donors": len(donors),
            "donated": sum(1 for d in donors.values() if d.get("donated")),
            "donated_amount": sum(
                float(d.get("amount") or 0) for d in donors.values() if d.get("donated")
            ),
            "sent": sum(
                1 for d in donors.values() if d.get("dm_sent") or d.get("delivery") == "Sent"
            ),
            "important": sum(1 for d in donors.values() if d.get("important")),
        }

    def _apply(self, snap, left=None, case_name=None):
        h = self.hub
        a = self.app
        if snap:
            atomic_write((a.DATA / "state.md"), snap["state"])
            a.persist_file("campaign", a.DATA / "state.md")
            if snap.get("drafts"):
                atomic_write(a.DRAFT, snap["drafts"])
                a.persist_file("drafts", a.DRAFT)
            h.book.import_case_fields(snap.get("donors"))
            h.volunteers.book.import_case_fields(snap.get("volunteers"))
            h.jobs.import_jobs(snap.get("jobs"))
            h.volunteers.jobs.import_jobs(snap.get("vjobs"))
            if getattr(h, "giki", None):  # the Giki list has "messaged" marks for each case too
                h.giki.book.import_case_fields(snap.get("giki"))
                h.giki.jobs.import_jobs(snap.get("gjobs"))
            if getattr(h, "giki2", None):
                h.giki2.book.import_case_fields(snap.get("giki2"))
                h.giki2.jobs.import_jobs(snap.get("g2jobs"))
            bank = snap.get("bank")
            media = snap
        else:
            state = (a.DATA / "state.md").read_text(encoding="utf-8-sig")
            for key in ("LEFT", "POSTER_LEFT"):
                state = (
                    re.sub(r"^" + key + r":.*$", key + ": " + str(left), state, flags=re.M)
                    if re.search(r"^" + key + ":", state, re.M)
                    else key + ": " + str(left) + "\n" + state
                )
            atomic_write((a.DATA / "state.md"), state)
            a.persist_file("campaign", a.DATA / "state.md")
            h.book.import_case_fields(None)
            h.volunteers.book.import_case_fields(None)
            h.jobs.import_jobs(None)
            h.volunteers.jobs.import_jobs(None)
            if getattr(h, "giki", None):
                h.giki.book.import_case_fields(None)
                h.giki.jobs.import_jobs(None)
            if getattr(h, "giki2", None):
                h.giki2.book.import_case_fields(None)
                h.giki2.jobs.import_jobs(None)
            bank = None
            media = {}
            a.regenerate_drafts(left, case_name)
        # Every case owns its poster and medical papers. Never show or send an
        # old child's images or reports when opening a different case.
        picture = media.get("poster_b64") if isinstance(media, dict) else None
        video = media.get("poster_video_b64") if isinstance(media, dict) else None
        papers = media.get("papers_b64", []) if isinstance(media, dict) else []
        kind = media.get("poster_kind", "image") if isinstance(media, dict) else "image"
        if not isinstance(papers, list):
            papers = []
        with a.POSTER_LOCK:  # the files and their copy in the database change together
            for old in (a.DATA / "poster.jpg", a.DATA / "poster.mp4", a.DATA / "poster-kind.txt"):
                old.unlink(missing_ok=True)
            paper_dir = a.DATA / "papers"
            paper_dir.mkdir(exist_ok=True)
            for old in paper_dir.glob("*.jpg"):
                old.unlink(missing_ok=True)
            if picture:
                (a.DATA / "poster.jpg").write_bytes(base64.b64decode(picture))
            if video:
                (a.DATA / "poster.mp4").write_bytes(base64.b64decode(video))
            atomic_write(
                a.DATA / "poster-kind.txt", "video" if kind == "video" and video else "image"
            )
            for i, encoded in enumerate(papers[:6]):
                if isinstance(encoded, str):
                    (paper_dir / f"paper-{i}.jpg").write_bytes(base64.b64decode(encoded))
            if a.STORE:
                for key, value in (
                    ("poster_b64", picture or ""),
                    ("poster_video_b64", video or ""),
                    ("poster_kind", kind if video or picture else "image"),
                    ("papers_b64", papers[:6]),
                ):
                    a.STORE.put(key, value)
        wording = snap.get("wording") if snap else None
        if a.STORE and isinstance(wording, dict) and wording:
            # its group message comes back with the versions that were saved for it
            with a.LOCK, a.focus_bank().lock:
                a.STORE.put("focus_wording", wording)
        if a.STORE:
            # Every case owns its PDF and video too; a new case starts with none.
            extras = media.get("group_extras") if isinstance(media, dict) else None
            a.STORE.put("group_extras", extras if isinstance(extras, dict) else {})
            # Under the bank's own lock: a regeneration that is saving right now must finish first, and a late one can
            # no longer match this bank (new id), so it can never write the old case's versions into this case.
            with h.messages.lock:
                a.STORE.put("donor_messages", bank if isinstance(bank, dict) else {})
                h.messages.cache = None
                try:
                    (a.DATA / "donor-messages.json").unlink()
                except OSError:
                    pass
        else:
            with h.messages.lock:
                h.messages.cache = None
                try:
                    (a.DATA / "donor-messages.json").unlink()
                except OSError:
                    pass

    def _busy(self):
        if (
            self.hub.jobs.active
            or self.hub.volunteers.jobs.active
            or (getattr(self.hub, "giki", None) and self.hub.giki.jobs.active)
            or (getattr(self.hub, "giki2", None) and self.hub.giki2.jobs.active)
            or (getattr(self.hub, "thanks", None) and self.hub.thanks.active)
        ):
            raise ValueError("A DM batch is still running. Pause it first, then change the case.")

    # --- public
    def view(self):
        with self.lock:
            d = self._load()
            cur = d["current"]
            out = []
            for c in d["cases"]:
                snap = self._capture() if c["id"] == cur else c.get("snapshot")
                s = self._summary(snap) if snap else {"left": None}
                out.append(
                    {
                        "id": c["id"],
                        "name": c["name"],
                        "current": c["id"] == cur,
                        "created_at": c["created_at"],
                        **s,
                    }
                )
            return {"current": cur, "cases": out, "deleted": self.deleted()}

    # --- delete with a backup: nothing is lost
    def _deleted_raw(self):
        raw = self.app.STORE.get(self.DELETED) if self.app.STORE else None
        return (
            [x for x in raw if isinstance(x, dict) and x.get("id")] if isinstance(raw, list) else []
        )

    def deleted(self):
        """The backup list, newest first: name, when it was made and when it was deleted."""
        keys = ("id", "name", "created_at", "deleted_at")
        return [{k: x.get(k) for k in keys} for x in reversed(self._deleted_raw())]

    def delete(self, cid):
        """A saved case leaves the list and is kept whole as a backup (in storage and as a file), so it can be
        restored. The open case cannot be deleted: open another case first."""
        with self.lock:
            store = self.app.STORE
            if not store:
                raise ValueError("Persistent storage is unavailable. Nothing was deleted.")
            d = self._load()
            if cid == d["current"]:
                raise ValueError(
                    "This case is open. Open another case first, then delete this one."
                )
            case = next((c for c in d["cases"] if c["id"] == cid), None)
            if not case:
                raise ValueError("That case was not found.")
            # the backup first: if anything below fails, the case is still whole somewhere
            store.put(self.BACKUP + cid, case)
            folder = self.app.DATA / "case-backups"
            folder.mkdir(exist_ok=True)
            atomic_write(folder / f"{cid}.json", json.dumps(case, ensure_ascii=False))
            index = [x for x in self._deleted_raw() if x["id"] != cid]
            index.append(
                {
                    "id": cid,
                    "name": case["name"],
                    "created_at": case.get("created_at"),
                    "deleted_at": time.time(),
                }
            )
            store.put(self.DELETED, index)
            d["cases"] = [c for c in d["cases"] if c["id"] != cid]
            self._save(d)
            return {**self.view(), "reply": f'Deleted "{case["name"]}". It is kept as a backup.'}

    def restore(self, cid):
        """A deleted case comes back to the list exactly as it was (it is not opened)."""
        with self.lock:
            store = self.app.STORE
            if not store or not any(x["id"] == cid for x in self._deleted_raw()):
                raise ValueError("That backup was not found.")
            case = store.get(self.BACKUP + cid)
            path = self.app.DATA / "case-backups" / f"{cid}.json"
            if not isinstance(case, dict) and path.exists():
                case = json.loads(path.read_text(encoding="utf-8"))
            if not isinstance(case, dict) or case.get("id") != cid:
                raise ValueError("That backup could not be read. Nothing was changed.")
            d = self._load()
            if not any(c["id"] == cid for c in d["cases"]):
                d["cases"].append(case)
                self._save(d)
            store.put(self.DELETED, [x for x in self._deleted_raw() if x["id"] != cid])
            store.put(self.BACKUP + cid, None)  # back in the list: the copy is no longer needed
            path.unlink(missing_ok=True)
            return {**self.view(), "reply": f'Restored "{case["name"]}". Open it from the list.'}

    def rename(self, cid, name):
        name = str(name or "").strip()
        if not 1 <= len(name) <= 60:
            raise ValueError("Name the case in 1 to 60 characters.")
        with self.lock:
            d = self._load()
            c = next((c for c in d["cases"] if c["id"] == cid), None)
            if not c:
                raise ValueError("That case was not found.")
            c["name"] = name
            self._save(d)
            return self.view()

    def new(self, name, left, keep_lists=False):
        """Start a case from zero. keep_lists=True keeps who is Important and who is a Top donor (with their order);
        donated and DM-sent marks always start fresh."""
        name = str(name or "").strip()
        if not 1 <= len(name) <= 60:
            raise ValueError("Name the new case, for example the child's name.")
        if type(left) is bool or not isinstance(left, (int, float)) or not 0 < left <= 100000000:
            raise ValueError("Enter the amount needed for the new case.")
        with self.lock:
            self._busy()
            d = self._load()
            cur = next(c for c in d["cases"] if c["id"] == d["current"])
            cur["snapshot"] = self._capture()
            keep = None
            if keep_lists:
                keep = {
                    ident: {k: v for k, v in fields.items() if k in self.LIST_FIELDS}
                    for ident, fields in cur["snapshot"]["donors"].items()
                }
            cid = uuid.uuid4().hex
            d["cases"].append(
                {"id": cid, "name": name, "created_at": time.time(), "snapshot": None}
            )
            d["current"] = cid
            self._apply(None, int(left), name)
            if keep:
                self.hub.book.import_case_fields(keep)
            self._save(d)
            kept = (
                "Names, numbers, Important and Top donors are kept; donated and DM-sent marks start fresh."
                if keep_lists
                else "Names and numbers are kept; stars, donated and DM-sent marks start fresh."
            )
            return {
                **self.view(),
                "reply": f'Saved "{cur["name"]}" and started "{name}" from zero. {kept}',
            }

    def switch(self, cid):
        with self.lock:
            self._busy()
            d = self._load()
            if cid == d["current"]:
                return self.view()
            target = next((c for c in d["cases"] if c["id"] == cid), None)
            if not target:
                raise ValueError("That case was not found.")
            cur = next(c for c in d["cases"] if c["id"] == d["current"])
            cur["snapshot"] = self._capture()
            self._apply(target.get("snapshot"), None) if target.get("snapshot") else self._apply(
                None, self._summary(cur["snapshot"])["left"] or 0, target["name"]
            )
            d["current"] = cid
            self._save(d)
            return {**self.view(), "reply": f'Opened "{target["name"]}". "{cur["name"]}" is saved.'}
