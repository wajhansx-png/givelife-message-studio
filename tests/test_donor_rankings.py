import copy, tempfile, unittest
from donor_book import DonorBook, send_request


class Store:
    def __init__(self):
        self.data = {}

    def get(self, k, default=None):
        return copy.deepcopy(self.data.get(k, default))

    def put(self, k, v):
        self.data[k] = copy.deepcopy(v)


class RankingTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.store = Store()
        self.book = DonorBook(self.tmp.name, self.store)
        self.ids = [
            self.book.add(n, "92300111222" + str(i))["donor"]["id"]
            for i, n in enumerate(["Zara", "Ahmed", "Ali"])
        ]

    def tearDown(self):
        self.tmp.cleanup()

    def ids_for(self, tab):
        return [r["id"] for r in self.book.list(tab)["items"]]

    def test_independent_append_order_and_durable_ranks(self):
        for i in self.ids:
            self.book.update(i, important=True)
        for i in reversed(self.ids):
            self.book.update(i, top_donor=True)
        self.assertEqual(self.ids_for("important"), self.ids)
        self.assertEqual(self.ids_for("top"), list(reversed(self.ids)))
        self.book.delivery(self.ids[0], "Sent")
        self.book.update(self.ids[0], name="AAA", donated=True, amount=500)
        self.book = DonorBook(self.tmp.name, self.store)
        self.assertEqual(self.ids_for("important"), self.ids[1:] + self.ids[:1])
        top = list(
            reversed(self.ids)
        )  # starred / added order: money does not move a donor the owner placed
        self.assertEqual(self.ids_for("top"), top)
        self.assertEqual(
            [r["id"] for r in self.book.recipients("important")], self.ids[1:] + self.ids[:1]
        )  # sent people sink to the end
        self.assertEqual([r["id"] for r in self.book.recipients("top")], top)
        self.assertEqual(self.book.list("important", query="Ali")["items"][0]["important_rank"], 3)

    def test_duplicate_mark_keeps_rank_and_readd_appends(self):
        for i in self.ids:
            self.book.update(i, important=True)
        self.book.update(self.ids[0], important=True)
        self.assertEqual(self.ids_for("important"), self.ids)
        self.book.update(self.ids[0], important=False)
        self.book.update(self.ids[0], important=True)
        self.assertEqual(self.ids_for("important"), self.ids[1:] + self.ids[:1])

    def test_top_requires_important_but_memberships_are_independent(self):
        with self.assertRaises(ValueError):
            self.book.update(self.ids[0], top_donor=True)
        self.book.update(self.ids[0], important=True)
        self.book.update(self.ids[0], top_donor=True)
        self.book.update(self.ids[0], important=False)
        self.assertEqual(self.ids_for("top"), self.ids[:1])
        self.book.update(self.ids[0], top_donor=False)
        self.assertEqual(self.ids_for("top"), [])

    def test_legacy_migration_keeps_members_and_saves_once(self):
        raw = self.store.get("donor_book")
        for r in raw["records"]:
            r["important"] = True
        self.store.put("donor_book", raw)
        self.book = DonorBook(self.tmp.name, self.store)
        order = self.ids_for("important")
        self.assertEqual(set(order), set(self.ids))
        self.assertTrue(
            all(r.get("important_order") for r in self.store.get("donor_book")["records"])
        )
        self.book = DonorBook(self.tmp.name, self.store)
        self.assertEqual(self.ids_for("important"), order)

    def test_top_batch_parser(self):
        self.assertEqual(send_request("send to top donors with 3 minute gap")["scope"], "top")

    def test_queued_batch_follows_top_rank_without_touching_delivery_safety(self):
        from donor_delivery import DonorDelivery

        for i in self.ids:
            self.book.update(i, important=True)
        for i in reversed(self.ids):
            self.book.update(i, top_donor=True)
        jobs = DonorDelivery(
            self.tmp.name,
            self.store,
            self.book,
            lambda body: (_ for _ in ()).throw(AssertionError("No real sends")),
            lambda: "Saved full message",
            lambda: True,
            lambda: False,
            lambda p: True,
            lambda name: (name, "Brother"),
            variants=lambda n: ["Version " + str(i) for i in range(n)],
        )
        jobs.start("top", 180, run=False, skip_contacted=False)
        self.assertEqual(jobs._load()["jobs"][-1]["ids"], list(reversed(self.ids)))
        self.assertEqual(jobs._load()["jobs"][-1]["gap_seconds"], 180)

    def test_case_restore_keeps_independent_ranks(self):
        for i in self.ids:
            self.book.update(i, important=True)
        for i in reversed(self.ids):
            self.book.update(i, top_donor=True)
        saved = self.book.export_case_fields()
        self.book.import_case_fields()
        self.assertEqual(self.ids_for("top"), [])
        self.book.import_case_fields(saved)
        self.assertEqual(self.ids_for("important"), self.ids)
        self.assertEqual(self.ids_for("top"), list(reversed(self.ids)))


class AutoRankTests(unittest.TestCase):
    setUp, tearDown, ids_for = RankingTests.setUp, RankingTests.tearDown, RankingTests.ids_for

    def test_top_sorted_by_known_total_unverified_last_and_no_zero(self):
        for i in self.ids:
            self.book.update(i, important=True)
            self.book.update(i, top_donor=True)
        with (
            self.book.lock
        ):  # donors nobody has placed yet (not pinned): the biggest known total first
            data = self.book._load()
            for r in data["records"]:
                r["top_pinned"] = False
            self.book._save(data)
        self.book.update(self.ids[1], normal_amount=5000)
        self.book.update(self.ids[2], donated=True, amount=2000)
        rows = self.book.list("top")["items"]
        self.assertEqual([r["id"] for r in rows], [self.ids[1], self.ids[2], self.ids[0]])
        self.assertEqual([r["top_rank"] for r in rows], [1, 2, 3])
        self.assertIsNone(rows[2]["known_total"])
        self.assertTrue(rows[2]["unverified"])
        self.assertEqual(rows[0]["historical_amount"], 5000)
        self.assertIsNone(rows[0]["current_amount"])
        self.assertEqual(self.book.list("top")["items"][0]["donor_rank"], 1)
        self.assertEqual([r["id"] for r in self.book.recipients("top")], [r["id"] for r in rows])
        self.book = DonorBook(self.tmp.name, self.store)
        self.assertEqual(self.ids_for("top"), [r["id"] for r in rows])


class TopDragTests(unittest.TestCase):
    """The owner drags a Top donor: it is inserted there and the ones between shift by one (never swapped)."""

    setUp, tearDown, ids_for = RankingTests.setUp, RankingTests.tearDown, RankingTests.ids_for

    def make_top(self, n=10):
        ids = [
            self.book.add("Donor %02d" % i, "923001112%02d" % i)["donor"]["id"] for i in range(n)
        ]
        for i in ids:
            self.book.update(i, important=True)
            self.book.update(i, top_donor=True)
        return ids

    def test_ten_to_five_shifts_the_others_down_by_one(self):
        self.make_top()
        start = self.ids_for("top")
        moved = start[9]
        new = start[:4] + [moved] + start[4:9]
        self.book.set_top_order(new)
        self.assertEqual(self.ids_for("top"), new)
        self.assertEqual(
            self.ids_for("top")[5], start[4]
        )  # the old 5th is now 6th, not swapped to 10th
        self.assertEqual(
            [r["top_rank"] for r in self.book.list("top")["items"]], list(range(1, 11))
        )
        self.assertEqual(
            [r["id"] for r in self.book.recipients("top")], new
        )  # DM Top sends in this order
        self.book = DonorBook(self.tmp.name, self.store)  # survives a restart
        self.assertEqual(self.ids_for("top"), new)

    def test_money_does_not_undo_the_drag_and_a_new_top_donor_joins_last(self):
        ids = self.make_top(4)
        order = [ids[0], ids[1], ids[2], ids[3]]
        self.book.set_top_order(order)
        self.book.update(ids[3], normal_amount=9000)  # the biggest, but placed last by the owner
        self.assertEqual(self.ids_for("top"), order)
        late = self.book.add("Late", "92300999888")["donor"]["id"]
        self.book.update(late, important=True)
        self.book.update(late, top_donor=True)
        self.book.update(late, normal_amount=50000)
        self.assertEqual(self.ids_for("top"), order + [late])

    def test_unknown_missing_and_repeated_ids_are_safe(self):
        self.make_top(3)
        before = self.ids_for("top")
        self.book.set_top_order([before[2], "nobody", before[2]])
        self.assertEqual(self.ids_for("top"), [before[2]] + before[:2])
        with self.assertRaises(ValueError):
            self.book.set_top_order("bad")

    def test_taken_off_top_and_back_on_is_not_pinned(self):
        self.make_top(3)
        self.book.set_top_order(list(reversed(self.ids_for("top"))))
        gone = self.ids_for("top")[0]
        self.book.update(gone, top_donor=False)
        self.book.update(gone, top_donor=True)
        self.assertEqual(self.ids_for("top")[-1], gone)

    def test_a_group_donor_is_dragged_like_any_other_and_stays_where_it_is_put(self):
        from private_top_names import merge_top_group

        self.make_top(3)
        merge_top_group(self.book, [("Giki One", "923002220001")])
        start = self.ids_for("top")
        giki = start[-1]  # a named group sits after the others until it is dragged
        self.assertEqual(self.book.list("top")["items"][-1].get("group"), "GIKI")
        new = [giki] + start[:-1]
        self.book.set_top_order(new)
        self.assertEqual(self.ids_for("top"), new)
        self.assertEqual(
            [r["id"] for r in self.book.recipients("top")][0], giki
        )  # DM Top follows the same order
        self.book = DonorBook(self.tmp.name, self.store)
        self.assertEqual(self.ids_for("top"), new)


class SortedDragTests(unittest.TestCase):
    """The Sorted tab: the amount in the name decides, until the owner drags (then the dragged order wins)."""

    setUp, tearDown, ids_for = RankingTests.setUp, RankingTests.tearDown, RankingTests.ids_for

    def make(self):
        names = ["Ali 10k", "Zain 5k", "Aiman 1.5k", "Nina"]
        return [self.book.add(n, "92300777%04d" % i)["donor"]["id"] for i, n in enumerate(names)]

    def sorted_ids(self):
        # the three setUp donors have no amount in the name: they go last, so look at ours only
        return [i for i in self.ids_for("sorted") if i in self.mine]

    def test_amount_order_then_the_drag_wins_and_a_new_donor_follows(self):
        self.mine = self.make()
        ali, zain, aiman, nina = self.mine
        self.assertEqual(self.sorted_ids()[:3], [ali, zain, aiman])
        everyone = self.ids_for("sorted")
        new = [zain] + [i for i in everyone if i != zain]  # Zain 5k dragged to the very top
        self.book.set_sorted_order(new)
        self.assertEqual(self.ids_for("sorted"), new)
        self.book = DonorBook(self.tmp.name, self.store)  # survives a restart
        self.assertEqual(self.ids_for("sorted"), new)
        big = self.book.add("Late 90k", "92300777999")["donor"]["id"]
        self.assertEqual(self.ids_for("sorted"), new + [big])  # joins after the owner's order
        with self.assertRaises(ValueError):
            self.book.set_sorted_order("bad")

    def test_reset_goes_back_to_the_amount_order(self):
        self.mine = self.make()
        everyone = self.ids_for("sorted")
        self.book.set_sorted_order(list(reversed(everyone)))
        self.assertNotEqual(self.ids_for("sorted"), everyone)
        self.assertEqual(self.book.clear_sorted_order()["changed"], len(everyone))
        self.assertEqual(self.ids_for("sorted"), everyone)

    def test_top_and_all_orders_are_not_touched_by_a_sorted_drag(self):
        self.mine = self.make()
        before_all = self.ids_for("all")
        self.book.set_sorted_order(list(reversed(self.ids_for("sorted"))))
        self.assertEqual(self.ids_for("all"), before_all)


class StarAddsToTopTests(unittest.TestCase):
    """The star (owner, 2026-12-17): starring a donor adds them to Top donors, last, in the order they were starred."""

    setUp, tearDown, ids_for = RankingTests.setUp, RankingTests.tearDown, RankingTests.ids_for

    def test_one_update_makes_important_and_top_and_they_come_in_star_order(self):
        first, second, third = self.ids[2], self.ids[0], self.ids[1]
        self.book.update(third, normal_amount=90000)  # the biggest, but starred last
        for i in (first, second, third):
            self.book.update(i, important=True, top_donor=True)
        self.assertEqual(self.ids_for("top"), [first, second, third])
        self.assertEqual([r["top_rank"] for r in self.book.list("top")["items"]], [1, 2, 3])
        self.assertEqual([r["id"] for r in self.book.recipients("top")], [first, second, third])

    def test_unstar_takes_them_off_both_and_a_new_star_goes_last(self):
        for i in self.ids:
            self.book.update(i, important=True, top_donor=True)
        gone = self.ids[0]
        self.book.update(gone, important=False, top_donor=False)
        self.assertNotIn(gone, self.ids_for("top"))
        self.assertNotIn(gone, self.ids_for("important"))
        self.book.update(gone, important=True, top_donor=True)
        self.assertEqual(self.ids_for("top")[-1], gone)

    def test_top_still_needs_important(self):
        with self.assertRaises(ValueError):
            self.book.update(self.ids[0], top_donor=True)
