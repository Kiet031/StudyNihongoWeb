import base64
from collections import Counter
from contextlib import contextmanager
from difflib import SequenceMatcher
from io import BytesIO
from itertools import groupby
import json
from pathlib import Path
import re
import sys

import cv2
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError
import pymupdf
from yaml import safe_load
from layout import ExamLayout, hinted_choices, normalized, page_rows, reconcile_numbers, section_heading, union
from ensemble import merge_runs
from answer_keys import key_lines, parse_key, scan_grid, word_lines
from visual import annotate_rows, attach_listening_visuals, crop_image


QUESTION = re.compile(r'^[\[【(]?\s*(\d{1,3})\s*[)\].、:】-]')
GROUP = re.compile(r'^問題\s*(\d+)')
CHOICE = re.compile(r'(?:^|(?<=[\s。]))([1-4])\s*[.、)．:：]?\s*(?=[^\d\s])')
JAPANESE = re.compile(r'[\u3040-\u30ff\u3400-\u9fff]')


class DocumentError(Exception):
    pass


def pdf_image(page):
    scale = min(260 / 72, 4200 / max(page.rect.width, page.rect.height))
    pixmap = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csRGB, alpha=False)
    return Image.frombytes('RGB', (pixmap.width, pixmap.height), pixmap.samples), scale


def text_layer(page, scale, *, for_answers=False):
    blocks = []
    for block in page.get_text('dict', flags=pymupdf.TEXTFLAGS_DICT & ~pymupdf.TEXT_PRESERVE_IMAGES)['blocks']:
        for line in block.get('lines', []):
            text = ''.join(span['text'] for span in line['spans']).strip()
            if text:
                bbox = pymupdf.Rect(line['bbox']) * page.rotation_matrix
                blocks.append({'text': text, 'box': [round(point * scale) for point in bbox]})
    joined = ''.join(block['text'] for block in blocks)
    return blocks if (for_answers or len(JAPANESE.findall(joined)) >= 50) and '\ufffd' not in joined else []


def pdf_key_blocks(page, scale):
    return [{'text': word[4], 'box': [round(point * scale) for point in pymupdf.Rect(word[:4]) * page.rotation_matrix]}
            for word in page.get_text('words')]


def pdf_pages(pdf, first, last):
    for number in range(first, last + 1):
        page = pdf[number - 1]
        image, scale = pdf_image(page)
        yield {'number': number, 'image': image, 'blocks': text_layer(page, scale), 'kind': 'questions',
               'keyBlocks': pdf_key_blocks(page, scale)}


@contextmanager
def prepare(source, first, last, answer):
    if source.suffix == '.pdf':
        try:
            with pymupdf.open(source, filetype='pdf') as pdf:
                if pdf.needs_pass or (pdf.metadata.get('encryption') and not pdf.permissions & pymupdf.PDF_PERM_COPY):
                    raise DocumentError('PDF đang khóa hoặc hạn chế sao chép. Hãy dùng bản được phép trích xuất.')
                total_pages = len(pdf)
                end = total_pages if last is None else last
                if not first <= end <= total_pages or (answer and answer + 1 > total_pages):
                    raise DocumentError(f'Tài liệu có {total_pages} trang. Kiểm tra trang quét và trang hiệu chỉnh ngay sau bảng đáp án.')
                sheet = calibration = None
                if answer:
                    sheet = {'number': answer, 'image': pdf_image(pdf[answer - 1])[0], 'blocks': [], 'kind': 'answers'}
                    calibration = pdf_image(pdf[answer])[0]
                yield total_pages, pdf_pages(pdf, first, end), sheet, calibration, pdf
                return
        except (pymupdf.FileDataError, pymupdf.EmptyFileError) as error:
            raise DocumentError('Không thể mở PDF này. Hãy kiểm tra tệp gốc.') from error

    try:
        with Image.open(source, formats=['JPEG', 'PNG', 'WEBP']) as image:
            if image.width * image.height > 24_000_000:
                raise DocumentError('Ảnh quá lớn. Giới hạn là 24 megapixel.')
            corrected = ImageOps.exif_transpose(image).convert('RGBA')
            corrected.thumbnail((4200, 4200))
            base = Image.new('RGB', corrected.size, 'white')
            base.paste(corrected, mask=corrected.getchannel('A'))
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise DocumentError('Không đọc được ảnh. Hãy chọn JPG, PNG hoặc WebP hợp lệ.') from error
    yield 1, iter([{'number': 1, 'image': base, 'blocks': [], 'kind': 'questions'}]), None, None, None


def region_page(page, box):
    """Keeps only the chosen box of a page (plus a small margin for furigana and underlines) at full resolution.
    The page keeps its size, so every box the scan reports is already in the page's coordinates."""
    image = page['image']
    if (not isinstance(box, list) or len(box) != 4 or not all(isinstance(value, int) for value in box)):
        raise DocumentError('Vùng chọn không hợp lệ.')
    left, top, right, bottom = box
    if not (0 <= left < right <= image.width and 0 <= top < bottom <= image.height):
        raise DocumentError(f'Vùng chọn nằm ngoài trang ({image.width}×{image.height}).')
    if right - left < 24 or bottom - top < 24:
        raise DocumentError('Vùng chọn quá nhỏ.')
    pad = max(8, round(max(image.width, image.height) * .008))
    bounds = (max(0, left - pad), max(0, top - pad), min(image.width, right + pad), min(image.height, bottom + pad))
    kept = Image.new('RGB', image.size, 'white')
    kept.paste(image.crop(bounds), bounds[:2])

    def inside(block):
        x, y = (block['box'][0] + block['box'][2]) / 2, (block['box'][1] + block['box'][3]) / 2
        return bounds[0] <= x <= bounds[2] and bounds[1] <= y <= bounds[3]
    return {**page, 'image': kept, 'blocks': [block for block in page['blocks'] if inside(block)], 'keyBlocks': []}


def text_blocks(lines):
    for line in lines:
        if line['text'].strip():
            xs, ys = zip(*line['boundingBox'])
            yield {'text': line['text'], 'box': [min(xs), min(ys), max(xs), max(ys)]}


def find_number_boxes(gray):
    height, width = gray.shape
    contours, _ = cv2.findContours((gray < 145).astype('uint8'), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    return sorted((x, y, w, h) for item in contours for x, y, w, h in [cv2.boundingRect(item)]
                  if .009 * width <= w <= .034 * width and .012 * height <= h <= .032 * height
                  and .45 * h <= w <= 2.4 * h and cv2.contourArea(item) > .65 * w * h)


_loaded = {}   # models stay loaded between the runs of a careful rescan (one process)


def load_models(engine, widths=(256, 768)):
    from parseq import PARSEQ
    classes = safe_load((engine / 'config' / 'NDLmoji.yaml').read_text(encoding='utf8'))['model']['charset_train']
    for width in widths:
        if (engine, width) not in _loaded:
            _loaded[engine, width] = PARSEQ(str(next((engine / 'model').glob(f'parseq-ndl-24x{width}-*.onnx'))), classes)
    return [_loaded[engine, width] for width in widths]


def whole_pdf_detector(engine):
    from deim import DEIM
    if (engine, 'deim') not in _loaded:
        _loaded[engine, 'deim'] = DEIM(str(engine / 'model' / 'deim-s-1024x1024.onnx'), str(engine / 'config' / 'ndl.yaml'),
                                       score_threshold=0.2, conf_threshold=0.25, iou_threshold=0.2)
    return _loaded[engine, 'deim']


def page_recognizers(engine, reader=None):
    """The three line recognizers (short, mid, long lines), or one of them for every line when `reader` forces it."""
    recognizers = load_models(engine, (256, 384, 768))
    return [recognizers[(256, 384, 768).index(reader)]] * 3 if reader else recognizers


def recognize_pdf_page(page, detector, recognizers, work):
    from ocr import _run_ocr_on_image_array
    data = _run_ocr_on_image_array(detector, *recognizers, f"page-{page['number']}.png",
                                   np.asarray(page['image']), str(work))
    page['blocks'].extend(text_blocks(data['json_lines']))


def preceding_section(pdf, first, detector, recognizers, work):
    group = None
    for number in range(first - 1, max(0, first - 9), -1):
        source = pdf[number-1]
        width = source.rect.width
        blocks = text_layer(source, 1)
        if not blocks:
            image, _ = pdf_image(source)
            raster = {'number': number, 'image': image, 'blocks': []}
            recognize_pdf_page(raster, detector, recognizers, work)
            width, blocks = image.width, raster['blocks']
        for block in sorted(blocks, key=lambda item: item['box'][1], reverse=True):
            line = normalized(block['text'])
            if section := section_heading(line, block['box'], width):
                return section, group
            if group is None and (match := GROUP.match(line)):
                group = int(match[1])
    return None, None


def recognize_key_image(page, detector, recognizers, work):
    image = page['image']
    tile = round(image.width * .70)
    if image.height <= tile * 1.6:
        recognize_pdf_page(page, detector, recognizers, work)
        return
    candidates = []
    for start in range(0, image.height, round(tile * .45)):
        end = min(image.height, start + tile)
        crop = {'image': image.crop((0, start, image.width, end)), 'blocks': [], 'number': page['number']}
        recognize_pdf_page(crop, detector, recognizers, work)
        for block in crop['blocks']:
            left, top, right, bottom = block['box']
            margin = min(top if start else tile, end-start-bottom if end < image.height else tile)
            if margin >= 5:
                candidates.append((margin, {'text': block['text'], 'box': [left, top+start, right, bottom+start]}))
        if end == image.height:
            break
    for _, block in sorted(candidates, key=lambda candidate: candidate[0], reverse=True):
        left, top, right, bottom = block['box']
        if any((min(right, other[2])-max(left, other[0])) > .63 * min(right-left, other[2]-other[0]) and
               (min(bottom, other[3])-max(top, other[1])) > .63 * min(bottom-top, other[3]-other[1])
               for other in (item['box'] for item in page['blocks'])):
            continue
        page['blocks'].append(block)


def read_crop(gray, model, margin=0):
    points = cv2.findNonZero((gray < 147).astype('uint8')) if gray.size else None
    if points is None:
        return ''
    x, y, w, h = cv2.boundingRect(points)
    line = gray[y:y+h, x:x+w]
    pad = max(margin, round((1.6 * h - w) / 2))
    if pad > 0:
        line = cv2.copyMakeBorder(line, 0, 0, pad, pad, cv2.BORDER_CONSTANT, value=255)
    return model.read(cv2.cvtColor(line, cv2.COLOR_GRAY2BGR)).strip()


def group_at(blocks, y, inherited):
    for block in sorted(blocks, key=lambda value: value['box'][1]):
        if block['box'][1] > y:
            break
        if match := GROUP.match(normalized(block['text'])):
            inherited = int(match[1])
    return inherited


def detect_profile(page, inherited):
    for block in page['blocks']:
        value = normalized(block['text']).replace(' ', '')
        if match := re.search(r'(202[01])年12月', value):
            return match[1]
        if re.fullmatch(r'第\d+日', value):
            return 'workbook'
    return inherited


def annotate(page, group, label, prompt, choices, box):
    return {'page': page, 'group': group, 'number': None, 'printedNumber': label, 'prompt': prompt,
            'choices': [{'id': index, 'text': text} for index, text in enumerate(choices, 1)],
            'correctChoice': None, 'sourceBox': box, 'reviewStatus': 'needs_review', 'reviewFlags': []}


def workbook_questions(page, gray, models, inherited_group):
    height, width = gray.shape
    short, long = models
    output = []
    anchors = [(read_crop(gray[y+4:y+h-4, x+4:x+w-4], short, 7), x+w, y, h)
               for x, y, w, h in find_number_boxes(gray) if .065 < x/width < .145]
    for label, x, y, h in sorted(anchors, key=lambda anchor: anchor[2]):
        group = group_at(page['blocks'], y, inherited_group)
        if group not in (1, 2):
            continue
        prompt_x, option_y = x+4, y + round(height*.039)
        lanes = tuple(x/width + offset for offset in (0, .191, .381, .572))
        row_height = round(height*.020)
        prompt = read_crop(gray[max(0, y-5):y+h+8, prompt_x:round(width*.87)], long)
        if not JAPANESE.search(prompt):
            continue
        choices = []
        for lane in lanes:
            begin = round(width*(lane+.016))
            end = round(width*(lane+.165))
            choices.append(read_crop(gray[option_y:option_y+row_height, begin:end], short))
        if sum(bool(choice) for choice in choices) >= 2:
            box = [max(0, round(width*.065)), max(0, y-24), round(width*.91), min(height, option_y+row_height+5)]
            output.append(annotate(page['number'], group, label, prompt, choices, box))
    return output


def parse_lines(page, inherited_group):
    candidates, current = [], None
    for line in sorted(page['blocks'], key=lambda row: (row['box'][1], row['box'][0])):
        text = normalized(line['text'])
        x, y, right, bottom = line['box']
        number = QUESTION.match(text)
        if number and JAPANESE.search(text[number.end():]) and (int(number[1]) > 4 or current is None or current['choices'][3]):
            current = {'label': number[1], 'prompt': text[number.end():].strip(), 'choices': ['', '', '', ''], 'box': [x, y, right, bottom]}
            candidates.append(current)
            continue
        if current is None:
            continue
        matches = list(CHOICE.finditer(text))
        for index, match in enumerate(matches):
            end = matches[index+1].start() if index+1 < len(matches) else len(text)
            current['choices'][int(match[1])-1] = text[match.end():end].strip()
            current['box'][2] = max(current['box'][2], right)
            current['box'][3] = max(current['box'][3], bottom)
    return [annotate(page['number'], group_at(page['blocks'], row['box'][1], inherited_group),
                     row['label'], row['prompt'], row['choices'], row['box'])
            for row in candidates if sum(bool(choice) for choice in row['choices']) >= 2]


def digit_glyph(gray, box):
    x, y, w, h = box
    crop = (gray[y-4:y+h+4, x+w+8:x+w+int(gray.shape[1]*.036)] < 145).astype('uint8')
    count, labels, stats, _ = cv2.connectedComponentsWithStats(crop)
    if count <= 1:
        return None
    index = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    x, y, w, height, area = stats[index]
    if area < 25 or height < h*.45:
        return None
    return cv2.resize((labels[y:y+height, x:x+w] == index).astype('float32'), (20, 28), interpolation=cv2.INTER_AREA)


def workbook_answers(sheet, calibration):
    # The tested first key has two days in six columns. Its following page supplies the same-font digits.
    ref = np.asarray(calibration.convert('L'))
    h, w = ref.shape
    sample_boxes = sorted((box for box in find_number_boxes(ref) if .12 <= box[0]/w <= .14 and .16 < box[1]/h < .37), key=lambda box: box[1])
    if len(sample_boxes) != 8:
        return {}
    samples = [(label, digit_glyph(ref, box)) for label, box in zip((3, 4, 1, 1, 4, 2, 3, 2), sample_boxes)]
    gray = np.asarray(sheet.convert('L'))
    h, w = gray.shape
    starts = (.067, .202, .337, .472, .607, .741)
    columns = (((1, .164), (9, .424), (15, .633)), ((26, .164), (31, .345), (36, .529)), ((49, .164), (54, .346)))
    groups = ((1, 2, 3), (4, 5, 6), (7, 8))
    answers = {}
    for x, y, width, height in find_number_boxes(gray):
        lane = min(range(6), key=lambda index: abs(x/w-starts[index]))
        row = y/h + (.002 if lane >= 3 else 0)
        if lane >= 3 or abs(x/w-starts[lane]) > .007 or not .157 <= row <= .9:
            continue
        index = max((index for index, (_, base) in enumerate(columns[lane]) if row >= base-.008), default=-1)
        if index < 0:
            continue
        first, base = columns[lane][index]
        offset = round((row-base)/.02605)
        glyph = digit_glyph(gray, (x, y, width, height))
        if abs(row-base-offset*.02605) > .006 or glyph is None:
            continue
        distance, digit = min((np.mean(np.abs(glyph-template)), label) for label, template in samples if template is not None)
        if distance <= .28:
            answers[(groups[lane][index], first+offset)] = (digit, [x, y, x+width+int(w*.036), y+height])
    return answers


def assign_numbers(records, whole_pdf=False):
    if whole_pdf:
        sequences = ((group, list(rows)) for group, rows in groupby(records, key=lambda row: row['group']))
    else:
        by_group = {}
        for record in records:
            by_group.setdefault(record['group'], []).append(record)
        sequences = by_group.items()
    for scope, (group, sequence) in enumerate(sequences, 1):
        if whole_pdf:
            for record in sequence:
                record['numberingScope'] = scope
        if group is None:
            continue
        labels = [normalized(record['printedNumber']).rstrip('.,)') for record in sequence]
        offsets = Counter(int(label)-index for index, label in enumerate(labels) if label.isdecimal() and 0 <= int(label)-index <= 100)
        first = offsets.most_common(1)[0][0] if offsets else 1
        # A recognized opening group and a long run of cells disambiguate the first worksheet page.
        if group == 1 and len(sequence) == 8 and 1 in offsets:
            first = 1
        for index, (record, label) in enumerate(zip(sequence, labels)):
            record['number'] = first + index
            if label != str(record['number']):
                record['reviewFlags'].append('check_number')
    for record in records:
        if record['number'] is None:
            record['reviewFlags'].append('check_number')


def page_result(page):
    image = page.pop('image')
    buffer = BytesIO()
    image.save(buffer, 'JPEG', quality=82, optimize=True)
    return {**page, 'width': image.width, 'height': image.height,
            'preview': 'data:image/jpeg;base64,' + base64.b64encode(buffer.getvalue()).decode('ascii')}


def suppress_light_marks(gray):
    # Keep dark strokes and attenuate the light diagonal overprint on this exam.
    return np.minimum(gray.astype('uint16') * 255 // 190, 255).astype('uint8')


def attach_question_frames(gray, rows, short, long):
    height, width = gray.shape
    ink = (gray < 145).astype('uint8')
    contours, _ = cv2.findContours(ink, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    frames = set()
    for contour in contours:
        x, y, w, h = cv2.boundingRect(contour)
        if not (.04 < x/width < .155 and .012 < w/width < .059 and .012 < h/height < .033):
            continue
        border = ink[y:y+h, x:x+w]
        if min(border[:3].max(axis=0).mean(), border[-3:].max(axis=0).mean(),
               border[:, :3].max(axis=1).mean(), border[:, -3:].max(axis=1).mean()) < .55:
            continue
        # Frames at the page margin (2019 papers): only a drawn rectangle, not a circled ① of a notice, has ink at all corners.
        if x/width <= .105 and not all(corner.max() for corner in (border[:4, :4], border[:4, -4:], border[-4:, :4], border[-4:, -4:])):
            continue
        center = y + h / 2
        nearby = [row for row in rows if abs((row['box'][1] + row['box'][3])/2 - center) < height * .012
                  and x - width * .01 < row['box'][0] < x + w + width * .045]
        if not nearby:
            # A cloze question's frame stands alone on its line and OCR may emit no text for it.
            after = ink[y:y+h, x+w+round(width*.01):x+w+round(width*.3)]
            glyphs = gray[y+round(h*.15):y+h-round(h*.15), x+round(w*.09):x+w-round(w*.09)]
            label = re.sub(r'\s+', '', normalized(read_crop(glyphs, short, 7))).rstrip('.,)')
            if after.size and after.mean() < .002 and re.fullmatch(r'[1-9][0-9]?', label):
                cell = {'text': label, 'box': [x, y, x+w, y+h]}
                row = {'text': label, 'box': [x, y, x+w, y+h], 'cells': [cell], 'raw_cells': [cell],
                       'frame': {'label': label, 'box': [x, y, x+w, y+h], 'prompt': ''}}
                rows.insert(next((index for index, item in enumerate(rows) if item['box'][1] > y), len(rows)), row)
                frames.add(id(row))
            continue
        # A frame set higher than its text (2019) can leave OCR's own read of the number as the nearest row: the text
        # line is the question; re-reading beside the frame instead would cut through it and add a garbled copy.
        row = min(nearby, key=lambda row: (not JAPANESE.search(row['text']), abs((row['box'][1] + row['box'][3])/2 - center)))
        if id(row) in frames:
            continue
        glyphs = gray[y+round(h*.15):y+h-round(h*.15), x+round(w*.09):x+w-round(w*.09)]
        # Some papers print the number as "15." inside the frame.
        label = re.sub(r'\s+', '', normalized(read_crop(glyphs, short, 7))).rstrip('.,)')
        isolated = next((cell['text'].rstrip('.,)').replace(' ', '') for cell in row['raw_cells']
                         if cell['box'][0] <= x + w and cell['box'][2] <= x + w + width * .008
                         and re.fullmatch(r'[1-9][0-9]?[.),]?', cell['text'].replace(' ', ''))), '')
        line_label = re.match(r'^([1-9][0-9]?)\s*[).,]?(?=[\u3040-\u30ff\u3400-\u9fff])', row['text'])
        if re.fullmatch(r'[1-9][0-9]?', label):
            if isolated and len(isolated) == 2 and label != isolated and w > width * .033:
                # In a wide frame, OCR of the individual number can confirm a two-digit label.
                digits = ''.join(normalized(read_crop(half, short, 11)) for half in np.array_split(glyphs, 2, axis=1))
                if digits == isolated or (line_label and line_label[1] != label and len(label) == 2):
                    label = isolated
        else:
            label = isolated or (line_label[1] if line_label else '')
        if label:
            prompt = None
            if not JAPANESE.search(row['text']) or (
                    row['cells'][0]['box'][0] < x + w and not line_label):
                prompt = read_crop(gray[y:y+h, x+w+round(width*.005):round(width*.91)], long)
            row['frame'] = {'label': label, 'box': [x, y, x+w, y+h], 'prompt': prompt}
            row['box'] = union(row['box'], row['frame']['box'])
            frames.add(id(row))
    # OCR fragments of a frame's number (e.g. "10." or "199") must not become questions of their own.
    boxes = [row['frame']['box'] for row in rows if id(row) in frames]
    rows[:] = [row for row in rows if id(row) in frames or JAPANESE.search(row['text']) or not any(
        left - width * .01 <= row['box'][0] and row['box'][2] <= right + width * .01 and
        row['box'][1] < bottom and row['box'][3] > top for left, top, right, bottom in boxes)]


def reread_slot_rows(gray, rows, model):
    # OCR often drops or garbles the four ★ blanks, so read the text on each side of them separately.
    width = gray.shape[1]
    pad = round(width * .004)
    for row in rows:
        if not row.get('slots'):
            continue
        start, end, _ = row['slots']
        left, top, right, bottom = row['box']
        if frame := row.get('frame'):
            left = frame['box'][2] + pad
        before = normalized(read_crop(gray[top:bottom, left:max(left, start - pad)], model))
        after = normalized(read_crop(gray[top:bottom, end + pad:max(end + pad, right + pad)], model))
        row['slot_parts'] = (before, after)


def verify_choice_crop(crop, content, text, row_height, verifier=None):
    if text == content or not JAPANESE.search(text) or not JAPANESE.search(content) or len(content) > 8:
        return text

    points = cv2.findNonZero((crop < 147).astype('uint8'))
    if points is None:
        return text
    left, _, width, _ = cv2.boundingRect(points)
    compact = ''.join(text.split())
    if len(content) == 1 and len(compact) > 1:
        def hiragana(char):
            return chr(ord(char)-0x60) if 'ァ' <= char <= 'ヶ' else char

        kana = hiragana(content)
        if 'ぁ' <= kana <= 'ゖ' and all(hiragana(char) == kana for char in compact):
            # Isolated shallow kana can be decoded as repeated glyphs.
            return content if width <= 1.3 * row_height else text
    if verifier is not None:
        # Keep line-height and whitespace to give the second read different context.
        pad = max(2, round(.23 * row_height))
        line = cv2.copyMakeBorder(crop[:, left:left+width], pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=255)
        checked = normalized(verifier.read(cv2.cvtColor(line, cv2.COLOR_GRAY2BGR)))
        if checked == content:
            return content
    return text


def reread_option_row(gray, row, choices, short, verifier):
    if len(choices) not in (2, 4):
        return choices
    width = gray.shape[1]
    left, top, right, bottom = row['box']
    if left > width*.153 or right < width*.59:
        return choices
    lane_width = .19 if len(choices) == 4 else .38
    refined = []
    for index, (choice, content) in enumerate(choices):
        start = round(width * (.145 + index * lane_width))
        end = round(width * min(.907, .112 + (index + 1)*lane_width))
        crop = gray[top:bottom, start:end]
        text = normalized(read_crop(crop, short))
        if text.endswith('.') and not content.endswith('.'):
            text = text.rstrip('.')
        text = verify_choice_crop(crop, content, text, bottom-top, verifier)
        if JAPANESE.search(text) and (len(content) < 3 or len(content) * .6 <= len(text) <= len(content) * 1.55 or
                                     (row.get('recover_first') and choice == 1)):
            content = text
        refined.append((choice, content))
    return refined


def reread_vocabulary_grid(gray, row, choices, record, models):
    height, width = gray.shape
    _, y, _, bottom = record['sourceBox']
    if len(choices) != 4 or abs(row['box'][1] - y - .021 * height) > .005 * height:
        return None
    short, long = models
    prompt = read_crop(gray[max(0, y-5):bottom+8, round(width*.158):round(width*.87)], long)
    if JAPANESE.search(prompt):
        if record.get('promptUnderlines') and prompt != record['prompt']:
            offsets = SequenceMatcher(None, record['prompt'], prompt, autojunk=False).get_matching_blocks()
            record['promptUnderlines'] = [[start-a+b, end-a+b] for start, end in record['promptUnderlines']
                                          for a, b, length in offsets if a <= start < end <= a+length]
        record['prompt'] = prompt
    top = y + round(height * .021)
    result = []
    for (choice, content), lane in zip(choices, (.131, .320, .509, .697)):
        crop = gray[top:top+round(height*.020), round(width*(lane+.016)):round(width*(lane+.165))]
        recovered = verify_choice_crop(crop, content, read_crop(crop, short), row['box'][3]-row['box'][1])
        result.append((choice, recovered if JAPANESE.search(recovered) else content))
    return result


def scan(source, output, engine, first, last, profile, answer, region=None, reader=None):
    sys.path.insert(0, str(engine))
    whole_pdf = last is None
    models = None
    underline_models = {}
    detector = None
    layout = ExamLayout()
    records = []
    result_pages = []
    group = None
    detected = False
    key_entries = []
    key_series = []
    checked = set()
    session = None
    continuation = False
    active_profile = None if profile == 'auto' else profile

    def read_underline(glyphs, alternate=False):
        # alternate: a second opinion from the 384 model when the first read is not in the line.
        wide = 'alternate' if alternate else glyphs.shape[1] > 15 * glyphs.shape[0]
        if wide not in underline_models:
            underline_models[wide] = (load_models(engine, (384,))[0] if alternate else
                                      models[int(wide)] if models else load_models(engine, (768 if wide else 256,))[0])
        if active_profile == '2021':
            glyphs = suppress_light_marks(glyphs)
        return normalized(read_crop(glyphs, underline_models[wide]))

    if region:
        # A region rescan has no heading above it: the admin's page gives the part and group it belongs to.
        if region.get('section') in ('vocabulary', 'grammar', 'reading', 'listening'):
            layout.section = region['section']
            layout.section_runs.append({'section': region['section'], 'page': first, 'groups': []})
        if isinstance(region.get('group'), int) and 1 <= region['group'] <= 100:
            layout.next_group(region['group'])
            group = region['group']
    with prepare(source, first, last, answer) as (total_pages, pages, sheet, calibration, pdf):
        if whole_pdf:
            report_progress(0, total_pages)
        for page in pages:
            if region:
                page = region_page(page, region['box'])
            page_number = page['number']
            key_blocks = page.pop('keyBlocks', [])
            key = parse_key(key_lines(key_blocks), page_number, continuation=continuation)
            if (key['entries'] or key['series']) and not page['blocks']:
                page['blocks'] = text_layer(pdf[page_number-1], page['image'].width / pdf[page_number-1].rect.width,
                                            for_answers=True)
            page['engine'] = 'pdf_text' if page['blocks'] else 'ndlocr'
            gray = None
            if page['engine'] == 'ndlocr':
                if detector is None:
                    detector = whole_pdf_detector(engine)
                    recognizers = page_recognizers(engine, reader)
                    models = recognizers[0], recognizers[2]
                gray = np.asarray(page['image'].convert('L'))
                recognize_pdf_page(page, detector, recognizers, output.parent)
            if not key['entries'] and not key['series']:
                ocr_key = parse_key(key_lines(page['blocks']), page_number, continuation=continuation)
                if gray is not None and (ocr_key['detected'] or ocr_key['session'] or continuation):
                    grid = scan_grid(gray, key_lines(page['blocks']), page_number)
                    if len(grid) >= 6:
                        ocr_key.update(entries=grid, series=[], detected=True,
                                       markerY=ocr_key['markerY'] if ocr_key['markerY'] is not None else 0)
                if ocr_key['detected'] or ocr_key['entries'] or ocr_key['series'] or not key['detected']:
                    key = ocr_key
            detected |= key['detected'] or bool(key['entries'] or key['series'])
            continuation = bool(key['entries'] or key['series'])
            key_entries.extend(key['entries'])
            key_series.extend(key['series'])
            session = session or key['session']
            checked.add(page_number)
            if continuation:
                original_blocks = page['blocks']
                page['blocks'] = [block for block in original_blocks if key['markerY'] is not None and
                                  block['box'][1] < key['markerY']]
                if not any(re.match(r'^問題|^\d{1,3}[).]', normalized(block['text'])) for block in page['blocks']):
                    page['kind'] = 'answers'
            if profile == 'auto':
                active_profile = detect_profile(page, active_profile)
            if page['kind'] == 'answers':
                page['blocks'] = original_blocks
            elif answer:
                found = workbook_questions(page, gray, models, group) if gray is not None else []
                records.extend(found or parse_lines(page, group))
                group = group_at(page['blocks'], page['image'].height, group)
            else:
                rows = list(page_rows({**page, 'height': page['image'].height, 'width': page['image'].width}))
                if (pdf is not None and not region and page_number == first and first > 1 and not any(
                        section_heading(row['text'], row['box'], page['image'].width)
                        and row['box'][1] < .30 * page['image'].height for row in rows)):
                    if detector is None:
                        detector = whole_pdf_detector(engine)
                        recognizers = load_models(engine, (256, 384, 768))
                        models = recognizers[0], recognizers[2]
                    section, inherited_group = preceding_section(pdf, first, detector, recognizers, output.parent)
                    if section:
                        layout.section = section
                        layout.next_group(inherited_group)
                        layout.section_runs.append({'section': section, 'page': first, 'groups': []})
                raw_gray = gray
                ink = raw_gray if raw_gray is not None else np.asarray(page['image'].convert('L'))
                annotate_rows(ink, rows, read_underline)
                if gray is not None and active_profile == '2021':
                    gray = suppress_light_marks(gray)
                if gray is not None and active_profile != 'workbook' and layout.section != 'listening':
                    attach_question_frames(gray, rows, *models)
                    reread_slot_rows(gray, rows, models[1])
                def read_choices(row, options, record):
                    if gray is not None and active_profile == '2021' and record['section'] in ('vocabulary', 'grammar'):
                        if record['section'] == 'vocabulary' and record['group'] in (1, 2) and record['page'] == page['number']:
                            calibrated = reread_vocabulary_grid(raw_gray, row, options, record, models)
                            if calibrated:
                                return calibrated
                        verifier = recognizers[1] if record['section'] == 'grammar' else None
                        return reread_option_row(gray, row, options, models[0], verifier)
                    # Only vocabulary and grammar print all four short choices on one line.
                    if (gray is not None and active_profile == '2020' and record['section'] in ('vocabulary', 'grammar')
                            and len(options) < 4 and options[0][0] == 1
                            and re.search(r'[2-4]', ''.join(content for _, content in options))):
                        # Misread markers (e.g. "12." for "2.") leave all four choices in one string: read each lane.
                        lanes = reread_option_row(gray, row, [(index, '') for index in range(1, 5)], models[0], None)
                        # Single-kana choices can defeat a lane read: keep the parsed choice when it is clean.
                        clean = {index: content for index, content in options if not re.search(r'\d', content)}
                        merged = [(index, content if JAPANESE.search(content) else clean.get(index, ''))
                                  for index, content in lanes]
                        if sum(map(bool, (content for _, content in merged))) > len(clean):
                            return merged
                    return options
                layout.read_page(page, active_profile, rows, read_choices)
                if region and region.get('layout') and layout.records and layout.records[-1]['page'] == page_number:
                    # The admin named how the choices are printed: place them by it when the rows split that way.
                    hinted = hinted_choices(rows, region['layout'])
                    if hinted:
                        for choice, text in zip(layout.records[-1]['choices'], hinted):
                            if choice['text'] != text:
                                choice['text'] = text
                                choice.pop('underlines', None)
                if raw_gray is not None:
                    attach_listening_visuals(page, rows, layout.records, lambda crop: read_crop(crop, models[0], 8))
                for passage in layout.passages:
                    if passage['section'] != 'reading' or passage['group'] not in (4, 7) or not passage['sourceRegions']:
                        continue
                    last_region = passage['sourceRegions'][-1]
                    if (last_region['page'] == page['number'] and
                            last_region['box'][3] - last_region['box'][1] > .055 * page['image'].height):
                        passage.setdefault('figures', []).append(crop_image(page, last_region['box']))
            result_pages.append(page_result(page))
            if whole_pdf:
                report_progress(len(result_pages), total_pages)
        if pdf is not None and last is not None and not answer and not region:
            # Keep range scans bounded. Check text on every remaining page and OCR the end of the PDF.
            tail = set(range(max(1, total_pages - 4), total_pages + 1))
            previous_key_page = None
            for number in range(1, total_pages + 1):
                if number in checked:
                    continue
                item = pdf[number-1]
                scale = min(260 / 72, 4200 / max(item.rect.width, item.rect.height))
                blocks = pdf_key_blocks(item, scale)
                continued = previous_key_page == number - 1
                key = parse_key(key_lines(blocks), number, continuation=continued)
                image = None
                if not (key['entries'] or key['series']) and number in tail:
                    if detector is None:
                        detector = whole_pdf_detector(engine)
                        recognizers = load_models(engine, (256, 384, 768))
                    image = pdf_image(item)[0]
                    raster = {'number': number, 'image': image, 'blocks': []}
                    recognize_pdf_page(raster, detector, recognizers, output.parent)
                    blocks = raster['blocks']
                    ocr_key = parse_key(key_lines(blocks), number, continuation=continued)
                    if ocr_key['detected'] or ocr_key['session'] or continued:
                        grid = scan_grid(np.asarray(image.convert('L')), key_lines(blocks), number)
                        if len(grid) >= 6:
                            ocr_key.update(entries=grid, series=[], detected=True)
                    if ocr_key['entries'] or ocr_key['series'] or ocr_key['detected'] or not key['detected']:
                        key = ocr_key
                    checked.add(number)
                detected |= key['detected']
                key_entries.extend(key['entries'])
                key_series.extend(key['series'])
                session = session or key['session']
                if key['entries'] or key['series']:
                    previous_key_page = number
                    checked.add(number)
                    result_pages.append(page_result({'number': number, 'image': image or pdf_image(item)[0],
                                                    'blocks': blocks, 'kind': 'answers', 'engine': 'pdf_text' if image is None else 'ndlocr'}))
    if answer:
        assign_numbers(records, whole_pdf)
    else:
        records = layout.records
        reconcile_numbers(records)
        counts = Counter((record['numberingScope'], record['number']) for record in records)
        for record in records:
            if record['number'] is not None and counts[(record['numberingScope'], record['number'])] > 1:
                record['reviewFlags'].append('duplicate_number')
    answers = workbook_answers(sheet['image'], calibration) if sheet else {}
    for index, record in enumerate(records, 1):
        record['id'] = index
        if record['number'] is None and 'check_number' not in record['reviewFlags']:
            record['reviewFlags'].append('check_number')
        if not record['prompt']:
            record['reviewFlags'].append('check_prompt')
        # 問題1, 2 and 4 of 文字・語彙 always mark their word: none found means the scan or the paper lost it.
        if record.get('section') == 'vocabulary' and record['group'] in (1, 2, 4) and not record.get('promptUnderlines'):
            record['reviewFlags'].append('check_underline')
        if not all(choice['text'] or choice.get('presentation') in ('figure', 'audio') for choice in record['choices']):
            record['reviewFlags'].append('check_choices')
        key = answers.get((record['group'], record['number']))
        if key:
            record['correctChoice'] = key[0]
            record['answerSource'] = {'page': answer, 'box': key[1]}
        else:
            record['reviewFlags'].append('missing_answer')
    if sheet:
        result_pages.append(page_result(sheet))
        checked.add(answer)
    return {'level': 'N3', 'profile': active_profile or 'generic', 'status': 'needs_review',
            'totalPages': total_pages, 'pages': sorted(result_pages, key=lambda page: page['number']),
            'records': records, 'answerCells': len(answers), 'session': session,
            'answerKey': {'entries': [] if answers else key_entries, 'series': [] if answers else key_series,
                          'detected': detected or bool(answers),
                          'checkedPages': len(checked), 'source': 'embedded'},
            'passages': layout.complete_passages(), 'sections': layout.section_runs}


def scan_answer_key(source, output, engine):
    if source.suffix in ('.txt', '.docx'):
        try:
            key = parse_key(word_lines(source), page=None, standalone=True)
        except (ValueError, KeyError, OSError, SyntaxError) as error:
            raise DocumentError('Không đọc được bảng đáp án trong tệp Word.') from error
        return {field: key[field] for field in ('entries', 'series', 'detected', 'session')}
    sys.path.insert(0, str(engine))
    entries = []
    series = []
    detected = False
    detector = None
    session = None
    with prepare(source, 1, None, 0) as (total, pages, _, _, _):
        if total > 32:
            raise DocumentError('Tệp đáp án vượt quá 32 trang. Hãy chỉ tải các trang có đáp án.')
        for page in pages:
            key = parse_key(key_lines(page.pop('keyBlocks', [])), page['number'], standalone=True)
            if not key['entries'] and not key['series']:
                page['blocks'] = []
                if detector is None:
                    detector = whole_pdf_detector(engine)
                    recognizers = load_models(engine, (256, 384, 768))
                recognize_key_image(page, detector, recognizers, output.parent)
                lines = key_lines(page['blocks'])
                ocr_key = parse_key(lines, page['number'], standalone=True)
                grid = scan_grid(np.asarray(page['image'].convert('L')), lines, page['number'])
                if grid:
                    ocr_key.update(entries=grid, series=[], detected=True)
                if ocr_key['entries'] or ocr_key['series'] or not key['detected']:
                    key = ocr_key
            entries.extend(key['entries'])
            series.extend(key['series'])
            detected |= key['detected']
            session = session or key['session']
    return {'entries': entries, 'series': series, 'detected': detected, 'checkedPages': total, 'session': session}


def report_progress(completed, total):
    print('JLPT_PROGRESS ' + json.dumps({'type': 'progress', 'completed': completed, 'total': total}), flush=True)


if __name__ == '__main__':
    source, output, ocr_home, *arguments = sys.argv[1:]
    output = Path(output)
    try:
        engine = Path(ocr_home) / 'src'
        if arguments == ['answer-key']:
            result = scan_answer_key(Path(source), output, engine)
        else:
            first, last, profile, answer, *rest = arguments
            region = json.loads(rest[0]) if rest else None
            if region is not None and (not isinstance(region, dict) or first != last or int(answer)):
                raise DocumentError('Vùng chọn chỉ dùng cho một trang.')
            args = (Path(source), output, engine, int(first), None if last == 'all' else int(last), profile, int(answer), region)
            result = scan(*args)
            if region and region.get('thorough') and result.get('records'):
                # Careful rescan: the same region once more with each recognizer forced, merged part by part.
                runs = [('Tự chọn model', result['records'])]
                for reader, label in ((256, 'Model dòng ngắn'), (384, 'Model dòng vừa'), (768, 'Model dòng dài')):
                    runs.append((label, scan(*args, reader=reader)['records']))
                result['records'] = merge_runs(runs)
    except DocumentError as error:
        result = {'message': str(error)}
    with output.open('w', encoding='utf8') as destination:
        json.dump(result, destination, ensure_ascii=False)
