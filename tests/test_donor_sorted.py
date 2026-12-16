import copy, tempfile, unittest
from donor_book import DonorBook


class Store:
    def __init__(self):
        self.data = {}

    def get(self, k, default=None):
        return copy.deepcopy(self.data.get(k, default))

    def put(self, k, v):
        self.data[k] = copy.deepcopy(v)


class NameAmountTests(unittest.TestCase):
    """The amount the owner writes in a contact's name ("Ali 10k")."""

    def amount(self, name):
        return DonorBook.name_amount({"name": name})

    def test_k_lakh_and_plain_numbers(self):
        for name, want in {
            "Ali 10k": 10000,
            "Zain 5k": 5000,
            "Aiman 1.5k": 1500,
            "Taimoor 6.5k Donor": 6500,
            "Ali 10K": 10000,
            "Ali (10k)": 10000,
            "Haris Giki 1500": 1500,
            "Ali Fast 3000": 3000,
            "Rs.5,000 Ali": 5000,
            "Ali 1,00,000": 100000,
            "Ali 2 lakh": 200000,
            "Ali 1.5 lac": 150000,
            "علی 2k": 2000,
        }.items():
            self.assertEqual(self.amount(name), want, name)

    def test_no_amount(self):
        for name in [
            "Ali",
            "Demo donor 19",  # a small plain number is not money
            "Ali 50",
            "Ali 10kg",
            "Ali 12:30",
            "Ali 03001234567",  # a phone number is never an amount
            "Ali +92 300 1234567",
            "",
        ]:
            self.assertIsNone(self.amount(name), name)

    def test_range_takes_the_bigger_and_k_beats_a_year(self):
        self.assertEqual(self.amount("Ali 1k-1.5k"), 1500)
        self.assertEqual(self.amount("Ali 1000-1500"), 1500)
        self.assertEqual(self.amount("Hamza 1k 2023"), 1000)

    def test_phone_inside_the_name_does_not_hide_the_amount(self):
        self.assertEqual(self.amount("Ali +92 300 1234567 5k"), 5000)


class SortedTabTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.book = DonorBook(self.tmp.name, Store())
        self.n = 0

    def tearDown(self):
        self.tmp.cleanup()

    def add(self, name):
        self.n += 1
        return self.book.add(name, "9230011122" + str(self.n).zfill(2))["donor"]["id"]

    def names(self, tab="sorted"):
        return [r["name"] for r in self.book.list(tab)["items"]]

    def test_owner_example_biggest_first_no_amount_last(self):
        for name in [
            "Ali 10k",
            "Zain 5k",
            "Aiman 1.5k",
            "Aiman 1.5k",
            "Hamza 10k",
            "Sara",
            "Bilal",
        ]:
            self.add(name)
        self.assertEqual(
            self.names(),
            ["Ali 10k", "Hamza 10k", "Zain 5k", "Aiman 1.5k", "Aiman 1.5k", "Bilal", "Sara"],
        )

    def test_a_new_donor_joins_in_the_right_place_and_a_rename_moves_it(self):
        for name in ["Ali 10k", "Zain 5k", "Sara"]:
            self.add(name)
        new = self.add("Omar 7.5k")
        self.assertEqual(self.names(), ["Ali 10k", "Omar 7.5k", "Zain 5k", "Sara"])
        self.book.update(new, name="Omar 20k")
        self.assertEqual(self.names()[0], "Omar 20k")
        self.assertEqual(len(self.names()), 4)

    def test_everyone_is_listed_and_counted(self):
        for name in ["Ali 10k", "Sara", "Demo donor 19"]:
            self.add(name)
        r = self.book.list("sorted")
        self.assertEqual(len(r["items"]), 3)
        self.assertEqual(r["counts"]["sorted"], 3)
        self.assertEqual(
            {i["name"]: i["name_amount"] for i in r["items"]},
            {"Ali 10k": 10000, "Sara": None, "Demo donor 19": None},
        )

    def test_same_amount_goes_by_saved_giving_then_name(self):
        a = self.add("Zed 5k")
        self.add("Abe 5k")
        self.book.update(a, donated=True, amount=2000)
        self.assertEqual(self.names(), ["Zed 5k", "Abe 5k"])

    def test_other_tabs_keep_their_own_order(self):
        for name in ["Ali 10k", "Zain 5k", "Sara"]:
            self.add(name)
        self.assertEqual(self.names("all"), ["Ali 10k", "Sara", "Zain 5k"])


if __name__ == "__main__":
    unittest.main()
