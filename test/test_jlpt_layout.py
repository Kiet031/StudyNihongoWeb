import sys
from pathlib import Path
from types import SimpleNamespace
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts' / 'jlpt'))

from layout import (ExamLayout, complete_spelling_underlines, grammar_slots, normalized, page_rows, reconcile_numbers,
                    restore_passage_references, span_underlines, split_options, usage_underlines)


def read_page(layout, number, lines):
    blocks = [{'text': text, 'box': [left, y, right, y + 15]} for y, left, right, text in lines]
    page = {'number': number, 'image': SimpleNamespace(width=1000, height=1000),
            'height': 1000, 'blocks': blocks}
    layout.read_page(page, '2021', list(page_rows(page)), lambda row, options, record: options)


class ExamLayoutTests(unittest.TestCase):
    def test_circled_reference_is_distinct_from_plain_option_number(self):
        self.assertEqual(normalized('２ ＆ ②アドバイス'), '2 & ②アドバイス')
        self.assertEqual(split_options('②資料の③を見る', 1, False), [(2, '資料の③を見る')])
        blocks = [{'kind': 'text', 'text': '次のゥアドバイス。', 'underlines': [[4, 9]]}]
        restore_passage_references(blocks, [('②', 'アドバイス')])
        self.assertEqual(blocks[0]['text'], '次の②アドバイス。')
        self.assertEqual(blocks[0]['underlines'], [[3, 8]])

    def test_star_slots_follow_the_four_printed_blanks(self):
        row = {'slots': (100, 400, 2)}
        self.assertEqual(grammar_slots(row, '★★だった。'), '____ ____ __★__ ____ だった。')

    def test_confirmed_underline_ignores_number_and_spacing_in_ocr_line(self):
        prompt = '彼女は頭もいいし、 せいかくもいい。'
        row = {'cells': [{'text': '10)' + prompt, 'box': [283, 2213, 1095, 2253]}],
               'underlined_words': [(735, 855, 'せいか')]}
        spans = span_underlines(row, prompt)
        self.assertEqual([prompt[start:end] for start, end in spans], ['せいか'])
        self.assertEqual([prompt[start:end] for start, end in complete_spelling_underlines(prompt, spans)], ['せいかく'])

    def test_rule_can_identify_one_glyph(self):
        prompt = 'あと30秒で完成します。'
        row = {'cells': [{'text': '2)' + prompt, 'box': [277, 884, 799, 923]}],
               'underlined_words': [(508, 549, '秒')]}
        self.assertEqual([prompt[start:end] for start, end in span_underlines(row, prompt)], ['秒'])

    def test_repeated_word_uses_geometry_and_skips_an_ambiguous_mark(self):
        text = '雨と雨が降る'
        row = {'cells': [{'text': text, 'box': [0, 0, 120, 20]}],
               'underlined_words': [(40, 60, '雨')]}
        self.assertEqual(span_underlines(row, text), [[2, 3]])
        row['underlined_words'] = [(20, 40, '雨')]
        self.assertEqual(span_underlines(row, text), [])

    def test_unmatched_crop_does_not_guess_from_bounding_box(self):
        text = 'あの日の自然'
        row = {'cells': [{'text': text, 'box': [100, 50, 220, 70]}],
               'underlined_words': [(180, 220, '白然')]}
        self.assertEqual(span_underlines(row, text), [])

    def test_word_usage_keeps_the_full_inflected_word(self):
        text = 'この山を追い抜いたら、向こうに海が見える'
        spans = usage_underlines(text, [[5, 10]], '追い抜く')
        self.assertEqual([text[start:end] for start, end in spans], ['追い抜いたら'])
        self.assertEqual(complete_spelling_underlines('こうかなもの', [[0, 3]]), [[0, 3]])

    def test_reading_prompt_reflows_printed_wrap(self):
        layout = ExamLayout()
        read_page(layout, 10, [(90, 400, 520, '読解'),
                               (150, 120, 780, '問題5 質問に答えてください。'),
                               (250, 125, 825, '29)この人はどう考え'),
                               (280, 130, 400, 'ているか。')])
        self.assertEqual(layout.records[0]['prompt'], 'この人はどう考えているか。')

    def test_split_choices_keep_original_question_and_two_source_pages(self):
        layout = ExamLayout()
        read_page(layout, 13, [
            (90, 400, 520, '読解'),
            (150, 120, 800, '問題6 つぎの文章を読んでください。'),
            (200, 120, 800, '先生が最後に手紙を送りました。'),
            (811, 126, 153, '36'),
            (811, 179, 865, '小川さんはだれと写真に写っていますか。'),
            (868, 167, 360, '1小川さんの家族'),
            (897, 166, 360, '2川上君と木下君')])
        read_page(layout, 14, [
            (65, 480, 490, '14'),
            (100, 149, 362, '3大山先生と奥さん'),
            (126, 149, 441, '4クラス会に集まった人たち'),
            (185, 122, 847, '問題7 右のページを読んでください。'),
            (315, 126, 158, '38'),
            (315, 181, 868, 'コウさんはどうしなければならないか。')])
        question, following = layout.records
        self.assertEqual([question['number'], following['number']], [36, 38])
        self.assertEqual([choice['text'] for choice in question['choices']],
                         ['小川さんの家族', '川上君と木下君', '大山先生と奥さん', 'クラス会に集まった人たち'])
        self.assertEqual([item['page'] for item in question['sourceRegions']], [13, 14])
        self.assertEqual([item['source']['page'] for item in question['choices']], [13, 13, 14, 14])
        self.assertEqual(layout.complete_passages()[0]['text'], '先生が最後に手紙を送りました。')

    def test_next_heading_prevents_merge_and_keeps_incomplete_question(self):
        layout = ExamLayout()
        read_page(layout, 3, [(800, 130, 600, '12)どれですか。'), (850, 145, 280, '1はじめ')])
        read_page(layout, 4, [(90, 120, 800, '問題2 つぎの文を読みなさい。'),
                              (125, 145, 310, '2ちがうこと'), (155, 130, 600, '18)何ですか。'),
                              (185, 145, 310, '1これ')])
        self.assertEqual([record['number'] for record in layout.records], [12, 18])
        self.assertEqual([choice['text'] for choice in layout.records[0]['choices']], ['はじめ', '', '', ''])

    def test_multiline_dialogue_precedes_options_and_number_gaps_are_preserved(self):
        layout = ExamLayout()
        read_page(layout, 5, [(80, 460, 520, '文法'), (130, 130, 800, '問題1 次の文を読みなさい。'),
                              (300, 132, 360, '13)(患者が病院に電話をする)'),
                              (328, 130, 450, '受付の人「はい。山田病院でございます。」'),
                              (350, 128, 800, '患者「すみません。11時に変えてもいいですか。」'),
                              (380, 130, 870, '1春です2夏です3秋です4冬です'),
                              (420, 130, 550, '16)次の質問に答えなさい。')])
        reconcile_numbers(layout.records)
        first, second = layout.records
        self.assertIn('受付の人', first['prompt'])
        self.assertEqual([choice['text'] for choice in first['choices']], ['春です', '夏です', '秋です', '冬です'])
        self.assertEqual([first['number'], second['number']], [13, 16])

    def test_misread_frame_numbers_take_their_place_in_the_run(self):
        def run(*numbers, section='grammar'):
            records = [{'section': section, 'number': number, 'reviewFlags': []} for number in numbers]
            reconcile_numbers(records)
            return [record['number'] for record in records], [bool(record['reviewFlags']) for record in records]
        # 2019 p.5: the lone digits 1, 4, 5 and 6 read as 11, 1, 1 and 61.
        records = [{'section': 'vocabulary', 'number': 35, 'reviewFlags': []}] + [
            {'section': 'grammar', 'number': number, 'reviewFlags': []} for number in (11, 2, 3, 1, 1, 61, 7, 8, 9, 10)]
        reconcile_numbers(records)
        self.assertEqual([record['number'] for record in records], [35, *range(1, 11)])
        self.assertEqual([record['reviewFlags'] for record in records[1:7]],
                         [['check_number'], [], [], ['check_number'], ['check_number'], ['check_number']])
        # A question the scan missed leaves a real gap: nothing to fill.
        self.assertEqual(run(3, 4, 12, 8, 9), ([3, 4, 12, 8, 9], [False] * 5))
        # A split question keeps its duplicate number; listening numbers restart and are left alone.
        self.assertEqual(run(3, 4, 4, 5)[0], [3, 4, 4, 5])
        self.assertEqual(run(7, 8, 8)[0], [7, 8, 8])
        self.assertEqual(run(11, 2, 3, section='listening')[0], [11, 2, 3])

    def test_listening_instruction_keeps_every_line_of_a_mondai_with_nothing_printed(self):
        layout = ExamLayout()
        read_page(layout, 21, [(80, 460, 520, '聴解'), (130, 100, 300, '問題3'),
                               (170, 100, 900, '問題3では、問題用紙に何もいんさつされていません。この問題は、ぜんたいとし'),
                               (200, 100, 900, 'てどんなないようかを聞く問題です。話の前に質問はありません。'),
                               (230, 100, 600, '1から4の中から、最もよいものを一つえらんでください。'),
                               (300, 450, 560, 'ーメモー'),
                               (500, 100, 300, '問題4'),
                               (540, 100, 900, '問題4では、えを見ながら質問を聞いてください。'),
                               (600, 100, 160, 'れい'), (630, 100, 160, '1番')])
        mondai3, mondai4 = layout.section_runs[-1]['groups']
        self.assertEqual(mondai3['instruction'], '問題3では、問題用紙に何もいんさつされていません。この問題は、ぜんたいとし'
                         'てどんなないようかを聞く問題です。話の前に質問はありません。1から4の中から、最もよいものを一つえらんでください。')
        self.assertTrue(mondai3['audioOnly'])
        self.assertEqual(mondai3['page'], 21)
        self.assertEqual(mondai4['instruction'], '問題4では、えを見ながら質問を聞いてください。')
        self.assertNotIn('audioOnly', mondai4)

    def test_bracketed_numbers_in_passages_are_not_questions(self):
        layout = ExamLayout()
        read_page(layout, 7, [(80, 460, 520, '文法'), (130, 100, 300, '問題3'),
                              (200, 100, 900, '日本では大掃除をする習慣がある。'),
                              (230, 100, 900, '(20)、家の中の不要品を全部捨てました。'),
                              (400, 100, 130, '20.'), (430, 160, 900, '1まず 2または 3すると 4ところが'),
                              (470, 100, 900, '(23)1.住むならいいです 2.住むつもりだからです'),
                              (500, 130, 900, '3.住んでみたいです 4.住もうとすることです')])
        read_page(layout, 8, [(80, 460, 520, '読解'), (130, 100, 300, '問題4'),
                              (170, 100, 900, '(1)これは大学の掲示板にはってあるお知らせである。'),
                              (200, 100, 900, '家庭教師を探しています。'),
                              (400, 100, 130, '24'), (400, 140, 900, '高島さんの希望に合っているものはどれか。'),
                              (430, 160, 900, '1火曜 2土曜 3週に2回 4週に3回'),
                              (500, 100, 900, '(2)これはメールである。'),
                              (530, 100, 900, '明日の会議は中止です。'),
                              (700, 100, 900, '(25)会議はどうなったか。'),       # some papers print reading questions so
                              (730, 160, 900, '1中止 2延期 3変更 4開催')])
        self.assertEqual([record['number'] for record in layout.records], [20, 23, 24, 25])
        self.assertEqual(layout.records[0]['prompt'], '(20)')
        self.assertEqual(layout.records[1]['prompt'], '(23)')
        self.assertEqual([choice['text'] for choice in layout.records[1]['choices']],
                         ['住むならいいです', '住むつもりだからです', '住んでみたいです', '住もうとすることです'])
        passages = layout.complete_passages()
        self.assertIn('不要品を全部捨てました', passages[0]['text'])
        self.assertEqual([passage['text'] for passage in passages[1:]],
                         ['これは大学の掲示板にはってあるお知らせである。家庭教師を探しています。',
                          'これはメールである。明日の会議は中止です。'])


if __name__ == '__main__':
    unittest.main()
