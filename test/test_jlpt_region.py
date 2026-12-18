import sys
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts' / 'jlpt'))
from scan import DocumentError, region_page


def page():
    pixels = np.zeros((1000, 800, 3), dtype=np.uint8)   # an all-ink page: every kept pixel stays black
    return {'number': 3, 'image': Image.fromarray(pixels), 'kind': 'questions', 'keyBlocks': [{'text': '1'}],
            'blocks': [{'text': 'inside', 'box': [110, 210, 190, 240]}, {'text': 'outside', 'box': [500, 700, 600, 720]}]}


class RegionPageTests(unittest.TestCase):
    def test_keeps_the_box_and_a_margin_at_full_size(self):
        cropped = region_page(page(), [100, 200, 300, 400])
        gray = np.asarray(cropped['image'].convert('L'))
        self.assertEqual(cropped['image'].size, (800, 1000))
        pad = 8   # max(8, round(1000 * .008))
        self.assertEqual(gray[200 - pad, 100 - pad], 0)      # the margin keeps furigana above and underlines below
        self.assertEqual(gray[400 + pad - 1, 300 + pad - 1], 0)
        self.assertEqual(gray[200 - pad - 1, 150], 255)       # everything beyond the margin is blank paper
        self.assertEqual(gray[600, 150], 255)
        self.assertEqual([block['text'] for block in cropped['blocks']], ['inside'])
        self.assertEqual(cropped['keyBlocks'], [])
        self.assertEqual(cropped['number'], 3)

    def test_margin_is_clamped_at_the_page_edge(self):
        gray = np.asarray(region_page(page(), [0, 0, 800, 1000])['image'].convert('L'))
        self.assertEqual(int(gray.max()), 0)

    def test_rejects_boxes_outside_the_page_or_too_small(self):
        for box in ([0, 0, 801, 100], [-1, 0, 100, 100], [100, 100, 100, 200], [100, 100, 110, 200], [1, 2, 3], 'x',
                    [0.5, 0, 100, 100]):
            with self.subTest(box=box), self.assertRaises(DocumentError):
                region_page(page(), box)


if __name__ == '__main__':
    unittest.main()
