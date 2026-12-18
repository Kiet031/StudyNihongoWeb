const test = require('node:test');
const assert = require('node:assert/strict');
const { schedule, preview, dayStart, DAY } = require('../services/flashcardReview');
const { createFlashcardService } = require('../services/flashcardService');

// 2026-12-02 15:00 in Vietnam (08:00 UTC).
const NOW = Date.UTC(2026, 11, 2, 8);
const MIDNIGHT = Date.UTC(2026, 11, 1, 17);

test('days start at midnight in Vietnam', () => {
    assert.equal(dayStart(NOW), MIDNIGHT);
    assert.equal(dayStart(MIDNIGHT), MIDNIGHT);
    assert.equal(dayStart(MIDNIGHT - 1), MIDNIGHT - DAY);
});

test('answering good stretches the interval; forgetting starts over and lowers the ease', () => {
    let state = {};
    const days = [];
    for (let step = 0; step < 4; step++) {
        state = schedule(state, 'good', NOW);
        days.push(state.interval);
    }
    assert.deepEqual(days, [1, 3, 8, 20]);
    assert.equal(state.due, MIDNIGHT + 20 * DAY);

    const lapse = schedule(state, 'again', NOW);
    assert.deepEqual({ ...lapse, due: lapse.due - NOW }, { interval: 0, ease: 230, reps: 0, lapses: 1, due: 10 * 60 * 1000 });
    assert.equal(schedule(lapse, 'good', NOW).interval, 1, 'a relearned card starts again from one day');
});

test('the four grades are ordered, easy raises the ease and intervals stay within ten years', () => {
    const state = { interval: 10, ease: 250, reps: 3, lapses: 0 };
    assert.deepEqual(preview(state, NOW), { again: 0, hard: 12, good: 25, easy: 33 });
    assert.deepEqual(preview({}, NOW), { again: 0, hard: 1, good: 1, easy: 4 });
    assert.deepEqual(preview({ interval: 1, ease: 250, reps: 1 }, NOW), { again: 0, hard: 2, good: 3, easy: 4 });
    assert.equal(schedule(state, 'easy', NOW).ease, 265);
    assert.equal(schedule({ ...state, ease: 130 }, 'hard', NOW).ease, 130);
    assert.equal(schedule({ interval: 3000, ease: 300, reps: 9 }, 'easy', NOW).interval, 3650);
    assert.throws(() => schedule(state, 'perfect', NOW), TypeError);
});

function fakeDatabase(reply) {
    const events = [];
    const query = async (sql, params) => {
        events.push({ sql, params });
        return reply(sql, params);
    };
    const connection = { query, async beginTransaction() {}, async commit() {}, async rollback() { events.push({ sql: 'ROLLBACK' }); }, release() {} };
    return { events, query, async getConnection() { return connection; } };
}

test('a card joins the schedule the first time it is studied, and only then', async () => {
    const db = fakeDatabase(sql => sql.includes('SELECT f.set_id') ? [[{ set_id: 8 }]] : [{ affectedRows: 1 }]);
    const service = createFlashcardService({ db, now: () => NOW });
    await service.updateProgress({ userId: 7, cardId: 9, isKnown: 1 });
    await service.updateProgress({ userId: 7, cardId: 9, isKnown: 0 });
    await service.updateProgress({ userId: 7, cardId: 9, isKnown: null });
    const scheduled = db.events.filter(event => event.sql.includes('SET srs_interval = ?, srs_reps = ?, srs_due = ?'));
    assert.equal(scheduled.length, 2, 'undo (null) does not schedule');
    assert.match(scheduled[0].sql, /srs_due IS NULL/);
    assert.deepEqual(scheduled[0].params, [1, 1, MIDNIGHT + DAY, 7, 9]);
    assert.deepEqual(scheduled[1].params, [0, 0, NOW, 7, 9]);
});

test('the review queue is the owner\'s due cards with what each grade would give', async () => {
    const db = fakeDatabase(sql => sql.includes('COUNT(')
        ? [[{ due: 2, tomorrow: 5 }]]
        : [[{ id: 9, setId: 8, setTitle: 'N5', frontHTML: '家族', backHTML: 'gia đình', interval: 3, ease: 250, reps: 2, lapses: 0 }]]);
    const queue = await createFlashcardService({ db, now: () => NOW }).reviewQueue({ userId: 7, limit: '20' });
    assert.deepEqual(queue, { due: 2, tomorrow: 5, cards: [{ id: 9, setId: 8, setTitle: 'N5', frontHTML: '家族', backHTML: 'gia đình',
        next: { again: 0, hard: 4, good: 8, easy: 10 } }] });
    for (const event of db.events) assert.match(event.sql, /s\.user_id = up\.user_id[\s\S]*up\.user_id = \?/);
    assert.deepEqual(db.events[1].params, [7, NOW, 20]);

    const counts = fakeDatabase(() => [[{ due: 0, tomorrow: 0 }]]);
    await createFlashcardService({ db: counts, now: () => NOW }).reviewQueue({ userId: 7, limit: 0 });
    assert.equal(counts.events.length, 1, 'limit 0 only counts');
    await assert.rejects(createFlashcardService({ db: counts }).reviewQueue({ userId: 7, limit: 101 }), error => error.status === 400);
});

test('grading a card saves its new schedule; bad grades and foreign cards change nothing', async () => {
    const db = fakeDatabase(sql => sql.includes('FOR UPDATE')
        ? [[{ setId: 8, interval: 3, ease: 250, reps: 2, lapses: 0, due: NOW - DAY, known: 1 }]] : [{ affectedRows: 1 }]);
    const result = await createFlashcardService({ db, now: () => NOW }).reviewCard({ userId: 7, cardId: 9, grade: 'good' });
    assert.deepEqual(result, { interval: 8, due: MIDNIGHT + 8 * DAY, next: { again: 0, hard: 10, good: 20, easy: 26 } });
    const update = db.events.find(event => event.sql.includes('UPDATE user_progress'));
    // the state before the answer is kept (srs_prev) with the time of the answer, for a regrade later today
    assert.deepEqual(update.params, [8, 250, 3, 0, MIDNIGHT + 8 * DAY, 1,
        JSON.stringify({ interval: 3, ease: 250, reps: 2, lapses: 0, due: NOW - DAY, known: 1 }), NOW, 7, 9]);
    assert.ok(db.events.some(event => event.sql.includes('ai_study_events') && event.params[3] === 'card_review'));

    const empty = fakeDatabase(() => [[]]);
    const service = createFlashcardService({ db: empty, now: () => NOW });
    await assert.rejects(service.reviewCard({ userId: 7, cardId: 9, grade: 'good' }), error => error.status === 403);
    await assert.rejects(service.reviewCard({ userId: 7, cardId: 9, grade: 'perfect' }), error => error.status === 400);
    assert.equal(empty.events.some(event => /^\s*(UPDATE|INSERT)/.test(event.sql)), false);
});

test('a grade given today can be changed: worked out again from the state before it, never stacked on it', async () => {
    const answered = NOW - 60 * 60 * 1000;   // an hour ago, the same day
    const prev = { interval: 3, ease: 250, reps: 2, lapses: 0, due: NOW - DAY, known: 1 };
    const db = fakeDatabase(sql => sql.includes('FOR UPDATE') ? [[{ prev: JSON.stringify(prev), prevAt: answered }]] : [{ affectedRows: 1 }]);
    const service = createFlashcardService({ db, now: () => NOW });
    const easy = await service.regradeCard({ userId: 7, cardId: 9, grade: 'easy' });
    assert.equal(easy.interval, schedule(prev, 'easy', answered).interval);
    const update = db.events.find(event => event.sql.includes('UPDATE user_progress'));
    const again = schedule(prev, 'easy', answered);
    assert.deepEqual(update.params, [again.interval, again.ease, again.reps, again.lapses, again.due, 1, 7, 9]);
    assert.doesNotMatch(update.sql, /srs_prev/, 'the state before the first answer stays, so the grade can change again');
    assert.match(db.events[0].sql, /s\.user_id = up\.user_id[\s\S]*up\.user_id = \?/);

    // a driver that returns JSON columns parsed works the same; Quên sets is_known back to 0
    const parsed = fakeDatabase(sql => sql.includes('FOR UPDATE') ? [[{ prev, prevAt: answered }]] : [{ affectedRows: 1 }]);
    const forgot = await createFlashcardService({ db: parsed, now: () => NOW }).regradeCard({ userId: 7, cardId: 9, grade: 'again' });
    assert.equal(forgot.interval, 0);
    assert.equal(parsed.events.find(event => event.sql.includes('UPDATE user_progress')).params[5], 0);
});

test("a grade cannot be changed after the day it was given, on a card never graded, or someone else's card", async () => {
    const yesterday = fakeDatabase(sql => sql.includes('FOR UPDATE') ? [[{ prev: '{"interval":1,"ease":250,"reps":1,"lapses":0}', prevAt: MIDNIGHT - 1 }]] : [{ affectedRows: 1 }]);
    await assert.rejects(createFlashcardService({ db: yesterday, now: () => NOW }).regradeCard({ userId: 7, cardId: 9, grade: 'good' }), error => error.status === 400);
    const none = fakeDatabase(() => [[]]);
    await assert.rejects(createFlashcardService({ db: none, now: () => NOW }).regradeCard({ userId: 7, cardId: 9, grade: 'good' }), error => error.status === 403);
    await assert.rejects(createFlashcardService({ db: none, now: () => NOW }).regradeCard({ userId: 7, cardId: 9, grade: 'perfect' }), error => error.status === 400);
    for (const db of [yesterday, none]) assert.equal(db.events.some(event => /^\s*UPDATE/.test(event.sql)), false);
});

test('a database without the regrade columns still saves grades; regrading then says it is not available', async () => {
    const missing = Object.assign(new Error("Unknown column 'srs_prev' in 'field list'"), { code: 'ER_BAD_FIELD_ERROR', errno: 1054 });
    const db = fakeDatabase(sql => {
        if (sql.includes('FOR UPDATE')) return [[{ setId: 8, interval: 3, ease: 250, reps: 2, lapses: 0, due: NOW - DAY, known: 1 }]];
        if (sql.includes('srs_prev')) throw missing;
        return [{ affectedRows: 1 }];
    });
    const service = createFlashcardService({ db, now: () => NOW });
    const warn = console.warn; console.warn = () => {};
    try {
        const first = await service.reviewCard({ userId: 7, cardId: 9, grade: 'good' });
        assert.equal(first.interval, 8);
        const saved = db.events.filter(event => event.sql.includes('UPDATE user_progress') && !event.sql.includes('srs_prev'));
        assert.equal(saved.length, 1, 'saved without the new columns');
        assert.deepEqual(saved[0].params, [8, 250, 3, 0, MIDNIGHT + 8 * DAY, 1, 7, 9]);
        // the next grade goes straight to the plain update
        const before = db.events.length;
        await service.reviewCard({ userId: 7, cardId: 9, grade: 'easy' });
        assert.equal(db.events.slice(before).some(event => event.sql.includes('srs_prev')), false);
        await assert.rejects(service.regradeCard({ userId: 7, cardId: 9, grade: 'hard' }), error => error.status === 400);
    } finally { console.warn = warn; }
});
