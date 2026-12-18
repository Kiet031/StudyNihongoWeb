import re
import os
import unicodedata
from collections import Counter
from functools import lru_cache
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile


ANSWER = r'(?:ĐÁP\s*ÁN(?:\s*ĐÚNG)?|ANSWER\s*KEY|ANSWERS|正解(?:一覧|表)?|解答(?:一覧|表)?|答案|答え(?:一覧|表)?)'
NUMBER = r'(?:CÂU(?:\s*HỎI)?|QUESTIONS?|問題番号|問番号|番号|NO\.?)'
GROUP = re.compile(r'(?:NHÓM|MONDAI|[問问河同向][題题])\s*([1-9]\d?)', re.I)
DAY = re.compile(r'(?:第\s*(\d+)\s*日|NGÀY\s*(\d+))', re.I)
SECTIONS = {
    'vocabulary': r'(?:文字\s*[・･]?\s*(?:語彙|词汇|詞彙|洞江)|語彙|TỪ\s*VỰNG|VOCABULARY)',
    'grammar': r'(?:文法|语法|NGỮ\s*PHÁP|GRAMMAR)',
    'reading': r'(?:読解|阅读|閲読|閱讀|岡漢|ĐỌC(?:\s*HIỂU)?|READING)',
    'listening': r'(?:聴解|听解|听力|聴力|聽力|NGHE(?:\s*HIỂU)?|LISTENING)',
}
HEADING = re.compile(rf'^(?:JLPT\s*N[1-5]\s+)?{ANSWER}(?=$|[\s:：|()\d])', re.I)
PAIR = re.compile(r'(?:CÂU\s*|Q\s*|問\s*)?\(?([1-9]\d{0,2})\s*(?:[.):=|：.\-–→]\s*|\s+)([1-4A-D])(?![\w])', re.I)
TRAILING = re.compile(r'^[\s|,;、]+')
DATE = re.compile(r'\b(20\d{2})\s*(?:年\s*(7|12)\s*月|[-/]\s*(7|12)\b)')
TITLE_SUFFIX = re.compile(rf'^(?:20\d{{2}}.*|JLPT.*|N[1-5]\s*){ANSWER}\s*$', re.I)
GRID = re.compile(r'^[1-9]\d{0,2}(?:[\s|,;、]+[1-9]\d{0,2})+$')
SERIES = re.compile(r'^[1-4](?:[\s,;、]*[1-4])*$')
# A key lists its sections in exam order; 読解 shares the grammar paper (groups 4-7).
SECTION_ORDER = ('vocabulary', 'grammar', 'listening')


def text(value):
    return unicodedata.normalize('NFKC', value).strip()


def choice(value):
    return int(value) if value.isdecimal() else ord(value.upper()) - ord('A') + 1


def pairs(value):
    entries = []
    cursor = 0
    while cursor < len(value):
        separator = TRAILING.match(value[cursor:])
        if separator:
            cursor += separator.end()
        if cursor == len(value):
            break
        match = PAIR.match(value, cursor)
        if not match:
            return []
        entries.append((int(match[1]), choice(match[2])))
        cursor = match.end()
    return entries


def boxes_union(boxes):
    return [min(box[0] for box in boxes), min(box[1] for box in boxes),
            max(box[2] for box in boxes), max(box[3] for box in boxes)]


def key_lines(blocks):
    rows = []
    for cell in sorted(blocks, key=lambda item: (item['box'][1], item['box'][0])):
        if not text(cell['text']):
            continue
        box = cell['box']
        if not rows or abs(box[1] - rows[-1][0]['box'][1]) > .53 * max(1, min(
                box[3]-box[1], rows[-1][0]['box'][3]-rows[-1][0]['box'][1])):
            rows.append([])
        rows[-1].append(cell)
    return [(' '.join(text(cell['text']) for cell in sorted(row, key=lambda item: item['box'][0])),
             boxes_union([cell['box'] for cell in row])) for row in rows]


def parse_key(lines, page=1, *, standalone=False, continuation=False):
    entries = []
    heading = False
    marker_y = None
    active = standalone or continuation
    section = group = day = None
    numbers = None
    numbered_rows = []
    series = []
    combined = False
    session = None
    entry_rows = 0
    for value, box in lines:
        value = text(value)
        if not value:
            continue
        if match := DATE.search(value):
            session = f'{match[1]}-{int(match[2] or match[3]):02}'
        if re.search(r'解答用紙|ANSWER\s*SHEET|PHIẾU\s*TRẢ\s*LỜI', value, re.I):
            if not standalone:
                active = False
            continue
        answer_heading = HEADING.match(value)
        if answer_heading or TITLE_SUFFIX.match(value):
            heading = active = True
            if marker_y is None and box:
                marker_y = box[1]
            value = value[answer_heading.end():].strip(' :：-|') if answer_heading else value
            if not value:
                continue
        if not active:
            continue
        if match := DAY.search(value):
            day = int(match[1] or match[2])
            section = group = None
            numbers = None
            value = value[match.end():].strip(' :：-|')
        labels = [(name, match) for name, pattern in SECTIONS.items()
                  if (match := re.search(pattern, value[:65], re.I)) and (match.start() <= 12 or session)]
        if labels:
            combined = {name for name, _ in labels} == {'grammar', 'reading'}
            section = labels[0][0] if len(labels) == 1 else None
            group = None
            numbers = None
            value = value[max(match.end() for _, match in labels):].strip(' )）:：-|・')
        if match := GROUP.match(value):
            next_group = int(match[1])
            if numbers and numbers[1] is None:
                numbers = (numbers[0], next_group, numbers[2])
            group = next_group
            value = value[match.end():].strip(' )）:：-|')
            group_line = True
        else:
            group_line = False
        if not value:
            continue
        if match := re.match(rf'^{NUMBER}\s*[:|]?\s*(.*)$', value, re.I):
            tokens = re.split(r'[\s|,;、]+', match[1].strip())
            if len(tokens) >= 2 and all(re.fullmatch(r'[1-9]\d{0,2}', token) for token in tokens):
                numbers = ([int(token) for token in tokens], group, day)
                continue
        keys = re.sub(rf'^{ANSWER}\s*[:|]?\s*', '', value, flags=re.I)
        tokens = [token for token in re.split(r'[\s,;|、]+', keys) if token]
        choice_row = bool(tokens) and all(re.fullmatch(r'[1-4A-D]', token, re.I) for token in tokens)
        if numbers and len(tokens) == len(numbers[0]) and choice_row:
            parsed = list(zip(numbers[0], map(choice, tokens)))
            _, grid_group, grid_day = numbers
            numbers = None
            entry_rows += 1
            numbered_rows.append((parsed, grid_group or group, grid_day, section, combined, box))
            continue
        if answer_heading and choice_row and not group:
            continue
        if GRID.fullmatch(keys):
            values = list(map(int, tokens))
            if len(values) >= 2 and values == list(range(values[0], values[0] + len(values))):
                numbers = (values, group, day)
                continue
        if group and SERIES.fullmatch(keys) and (group_line or ('section' in (series[-1] if series else {}) and
                series[-1]['section'] == section and series[-1]['group'] == group)):
            digits = [int(char) for char in keys if char in '1234']
            effective = ('grammar' if group <= 3 else 'reading') if combined else section
            if not group_line and series:
                series[-1]['choices'].extend(digits)
            else:
                series.append({'choices': digits, 'section': effective, 'group': group, 'day': day,
                               'page': page, 'box': box})
            entry_rows += 1
            continue
        else:
            parsed = pairs(keys)
        entry_rows += bool(parsed)
        for number, selected in parsed:
            effective = ('grammar' if group <= 3 else 'reading') if combined and group is not None else section
            entries.append({'number': number, 'choice': selected, 'section': effective, 'group': group,
                            'day': day, 'page': page, 'box': box})
    for parsed, grid_group, grid_day, grid_section, grid_combined, box in numbered_rows:
        effective = ('grammar' if grid_group <= 3 else 'reading') if grid_combined and grid_group is not None else grid_section
        for number, selected in parsed:
            entries.append({'number': number, 'choice': selected, 'section': effective, 'group': grid_group,
                            'day': grid_day, 'page': page, 'box': box})
    # A title or a strongly numeric continuation distinguishes a key from ordinary answer choices.
    if not standalone and (not heading and (not continuation or len(entries) < 4 or entry_rows * 2 < len(lines)) or
                           heading and marker_y is None):
        entries = []
        series = []
    return {'entries': entries, 'series': series, 'detected': heading, 'markerY': marker_y, 'session': session}


def glyph_shape(mask):
    import cv2
    import numpy as np

    points = cv2.findNonZero(mask)
    if points is None:
        return None
    x, y, w, h = cv2.boundingRect(points)
    glyph = cv2.resize(mask[y:y+h, x:x+w].astype('float32'), (20, 32), interpolation=cv2.INTER_AREA)
    return cv2.GaussianBlur(glyph, (3, 3), 0), w / h


@lru_cache(maxsize=1)
def digit_templates():
    import cv2
    import numpy as np
    from PIL import Image, ImageDraw, ImageFont

    windows = Path(os.environ.get('WINDIR', 'C:/Windows')) / 'Fonts'
    linux = Path('/usr/share/fonts/truetype')
    fonts = [windows / name for name in ('times.ttf', 'timesbd.ttf', 'arial.ttf', 'arialbd.ttf',
             'cambria.ttc', 'calibri.ttf', 'msgothic.ttc', 'msmincho.ttc', 'meiryo.ttc')]
    fonts.extend(linux / name for name in ('liberation2/LiberationSerif-Regular.ttf',
                 'liberation2/LiberationSerif-Bold.ttf', 'dejavu/DejaVuSans.ttf', 'dejavu/DejaVuSerif.ttf'))
    loaded = [ImageFont.truetype(str(path), 52) for path in fonts if path.is_file()]
    templates = []
    for number in range(10):
        for font in loaded:
            bitmap = Image.new('L', (80, 80))
            ImageDraw.Draw(bitmap).text((40, 40), str(number), 255, font=font, anchor='mm')
            templates.append((number, *glyph_shape((np.asarray(bitmap) > 112).astype('uint8'))))
        for style in (cv2.FONT_HERSHEY_SIMPLEX, cv2.FONT_HERSHEY_COMPLEX, cv2.FONT_HERSHEY_TRIPLEX):
            for thickness in (2, 4):
                bitmap = np.zeros((80, 80), 'uint8')
                cv2.putText(bitmap, str(number), (12, 63), style, 2, 1, thickness)
                templates.append((number, *glyph_shape(bitmap)))
    return templates


def grid_number(crop, answer=False):
    import cv2
    import numpy as np

    if not crop.size:
        return None
    mask = (crop < 175).astype('uint8')
    _, components, stats, _ = cv2.connectedComponentsWithStats(mask)
    glyphs = sorted((x, y, w, h, label) for label, (x, y, w, h, area) in enumerate(stats[1:], 1)
                    if area >= 9 and .22*crop.shape[0] <= h <= .94*crop.shape[0] and w >= 3)
    if len(glyphs) >= 3:
        # A label printed as (14): its brackets are narrower and taller than the digits inside.
        inner = max(h for _, _, _, h, _ in glyphs[1:-1])
        if all(w < .55*h and h > 1.1*inner for _, _, w, h, _ in (glyphs[0], glyphs[-1])):
            glyphs = glyphs[1:-1]
    if not 1 <= len(glyphs) <= 3:
        return None
    result = 0
    for x, y, w, h, label in glyphs:
        glyph, aspect = glyph_shape((components[y:y+h, x:x+w] == label).astype('uint8'))
        scores = {}
        for digit, template, ratio in digit_templates():
            if answer and digit not in (1, 2, 3, 4):
                continue
            score = np.square(glyph - template).mean() + .12 * abs(aspect - ratio)
            scores[digit] = min(score, scores.get(digit, float('inf')))
        best, second = sorted(scores, key=scores.get)[:2]
        if scores[best] > .24 or scores[second] - scores[best] < .004:
            return None
        result = 10*result + best
    return result


def scan_grid(gray, lines, page):
    import cv2
    import numpy as np

    height, width = gray.shape
    # Scanned keys print light grey rules: 110 breaks them into pieces.
    ink = (gray < 150).astype('uint8')
    h_lines = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((1, max(20, width//10)), np.uint8))

    def centers(flagged):
        edges = np.flatnonzero(np.diff(np.r_[False, flagged, False]))
        return [int((start+end-1)//2) for start, end in zip(edges[::2], edges[1::2])]

    horizontal = centers(h_lines.sum(axis=1) > .18*width)
    if len(horizontal) < 3:
        return []
    row_height = np.quantile(np.diff(horizontal), .35)
    v_lines = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((max(12, round(row_height*.94)), 1), np.uint8))
    vertical = centers(v_lines.sum(axis=0) > .08*height)
    if len(vertical) < 4:
        return []
    headers = [(value, box) for value, box in lines if box and box[1] <= horizontal[0] + .06*height]
    labels = {name for name, pattern in SECTIONS.items() if any(re.search(pattern, value, re.I) for value, _ in headers)}
    if not labels:
        return []
    # Cell borders: a shorter kernel keeps a light, broken rule that the page-wide line map loses.
    borders = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((1, max(20, width//40)), np.uint8))
    def horizontal_edge(y, left, right):
        return right > left and borders[max(0, y-4):y+5, left:right].any(axis=0).mean() >= .64

    group_rows = [(int(match[1]), round((box[1]+box[3])/2))
                  for value, box in lines if box and (match := GROUP.match(value))]
    bands = []
    for top, bottom in zip(horizontal, horizontal[1:]):
        if not .018*height <= bottom-top <= .15*height:
            continue
        edges = [x for x in vertical if v_lines[top+4:bottom-4, max(0,x-3):x+4].any(axis=1).mean() >= .69]
        # A doubled rule gives two centres a few pixels apart: keep the first.
        edges = [x for i, x in enumerate(edges) if not i or x - edges[i-1] > .01*width]
        cells = [(left, top, right, bottom) for left,right in zip(edges, edges[1:])
                 if .025*width < right-left < .20*width and horizontal_edge(top, left+5, right-5)
                 and horizontal_edge(bottom, left+5, right-5)]
        if len(cells) > 2:
            # A border too faint to detect merges neighbours: split a cell that spans whole cell widths.
            unit = float(np.median([right-left for left, _, right, _ in cells]))
            split = []
            for left, _, right, _ in cells:
                count = round((right-left) / unit)
                if count > 1 and abs((right-left) - count*unit) < .12*unit:
                    split.extend((round(left + k*(right-left)/count), top, round(left + (k+1)*(right-left)/count), bottom)
                                 for k in range(count))
                else:
                    split.append((left, top, right, bottom))
            cells = split
        if len(cells) > 1:
            bands.append(cells)
    headings = sorted((box[1], name) for value, box in lines if box and len(value) <= 16
                      for name, pattern in SECTIONS.items() if re.search(pattern, value, re.I))
    current = next(iter(labels)) if len(labels) == 1 else ('grammar' if labels == {'grammar', 'reading'} else None)
    emitted = False
    entries = []
    previous = None
    index = 0
    while index + 1 < len(bands):
        questions, answers = bands[index:index+2]
        # Keep the columns both rows share: a faint border can drop a cell from one row only.
        pairs = [(question, answer) for question in questions for answer in answers
                 if abs(question[0]-answer[0]) <= .01*width and abs(question[2]-answer[2]) <= .01*width]
        if questions[0][3] != answers[0][1] or len(pairs) < 2:
            index += 1
            continue
        questions, answers = [question for question, _ in pairs], [answer for _, answer in pairs]
        top, mid, low = questions[0][1], questions[0][3], answers[0][3]
        def digits(cells, answer=False):
            return [grid_number(gray[y+5:end-5, left+round((right-left)*.18):right-round((right-left)*.18)], answer)
                    for left, y, right, end in cells]
        all_numbers, all_options = digits(questions), digits(answers, True)
        # One printed row can hold several groups, each after its own 問題 label cell: split at the gaps.
        # Place each cell by geometry, so a cell lost to a faint border does not shift the numbers after it.
        pitch = float(np.median([right-left for left, _, right, _ in questions]))
        slots = [round((cell[0] - questions[0][0]) / pitch) for cell in questions]
        # One printed row can hold several groups, each after its own 問題 label: the slot-to-number offset changes.
        runs = []
        for position, (slot, value) in enumerate(zip(slots, all_numbers)):
            delta = None if value is None else value - slot
            if runs and (delta is None or delta == runs[-1]['delta'] or runs[-1]['delta'] is None) and                     slot - slots[runs[-1]['cells'][-1]] == 1:
                runs[-1]['cells'].append(position)
                runs[-1]['delta'] = runs[-1]['delta'] if delta is None else delta
            elif runs and delta is not None and delta == runs[-1]['delta']:
                runs[-1]['cells'].append(position)
            else:
                runs.append({'delta': delta, 'cells': [position]})
        runs = [run for run in runs if run['delta'] is not None]
        row_groups = [int(match[1]) for value, box in sorted(lines, key=lambda line: line[1][0] if line[1] else 0)
                      if box and top <= (box[1]+box[3])/2 < low for match in GROUP.finditer(value)]
        if len(row_groups) < 2:
            # Only a second 問題 label in the row can start a new group: a disagreeing cell is a misread digit.
            deltas = Counter(value - slot for slot, value in zip(slots, all_numbers) if value is not None)
            runs = [{'delta': deltas.most_common(1)[0][0], 'cells': list(range(len(questions)))}] if deltas else []
        if previous and top != previous['bottom']:
            above = [name for y, name in headings if previous['bottom'] <= y < top]
            if above:
                current, emitted = above[-1], False
        elif previous is None and (above := [name for y, name in headings if y < top]):
            current = above[-1]
        consumed = False
        for part, run in enumerate(runs):
            cells = run['cells']
            numbers = [all_numbers[position] for position in cells]
            support = sum(value == run['delta'] + slots[position] for position, value in zip(cells, numbers))
            first = run['delta'] + slots[cells[0]]
            if support < max(2, (len(numbers)+1)//2) or support <= sum(value is not None for value in numbers)-support or first < 1:
                continue
            group = row_groups[part] if len(row_groups) == len(runs) else None
            if group is None and len(runs) == 1:
                left = answers[0][0]
                group_edges = [y for y in horizontal if horizontal_edge(y, max(0, left-round((answers[0][2]-left)*.78)), left-9)]
                group_span = next(((a,b) for a,b in zip(group_edges, group_edges[1:]) if a <= top < low <= b), None)
                group = next((group for group, y in group_rows if (group_span or (top, low))[0] <= y <
                              (group_span or (top, low))[1]), None)
                if group is None and previous and top == previous['bottom'] and first == previous['next']:
                    group = previous['group']
                if group is None and group_span:
                    # A group column with a full border provides a stable row order even when its Japanese label is faint.
                    spans = [(a,b) for a,b in zip(group_edges, group_edges[1:]) if b-a >= 2*(mid-top)-5]
                    group = 1 + spans.index(group_span) if group_span in spans else None
            if group is None:
                continue
            if first == 1 and group == 1 and emitted and current in SECTION_ORDER[:-1]:
                # Numbering restarts at 問題1 without a readable heading: the next section has begun.
                current, emitted = SECTION_ORDER[SECTION_ORDER.index(current) + 1], False
            consumed = True
            emitted = True
            last = run['delta'] + slots[cells[-1]]
            previous = {'bottom': low, 'next': last + 1, 'group': group}
            # N3 prints 読解 on the grammar paper: 問題1-3 are grammar, 問題4-7 reading, whichever heading is nearer.
            section = ('reading' if group >= 4 else 'grammar') if current in ('grammar', 'reading') else current
            for position in cells:
                if all_options[position] in (1,2,3,4):
                    entries.append({'section': section, 'group': group, 'day': None,
                                    'number': run['delta'] + slots[position], 'choice': all_options[position],
                                    'page': page, 'box': list(answers[position])})
        index += 2 if consumed else 1
    return entries


def word_lines(source):
    if source.suffix == '.txt':
        content = source.read_text(encoding='utf-8')
        return [(line, None) for line in content.splitlines()]
    namespace = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
    with ZipFile(source) as archive:
        part = archive.getinfo('word/document.xml')
        if part.file_size > 4 * 1024 * 1024:
            raise ValueError('Tệp Word chứa quá nhiều dữ liệu văn bản.')
        root = ElementTree.fromstring(archive.read(part))
    body = root.find(namespace + 'body')
    if body is None:
        raise ValueError('Không tìm thấy nội dung trong tệp Word.')
    lines = []
    for block in body:
        if block.tag == namespace + 'tbl':
            for row in block.findall(namespace + 'tr'):
                cells = [''.join(node.text or '' for node in cell.iter(namespace + 't'))
                         for cell in row.findall(namespace + 'tc')]
                lines.append((' | '.join(cells), None))
        elif block.tag == namespace + 'p':
            lines.append((''.join(node.text or '' if node.tag == namespace + 't' else '\t'
                                  for node in block.iter() if node.tag in (namespace+'t', namespace+'tab')), None))
    return lines
