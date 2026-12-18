const assert = require('node:assert/strict');
const { test } = require('node:test');
const { assignAnswerKey } = require('../public/AdminUI/jlpt-answer-key');

function question(section, group, number, y = 10) {
    return { section, group, number, page: 1, sourceBox: [10, y, 80, y + 8],
        choices: [1, 2, 3, 4].map(id => ({ id })), reviewFlags: ['missing_answer'] };
}

test('a number is disambiguated by its section and group and keeps its answer source', () => {
    const vocab = question('vocabulary', 1, 1);
    const listening = question('listening', 2, 1);
    const entry = { section: 'listening', group: 2, number: 1, choice: 3, page: 4 };
    const result = assignAnswerKey([vocab, listening], { entries: [entry] }, {
        source: 'attachment', filename: 'key.pdf'
    });
    assert.equal(result.applied, 1);
    assert.equal(vocab.correctChoice, undefined);
    assert.equal(listening.correctChoice, 3);
    assert.deepEqual(listening.reviewFlags, []);
    assert.deepEqual(listening.answerSource, { source: 'attachment', filename: 'key.pdf', page: 4, box: null });
});

test('an ambiguous number, invalid option and contradictory existing answer are held for review', () => {
    const first = question('grammar', 1, 1);
    const second = question('listening', 1, 1);
    first.correctChoice = 2;
    second.choices.pop();
    const report = assignAnswerKey([first, second], { entries: [
        { number: 1, choice: 1 },
        { section: 'grammar', number: 1, choice: 1 },
        { section: 'listening', number: 1, choice: 4 }
    ] });
    assert.deepEqual(report, { recognized: 3, applied: 0, confirmed: 0, unresolved: 2, conflicts: 1 });
    assert.equal(first.correctChoice, 2);
    assert.equal(second.correctChoice, undefined);
});

test('a complete reading key follows printed order even when two question numbers are identical', () => {
    const records = [question('reading', 4, 24, 40), question('reading', 4, 24, 20),
        ...[5, 6, 7].map(group => question('reading', group, group + 20))];
    const series = [1, 2, 3, 4].map(group => ({
        section: 'reading', group, choices: group === 1 ? [3, 4] : [2]
    }));
    const report = assignAnswerKey(records, { series });
    assert.equal(report.applied, 5);
    assert.deepEqual(records.map(record => record.correctChoice), [4, 3, 2, 2, 2]);
});

test('a grouped sequence is left untouched when only part of the exam group was scanned', () => {
    const record = question('grammar', 2, 15);
    const report = assignAnswerKey([record], { series: [{ section: 'grammar', group: 2, choices: [1, 2, 3] }] });
    assert.equal(report.unresolved, 3);
    assert.equal(record.correctChoice, undefined);
});

test('a numbered key leaves an OCR-renumbered question for review until edited', () => {
    const record = question('grammar', 2, 15);
    record.printedNumber = 13;
    record.reviewFlags.push('check_number');
    const key = { entries: [{ section: 'grammar', group: 2, number: 15, choice: 2 }] };
    assert.equal(assignAnswerKey([record], key).unresolved, 1);
    record.reviewFlags = record.reviewFlags.filter(flag => flag !== 'check_number');
    assert.equal(assignAnswerKey([record], key).applied, 1);
});
