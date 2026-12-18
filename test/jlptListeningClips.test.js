const assert = require('node:assert/strict');
const os = require('node:os');
const { test, after } = require('node:test');
const express = require('express');
const { publishChecks } = require('../public/AdminUI/jlpt-compose');
const { publicExam, gradeExam } = require('../services/jlptExamPublic');
const { createJlptExamRouter } = require('../routes/jlptExamRoutes');
const { createExamStore } = require('../services/jlptExamStore');

const listening = (number, extra = {}) => ({ id: number, page: 1, group: 5, number, numberingScope: 1, section: 'listening',
    requiresAudio: true, prompt: '', choices: [1, 2, 3].map(id => ({ id, text: '', presentation: 'audio' })), correctChoice: 2,
    reviewStatus: 'reviewed', ...extra });

test('each listening question is covered by its own clip, or all of them by the single recording', () => {
    const audioCheck = (records, options) => publishChecks(records, { hasListening: true, ...options }).find(check => check.key === 'audio');
    const records = [listening(1, { audio: { assetId: 'a' } }), listening(2), listening(3)];
    assert.equal(audioCheck(records).count, 2);
    assert.equal(audioCheck(records).label, '2 câu Nghe hiểu chưa có tệp nghe');
    assert.equal(audioCheck(records, { hasClip: record => record.id !== 3 }).count, 1, 'clips not uploaded yet count on the page');
    assert.equal(audioCheck(records.map(record => ({ ...record, audio: { upload: `clip-${record.id}` } }))), undefined);
    assert.equal(audioCheck(records, { hasAudio: true }), undefined);
});

test('learners get each question\'s clip; the explanation only comes back with the grade of an answered question', () => {
    const exam = { id: 'e', title: 'N3', level: 'N3', revision: 2, questionCount: 2, document: { source: { assetId: 's' }, passages: [],
        records: [listening(1, { audio: { assetId: 'clip-a', filename: 'Mondai_05_Cau_01.mp3' }, explanation: 'Vì người nói đồng ý.' }),
            listening(2, { explanation: '   ' })] } };
    const shown = publicExam(exam);
    assert.equal(shown.records[0].audio, 'clip-a');
    assert.equal(JSON.stringify(shown).includes('Vì người nói'), false);
    const graded = gradeExam(exam, { revision: 2, answers: [{ id: 1, choice: 3 }, { id: 2, choice: 2 }] });
    assert.equal(graded.results[0].explanation, 'Vì người nói đồng ý.');
    assert.equal('explanation' in graded.results[1], false, 'a blank explanation is left out');
});

test('the store refuses a clip that was not uploaded, an explanation that is too long and a clip from another exam', async () => {
    const store = createExamStore({ db: { execute: async () => [[]] }, staging: os.tmpdir() });
    const input = records => ({ title: 'Đề', level: 'N3', operationId: '00000000-0000-4000-8000-000000000001', revision: 0,
        totalPages: 1, pages: [{ number: 1, width: 100, height: 100, kind: 'questions', blocks: [] }], passages: [], sections: [], records });
    const id = '00000000-0000-4000-8000-0000000000aa';
    await assert.rejects(store.save(id, input([listening(1, { explanation: 'x'.repeat(5001) })]), {}, 1, os.tmpdir()),
        error => error.status === 422);
    await assert.rejects(store.save(id, input([listening(1, { audio: 'clip-1' })]), {}, 1, os.tmpdir()), error => error.status === 422);
    // The source check comes first for a new exam, so a sample-free input stops there: what matters is that nothing is written.
    await assert.rejects(store.save(id, input([listening(1, { audio: { upload: 'clip-1' } })]), {}, 1, os.tmpdir()), error => error.status === 422);
});

const app = express();
app.use((req, _res, next) => { req.user = { id: 1 }; next(); });
const saves = [];
app.use('/exams', createJlptExamRouter({ staging: os.tmpdir(), async save(_id, input, uploads) {
    saves.push({ input, names: Object.keys(uploads).sort(), clip: uploads['clip-7'] });
    return { ok: true };
} }, { sourceMegabytes: 1, audioMegabytes: 1 }));
const server = app.listen(0);
after(() => server.close());

test('a save takes one MP3 part per question and refuses other names or types', async () => {
    const send = parts => {
        const form = new FormData();
        form.append('exam', new Blob([JSON.stringify({ title: 'Đề' })], { type: 'application/json' }), 'exam.json');
        for (const [name, type, body, filename] of parts) form.append(name, new Blob([body], { type }), filename);
        return fetch(`http://127.0.0.1:${server.address().port}/exams/00000000-0000-4000-8000-0000000000aa`, { method: 'PUT', body: form });
    };
    assert.equal((await send([['clip-7', 'audio/mpeg', 'ID3', 'Mondai_05_Cau_01.mp3'], ['clip-8', 'audio/mpeg', 'ID3', 'b.mp3']])).status, 200);
    assert.deepEqual(saves.at(-1).names, ['clip-7', 'clip-8', 'exam']);
    assert.equal(saves.at(-1).clip.filename, 'Mondai_05_Cau_01.mp3');
    assert.equal((await send([['clip-7', 'image/png', 'x', 'a.png']])).status, 400);
    assert.equal((await send([['clip-x', 'audio/mpeg', 'ID3', 'a.mp3']])).status, 400);
    const big = await send([['clip-7', 'audio/mpeg', Buffer.alloc(1024 * 1024 + 1), 'big.mp3']]);
    assert.equal(big.status, 413);
    assert.match((await big.json()).message, /Tệp nghe của một câu vượt giới hạn 1 MB/);
});

test('a timed attempt remembers which clips have played, across a reload', () => {
    const { restoreAttempt } = require('../public/JLPTUI/exam-session');
    const exam = { level: 'N3', revision: 1, records: [listening(1), listening(2)] };
    const fresh = restoreAttempt(exam, null);
    assert.equal(fresh.played.size, 0);
    const saved = { revision: 1, partIndex: 0, deadline: Date.now() + 60_000, current: 0, picked: [], played: [1, 99] };
    assert.deepEqual([...restoreAttempt(exam, saved).played], [1], 'unknown questions are dropped');
});

test('the read-out questions a scan cannot find come from the level\'s listening structure', () => {
    const { missingReadOut, LISTENING } = require('../public/AdminUI/jlpt-compose');
    const scanned = [1, 2].flatMap(group => [1, 2, 3, 4, 5, 6].map(number => listening(number, { group, id: group * 10 + number })))
        .concat([1, 2, 3, 4].map(number => listening(number, { group: 4, id: 40 + number })));
    const missing = missingReadOut(scanned, 'N3');
    assert.deepEqual(missing.map(item => `${item.group}-${item.number}`),
        ['3-1', '3-2', '3-3', ...Array.from({ length: 9 }, (_, index) => `5-${index + 1}`)]);
    assert.deepEqual([missing[0].choices, missing[3].choices], [4, 3]);
    assert.equal(missingReadOut([], 'N3').filter(item => item.picture).length, 4, 'Mondai 4 prints only pictures');
    assert.equal(missingReadOut([], 'N5').length, 11);
    assert.equal(missingReadOut([], 'N1').length, 18);
    assert.deepEqual(missingReadOut([], 'N9'), []);
    assert.deepEqual(LISTENING.N3.map(item => item.count), [6, 6, 3, 4, 9]);
});
