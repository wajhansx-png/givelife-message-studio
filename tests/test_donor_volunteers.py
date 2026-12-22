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


class VolunteerTabTests(unittest.TestCase):
    """The Volunteers tab is a simple list; a Uni name is the one extra option (owner, 2026-12-20)."""

    def setUp(self):
        self.book = make()
        self.ali = self.book.add("Ali", "03001230001")["donor"]
        self.sara = self.book.add("Sara", "03001230002")["donor"]

    def vols(self):
        return [r["name"] for r in self.book.list("volunteers")["items"]]

    def test_empty_until_someone_is_marked(self):
        self.assertEqual(self.vols(), [])
        self.assertEqual(self.book.list("volunteers")["counts"]["volunteers"], 0)

    def test_uni_name_puts_the_person_on_the_tab(self):
        r = self.book.update(self.ali["id"], uni="LUMS")
        self.assertEqual(r["donor"]["uni"], "LUMS")
        self.assertTrue(r["donor"]["volunteer"])
        self.assertEqual(self.vols(), ["Ali"])
        self.assertEqual(self.book.list("volunteers")["counts"]["volunteers"], 1)

    def test_blank_uni_takes_them_off(self):
        self.book.update(self.ali["id"], uni="LUMS")
        r = self.book.update(self.ali["id"], uni="")
        self.assertFalse(r["donor"]["volunteer"])
        self.assertEqual(self.vols(), [])

    def test_uni_is_tidied_and_limited(self):
        r = self.book.update(self.ali["id"], uni="  FAST    Lahore ")
        self.assertEqual(r["donor"]["uni"], "FAST Lahore")
        with self.assertRaises(ValueError):
            self.book.update(self.ali["id"], uni="x" * 41)
        with self.assertRaises(ValueError):
            self.book.update(self.ali["id"], uni=5)

    def test_volunteer_is_true_or_false(self):
        with self.assertRaises(ValueError):
            self.book.update(self.ali["id"], volunteer="yes")
        r = self.book.update(self.ali["id"], volunteer=True)
        self.assertEqual(r["donor"]["uni"], "")
        self.assertEqual(self.vols(), ["Ali"])  # a volunteer with no Uni name yet

    def test_a_volunteer_is_still_a_donor(self):
        self.book.update(self.ali["id"], uni="NUST")
        self.assertEqual(sorted(r["name"] for r in self.book.list("all")["items"]), ["Ali", "Sara"])
        self.assertEqual(self.book.list("all")["counts"]["all"], 2)

    def test_add_as_volunteer_and_existing_donor_joins(self):
        new = self.book.add("Omar", "03001230003", volunteer=True)["donor"]
        self.assertTrue(new["volunteer"])
        again = self.book.add("Sara", "03001230002", volunteer=True)
        self.assertTrue(again["duplicate"])
        self.assertEqual(sorted(self.vols()), ["Omar", "Sara"])
        plain = self.book.add("Zed", "03001230004")["donor"]
        self.assertFalse(plain["volunteer"])

    def test_search_finds_the_uni_name(self):
        self.book.update(self.ali["id"], uni="LUMS")
        self.assertEqual([r["name"] for r in self.book.list("all", "lums")["items"]], ["Ali"])
        self.assertEqual([r["name"] for r in self.book.list("volunteers", "lum")["items"]], ["Ali"])
        self.assertEqual(self.book.list("volunteers", "zzz")["items"], [])

    def test_move_to_volunteers_without_a_uni_name_and_back(self):
        r = self.book.update(self.sara["id"], volunteer=True)
        self.assertTrue(r["donor"]["volunteer"])
        self.assertEqual(self.vols(), ["Sara"])
        r = self.book.update(self.sara["id"], volunteer=False)
        self.assertFalse(r["donor"]["volunteer"])
        self.assertEqual(self.vols(), [])

    def test_remove_from_volunteers_keeps_the_uni_name(self):
        self.book.update(self.ali["id"], uni="LUMS")
        r = self.book.update(self.ali["id"], volunteer=False)
        self.assertEqual(r["donor"]["uni"], "LUMS")
        self.assertFalse(r["donor"]["volunteer"])
        self.assertEqual(self.vols(), [])
        r = self.book.update(self.ali["id"], volunteer=True)  # and back on again
        self.assertEqual(self.vols(), ["Ali"])


if __name__ == "__main__":
    unittest.main()
