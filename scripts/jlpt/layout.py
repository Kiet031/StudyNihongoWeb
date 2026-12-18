import re
import unicodedata


JAPANESE = re.compile(r'[\u3040-\u30ff\u3400-\u9fff]')
QUESTION = re.compile(r'^(?:[\[(【](\d{1,3})[\])】]|(\d{1,3})\s*[)\].、:】-])\s*')
GROUP = re.compile(r'^問題\s*(\d{1,2})(?!\d)')
SECTION = {'文字・語彙': 'vocabulary', '文字語彙': 'vocabulary', '語彙': 'vocabulary',
           '文法': 'grammar', '読解': 'reading', '聴解': 'listening'}
OPTION = re.compile(r'^([1-4①-④↑イ])\s*[.),、:：]?\s*(?=\S)')
OPTION_MARKER = re.compile(r'[1-4①-④↑イ][.)]?')
SUBPASSAGE = re.compile(r'^\([1-9]\)$')
INSTRUCTION = re.compile(r'^(?:[1-4][・.]){1,3}[1-4]?から|^(?:最も|もよいものを|ものを一つ|らびなさい|なさい|い。)|読む時間')
LISTEN_NUMBER = re.compile(r'^(\d{1,2})\s*(?:番|ばん)[。.]?$')
CIRCLED = re.compile(r'([①-⑳㉑-㉟㊱-㊿⓪])')
STAR_GAP = re.compile(r'[\s_＿─—]*[★☆]+(?:[\s_＿─—]*[★☆]+)*[\s_＿─—]*')
DIALOGUE = re.compile(r'^[A-ZＡ-Ｚ0-9\u3040-\u30ff\u3400-\u9fff]{1,9}[:：]?\s*[「『]')


def normalized(text):
    return ''.join(part if i % 2 else unicodedata.normalize('NFKC', part)
                   for i, part in enumerate(CIRCLED.split(text))).strip()


def section_heading(text, box, width):
    # Some text layers print the middle dot as U+00B7, which NFKC keeps.
    heading = text.replace(' ', '').replace('·', '・')
    if heading in SECTION:
        return SECTION[heading]
    if box[0] <= width * .21:
        return None
    # N3 prints the grammar paper as 言語知識(文法)・読解: its 問題4 onwards is reading.
    if match := re.fullmatch(r'言語知識\((文字[・、]?語彙|語彙|文法)(?:[・、]読解)?\)(?:[・、]読解)?', heading):
        return SECTION[match[1].replace('、', '・')]
    if re.match(r'^聴解(?:.{0,15}N[1-5]|20\d{2}年)', heading):
        return 'listening'
    return None


def span_underlines(row, text):
    candidates = row.get('underlined_words')
    if not text or not candidates:
        return []
    indices = [index for index, char in enumerate(text) if not char.isspace()]
    compact = ''.join(text[index] for index in indices)
    if not compact:
        return []
    row_text = ''.join(row.get('text', ' '.join(cell['text'] for cell in row['cells'])).split())
    spans = set()
    for left, right, phrase in candidates:
        matches = [match.start() for match in re.finditer(f'(?={re.escape(phrase)})', compact)]
        if len(matches) == 1 and len(list(re.finditer(f'(?={re.escape(phrase)})', row_text))) == 1:
            start = matches[0]
        else:
            # Use geometry only to decide between exact occurrences of the same text.
            positions = []
            for cell in row['cells']:
                x, _, end, _ = cell['box']
                letters = ''.join(cell['text'].split())
                if not letters or not x <= (left+right)/2 <= end:
                    continue
                advance = (end-x) / len(letters)
                texts = list(re.finditer(f'(?={re.escape(compact)})', letters))
                for hit in texts:
                    for offset in matches:
                        center = x + (hit.start() + offset + len(phrase)/2) * advance
                        positions.append((abs(center - (left+right)/2) / advance, offset))
            positions.sort()
            if not positions or positions[0][0] > 1.15 or (
                    len(positions) > 1 and positions[1][0]-positions[0][0] < .55):
                continue
            start = positions[0][1]
        spans.add((indices[start], indices[start+len(phrase)-1]+1))
    return [list(span) for span in sorted(spans)]


def complete_spelling_underlines(text, spans):
    # A short rule in a kana-to-kanji question can stop just before the word's final kana.
    kana_ending = re.compile(r'^[いくぐつぬぶむるう][がをにへともは][ぁ-ゖァ-ヺ\u3400-\u9fff]')
    return [[start, end + int(bool(
        re.fullmatch(r'[ぁ-ゖ]{2,}', text[start:end]) and kana_ending.match(text[end:])))]
            for start, end in spans]


def usage_underlines(content, spans, term):
    if not term:
        return spans
    if not spans and content.count(term) == 1:
        offset = content.index(term)
        return [[offset, offset + len(term)]]
    # The prompt gives the word's shared stem even when the options inflect it.
    stem = term[:-1] if len(term) >= 3 and re.fullmatch(r'[ぁ-ゖ]', term[-1]) else term
    result = []
    for start, end in spans:
        left = max(0, start + 1 - len(stem))
        offset = content.find(stem, left, min(end, start + len(stem)))
        result.append([offset if offset >= 0 else start, end])
    return result


def grammar_slots(row, text):
    if not row.get('slots'):
        return text
    _, _, star = row['slots']
    blanks = ' ' + ' '.join('__★__' if index == star else '____' for index in range(4)) + ' '
    if parts := row.get('slot_parts'):
        before, after = parts
        if re.match(r'\(?\d', before) and not re.match(r'\(?\d', text):
            # The prompt already lost its printed question number.
            before = re.sub(r'^\(?\d{1,2}\s*[.),]?\s*', '', before)
        if JAPANESE.search(before + after):
            return (before + blanks + after).strip()
    if not STAR_GAP.search(text):
        return text
    return STAR_GAP.sub(blanks, text).strip()


def text_joiner(left, right, dialogue=False):
    if not left or not right:
        return ''
    if dialogue and DIALOGUE.match(right):
        return '\n'
    return ' ' if left[-1:].isascii() and right[:1].isascii() and left[-1:].isalnum() and right[:1].isalnum() else ''


def union(first, second):
    return [min(first[0], second[0]), min(first[1], second[1]),
            max(first[2], second[2]), max(first[3], second[3])]


def source_region(regions, page, box):
    if regions and regions[-1]['page'] == page:
        regions[-1]['box'] = union(regions[-1]['box'], box)
    else:
        regions.append({'page': page, 'box': list(box)})


def page_rows(page):
    rows = []
    for block in sorted(page['blocks'], key=lambda item: (item['box'][1], item['box'][0])):
        text = normalized(block['text'])
        x, y, right, bottom = block['box']
        if bottom - y > page['height'] * .06 or re.fullmatch(r'[\d ().,$-]{8,}', text):
            continue
        arrow = re.fullmatch(r'[-→>]{1,3}', text) and right-x < .045*page.get('width', page['height'])
        if not text or (not JAPANESE.search(text) and not arrow and not re.search(r'https?://|@|★', text) and (
                y < .08 * page['height'] or y > .94 * page['height'] or
                not re.search(r'\d', text))):
            continue
        if not rows or abs(y - rows[-1][0]['box'][1]) > .0055 * page['height']:
            rows.append([])
        rows[-1].append({'text': text, 'box': [x, y, right, bottom]})
    for row in rows:
        # Some engines emit a number and the complete line in overlapping boxes.
        cells = []
        for block in sorted(row, key=lambda item: (item['box'][0], -item['box'][2])):
            if cells and block['box'][0] < cells[-1]['box'][2]:
                previous = cells[-1]
                if block['box'][2] > previous['box'][2] and (
                        re.fullmatch(r'\d{1,3}[.)]?', previous['text']) or
                        len(block['text']) >= len(previous['text']) * 1.3):
                    cells[-1] = block
                elif block['box'][2] - block['box'][0] > previous['box'][2] - block['box'][0]:
                    cells.append(block)
                continue
            cells.append(block)
        box = cells[0]['box']
        for cell in cells[1:]:
            box = union(box, cell['box'])
        yield {'cells': cells, 'raw_cells': row, 'text': ' '.join(cell['text'] for cell in cells), 'box': box}


def split_options(text, previous, left_row):
    lead = OPTION.match(text)
    if not lead:
        return []
    raw = unicodedata.normalize('NFKC', lead[1])
    first = int(raw) if raw.isdecimal() else 1
    if first <= previous or (not raw.isdecimal() and (previous or not left_row)):
        return []
    markers = [(first, 0, lead.end())]
    if left_row:
        start = lead.end()
        while markers[-1][0] < 4:
            # Allow compact OCR such as 1春2夏3秋4冬. A digit at the start of
            # a choice body or inside a number is evidence for that body.
            last = markers[-1][0]
            match = re.search(rf'(?<![0-9]){last + 1}\s*[.),、:：]?\s*(?=\S)', text[start+1:])
            if not match:
                # A 2×2 grid printed by column reads 1 … 3 … on one line (and 2 … 4 … on the next): a skipped number
                # needs its full stop, so a digit inside a choice (3時) is not taken for a marker.
                match = re.search(rf'(?<![0-9])({last + 2})\s*[.．、)]\s*(?=\S)', text[start+1:]) if last + 2 <= 4 else None
                if not match:
                    break
            number = int(unicodedata.normalize('NFKC', match.group(0).strip()[0]))
            begin, end = start + 1 + match.start(), start + 1 + match.end()
            markers.append((number, begin, end))
            start = end
    return [(number, text[end:markers[index+1][1] if index+1 < len(markers) else len(text)].strip())
            for index, (number, _, end) in enumerate(markers)]


CHOICE_LAYOUTS = {'row4': (1, [[1, 2, 3, 4]]), 'grid-rows': (2, [[1, 2], [3, 4]]),
                  'grid-cols': (2, [[1, 3], [2, 4]]), 'col4': (4, [[1], [2], [3], [4]])}
MARKER_SPLIT = re.compile(r'(?<![0-9])[1-4①-④]\s*[.．、)]?\s*(?=\S)')


def hinted_choices(rows, hint):
    """The four choices read from the last rows of a region, placed by the printed layout the admin named:
    row4 (1 2 3 4), grid-rows (1 2 / 3 4), grid-cols (1 3 / 2 4) or col4 (one per row). Works when OCR lost the
    numbers. Returns four texts, or None when the rows do not split into that layout."""
    if hint not in CHOICE_LAYOUTS:
        return None
    count, order = CHOICE_LAYOUTS[hint]
    lines = [row for row in rows if JAPANESE.search(row['text'])][-count:]
    if len(lines) < count:
        return None
    texts = {}
    for row, numbers in zip(lines, order):
        cells = [cell['text'] for cell in row['cells'] if cell['text'].strip()]
        if len(cells) != len(numbers):
            # One merged cell (or a split one): cut at the printed numbers, else at wide spaces.
            joined = ' '.join(cells)
            parts = [part for part in MARKER_SPLIT.split(joined) if part.strip()]
            if len(parts) != len(numbers):
                parts = [part for part in re.split(r'\s{2,}|　+', joined) if part.strip()]
            cells = parts
        if len(cells) != len(numbers):
            return None
        for number, text in zip(numbers, cells):
            texts[number] = OPTION.sub('', text.strip(), count=1).strip()
    return [texts[number] for number in range(1, 5)] if all(texts.get(number) for number in range(1, 5)) else None


def choice_cells(row, width, previous, allow_compact, recover_first):
    cells = row['cells']
    if not cells or cells[0]['box'][0] > width * .25:
        return []
    choices = []
    pending = previous
    for index, cell in enumerate(cells):
        text = cell['text']
        if not JAPANESE.search(text) and not OPTION_MARKER.fullmatch(text):
            if not choices:
                continue
        if OPTION_MARKER.fullmatch(text) and index + 1 < len(cells) and not OPTION.match(cells[index+1]['text']):
            continue
        if index and OPTION_MARKER.fullmatch(cells[index-1]['text']):
            prefix = cells[index-1]['text']
            text = prefix + text
        compact = (allow_compact and cell['box'][0] < width * .69 and
                   cell['box'][2] - cell['box'][0] > width * .23 and
                   bool(re.search(r'[2-4](?=\S)', text[2:])))
        options = split_options(text, pending, compact)
        if not options and recover_first and compact and pending == 0 and index == 0 and not OPTION.match(text):
            recovered = split_options('1' + text, pending, True)
            if len(recovered) == 4:
                options = recovered
                row['recover_first'] = True
        if options:
            choices.extend(options)
            pending = choices[-1][0]
        elif choices and index:
            number, content = choices[-1]
            choices[-1] = (number, content + text)
    return [(number, text) for number, text in choices if text]


def row_question(row, section, group, width, profile):
    text, box = row['text'], row['box']
    if section != 'listening' and (frame := row.get('frame')):
        label = frame['label']
        prompt = frame['prompt'] or ' '.join(cell['text'] for cell in row['cells']
                                            if cell['box'][0] >= frame['box'][2] - width * .005)
        if not prompt and JAPANESE.search(text):
            prompt = re.sub(r'^\(?\d(?:\s*\d)?[.),]?\s*', '', text)
        return label, prompt, True
    if box[0] > width * .205:
        return None
    if section == 'listening':
        match = LISTEN_NUMBER.fullmatch(text)
        return (match[1], text, False) if match else None
    if section in ('vocabulary', 'grammar') and profile == '2020':
        if box[0] > width * .124:
            return None
        match = re.match(r'^(\d{1,2})\s*[.),]?\s*', text)
        if match:
            return match[1], text[match.end():], False
        first, *rest = row['cells']
        if rest and first['box'][2] < width*.145 and not JAPANESE.search(first['text']):
            return None, ' '.join(cell['text'] for cell in rest), True
    match = QUESTION.match(text)
    # In reading, (1)-(9) head sub-passages; in a cloze passage, (20) followed by text (not by "1.") is a blank.
    rest = text[match.end():] if match else ''
    if match and match[1] and (section == 'reading' and int(match[1]) < 10 or section == 'grammar' and group == 3
                               and JAPANESE.search(rest) and not re.match(r'1\s*[.、)]', rest)):
        match = None
    if match:
        label = match[1] or match[2]
        prompt = text[match.end():]
        if JAPANESE.search(prompt) or (int(label) > 4 and not prompt):
            return label, prompt, False
    if section == 'reading' or (section is None and group and group >= 4):
        first, *rest = row['cells']
        isolated = first['text'].replace(' ', '')
        if re.fullmatch(r'[1-9]\d', isolated) and first['box'][2] < width*.17:
            prompt = ' '.join(cell['text'] for cell in rest)
            return isolated, prompt, True
        match = re.match(r'^(\d{2})\s*(?=[^0-9年月日時分歳回人])', text)
        if match and 10 <= int(match[1]) <= 99 and not re.match(r'^[年月日時分歳回人]', text[match.end():]):
            prompt = text[match.end():].strip()
            if JAPANESE.search(prompt) and prompt.rstrip('。').endswith(('か', '?')):
                return match[1], prompt, False
    return None


class ExamLayout:
    def __init__(self):
        self.records = []
        self.passages = []
        self.section = None
        self.group = None
        self.numbering_scope = 0
        self.passage = None
        self.current = None
        self.skip_example = False
        self.section_runs = []
        self.last_height = None

    def next_group(self, group):
        self.current = None
        self.group = group
        self.numbering_scope += 1
        self.passage = None
        self.skip_example = False

    def start_question(self, page, row, label, prompt, from_frame):
        if not prompt and label and self.passage and self.passage['lines']:
            prompt = f'({label})'
        underlines = span_underlines(row, prompt) if self.section != 'listening' else []
        if self.section == 'vocabulary' and self.group == 2:
            underlines = complete_spelling_underlines(prompt, underlines)
        if self.section is None or (self.section == 'grammar' and self.group == 2):
            formatted = grammar_slots(row, prompt)
            if formatted != prompt:
                prompt, underlines = formatted, []
        record = {
            'page': page, 'group': self.group, 'section': self.section,
            'number': int(label) if label else None, 'printedNumber': label,
            'prompt': prompt, 'choices': [{'id': index, 'text': ''} for index in range(1, 5)],
            'correctChoice': None, 'sourceRegions': [], 'reviewStatus': 'needs_review',
            'reviewFlags': [], 'numberingScope': self.numbering_scope
        }
        if underlines:
            record['promptUnderlines'] = underlines
        if self.section == 'listening':
            record['requiresAudio'] = True
            record['reviewFlags'].append('requires_audio')
        if self.passage and (self.passage['lines'] or self.group == 7):
            record['passageId'] = self.passage['id']
        if not from_frame and not self.group:
            record['reviewFlags'].append('check_group')
        self.records.append(record)
        self.current = record
        self.add_source(page, row)

    def add_source(self, page, row):
        source_region(self.current['sourceRegions'], page, row['box'])
        self.current['sourceBox'] = self.current['sourceRegions'][0]['box']

    def add_passage(self, page, row):
        if self.passage is None:
            self.passage = {'id': len(self.passages) + 1, 'group': self.group, 'section': self.section,
                            'lines': [], 'rows': [], 'sourceRegions': []}
            self.passages.append(self.passage)
        if SUBPASSAGE.fullmatch(row['text']):
            return
        if not self.passage['lines'] and INSTRUCTION.match(row['text']):
            return
        if not self.passage['lines'] and re.search(r'を読んで、下の質問|ものを一つえらびなさい', row['text']):
            return
        self.passage['lines'].append(row['text'])
        self.passage['rows'].append(row)
        source_region(self.passage['sourceRegions'], page, row['box'])

    def read_page(self, page, profile, rows, read_choices):
        number, width, height = page['number'], page['image'].width, page['image'].height
        previous_height, self.last_height = self.last_height, height
        last_choice = 0
        carried = self.current
        if carried:
            previous = carried['sourceRegions'][-1]
            last_choice = max((choice['id'] for choice in carried['choices'] if choice['text']), default=0)
            if previous['page'] != number - 1 or previous['box'][3] < .66 * previous_height or last_choice == 4:
                self.current = carried = None
                last_choice = 0
        last_row = None
        leading = []
        # A listening Mondai's instruction runs over several lines under its heading; the Mondai that print nothing
        # else (問題3, 問題5 at N3) have only this to read, so it is kept whole: (group info, box of its last line).
        instruction = None
        for row in rows:
            text, box = row['text'], row['box']
            if instruction:
                info, above = instruction
                if (self.section == 'listening' and JAPANESE.search(text) and not GROUP.match(text) and 'メモ' not in text
                        and text not in ('れい', '例') and not re.match(r'^\d{1,2}\s*番', text)
                        and box[1] - above[3] < height * .03):
                    info['instruction'] += text
                    instruction = (info, box)
                    continue
                instruction = None
            if section := section_heading(text, box, width):
                # 読解 continues the grammar paper's numbering.
                previous_group = self.group if section == 'reading' and self.section == 'grammar' else None
                self.next_group(previous_group)
                self.section = section
                self.section_runs.append({'section': section, 'page': number, 'groups': []})
                last_choice = 0
                continue
            group_heading = text if GROUP.match(text) else next(
                (cell['text'] for cell in row['raw_cells'] if GROUP.match(cell['text'])), '')
            if match := GROUP.match(group_heading):
                group = int(match[1])
                if self.section == 'grammar' and self.group in (1, 2) and group == 8 and '★' in text:
                    group = 2
                if self.section == 'listening' and self.group == group:
                    if self.section_runs and self.section_runs[-1]['groups']:
                        info = self.section_runs[-1]['groups'][-1]
                        if len(text) > len(info['instruction']):
                            info['instruction'] = text
                            instruction = (info, box)
                        if re.search(r'何も(?:いんさ|印刷)', text):
                            info['audioOnly'] = True
                    continue
                if self.section == 'grammar' and 4 <= group <= 7:
                    # The combined 文法・読解 paper keeps one numbering run into reading.
                    self.section = 'reading'
                    self.section_runs.append({'section': 'reading', 'page': number, 'groups': []})
                self.next_group(group)
                if self.section_runs:
                    self.section_runs[-1]['groups'].append({'group': group, 'page': number, 'instruction': text})
                    if self.section == 'listening':
                        instruction = (self.section_runs[-1]['groups'][-1], box)
                        if re.search(r'何も(?:いんさ|印刷)', text):
                            self.section_runs[-1]['groups'][-1]['audioOnly'] = True
                last_choice = 0
                if self.section == 'reading' and group == 7:
                    self.add_passage(number, {'text': '(1)', 'box': box})
                continue
            if self.section == 'listening' and text in ('れい', '例'):
                self.current = None
                self.skip_example = True
                continue
            # "(1) これは…" opens a sub-passage, except inside a passage's own text (a notice's numbered items).
            # 問題7 is one document: its (1), (2) are always items of it.
            heading = (re.match(r'^\([1-9]\)\s*', text) if self.section == 'reading' and self.group != 7
                       and not row.get('frame') else None)
            if heading and (heading.end() == len(text) or self.current is not None or
                            not (self.passage and self.passage['lines'])):
                self.current = self.passage = None
                last_choice = 0
                if heading.end() == len(text):
                    continue
                row = {**row, 'text': text[heading.end():]}   # "(1) これは…": the sub-passage starts on its own line
                text = row['text']
            # The next choice expected: the first empty one before the last read (a 2×2 grid printed by column
            # fills 1 and 3, then 2 and 4), else the one after it.
            gaps = [index for index in range(1, last_choice) if self.current and not self.current['choices'][index - 1]['text']]
            expected = gaps[0] if gaps else last_choice + 1
            if question := row_question(row, self.section, self.group, width, profile):
                label, prompt, from_frame = question
                # In plain text, 2. ... can also be the next choice of question 1.
                if from_frame or not (self.current and label and 0 < int(label) <= 4 and
                        expected == int(label) and re.match(r'^\d[.、:]', text)):
                    # "(19)1. 案内されました  2. …": a passage question whose choices start on its own line.
                    inline = re.match(r'^\(\d{1,2}\)\s*(?=1\s*[.、)])', row['cells'][0]['text'])
                    inline = inline if inline and self.passage and self.passage['lines'] else None
                    self.start_question(number, row, label, '' if inline else prompt, from_frame)
                    carried = None
                    last_choice = 0
                    last_row = row
                    if not inline:
                        continue
                    first = {**row['cells'][0], 'text': row['cells'][0]['text'][inline.end():]}
                    row = {**row, 'cells': [first, *row['cells'][1:]], 'text': text[inline.end():]}
                    text, expected = row['text'], 1
            if self.current is carried and carried is not None and box[1] > height * .32:
                self.current = carried = None
                last_choice = 0
            if self.current is not None:
                short_choices = (self.section == 'vocabulary' and self.group in (1, 2, 3, 4) or
                                 self.section == 'grammar')
                recover_first = profile in ('2020', '2021') and short_choices
                options = choice_cells(row, width, expected - 1,
                                       short_choices or self.section in (None, 'listening'), recover_first)
                if options and self.current is carried and options[0][0] != expected:
                    options = []
                if options and (options[0][0] == expected or (last_choice == 0 and len(options) >= 2)):
                    if self.current is carried:
                        for continuation in leading:
                            self.extend_text(number, continuation, last_choice)
                        carried = None
                    recovered = read_choices(row, options, self.current)
                    for choice, content in recovered:
                        item = self.current['choices'][choice - 1]
                        item['text'] = content
                        item['source'] = {'page': number, 'box': box}
                        spans = span_underlines(row, content) if self.section != 'listening' else []
                        if self.section == 'vocabulary' and self.group == 5:
                            spans = usage_underlines(content, spans, self.current['prompt'])
                        if spans:
                            item['underlines'] = spans
                    last_choice = max(last_choice, recovered[-1][0])
                    self.add_source(number, row)
                    last_row = row
                    continue
                if self.current is carried and JAPANESE.search(text) and len(leading) < 2 and not OPTION.match(text):
                    leading.append(row)
                    continue
                # Measure from the text, not a question frame that extends above it.
                if JAPANESE.search(text) and self.current is not carried and last_row is not None and (
                        box[1] - min(cell['box'][1] for cell in last_row['cells']) < height * .039) and (
                        last_choice == 0 or not OPTION.match(text)):
                    self.extend_text(number, row, last_choice)
                    last_row = row
                    continue
                if last_choice == 4:
                    self.current = None
            if (self.current is None and not self.skip_example and
                    (self.section == 'reading' or self.section == 'grammar' and self.group == 3) and
                    (JAPANESE.search(text) or len(text) >= 4)):
                self.add_passage(number, row)

    def extend_text(self, page, row, last_choice):
        if last_choice:
            choice = self.current['choices'][last_choice - 1]
            content = choice['text'] + text_joiner(choice['text'], row['text'])
            for begin, end in span_underlines(row, row['text']):
                choice.setdefault('underlines', []).append([len(content) + begin, len(content) + end])
            choice['text'] = content + row['text']
        else:
            text = row['text']
            if self.section is None or (self.section == 'grammar' and self.group == 2):
                text = grammar_slots(row, text)
            previous = self.current['prompt']
            joined = previous + text_joiner(previous, text, dialogue=True)
            for begin, end in span_underlines(row, text):
                self.current.setdefault('promptUnderlines', []).append([len(joined) + begin, len(joined) + end])
            self.current['prompt'] = joined + text
        self.add_source(page, row)

    def complete_passages(self):
        references = {}
        for record in self.records:
            if record.get('passageId') is None:
                continue
            for start, end in record.get('promptUnderlines', []):
                tag = record['prompt'][start-1:start] if start else ''
                if tag and CIRCLED.fullmatch(tag):
                    references.setdefault(record['passageId'], []).append((tag, record['prompt'][start:end]))
        passages = []
        for passage in self.passages:
            if not passage['lines']:
                continue
            blocks = passage_blocks(passage['rows'], passage['group'] == 7)
            restore_passage_references(blocks, references.get(passage['id'], []))
            text = '\n'.join(block['text'] if block['kind'] == 'text' else '\n'.join(
                ['\t'.join(block['headers'])] + ['\t'.join(row) for row in block['rows']]) for block in blocks)
            passages.append({**{key: value for key, value in passage.items() if key not in ('lines', 'rows')},
                             'text': text, 'blocks': blocks})
        ids = {p['id'] for p in passages}
        for record in self.records:
            if record.get('passageId') not in ids:
                record.pop('passageId', None)
        return passages


def passage_blocks(rows, tables):
    blocks = []
    paragraph = None
    index = 0
    while index < len(rows):
        row = rows[index]
        following = rows[index:index+4]
        if tables and len(following) >= 2 and all(
                len(item['cells']) == 3 and re.fullmatch(r'[-→>]+', item['cells'][1]['text']) for item in following[:2]):
            blocks.append({'kind': 'table', 'headers': ['項目', '内容'],
                           'rows': [[item['cells'][0]['text'], item['cells'][2]['text']] for item in following[:2]]})
            paragraph = None
            index += 2
            continue
        if tables and len(row['cells']) == 3 and len(following) >= 3:
            columns = [(cell['box'][0]+cell['box'][2])/2 for cell in row['cells']]
            width = columns[-1] - columns[0]
            matrix = []
            for candidate in following:
                cells = candidate['cells']
                if width <= 0 or len(cells) != 3 or any(
                        abs((cell['box'][0]+cell['box'][2])/2 - center) > .10*width for cell, center in zip(cells, columns)):
                    break
                matrix.append([cell['text'] for cell in cells])
            if len(matrix) >= 3 and all(not re.search(r'^[\-→>]+$', val) for val in matrix[0]):
                blocks.append({'kind': 'table', 'headers': matrix[0], 'rows': matrix[1:]})
                paragraph = None
                index += len(matrix)
                continue
        text, box = row['text'], row['box']
        prev = rows[index-1]['box'] if index else box
        scale = max(box[3]-box[1], prev[3]-prev[1], 1)
        separates = (box[1] < prev[1] or box[1]-prev[3] > 2.1*scale or
                     box[0]-prev[0] > 2.1*scale or (tables and re.match(r'^(?:[AB]\b|◆)', text)))
        if paragraph is None or separates:
            paragraph = {'kind': 'text', 'text': '', 'underlines': []}
            blocks.append(paragraph)
        prefix = paragraph['text'] + text_joiner(paragraph['text'], text, dialogue=True)
        paragraph['text'] = prefix + text
        paragraph['underlines'].extend([len(prefix)+begin, len(prefix)+end] for begin, end in span_underlines(row, text))
        index += 1
    return blocks


def restore_passage_references(blocks, references):
    for block in blocks:
        if block['kind'] != 'text':
            continue
        for tag, phrase in references:
            text = block['text']
            begin = text.find(phrase)
            if begin <= 0 or text.find(phrase, begin+1) != -1:
                continue
            finish = begin + len(phrase)
            for index, (start, end) in enumerate(block['underlines']):
                if abs(start-begin) > 2 or abs(end-finish) > 2:
                    continue
                # The circled citation can look like a numeral, a quote, or a small kana.
                marker = text[begin-1]
                if marker == unicodedata.normalize('NFKC', tag) or marker in '\"ゥ゜':
                    block['text'] = text[:begin-1] + tag + text[begin:]
                    block['underlines'][index] = [begin, finish]
                break


def reconcile_numbers(records):
    for previous, current, following in zip(records, records[1:], records[2:]):
        sections = (previous['section'], current['section'], following['section'])
        if current['section'] not in ('vocabulary', 'grammar', 'reading') or (
                len(set(sections)) > 1 and sections != ('grammar', 'reading', 'reading')):
            continue
        before, actual, after = (record['number'] for record in (previous, current, following))
        if before is None or after != before + 2 or actual in (before, before + 1, after):
            continue
        if actual is None:
            current['number'] = before + 1
            current['reviewFlags'].append('check_number')
            continue
        digits = str(actual), str(before + 1)
        if len(digits[0]) == len(digits[1]) and sum(a != b for a, b in zip(*digits)) == 1:
            current['number'] = before + 1
            current['reviewFlags'].append('check_number')
    # Line recognizers misread a lone digit in a frame (2019: 1 as 11, 4 as 1, 6 as 61). Numbers run on through a
    # section, so a number that agrees with a neighbour is an anchor; misreads between two anchors whose numbers leave
    # exactly room for them, or out of order before the first or after the last anchor, take their place in the run.
    start = 0
    while start < len(records):
        end = start
        while end < len(records) and records[end]['section'] == records[start]['section']:
            end += 1
        run = records[start:end]
        start = end
        if run[0]['section'] not in ('vocabulary', 'grammar', 'reading'):
            continue
        numbers = [record['number'] for record in run]
        anchors = [index for index, number in enumerate(numbers) if number is not None and any(
            0 <= index + step < len(run) and numbers[index + step] == number + step for step in (-1, 1))]
        fixes = {}
        for left, right in zip(anchors, anchors[1:]):
            if right - left > 1 and numbers[right] - numbers[left] == right - left:
                fixes.update({index: numbers[left] + index - left for index in range(left + 1, right)})
        if anchors:
            first, last = anchors[0], anchors[-1]
            fixes.update({index: numbers[first] - first + index for index in range(first)
                          if numbers[first] - first + index >= 1 and (numbers[index] is None or numbers[index] > numbers[first])})
            fixes.update({index: numbers[last] - last + index for index in range(last + 1, len(run))
                          if numbers[index] is None or numbers[index] < numbers[last]})
        for index, number in fixes.items():
            if run[index]['number'] != number:
                run[index]['number'] = number
                if 'check_number' not in run[index]['reviewFlags']:
                    run[index]['reviewFlags'].append('check_number')
