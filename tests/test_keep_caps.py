import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from quality import keep_caps  # noqa: E402


class KeepCapsTests(unittest.TestCase):
    def test_word_in_capitals_stays(self):
        self.assertEqual(
            keep_caps("🔴 Rs. 69,000 STILL LEFT", "🔴 Rs. 69,000 is still left."),
            "🔴 Rs. 69,000 is STILL LEFT.",
        )

    def test_capital_inside_a_sentence_and_inside_a_word(self):
        self.assertEqual(
            keep_caps(
                "The Water cannot come out. Send by JazzCash.",
                "His head has water. Jazzcash works.",
            ),
            "His head has Water. JazzCash works.",
        )

    def test_capital_headline_does_not_capitalise_small_words_elsewhere(self):
        self.assertEqual(
            keep_caps(
                "DEADLY FLUID IN BRAIN\nhe lies in bed",
                "Deadly fluid in brain. He is in bed.",
            ),
            "DEADLY FLUID IN BRAIN. He is in bed.",
        )

    def test_possessive_name_and_other_word_capitals(self):
        self.assertEqual(
            keep_caps("please SAVE him", "Save Ali and save ALI's life"),
            "SAVE Ali and SAVE ALI's life",
        )

    def test_first_letter_of_a_sentence_is_not_forced_on_the_word(self):
        source = "Please help. Water is in his head."
        text = "we need water. please help."
        self.assertEqual(keep_caps(source, text), text)


if __name__ == "__main__":
    unittest.main()
