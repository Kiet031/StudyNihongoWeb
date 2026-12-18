const assert = require('node:assert/strict');
const os = require('node:os');
const { test } = require('node:test');
const { publishChecks } = require('../public/AdminUI/jlpt-compose');
const { createExamStore } = require('../services/jlptExamStore');

const question = (number, extra = {}) => ({ id: number, page: 1, number, group: 1, numberingScope: 0, section: 'grammar',
    prompt: `問${number}`, choices: [{ id: 1, text: 'a' }, { id: 2, text: 'b' }], correctChoice: 1, reviewStatus: 'reviewed', ...extra });

test('a finished exam has nothing to fix', () => {
    assert.deepEqual(publishChecks([question(1), question(2)]), []);
});

test('missing answers, duplicate numbers and a listening part without audio block publishing', () => {
    const records = [question(1, { correctChoice: null }), question(2), question(2), question(4, { section: 'listening', group: 1, numberingScope: 1 })];
    const checks = publishChecks(records, { hasListening: true, hasAudio: false, conflicts: 2 });
    assert.deepEqual(checks.map(check => [check.key, check.level, check.count]), [
        ['missing', 'block', 1], ['duplicate', 'block', 2], ['audio', 'block', 1], ['conflicts', 'warn', 2]
    ]);
    assert.equal(checks[0].label, '1 câu thiếu đáp án');
    assert.equal(checks[0].filter, 'missing');
    assert.equal(publishChecks(records, { hasListening: true, hasAudio: true }).some(check => check.key === 'audio'), false);
});

test('unreviewed questions only warn, and empty hand-made drafts are ignored', () => {
    const draft = { id: 9, page: 1, number: null, addedManually: true, prompt: ' ', choices: [{ id: 1, text: '' }], correctChoice: null };
    const checks = publishChecks([question(1, { reviewStatus: 'needs_review' }), draft]);
    assert.deepEqual(checks.map(check => [check.key, check.level, check.count]), [['review', 'warn', 1]]);
});

test('the server refuses to make an exam public while a blocking check fails', async () => {
    const db = { execute: async () => [[]] };   // no saved copy yet; nothing is written before the check
    const store = createExamStore({ db, staging: os.tmpdir() });
    const input = { title: 'Đề thử', level: 'N3', operationId: '00000000-0000-4000-8000-000000000001', revision: 0,
        totalPages: 1, pages: [{ number: 1, width: 100, height: 100, kind: 'questions', blocks: [] }],
        passages: [], sections: [], isPublic: true, records: [question(1, { correctChoice: null })] };
    await assert.rejects(store.save('00000000-0000-4000-8000-0000000000aa', input, {}, 1, os.tmpdir()),
        error => error.status === 422 && /Chưa thể công khai: 1 câu thiếu đáp án/.test(error.message));
});
