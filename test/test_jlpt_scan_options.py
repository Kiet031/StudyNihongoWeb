import sys
import unittest
from pathlib import Path
from unittest.mock import Mock

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts' / 'jlpt'))
from scan import attach_question_frames, verify_choice_crop
from visual import panel_rows


def choice_image(width):
    image = np.full((32, 96), 255, dtype=np.uint8)
    image[8:20, 4:4+width] = 0
    return image


class ChoiceCropTests(unittest.TestCase):
    def test_single_kana_with_one_glyph_of_ink_keeps_whole_line_result(self):
        self.assertEqual(verify_choice_crop(choice_image(33), 'へ', 'ヘヘ', 32), 'へ')
        self.assertEqual(verify_choice_crop(choice_image(33), 'へ', 'ヘ ヘ', 32), 'へ')

    def test_width_supports_real_repetition(self):
        verifier = Mock()
        verifier.read.return_value = 'へ'
        self.assertEqual(verify_choice_crop(choice_image(69), 'へ', 'へへ', 32, verifier), 'へへ')

    def test_disputed_short_choice_can_be_confirmed_with_line_height(self):
        verifier = Mock()
        verifier.read.return_value = '大人'
        self.assertEqual(verify_choice_crop(choice_image(75), '大人', '人大', 32, verifier), '大人')
        self.assertGreater(verifier.read.call_args.args[0].shape[0], 32)

    def test_independent_read_does_not_discard_an_unconfirmed_correction(self):
        verifier = Mock()
        verifier.read.return_value = '人'
        self.assertEqual(verify_choice_crop(choice_image(75), '広人', '大人', 32, verifier), '大人')


class QuestionFrameTests(unittest.TestCase):
    def test_numbered_frame_with_period_labels_its_row_and_drops_number_fragments(self):
        gray = np.full((2860, 2210), 255, dtype=np.uint8)
        gray[504:569, 261:315] = 0
        gray[508:565, 265:311] = 255
        gray[525:545, 280:295] = 0  # stand-in for the printed digits
        cell = {'text': 'Q旅行中に町を歩いていたら', 'box': [299, 516, 1588, 553]}
        question = {'text': cell['text'], 'box': list(cell['box']), 'cells': [cell], 'raw_cells': [cell]}
        fragment = {'text': '10.', 'box': [262, 538, 315, 569]}
        rows = [question, {**fragment, 'cells': [fragment], 'raw_cells': [fragment]}]
        short, long = Mock(), Mock()
        short.read.return_value = '15.'
        long.read.return_value = '旅行中に町を歩いていたら'
        attach_question_frames(gray, rows, short, long)
        self.assertEqual(rows, [question])
        self.assertEqual(question['frame']['label'], '15')

    def test_frame_alone_on_its_line_becomes_a_question_row(self):
        gray = np.full((2860, 2210), 255, dtype=np.uint8)
        gray[2076:2141, 261:315] = 0
        gray[2080:2137, 265:311] = 255
        gray[2095:2120, 280:295] = 0  # stand-in for the printed digits
        rows = []
        short = Mock()
        short.read.return_value = '21'
        attach_question_frames(gray, rows, short, Mock())
        self.assertEqual([row['frame']['label'] for row in rows], ['21'])
        self.assertEqual(rows[0]['frame']['prompt'], '')


    def test_frame_above_its_text_line_labels_the_text_not_its_own_number(self):
        # 2019 p.6 Q11: the frame sits ~25px above the text, so OCR gives "11" and the text as two rows.
        gray = np.full((3041, 2150), 255, dtype=np.uint8)
        gray[609:660, 264:316] = 0
        gray[613:656, 268:312] = 255
        gray[625:645, 280:295] = 0  # stand-in for the printed digits
        number = {'text': '11', 'box': [266, 609, 314, 660]}
        cell = {'text': 'うちの近くにある美容院は9時まで営業しているから、仕事が()行けて便利だ。', 'box': [352, 634, 1812, 678]}
        question = {'text': cell['text'], 'box': list(cell['box']), 'cells': [cell], 'raw_cells': [cell]}
        rows = [{**number, 'cells': [number], 'raw_cells': [number]}, question]
        short, long = Mock(), Mock()
        short.read.return_value = '11'
        long.read.return_value = 'ったの近くにある羊宍陀け0時まで学業しているから'
        attach_question_frames(gray, rows, short, long)
        self.assertEqual(rows, [question])
        self.assertEqual(question['frame']['label'], '11')
        self.assertIsNone(question['frame']['prompt'])


class PanelRowTests(unittest.TestCase):
    def test_framed_picture_panels_side_by_side_form_one_figure(self):
        gray = np.full((2860, 2210), 255, dtype=np.uint8)
        for left in (245, 687, 1129, 1569):
            gray[1741:2066, left:left+402] = 0
            gray[1745:2062, left+4:left+398] = 255
        self.assertEqual(panel_rows(gray), [[245, 1741, 1971, 2066]])

    def test_panels_open_at_the_bottom_still_form_one_figure(self):
        gray = np.full((2860, 2210), 255, dtype=np.uint8)
        for left in (271, 745, 1218, 1692):
            gray[1070:1490, left:left+460] = 0
            gray[1074:1490, left+4:left+456] = 255   # no bottom edge, as in the 2019 listening pictures
        self.assertEqual(panel_rows(gray), [[271, 1070, 2152, 1490]])
        # A lone two-sided shape is still not a panel.
        gray = np.full((2860, 2210), 255, dtype=np.uint8)
        gray[1070:1074, 271:731] = 0
        gray[1070:1490, 271:275] = 0
        self.assertEqual(panel_rows(gray), [])


class UnderlineReadTests(unittest.TestCase):
    def test_misread_underlined_word_is_confirmed_by_a_second_read(self):
        from visual import underline_words
        gray = np.full((200, 600), 255, dtype=np.uint8)
        gray[55:80, 210:280] = 0  # stand-in for the underlined glyphs
        gray[86:89, 200:290] = 0  # the printed underline
        cell = {'text': 'あしたの朝は気温がひくくなるそうです。', 'box': [100, 50, 400, 90]}
        def read(crop, alternate=False):
            return 'ひくく' if alternate else 'ひへく'
        words = underline_words(gray, {'cells': [cell]}, [(200, 86, 290, 88)], read)
        self.assertEqual(words, [(200, 290, 'ひくく')])

    def test_base_stroke_level_with_neighbouring_glyphs_is_not_an_underline(self):
        from visual import underline_words
        gray = np.full((200, 600), 255, dtype=np.uint8)
        gray[55:80, 210:280] = 0
        gray[60:86, 120:190] = 0  # a neighbouring glyph reaching the stroke's level
        gray[86:89, 200:290] = 0
        cell = {'text': 'あしたの朝は気温がひくくなるそうです。', 'box': [100, 50, 400, 90]}
        words = underline_words(gray, {'cells': [cell]}, [(200, 86, 290, 88)], lambda crop, alternate=False: 'ひくく')
        self.assertEqual(words, [])
