import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts' / 'jlpt'))
from visual import underline_words


def underlined_line(edge_ink):
    # A 61 px line box: two glyph blocks, then a gap, then a rule whose top row is anti-aliased.
    gray = np.full((120, 400), 255, dtype=np.uint8)
    gray[20:48, 100:126] = 0
    gray[20:48, 132:158] = 0
    gray[55, 100:176][::3] = 0 if edge_ink else 255  # partial, like anti-aliasing
    gray[56:59, 100:176] = 0
    row = {'text': '私のめいは', 'cells': [{'text': '私のめいは', 'box': [10, 0, 390, 61]}]}
    return gray, row, [(100, 56, 176, 58)]


class UnderlineTests(unittest.TestCase):
    def test_antialiased_top_row_of_rule_is_not_mistaken_for_glyph_ink(self):
        gray, row, rules = underlined_line(edge_ink=True)
        self.assertEqual(underline_words(gray, row, rules, lambda crop, alternate=False: 'めい'), [(100, 176, 'めい')])

    def test_glyph_touching_the_rule_is_still_rejected(self):
        gray, row, rules = underlined_line(edge_ink=False)
        gray[20:56, 100:176] = 0  # a letter stroke, not an underline: ink reaches the rule
        self.assertEqual(underline_words(gray, row, rules, lambda crop, alternate=False: 'めい'), [])


if __name__ == '__main__':
    unittest.main()
