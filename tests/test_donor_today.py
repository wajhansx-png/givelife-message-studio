import copy, tempfile, unittest
from donor_book import DonorBook


class Store:
    def __init__(self):
        self.data = {}

    def get(self, k, default=None):
        return copy.deepcopy(self.data.get(k, default))

    def put(self, k, v):
        self.data[k] = copy.deepcopy(v)


class ToDmTodayTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.book = DonorBook(self.tmp.name, Store())
        self.ids = [
            self.book.add(n, "92300111222" + str(i))["donor"]["id"]
            for i, n in enumerate(["Zara", "Ahmed", "Ali"])
        ]

    def tearDown(self):
        self.tmp.cleanup()

    def today(self):
        return [r["id"] for r in self.book.list("today")["items"]]

    def test_add_remove_and_count(self):
        r = self.book.set_today(self.ids[:2])
        self.assertEqual(r["changed"], 2)
        self.assertEqual(sorted(self.today()), sorted(self.ids[:2]))
        self.assertEqual(self.book.list("all")["counts"]["today"], 2)
        self.book.set_today([self.ids[0]], on=False)
        self.assertEqual(self.today(), [self.ids[1]])

    def test_sent_person_leaves_by_itself_and_is_not_added_again(self):
        self.book.set_today(self.ids)
        self.book.delivery(self.ids[0], "Sent")
        self.assertNotIn(self.ids[0], self.today())
        self.assertEqual(self.book.list("all")["counts"]["today"], 2)
        r = self.book.set_today([self.ids[0]])
        self.assertEqual(r["changed"], 0)
        self.assertEqual(r["skipped"], 1)

    def test_clear_and_empty_choice(self):
        self.book.set_today(self.ids)
        self.assertEqual(self.book.clear_today()["changed"], 3)
        self.assertEqual(self.today(), [])
        with self.assertRaises(ValueError):
            self.book.set_today([])

    def test_new_case_resets_the_list(self):
        self.book.set_today(self.ids)
        self.book.import_case_fields({})
        self.assertEqual(self.today(), [])


if __name__ == "__main__":
    unittest.main()
