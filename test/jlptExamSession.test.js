const { test } = require('node:test');
const assert = require('node:assert/strict');
const { testParts, restoreAttempt, advance, secondsLeft, summarize } = require('../public/JLPTUI/exam-session');

const records = ['vocabulary', 'grammar', 'reading', 'listening'].map(section => ({
    id: section, section, choices: [{ id: 1 }, { id: 2 }]
}));
const exam = { level: 'N3', revision: 7, records };

test('JLPT schedules use a shared written section for N1/N2 and separate vocabulary for N3–N5', () => {
    const schedules = { N1: [110, 55], N2: [105, 50], N3: [30, 70, 40], N4: [25, 55, 35], N5: [20, 40, 30] };
    for (const [level, expected] of Object.entries(schedules)) {
        const parts = testParts(level, records);
        assert.deepEqual(parts.map(part => part.minutes), expected);
        assert.deepEqual(parts.map(part => part.questions), expected.length === 2 ? [[0, 1, 2], [3]] : [[0], [1, 2], [3]]);
        assert(parts.at(-1).listening);
    }
});

test('advancing an expired section retains picks and starts a new deadline for the next section', () => {
    const attempt = restoreAttempt(exam);
    assert.equal(attempt.partIndex, -1);
    assert.deepEqual(advance(attempt, 1_000).questions, [0]);
    assert.equal(attempt.deadline, 1_801_000);
    assert.equal(secondsLeft(attempt.deadline, 1_800_900), 1);
    assert.equal(secondsLeft(attempt.deadline, 1_801_100), 0);
    attempt.picked.set('vocabulary', 2);
    assert.deepEqual(advance(attempt, 1_801_100).questions, [1, 2]);
    assert.equal(attempt.deadline, 6_001_100);
    assert.equal(attempt.current, 1);
    assert.equal(attempt.picked.get('vocabulary'), 2);
    assert.deepEqual(advance(attempt, 6_001_100).questions, [3]);
    assert.equal(advance(attempt, attempt.deadline), null);
    assert.equal(attempt.deadline, null);
    assert.equal(attempt.partIndex, 3);
});

test('resume preserves deadline and valid choices while excluding choices in unopened parts', () => {
    const saved = {
        revision: 7, partIndex: 1, deadline: 5000, current: 3,
        picked: [['vocabulary', 1], ['grammar', 4], ['listening', 1]]
    };
    const attempt = restoreAttempt(exam, saved);
    assert.equal(attempt.deadline, 5000);
    assert.equal(attempt.current, 1);
    assert.deepEqual([...attempt.picked], [['vocabulary', 1]]);
    assert.equal(restoreAttempt({ ...exam, revision: 8 }, saved).partIndex, -1);
    const partial = restoreAttempt({ ...exam, records: records.slice(1, 3) });
    assert.deepEqual(partial.parts.map(part => part.questions), [[0, 1]]);
});

test('raw review keeps wrong, blank, and missing answer key separate and preserves question indexes', () => {
    const marked = new Map([
        ['vocabulary', { correct: true, choice: 1, correctChoice: 1 }],
        ['grammar', { correct: false, choice: 2, correctChoice: 1 }],
        ['reading', { correct: false, choice: null, correctChoice: 1 }],
        ['listening', { correct: null, choice: 2, correctChoice: null }]
    ]);
    const result = summarize(records, marked);
    assert.deepEqual(result.totals, { correct: 1, incorrect: 1, blank: 1, ungraded: 1 });
    assert.equal(result.bySkill.get('grammar').incorrect, 1);
    assert.deepEqual(result.questions, [
        { skill: 'vocabulary', outcome: 'correct', index: 0 },
        { skill: 'grammar', outcome: 'incorrect', index: 1 },
        { skill: 'reading', outcome: 'blank', index: 2 },
        { skill: 'listening', outcome: 'ungraded', index: 3 }
    ]);
});
