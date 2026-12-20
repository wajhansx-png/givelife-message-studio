import copy, tempfile, unittest
from pathlib import Path
from donor_book import DonorBook
from volunteers import VolunteerBook
from giki_line import GikiBook, TEST_PEOPLE


class Store:
    def __init__(self):
        self.data = {}

    def get(self, k, default=None):
        return copy.deepcopy(self.data.get(k, default))

    def put(self, k, v):
        self.data[k] = copy.deepcopy(v)


def make(cls=DonorBook):
    return cls(Path(tempfile.mkdtemp()), Store())


def names(book, tab="all"):
    return [r["name"] for r in book.list(tab)["items"]]


class SchoolOrderTests(unittest.TestCase):
    """Giki / Fast / LSE tabs: the owner's dragged order is saved (1..N), the usual order is the start."""

    def setUp(self):
        self.book = make()
        self.ids = {}
        for n, name in enumerate(
            ["Ali Giki", "Bilal Giki", "Cara Giki", "Dan Fast", "Eve Fast", "Fay LSE"], 1
        ):
            self.ids[name] = self.book.add(name, f"0300111222{n}")["donor"]["id"]

    def order(self, *picked):
        return [self.ids[n] for n in picked]

    def test_move_last_to_first_is_saved_and_listed(self):
        self.assertEqual(names(self.book, "giki"), ["Ali Giki", "Bilal Giki", "Cara Giki"])
        self.book.set_list_order(self.order("Cara Giki", "Ali Giki", "Bilal Giki"), "giki")
        self.assertEqual(names(self.book, "giki"), ["Cara Giki", "Ali Giki", "Bilal Giki"])

    def test_other_schools_and_tabs_are_not_touched(self):
        fast, everyone = names(self.book, "fast"), names(self.book, "all")
        self.book.set_list_order(self.order("Cara Giki", "Ali Giki", "Bilal Giki"), "giki")
        self.assertEqual(names(self.book, "fast"), fast)
        self.assertEqual(
            names(self.book, "all"), everyone
        )  # the All tab never follows a school order

    def test_a_person_added_later_joins_after_the_ordered_ones(self):
        self.book.set_list_order(self.order("Cara Giki", "Bilal Giki", "Ali Giki"), "giki")
        self.book.add("Aaron Giki", "03001119999")
        self.assertEqual(
            names(self.book, "giki"), ["Cara Giki", "Bilal Giki", "Ali Giki", "Aaron Giki"]
        )

    def test_ids_left_out_follow_in_the_usual_order_and_strangers_are_ignored(self):
        self.book.set_list_order(
            self.order("Cara Giki") + ["nobody", 7, self.ids["Dan Fast"]], "giki"
        )  # a Fast donor is not part of the Giki list
        self.assertEqual(names(self.book, "giki"), ["Cara Giki", "Ali Giki", "Bilal Giki"])
        self.assertIsNone(
            next(r for r in self.book.list("fast")["items"] if r["name"] == "Dan Fast")[
                "list_order"
            ]
        )

    def test_a_second_save_with_the_same_order_changes_nothing(self):
        order = self.order("Bilal Giki", "Cara Giki", "Ali Giki")
        self.assertEqual(self.book.set_list_order(order, "giki")["changed"], 3)
        self.assertEqual(self.book.set_list_order(order, "giki")["changed"], 0)

    def test_bad_input_is_refused(self):
        with self.assertRaises(ValueError):
            self.book.set_list_order("x", "giki")
        with self.assertRaises(ValueError):
            self.book.set_list_order([], "school")

    def test_the_order_is_in_the_public_row(self):
        self.book.set_list_order(self.order("Bilal Giki", "Ali Giki"), "giki")
        got = {r["name"]: r["list_order"] for r in self.book.list("giki")["items"]}
        self.assertEqual(got["Bilal Giki"], 1)
        self.assertEqual(got["Ali Giki"], 2)


class VolunteerOrderTests(unittest.TestCase):
    def test_volunteer_list_follows_the_dragged_order_and_dm_all_sends_in_it(self):
        book = make(VolunteerBook)
        ids = [book.add(n, f"0300333444{i}")["donor"]["id"] for i, n in enumerate("ABCD")]
        self.assertEqual(names(book), ["A", "B", "C", "D"])
        book.set_list_order([ids[3], ids[0], ids[1], ids[2]])
        self.assertEqual(names(book), ["D", "A", "B", "C"])
        self.assertEqual([r["name"] for r in book.recipients("all")], ["D", "A", "B", "C"])

    def test_giki_test_people_stay_first_and_have_no_handle(self):
        book = make(GikiBook)
        test_phone = TEST_PEOPLE[0][1]
        tid = book.add("Ahmad test", test_phone)["donor"]["id"]
        ids = [book.add(n, f"0300555666{i}")["donor"]["id"] for i, n in enumerate("ABC")]
        book.set_list_order([ids[2], ids[1], ids[0], tid])
        rows = book.list("all")["items"]
        self.assertEqual([r["name"] for r in rows], ["Ahmad test", "C", "B", "A"])
        self.assertTrue(rows[0].get("fixed"))
        self.assertFalse(any(r.get("fixed") for r in rows[1:]))


if __name__ == "__main__":
    unittest.main()
