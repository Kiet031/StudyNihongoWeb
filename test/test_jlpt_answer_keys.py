import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts' / 'jlpt'))

from answer_keys import parse_key


def lines(*values):
    return [(value, [0, index * 20, 300, index * 20 + 12]) for index, value in enumerate(values)]


class AnswerKeyTests(unittest.TestCase):
    def test_embedded_answers_require_a_heading_and_keep_their_source_page(self):
        content = lines('Reading', 'Mondai 6', '36: 2')
        self.assertFalse(parse_key(content)['entries'])
        key = parse_key(lines('Answer Key', 'Reading', 'Mondai 6', '36: 2'), page=24)
        self.assertTrue(key['detected'])
        self.assertEqual([(entry['section'], entry['group'], entry['number'], entry['choice'], entry['page'])
                          for entry in key['entries']], [('reading', 6, 36, 2, 24)])

    def test_unfinished_table_cannot_link_across_sections(self):
        key = parse_key(lines('Từ vựng', 'Câu | 14 | 15', 'Ngữ pháp', 'Đáp án | 2 | 3'), standalone=True)
        self.assertFalse(key['entries'])

    def test_stacked_answer_sequence_joins_the_same_group_only(self):
        key = parse_key(lines('文法', '問題1 342412', '4122414', '岡漢', '問題1 3242'), standalone=True)
        self.assertEqual([(item['section'], item['choices']) for item in key['series']],
                         [('grammar', [3, 4, 2, 4, 1, 2, 4, 1, 2, 2, 4, 1, 4]),
                          ('reading', [3, 2, 4, 2])])


def drawn_key():
    import cv2
    import numpy as np
    # Row: 問題1 label, (1) (2) (3), 問題2 label, (4) (5); the border between (2) and (3) is missing.
    gray = np.full((1000, 1400), 255, np.uint8)
    left, unit, top, mid, low = 100, 120, 100, 170, 240
    xs = [left + unit*i for i in range(8)]
    for y in (top, mid, low):
        for a, b in zip(xs, xs[1:]):
            if y != mid or a not in (xs[0], xs[4]):  # label cells span both rows
                cv2.line(gray, (a, y), (b, y), 0, 2)
    for x in xs:
        if x != xs[3]:
            cv2.line(gray, (x, top), (x, low), 0, 2)
    labels = {1: (1, 3), 2: (2, 1), 3: (3, 4), 5: (4, 2), 6: (5, 3)}
    for column, (number, answer) in labels.items():
        x = xs[column]
        cv2.putText(gray, f'({number})', (x+22, mid-18), cv2.FONT_HERSHEY_SIMPLEX, 1.1, 0, 3)
        cv2.putText(gray, str(answer), (x+45, low-18), cv2.FONT_HERSHEY_SIMPLEX, 1.4, 0, 4)
    lines = [('文字・語彙', [500, 20, 700, 60]), ('問題1 問題2', [100, 150, 700, 190])]
    return gray, lines


class AnswerGridTests(unittest.TestCase):
    def test_two_groups_in_one_row_bracketed_labels_and_a_missing_border(self):
        from answer_keys import scan_grid
        gray, key = drawn_key()
        found = [(entry['group'], entry['number'], entry['choice']) for entry in scan_grid(gray, key, 1)]
        self.assertEqual(found, [(1, 1, 3), (1, 2, 1), (1, 3, 4), (2, 4, 2), (2, 5, 3)])
