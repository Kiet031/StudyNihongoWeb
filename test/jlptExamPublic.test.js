const { test } = require('node:test');
const assert = require('node:assert/strict');
const { publicExam, gradeExam } = require('../services/jlptExamPublic');

const exam = {
    id: 'example', title: 'N3', level: 'N3', revision: 4, examSession: '2021-12', questionCount: 2,
    document: {
        source: { assetId: 'private-pdf' }, pages: [{ preview: 'private-preview' }],
        listeningAudio: { assetId: 'audio' }, passages: [],
        records: [
            { id: 9, prompt: '漢字', correctChoice: 2, answerSource: { filename: 'key.pdf' },
                choices: [{ id: 1, text: 'かんし' }, { id: 2, text: 'かんじ' }] },
            { id: 10, prompt: '音', correctChoice: null, choices: [{ id: 1, text: 'おと' }] }
        ]
    }
};

test('learner payload keeps question content and excludes answers and source documents', () => {
    const result = publicExam(exam);
    assert.equal(result.records[0].choices[1].text, 'かんじ');
    assert.equal(result.listeningAudio, 'audio');
    const payload = JSON.stringify(result);
    for (const field of ['correctChoice', 'answerSource', 'private-pdf', 'private-preview']) {
        assert.ok(!payload.includes(field), field);
    }
});

test('grading uses the server key and marks questions with no key as ungraded', () => {
    const results = gradeExam(exam, { revision: 4, answers: [{ id: 9, choice: 2 }, { id: 10, choice: null }] });
    assert.equal(results.gradable, 1);
    assert.equal(results.correct, 1);
    assert.equal(results.results[1].correct, null);
});

test('grading rejects stale submissions and duplicate or invalid answers', () => {
    assert.throws(() => gradeExam(exam, { revision: 3, answers: [{ id: 9, choice: 2 }] }), { status: 409 });
    assert.throws(() => gradeExam(exam, { revision: 4, answers: [{ id: 9, choice: 3 }] }), { status: 400 });
    assert.throws(() => gradeExam(exam, { revision: 4, answers: [{ id: 9, choice: 1 }, { id: 9, choice: 2 }] }), { status: 400 });
});
