"""LUMS tab (owner, 2026-12-21): "create lums tab where lums students go, already added ones as well".
A donor is in it when the whole word LUMS (or Lumsian / Lumsite, or the full name) is in the saved name: donors
saved long ago move in by themselves, nothing is copied. "Columns" is not LUMS."""

import copy, tempfile, unittest
from pathlib import Path
from donor_book import DonorBook


class Store:
    def __init__(self):
        self.data = {}

    def get(self, k, default=None):
        return copy.deepcopy(self.data.get(k, default))

    def put(self, k, v):
        self.data[k] = copy.deepcopy(v)


def make():
    return DonorBook(Path(tempfile.mkdtemp()), Store())


class LumsTabTests(unittest.TestCase):
    def test_school_word_matches_whole_words_only(self):
        school = DonorBook.school
        for name in (
            "Ali LUMS 5k",
            "umar lums",
            "Sara Lumsian",
            "Bilal Lumsites",
            "Hira Lahore University of Management Sciences",
            "Zain-LUMS",
        ):
            self.assertEqual(school({"name": name}), "lums", name)
        for name in ("Columns Shop", "Plums Ltd", "Lahore University Only", "Ahmad Plain", ""):
            self.assertEqual(school({"name": name}), "", name)
        self.assertEqual(
            school({"name": "Ahmad", "group": "LUMS batch"}), "lums"
        )  # the group name counts too

    def test_other_schools_keep_their_people(self):
        school = DonorBook.school
        self.assertEqual(school({"name": "Haris Giki"}), "giki")
        self.assertEqual(school({"name": "Sara Fast"}), "fast")
        self.assertEqual(school({"name": "Mona LSE"}), "lse")
        self.assertEqual(school({"name": "Giki Lums"}), "giki")  # the first school named wins

    def test_tab_lists_and_counts_donors_added_before(self):
        book = make()
        for n, name in enumerate(
            ["Ali LUMS", "Bina Plain", "Cara lums 2k", "Dan Giki", "Columns Co"], 1
        ):
            book.add(name, f"0300111222{n}")
        out = book.list("lums")
        self.assertEqual(sorted(r["name"] for r in out["items"]), ["Ali LUMS", "Cara lums 2k"])
        self.assertEqual(out["counts"]["lums"], 2)
        self.assertEqual(out["counts"]["giki"], 1)
        self.assertTrue(all(r["school"] == "lums" for r in out["items"]))
        # a rename moves the donor in (and out) by itself
        plain = next(r for r in book.list("all")["items"] if r["name"] == "Bina Plain")
        book.update(plain["id"], name="Bina LUMS")
        self.assertEqual(book.list("lums")["counts"]["lums"], 3)

    def test_drag_order_is_saved_for_lums(self):
        book = make()
        ids = {}
        for n, name in enumerate(["Ali LUMS", "Bina LUMS", "Cara LUMS"], 1):
            ids[name] = book.add(name, f"0300111222{n}")["donor"]["id"]
        book.set_list_order([ids["Cara LUMS"], ids["Ali LUMS"], ids["Bina LUMS"]], "lums")
        self.assertEqual(
            [r["name"] for r in book.list("lums")["items"]], ["Cara LUMS", "Ali LUMS", "Bina LUMS"]
        )
        with self.assertRaises(ValueError):
            book.set_list_order([], "nope")


if __name__ == "__main__":
    unittest.main()
