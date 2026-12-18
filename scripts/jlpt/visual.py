import base64
from io import BytesIO

import cv2
import numpy as np

from layout import GROUP, JAPANESE, normalized, source_region


def crop_image(page, box):
    image = page['image']
    left, top, right, bottom = box
    pad = max(3, round(image.width * .006))
    bounds = [max(0, left-pad), max(0, top-pad), min(image.width, right+pad), min(image.height, bottom+pad)]
    crop = image.crop(bounds)
    crop.thumbnail((1400, 1600))
    buffer = BytesIO()
    crop.save(buffer, 'JPEG', quality=90, optimize=True)
    return {'page': page['number'], 'box': bounds, 'width': crop.width, 'height': crop.height,
            'src': 'data:image/jpeg;base64,' + base64.b64encode(buffer.getvalue()).decode('ascii')}


def horizontal_rules(gray, threshold=151, min_width=.016):
    height, width = gray.shape
    minimum = max(6, round(min_width * width))
    kernel = max(6, round(min(.013, min_width) * width))
    horizontal = cv2.morphologyEx((gray < threshold).astype('uint8'), cv2.MORPH_OPEN,
                                  np.ones((1, kernel), np.uint8))
    contours, _ = cv2.findContours(horizontal, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    return sorted((x, y, x+w, y+h) for contour in contours for x, y, w, h in [cv2.boundingRect(contour)]
                  if h <= .006 * height and w >= minimum)


def underline_words(gray, row, rules, read):
    words = []
    for cell in row['cells']:
        left, top, right, bottom = cell['box']
        height = bottom - top
        if height < 5:
            continue
        letters = ''.join(cell['text'].split())
        for x, y, end, low in rules:
            # .80: a line box can include a taller question-number frame, which lifts its top.
            if not (.80 * height <= y - top <= 1.32 * height and low-y <= max(3, .18*height)
                    and .65 * height <= end-x and left-.12*height <= x < end <= right+.20*height):
                continue
            gap = max(2, round(.085*height))
            # The rule's anti-aliased top row is often left out of its box: it is not a gap row.
            edge = int((gray[y-1, x:end] < 145).mean() > .13)
            # Letter strokes can also look horizontal. A printed underline has a gap above it.
            if ((gray[y-gap-edge:y-edge, x:end] < 145).mean(axis=1) > .13).any():
                continue
            # ...and lies below the neighbouring glyphs, unlike the base stroke of 辶 in 運 or 週.
            ink = gray[top:y, left:right] < 145
            for start, _, stop, _ in rules:
                ink[:, max(0, start-left):max(0, stop-left)] = False
            text_rows = np.flatnonzero(ink.mean(axis=1) > .01)
            if text_rows.size and top + text_rows[-1] > y - 3:
                continue
            top_glyph = max(0, min(top-2, y-round(1.12*height)))
            glyphs = gray[top_glyph:y-gap, x:end]
            if (glyphs < 145).mean() < .035:
                continue
            phrase = ''.join(read(glyphs).split())
            if phrase not in letters or len(phrase)*height < .78*(end-x):
                # Short words are easily misread (岩 as 11, ひくく as ひへく): try wider crops and a second model.
                for share, alternate in ((0, True), (.13, False), (.13, True), (.2, False), (.2, True)):
                    margin = max(2, round(share*height)) if share else 0
                    crop = gray[top_glyph:y-gap, max(0,x-margin):end+margin]
                    text = read(crop, alternate) if alternate else read(crop)
                    checked = ''.join(char for char in text if char == '々' or JAPANESE.match(char))
                    if checked and checked in letters and (phrase not in letters or len(checked) > len(phrase)):
                        phrase = checked
                        break
            if phrase and phrase in letters and JAPANESE.search(phrase):
                words.append((x, end, phrase))
    return sorted(set(words))


def annotate_rows(gray, rows, read):
    height, width = gray.shape
    rules = horizontal_rules(gray, min_width=.009)
    for row in rows:
        left, top, right, bottom = row['box']
        nearby = sorted((x, y, end, low) for x, y, end, low in rules
                        if bottom - .006*height < y < bottom + .011*height and x < right + .01*width and end > left)
        row['underlined_words'] = underline_words(gray, row, nearby, read)
        # Some papers print short blanks (about 1.6% of the page width), so match four of a similar length.
        blank_lines = [line for line in nearby if .013*width < line[2]-line[0] < .060*width]
        for start in range(len(blank_lines)-3):
            four = blank_lines[start:start+4]
            lengths = [line[2]-line[0] for line in four]
            if (max(line[1] for line in four) - min(line[1] for line in four) > .004*height or
                    max(lengths) > 1.4 * min(lengths) or
                    any(not .003*width < b[0] - a[2] < .025*width for a, b in zip(four, four[1:]))):
                continue
            ink = [np.count_nonzero(gray[max(top-4, y-round(.013*height)):y-2, x+2:end-2] < 126)
                   for x, y, end, _ in four]
            star = int(np.argmax(ink))
            if ink[star] < max(12, 2 * sorted(ink)[2]):
                continue
            row['slots'] = (four[0][0], four[-1][2], star)
            break


def figure_boxes(gray):
    height, width = gray.shape
    mask = (gray < 226).astype('uint8')
    # Scanned illustrations have a large connected area. Opening removes text strokes.
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((11, 11), np.uint8))
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    boxes = []
    for contour in contours:
        x, y, w, h = cv2.boundingRect(contour)
        if .19*width <= w <= .80*width and .072*height <= h <= .34*height and x > .135*width:
            if mask[y:y+h, x:x+w].mean() > .11:
                boxes.append([x, y, x+w, y+h])
    rules = [line for line in horizontal_rules(gray, 207)
             if .19*width <= line[2]-line[0] <= .80*width and line[0] > .135*width]
    for left, top, right, _ in rules:
        for x, bottom, end, low in rules:
            if (not .072*height <= bottom-top <= .34*height or
                    max(abs(x-left), abs(end-right)) > .018*width):
                continue
            margin = max(3, round(.004 * width))
            sides = [np.any(gray[top:bottom, pos-margin:pos+margin] < 210, axis=1).mean()
                     for pos in (left, right)]
            if min(sides) > .62:
                boxes.append([min(x, left), top, max(right, end), low])
    boxes.extend(panel_rows(gray))
    return sorted(boxes, key=lambda box: box[1])


def panel_rows(gray):
    # Picture choices are often 2-4 separately framed panels side by side: return each row as one figure.
    height, width = gray.shape
    contours, _ = cv2.findContours((gray < 145).astype('uint8'), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    panels = []
    for contour in contours:
        x, y, w, h = cv2.boundingRect(contour)
        if not (.07*width <= w <= .32*width and .05*height <= h <= .2*height and x > .09*width):
            continue
        border = gray[y:y+h, x:x+w] < 145
        # Some papers leave a panel open on one side (2019: no bottom edge), so three drawn sides are enough.
        if sorted((border[:4].mean(), border[-4:].mean(), border[:, :4].mean(), border[:, -4:].mean()))[1] > .15:
            panels.append([x, y, x+w, y+h])
    rows = []
    for panel in sorted(panels):
        row = next((item for item in rows if min(item[3], panel[3]) - max(item[1], panel[1]) >
                    .7 * min(item[3]-item[1], panel[3]-panel[1])), None)
        if row is None:
            rows.append(panel + [1])
        else:
            row[:5] = [min(row[0], panel[0]), min(row[1], panel[1]), max(row[2], panel[2]), max(row[3], panel[3]), row[4]+1]
    return [row[:4] for row in rows if row[4] >= 2]


def figure_from_density(gray, top, end):
    height, width = gray.shape
    left, right = round(.19*width), round(.79*width)
    top, end = max(0, top), min(height, end)
    ink = (gray[top:end, left:right] < 238).astype('uint8')
    if not ink.size:
        return None
    occupied = (ink.mean(axis=1) >= .13).astype('uint8')
    occupied = cv2.morphologyEx(occupied, cv2.MORPH_CLOSE, np.ones((max(3, round(.015*height)), 1), np.uint8)).ravel()
    edges = np.flatnonzero(np.diff(np.r_[0, occupied, 0]))
    spans = [(start, stop) for start, stop in zip(edges[::2], edges[1::2]) if stop-start >= .105*height]
    if not spans:
        return None
    start, stop = max(spans, key=lambda span: span[1]-span[0])
    columns = np.flatnonzero(ink[start:stop].mean(axis=0) >= .09)
    if len(columns) < .19*width:
        return None
    return [left+int(columns[0]), top+int(start), left+int(columns[-1])+1, top+int(stop)]


def attach_listening_visuals(page, rows, records, reread):
    number = page['number']
    listening = [record for record in records if record['section'] == 'listening' and record['page'] == number]
    if not listening:
        return
    gray = np.asarray(page['image'].convert('L'))
    height, width = gray.shape
    figures = figure_boxes(gray)
    headings = [row['box'][1] for row in rows if GROUP.match(row['text'])]
    for index, record in enumerate(listening):
        top = record['sourceBox'][1]
        next_top = listening[index+1]['sourceBox'][1] if index+1 < len(listening) else round(.94*height)
        end = min([next_top] + [y for y in headings if top < y < next_top])
        candidates = [box for box in figures if top - .013*height <= box[1] < box[3] <= end + .008*height]
        box = max(candidates, key=lambda item: (item[2]-item[0])*(item[3]-item[1]), default=None)
        if box is None and record['group'] in (1, 4):
            box = figure_from_density(gray, top + round(.003*height), end - round(.007*height))
        if box is None:
            continue
        record['figure'] = crop_image(page, box)
        source_region(record['sourceRegions'], number, box)
        record['sourceBox'] = record['sourceRegions'][0]['box']
        if record['group'] == 4:
            record['choices'] = [{'id': choice, 'text': '', 'presentation': 'audio'} for choice in range(1, 4)]
            continue
        if not any(choice['text'] for choice in record['choices']):
            for choice in record['choices']:
                # The picture is the choice; its number keeps the answer readable in the editor and the key.
                choice.update({'presentation': 'figure', 'text': f"Hình {choice['id']}"})
        # Some illustrations have printed labels below them, such as ア・イ・ウ combinations.
        labels = [row for row in rows if box[3] - .006*height < row['box'][1] < end
                  and row['box'][0] < .17*width and row['box'][2] < .33*width]
        if len(labels) == 4 and sum(row['text'][:1] == str(i) for i, row in enumerate(labels, 1)) >= 3:
            for index, row in enumerate(labels, 1):
                text = row['text']
                if text.startswith(str(index)) and any(char in text for char in 'アイウエ'):
                    label = text[1:].strip().replace('工', 'エ')
                else:
                    _, y, _, bottom = row['box']
                    glyphs = gray[y:min(bottom, y+round(height*.018)), round(width*.147):round(width*.184)]
                    glyphs = np.where(glyphs < 176, glyphs, 255).astype('uint8')
                    label = normalized(reread(glyphs))
                choice = record['choices'][index-1]
                valid = bool(label) and set(label) <= set('アイウエオ')
                choice.update({'presentation': 'text' if valid else 'figure',
                               'text': label if valid else f'Hình {index}', 'source': {'page': number, 'box': row['box']}})
                if not valid:
                    _, y, _, bottom = row['box']
                    choice['figure'] = crop_image(page, [round(.111*width), y, round(.23*width),
                                                        min(bottom, y+round(.026*height))])
                source_region(record['sourceRegions'], number, row['box'])
            record['sourceBox'] = record['sourceRegions'][0]['box']
            record['choiceFigure'] = crop_image(page, [round(.112*width), labels[0]['box'][1],
                                                       round(.26*width), labels[-1]['box'][3]])
