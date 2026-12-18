import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts' / 'jlpt'))

from ensemble import choose, merge_runs, quality
from layout import ExamLayout, hinted_choices, page_rows, split_options


def read_grammar(lines):
    """One grammar question read like a scanned page: (y, left, right, text) blocks."""
    layout = ExamLayout()
    layout.section, layout.group = 'grammar', 1
    blocks = [{'text': text, 'box': [left, y, right, y + 15]} for y, left, right, text in lines]
    page = {'number': 1, 'image': SimpleNamespace(width=1000, height=1000), 'height': 1000, 'blocks': blocks}
    layout.read_page(page, None, list(page_rows(page)), lambda row, options, record: options)
    return layout.records


class ChoiceGridTests(unittest.TestCase):
    def test_a_column_major_grid_on_one_line_splits_at_the_skipped_number(self):
        self.assertEqual(split_options('1. 見つかってよかった 3. 見つかったようだ', 0, True),
                         [(1, '見つかってよかった'), (3, '見つかったようだ')])
        # Glued to the previous choice, as OCR often reads it.
        self.assertEqual(split_options('1.見つかってよかった3.見つかったようだ', 0, True),
                         [(1, '見つかってよかった'), (3, '見つかったようだ')])
        # A skipped number needs its full stop: a digit inside a choice is not a marker.
        self.assertEqual(split_options('1. 3時に会う', 0, True), [(1, '3時に会う')])
        # Sequential choices still split as before.
        self.assertEqual(split_options('1春2夏3秋4冬', 0, True), [(1, '春'), (2, '夏'), (3, '秋'), (4, '冬')])

    def test_the_second_row_of_a_column_major_grid_fills_choices_2_and_4(self):
        records = read_grammar([
            (100, 50, 900, '7. A「昨日携帯電話をなくしたって言ったけど、見つかった?」'),
            (130, 80, 900, 'B「うん、実は車の中に落ちていたんだ」'),
            (160, 80, 500, 'A「そうなんだ。( )ね。」'),
            (200, 80, 800, '1. 見つかってよかった 3. 見つかったようだ'),
            (230, 80, 800, '2. 見つかるほうがいい 4. 見つかりそうだった'),
        ])
        self.assertEqual(len(records), 1)
        self.assertEqual([choice['text'] for choice in records[0]['choices']],
                         ['見つかってよかった', '見つかるほうがいい', '見つかったようだ', '見つかりそうだった'])

    def test_a_row_starting_with_2_after_1_and_3_is_a_choice_not_question_2(self):
        records = read_grammar([
            (100, 50, 900, '7. これは何ですか。'),
            (200, 80, 400, '1. 本'), (200, 600, 900, '3. 机'),
            (230, 80, 400, '2. 鉛筆'), (230, 600, 900, '4. かばん'),
        ])
        self.assertEqual([record['number'] for record in records], [7])
        self.assertEqual([choice['text'] for choice in records[0]['choices']], ['本', '鉛筆', '机', 'かばん'])


class LayoutHintTests(unittest.TestCase):
    @staticmethod
    def rows(*lines):
        return [{'text': ' '.join(cells), 'cells': [{'text': cell} for cell in cells], 'box': [0, 0, 1, 1]} for cells in lines]

    def test_choices_are_placed_by_the_named_layout_even_without_numbers(self):
        rows = self.rows(['A「そうなんだ。( )ね。」'], ['見つかってよかった', '見つかったようだ'], ['見つかるほうがいい', '見つかりそうだった'])
        self.assertEqual(hinted_choices(rows, 'grid-cols'), ['見つかってよかった', '見つかるほうがいい', '見つかったようだ', '見つかりそうだった'])
        self.assertEqual(hinted_choices(rows, 'grid-rows'), ['見つかってよかった', '見つかったようだ', '見つかるほうがいい', '見つかりそうだった'])

    def test_a_merged_row_is_cut_at_its_numbers_and_markers_are_dropped(self):
        rows = self.rows(['問い'], ['1. 春 2. 夏 3. 秋 4. 冬'])
        self.assertEqual(hinted_choices(rows, 'row4'), ['春', '夏', '秋', '冬'])
        self.assertIsNone(hinted_choices(rows, 'grid-cols'))   # too few rows for that layout
        self.assertIsNone(hinted_choices(rows, 'diagonal'))


class EnsembleTests(unittest.TestCase):
    def test_quality_prefers_clean_japanese_over_digit_runs_and_merged_choices(self):
        self.assertGreater(quality('観察', True), quality('類祭5,観察4', True))
        self.assertGreater(quality('泣いて', True), quality('2.2.4.4.泣いて', True))
        self.assertLess(quality('', True), quality('1,0000000000', True) + 10)

    def test_agreement_wins_then_quality(self):
        self.assertEqual(choose([('a', '意いて'), ('b', '泣いて'), ('c', '泣いて')], True), 1)
        self.assertEqual(choose([('a', '1,000000'), ('b', '観祭')], True), 1)

    def test_each_part_comes_from_its_best_run_and_every_run_stays_an_alternative(self):
        def record(prompt, *texts):
            return {'number': 11, 'prompt': prompt, 'reviewFlags': ['check_choices'],
                    'choices': [{'id': index + 1, 'text': text} for index, text in enumerate(texts)]}
        runs = [('auto', [record('授業で花の形や色をかんさつしました。', '観察', '視察5,観察4,視察', '', '')]),
                ('256', [record('授来で花のジヤウをかんさつじました。', '摩擦', '複等', '編業', '視察')]),
                ('384', [record('授業で花の形や色をかんさつしました。', '観察', '視察', '観察', '視察')]),
                ('768', [record('授業で花の形や色をかんさつしました。', '観察', '視察', '観察', '視察')])]
        merged = merge_runs(runs)[0]
        self.assertEqual(merged['prompt'], '授業で花の形や色をかんさつしました。')
        self.assertEqual([choice['text'] for choice in merged['choices']], ['観察', '視察', '観察', '視察'])
        self.assertEqual([alternative['label'] for alternative in merged['alternatives']], ['auto', '256', '384', '768'])
        self.assertEqual(merged['reviewFlags'], [])

    def test_choices_come_as_a_set_and_a_repeated_bad_read_does_not_outvote_it(self):
        # The default run and the short-line run are the same model here: their bad set must not win by numbers.
        def record(*texts):
            return {'number': 11, 'prompt': '授業', 'choices': [{'id': i + 1, 'text': t} for i, t in enumerate(texts)]}
        runs = [('auto', [record('類祭', '複製', '觀察△.浸擦', '')]), ('256', [record('類祭', '複製', '觀察△.浸擦', '')]),
                ('384', [record('観祭', '視察', '観察', '視祭')]), ('768', [record('観祭', '視察', '観察', '視祭')])]
        self.assertEqual([choice['text'] for choice in merge_runs(runs)[0]['choices']], ['観祭', '視察', '観察', '視祭'])
        # An empty choice in the chosen set is filled from the best other read.
        runs = [('a', [record('春', '夏', '', '冬')]), ('b', [record('春', '夏', '秋', '')])]
        self.assertEqual([choice['text'] for choice in merge_runs(runs)[0]['choices']], ['春', '夏', '秋', '冬'])

    def test_picture_choices_stay_pictures_in_every_alternative(self):
        def record():
            return {'number': 1, 'prompt': '1番', 'choices': [
                {'id': i, 'text': f'Hình {i}', 'presentation': 'figure'} for i in range(1, 5)]}
        merged = merge_runs([('auto', [record()]), ('256', [record()])])[0]
        for version in (merged, *merged['alternatives']):
            self.assertEqual([choice.get('presentation') for choice in version['choices']], ['figure'] * 4)


if __name__ == '__main__':
    unittest.main()
