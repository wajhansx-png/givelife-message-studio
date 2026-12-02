"""DM versions stay on the owner's concept: a light rewording of his Aon message is accepted (owner, 2026-12-02)."""

import sys, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import dm_variants

AON = """I know you won't ignore a child about to lose his life. 🚨

*Aon has hydrocephalus (deadly fluid in his brain). Since June, the fluid spaces have doubled. The pressure is killing his brain tissue.💔*

He also has serious breathing problems and an infection.

_⚠️The hospital asked for lakhs of rupees for his treatment. Without it, his life is in serious danger._

🔴 *Rs. 77,500 REQUIRED*

* *Just 39 people giving Rs. 2,000 can save Aon* 🤲
* _OR 78 people giving Rs. 1,000_

Aon life is in your hands. Please do not wait for someone else.🤲

📲 03097458815
EASYPAISA / JAZZCASH – Wajdan Khan (GiveLife Foundation account)"""

CLOSE = AON.replace(
    "I know you won't ignore a child about to lose his life.",
    "I know you will not turn away from a child who may lose his life.",
).replace(
    "He also has serious breathing problems and an infection.",
    "He also has serious trouble breathing and an infection.",
)


class StaysOnConcept(unittest.TestCase):
    def test_a_light_rewording_of_the_owners_message_is_accepted(self):
        self.assertEqual(dm_variants.validate(AON, CLOSE), "")

    def test_the_source_itself_is_still_refused(self):
        self.assertNotEqual(dm_variants.validate(AON, AON), "")

    def test_the_prompt_keeps_the_opening_idea_and_strong_words(self):
        prompt = dm_variants._prompt(AON, 3, [])
        if prompt:
            self.assertIn("THE OPENING KEEPS ITS IDEA", prompt)
            self.assertNotIn("a new opening idea", prompt)


if __name__ == "__main__":
    unittest.main()


class EasyWords(unittest.TestCase):
    def test_a_version_with_hard_words_is_refused(self):
        hard = CLOSE.replace(
            "He also has serious trouble breathing", "He also has severe trouble breathing"
        )
        self.assertIn("severe", dm_variants.validate(AON, hard))
