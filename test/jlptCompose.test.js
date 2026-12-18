const assert = require('node:assert/strict');
const { test } = require('node:test');
const compose = require('../public/AdminUI/jlpt-compose');

const { starCluster, convertStarSlot, parenBlank, PAREN_BLANK, storageOffset, toggleUnderline, keepUnderlines,
    codePoints, markSegments, viewAround, gapSlots, partOptions, applyParts, removeRecords, restoreRecords, numberGaps } = compose;

test('the ★ cluster is stored in the format convertStarSlot keeps, with the star where asked', () => {
    assert.equal(starCluster(3), '____ ____ __★__ ____');
    assert.equal(starCluster(1), '__★__ ____ ____ ____');
    assert.equal(starCluster(9), '____ ____ ____ __★__');
    const prompt = `私は${starCluster(2)}です。`;
    assert.equal(convertStarSlot(prompt, true), prompt);
    // The field shows a bare ★; turning it back gives the same stored text.
    const shown = convertStarSlot(prompt, false);
    assert.equal(shown, '私は____ ★ ____ ____です。');
    assert.equal(convertStarSlot(shown, true), prompt);
});

test('the paren blank matches the pattern the preview and the test page draw', () => {
    assert.ok(parenBlank.test(`彼は${PAREN_BLANK}来た。`));
    assert.ok(parenBlank.test('（　）'));
});

test('a selection in the shown prompt maps to stored offsets past a ★ cluster', () => {
    const shown = '____ ★ ____ ____ 天気がいい';
    const stored = convertStarSlot(shown, true);
    const start = Array.from(shown).indexOf('天');
    const at = storageOffset(shown, start);
    assert.equal(Array.from(stored)[at], '天');
    assert.equal(at, start + 4);
    // No cluster: the offset is unchanged.
    assert.equal(storageOffset('今日は', 2), 2);
});

test('selections count code points, not UTF-16 units', () => {
    const text = '𠮷野家で食べる';
    assert.equal(codePoints(text, 2), 1);
    assert.equal(codePoints(text, text.indexOf('食')), 4);
});

test('underline toggles on, merges, and toggles off only the covered span', () => {
    let marks = toggleUnderline([], 2, 4, 10);
    assert.deepEqual(marks, [[2, 4]]);
    marks = toggleUnderline(marks, 4, 6, 10);
    assert.deepEqual(marks, [[2, 6]]);
    marks = toggleUnderline(marks, 3, 5, 10);
    assert.deepEqual(marks, [[2, 3], [5, 6]]);
    marks = toggleUnderline(marks, 1, 7, 10);
    assert.deepEqual(marks, [[1, 7]]);
    assert.deepEqual(toggleUnderline(marks, 3, 3, 10), [[1, 7]]);
});

test('underlines added by the toolbar follow later edits (keepUnderlines)', () => {
    const before = 'あの人はとても親切だ';
    const marks = toggleUnderline(undefined, 7, 9, Array.from(before).length);
    const after = '昔、' + before;
    assert.deepEqual(keepUnderlines(before, after, marks), [[9, 11]]);
    assert.equal(Array.from(after).slice(9, 11).join(''), '親切');
    assert.deepEqual(keepUnderlines(before, before + "。", marks), [[7, 9]]);
});

function scanResult() {
    return {
        records: [
            { id: 1, number: 1, numberingScope: 0, section: 'reading', passageId: 7, correctChoice: 2, answerSource: { page: 9 } },
            { id: 2, number: 2, numberingScope: 0, section: 'reading', passageId: 7 },
            { id: 3, number: 3, numberingScope: 0, section: 'reading', passageId: 8, correctChoice: 1,
                answerSource: { source: 'attachment', filename: 'key.pdf' } },
            { id: 4, number: 4, numberingScope: 0, section: 'reading' }
        ],
        passages: [{ id: 7, text: 'A' }, { id: 8, text: 'B' }],
        autoReport: { applied: 1 }
    };
}

test('deleting questions drops their answers and any passage no one else uses, and undo restores all', () => {
    const result = scanResult();
    const original = structuredClone(result);
    const undo = removeRecords(result, [2, 0]);
    assert.deepEqual(result.records.map(record => record.id), [2, 4]);
    assert.deepEqual(result.passages.map(passage => passage.id), [7]);
    assert.equal(result.autoReport.applied, 0);
    assert.deepEqual(numberGaps(result.records), [{ section: 'reading', missing: [3] }]);
    restoreRecords(result, undo);
    assert.deepEqual(result, original);
});

test('deleting the last user of a passage removes it; numbers are not renumbered', () => {
    const result = scanResult();
    removeRecords(result, [0, 1]);
    assert.deepEqual(result.passages.map(passage => passage.id), [8]);
    assert.deepEqual(result.records.map(record => record.number), [3, 4]);
    assert.deepEqual(numberGaps(result.records), []);
    assert.deepEqual(removeRecords(result, [5]).removed, []);
});

test('gaps are reported per numbering run', () => {
    const gaps = numberGaps([
        { number: 1, numberingScope: 0, section: 'vocabulary' }, { number: 4, numberingScope: 0, section: 'vocabulary' },
        { number: 1, numberingScope: 1, section: 'listening', group: 1 }, { number: 2, numberingScope: 1, section: 'listening', group: 1 },
        { number: 1, numberingScope: 2, section: 'listening', group: 2 },
        { number: null, numberingScope: 1 }
    ]);
    assert.deepEqual(gaps, [{ section: 'vocabulary', missing: [2, 3] }]);
});

test('a gap at a 問題 boundary is found: a section counts on across its groups', () => {
    const gaps = numberGaps([
        { number: 7, numberingScope: 1, section: 'vocabulary', group: 1 },
        { number: 9, numberingScope: 2, section: 'vocabulary', group: 2 }
    ]);
    assert.deepEqual(gaps, [{ section: 'vocabulary', missing: [8] }]);
});

test('underline and bold may overlap: the text is cut into runs carrying both marks', () => {
    // 0123456789 · underline [2,6), bold [4,8)
    assert.deepEqual(markSegments(10, [[2, 6]], [[4, 8]]), [
        { start: 0, end: 2, underline: false, bold: false },
        { start: 2, end: 4, underline: true, bold: false },
        { start: 4, end: 6, underline: true, bold: true },
        { start: 6, end: 8, underline: false, bold: true },
        { start: 8, end: 10, underline: false, bold: false }
    ]);
    // Bad spans are ignored, like the test page does.
    assert.deepEqual(markSegments(3, [[2, 9], [1, 1], 'x', [0.5, 2]], undefined), [{ start: 0, end: 3, underline: false, bold: false }]);
    assert.deepEqual(markSegments(0, [], []), []);
});

test('bold spans toggle and follow edits the same way underlines do', () => {
    const before = 'とても大切な話です';
    const bold = toggleUnderline(undefined, 3, 5, Array.from(before).length);
    assert.deepEqual(bold, [[3, 5]]);
    const after = 'それは' + before;
    const moved = keepUnderlines(before, after, bold);
    assert.equal(Array.from(after).slice(...moved[0]).join(''), '大切');
});

test('the question view keeps room around the box and stays inside the page', () => {
    assert.deepEqual(viewAround([258, 580, 1343, 793], 2210, 2860), [192, 408, 1409, 965]);
    assert.deepEqual(viewAround([0, 10, 2210, 60], 2210, 2860), [0, 0, 2210, 232]);
    assert.deepEqual(viewAround([100, 2800, 400, 2860], 2210, 2860), [34, 2628, 466, 2860]);
});

test('a missing number gets a placeholder before the next question of its run', () => {
    const records = [
        { number: 7, section: 'vocabulary', group: 1 }, { number: 9, section: 'vocabulary', group: 2 },
        { number: 1, section: 'listening', group: 1 }, { number: 3, section: 'listening', group: 1 },
        { number: 12, section: 'vocabulary', group: 2 }, { number: 10, section: 'vocabulary', group: 2 }
    ];
    // 8 sits between 7 and 9; listening 2 between 1 and 3. Between 9 and 12 only 11 is missing: 10 is listed later.
    assert.deepEqual(gapSlots(records), [
        { index: 1, previous: 0, numbers: [8] },
        { index: 3, previous: 2, numbers: [2] },
        { index: 4, previous: 1, numbers: [11] }
    ]);
    assert.deepEqual(gapSlots([{ number: 1 }, { number: null }, { number: 2 }]), []);
});

test('a rescan is compared part by part and only the ticked parts are taken', () => {
    const record = { prompt: '旧い文', promptUnderlines: [[0, 1]], correctChoice: 4,
        choices: [{ id: 1, text: 'あ' }, { id: 2, text: 'い' }, { id: 3, text: 'う' }, { id: 4, text: 'え' }] };
    const candidate = { prompt: '新しい文', choices: [{ id: 1, text: 'あ' }, { id: 2, text: 'き' }, { id: 3, text: 'う' }],
        figure: { page: 2, width: 10, height: 10, src: 'data:' } };
    const parts = partOptions([{ key: 'current', label: 'Hiện tại', record }, { key: 'best', label: 'Đọc kỹ', record: candidate }]);
    assert.deepEqual(parts.map(part => [part.key, part.differs, part.selected]), [['prompt', true, 'best'], ['choice-0', false, 'current'],
        ['choice-1', true, 'best'], ['choice-2', false, 'current'], ['choice-3', false, 'current'], ['figures', true, 'best']]);
    applyParts(record, candidate, ['choice-1']);
    assert.equal(record.prompt, '旧い文');
    assert.deepEqual(record.choices.map(choice => choice.text), ['あ', 'き', 'う', 'え']);
    assert.equal(record.figure, undefined);
    applyParts(record, candidate, ['prompt', 'figures']);
    assert.equal(record.prompt, '新しい文');
    assert.equal(record.promptUnderlines, undefined);
    assert.equal(record.figure, candidate.figure);
    assert.equal(record.correctChoice, 4);
});

test('sources that read a part the same way share one option; the merged read is preselected only when it differs', () => {
    const question = (prompt, ...texts) => ({ prompt, choices: texts.map((text, index) => ({ id: index + 1, text })) });
    const parts = partOptions([
        { key: 'current', label: 'Hiện tại', record: question('授業', '観察', '視察5,観察4', '', '') },
        { key: 'best', label: 'Đọc kỹ', record: question('授業', '観祭', '視察', '観察', '視祭') },
        { key: 'alt-0', label: 'Model dòng vừa', record: question('授業', '観祭', '視察', '観察', '視祭') },
        { key: 'alt-1', label: 'Model dòng ngắn', record: question('授来', '類祭', '複製', '', '') },
        { key: 'ai', label: 'AI', record: question('授業', '観祭', '視察', '観察') }
    ]);
    const prompt = parts[0];
    assert.equal(prompt.selected, 'current');   // the merged read agrees with the current prompt
    assert.deepEqual(prompt.options.map(option => [option.sourceKey, option.labels]),
        [['current', ['Hiện tại', 'Đọc kỹ', 'Model dòng vừa', 'AI']], ['alt-1', ['Model dòng ngắn']]]);
    const fourth = parts[4];
    assert.equal(fourth.selected, 'best');
    assert.deepEqual(fourth.options.map(option => option.labels), [['Hiện tại', 'Model dòng ngắn'], ['Đọc kỹ', 'Model dòng vừa']]);
});

test('sortedOrder puts questions back by part, 問題 and number, keeping ties and unnumbered ones in place', () => {
    const records = [
        { section: null, number: 1 },                                  // 0: part not read yet: first
        { section: 'vocabulary', group: 1, number: 11 },               // 1: renumbered 1 → 11
        { section: 'vocabulary', group: 1, number: 2 },                // 2
        { section: 'grammar', group: 1, number: 1 },                   // 3
        { section: 'vocabulary', group: 2, number: 12 },               // 4
        { section: null, addedManually: true, number: null },          // 5: hand-added, no part: last
        { section: 'vocabulary', group: 1, number: null },             // 6: no number: end of its 問題
        { section: 'vocabulary', group: 1, number: 2 }                 // 7: duplicate number: keeps its order after 2
    ];
    assert.deepEqual(compose.sortedOrder(records), [0, 2, 7, 1, 6, 4, 3, 5]);
    assert.deepEqual(compose.sortedOrder([records[2], records[1]]), [0, 1]);
});
