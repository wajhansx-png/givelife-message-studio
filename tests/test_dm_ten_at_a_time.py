"""Owner, 2026-12-02: donor versions are written 10 at a time; when every one has been sent once, the next 10 are
written by themselves (the earlier ones are kept)."""

import time
from unittest.mock import patch

import dm_templates
import test_dm_generation_progress as base


class TenAtATime(base.GenerationProgressTests):
    def runTest(self):
        pass

    def setUp(self):
        super().setUp()
        self.versions = [dm_templates.build(i, 25000) for i in range(1, 30)]

    def test_first_batch_is_ten_then_next_ten_after_all_are_used(self):
        asked = []

        def generate(source, count, **kwargs):
            asked.append(count)
            avoid = kwargs.get("avoid") or []
            return [v for v in self.versions if v not in avoid][:count]

        with patch("dm_variants.generate", side_effect=generate):
            self.bank.start_regeneration()
            data = self.wait("Ready")
            self.assertEqual(len(data["items"]), 10)  # Message 1 + 9 versions
            self.assertEqual(asked, [9])
            self.bank.reserve_round(9)  # not every version used yet: nothing new is written
            time.sleep(0.05)
            self.assertEqual(asked, [9])
            self.bank.reserve_one()  # the 10th: every version has now been sent once
            deadline = time.monotonic() + 3
            while time.monotonic() < deadline and len(self.bank.get()["items"]) < 20:
                time.sleep(0.01)
            data = self.wait("Ready")
        self.assertEqual(len(data["items"]), 20)  # the first 10 kept, the next 10 added
        self.assertEqual(asked, [9, 10])


def load_tests(loader, tests, pattern):
    return loader.loadTestsFromName(
        "test_first_batch_is_ten_then_next_ten_after_all_are_used", TenAtATime
    )
