const test = require('node:test');
const assert = require('node:assert/strict');
const { createFlashcardService } = require('../services/flashcardService');

function fakeDatabase(reply) {
    const events = [];
    const query = async (sql, params) => {
        events.push({ type: 'query', sql, params });
        return reply(sql, params);
    };
    const connection = {
        query,
        async beginTransaction() { events.push({ type: 'begin' }); },
        async commit() { events.push({ type: 'commit' }); },
        async rollback() { events.push({ type: 'rollback' }); },
        release() { events.push({ type: 'release' }); }
    };
    return {
        events,
        query,
        async getConnection() { events.push({ type: 'connection' }); return connection; }
    };
}

test('creating a set commits parent and cards together, and rolls both back when card insertion fails', async () => {
    const good = fakeDatabase((sql) => sql.includes('INSERT INTO flashcard_sets')
        ? [{ insertId: 41 }]
        : [{ affectedRows: 2 }]);
    const setId = await createFlashcardService({ db: good }).createSet({
        userId: 7, title: 'N5', cards: [{ frontHTML: '家族', backHTML: 'gia đình' }]
    });
    assert.equal(setId, 41);
    assert.deepEqual(good.events.map((event) => event.type),
        ['connection', 'begin', 'query', 'query', 'commit', 'release']);
    assert.deepEqual(good.events[2].params, [7, 'N5']);

    const broken = fakeDatabase((sql) => {
        if (sql.includes('INSERT INTO flashcard_sets')) return [{ insertId: 42 }];
        throw new Error('card insert failed');
    });
    await assert.rejects(
        createFlashcardService({ db: broken }).createSet({
            userId: 7, title: 'N5', cards: [{ frontHTML: '家族', backHTML: 'gia đình' }]
        }),
        /card insert failed/
    );
    assert.deepEqual(broken.events.map((event) => event.type),
        ['connection', 'begin', 'query', 'query', 'rollback', 'release']);
});

test('updating a set rejects a foreign card before any deletion and rolls back', async () => {
    const db = fakeDatabase((sql) => {
        if (sql.includes('FROM flashcard_sets')) return [[{ id: 8 }]];
        if (sql.includes('SELECT id FROM flashcards')) return [[]];
        throw new Error(`unexpected SQL: ${sql}`);
    });
    await assert.rejects(
        createFlashcardService({ db }).updateSet({
            userId: 7, setId: 8, title: 'Other',
            cards: [{ id: 99, frontHTML: 'A', backHTML: 'B' }]
        }),
        (error) => error.status === 403
    );
    assert.equal(db.events.some((event) => event.sql?.startsWith('DELETE')), false);
    assert.deepEqual(db.events.map((event) => event.type).slice(-2), ['rollback', 'release']);
});

test('updating owned cards uses one transaction and preserves order', async () => {
    const db = fakeDatabase((sql) => {
        if (sql.includes('FROM flashcard_sets')) return [[{ id: 8 }]];
        if (sql.includes('SELECT id FROM flashcards')) return [[{ id: 11 }]];
        return [{ affectedRows: 1 }];
    });
    await createFlashcardService({ db }).updateSet({
        userId: 7, setId: '8', title: 'Ôn N5',
        cards: [
            { id: 11, frontHTML: 'A', backHTML: 'B' },
            { frontHTML: 'C', backHTML: 'D' }
        ]
    });
    assert.equal(db.events.some((event) => event.type === 'commit'), true);
    assert.equal(db.events.some((event) => event.type === 'rollback'), false);
    const update = db.events.find((event) => event.sql?.startsWith('UPDATE flashcards'));
    const insert = db.events.find((event) => event.sql?.startsWith('INSERT INTO flashcards'));
    assert.deepEqual(update.params, ['A', 'B', 0, 11, 8]);
    assert.deepEqual(insert.params, [8, 'C', 'D', 1]);
});

test('deletion is one owner-scoped statement and rejects another user', async () => {
    const db = fakeDatabase(() => [{ affectedRows: 0 }]);
    await assert.rejects(
        createFlashcardService({ db }).deleteSet({ userId: 7, setId: 8 }),
        (error) => error.status === 403
    );
    assert.match(db.events[0].sql, /DELETE FROM flashcard_sets WHERE id = \? AND user_id = \?/);
    assert.deepEqual(db.events[0].params, [8, 7]);
});

test('card reads and progress updates reject an unowned set or card', async () => {
    const db = fakeDatabase(() => [[]]);
    const service = createFlashcardService({ db });
    await assert.rejects(service.getCardsForStudy({ userId: 7, setId: 8 }),
        (error) => error.status === 403);
    await assert.rejects(service.getCardsForManage({ userId: 7, setId: 8 }),
        (error) => error.status === 403);
    await assert.rejects(service.updateProgress({ userId: 7, cardId: 9, isKnown: 1 }),
        (error) => error.status === 403);
    await assert.rejects(service.setStar({ userId: 7, cardId: 9, isStarred: 1 }),
        (error) => error.status === 403);
    await assert.rejects(service.resetProgress({ userId: 7, setId: 8 }),
        (error) => error.status === 403);
    assert.equal(db.events.some((event) => /^(INSERT|UPDATE|DELETE)/.test(event.sql || '')), false);
});

test('authorized card reads scope the final SQL to the owner and progress permits undo', async () => {
    const db = fakeDatabase((sql) => {
        if (sql.includes('FROM flashcard_sets WHERE')) return [[{ id: 8 }]];
        if (sql.includes('FROM flashcards AS f') && sql.includes('WHERE f.id')) return [[{ id: 9 }]];
        if (sql.includes('SELECT f.set_id FROM flashcards f')) return [[{ set_id: 8 }]];
        if (sql.includes('SELECT f.id, f.front_html')) return [[{ id: 9 }]];
        return [{ affectedRows: 1 }];
    });
    const service = createFlashcardService({ db });
    assert.deepEqual(await service.getCardsForStudy({ userId: 7, setId: 8, filter: 'starred' }), [{ id: 9 }]);
    assert.deepEqual(await service.getCardsForManage({ userId: 7, setId: 8 }), [{ id: 9 }]);
    await service.updateProgress({ userId: 7, cardId: 9, isKnown: null });
    const cardQueries = db.events.filter((event) => event.sql?.includes('SELECT f.id, f.front_html'));
    assert.equal(cardQueries.length, 2);
    for (const event of cardQueries) {
        assert.match(event.sql, /s\.user_id = \?/);
        assert.deepEqual(event.params, [7, 7, 8]);
    }
    const progress = db.events.find((event) => event.sql?.includes('INSERT INTO user_progress'));
    assert.deepEqual(progress.params, [7, 9, null]);
});

test('invalid IDs, duplicate card IDs, and invalid progress flags are rejected before writes', async () => {
    const db = fakeDatabase(() => { throw new Error('database should not be used'); });
    const service = createFlashcardService({ db });
    await assert.rejects(service.createSet({ userId: 7, title: 'N5', cards: [] }),
        (error) => error.status === 400);
    await assert.rejects(service.updateSet({ userId: 7, setId: 8, cards: [
        { id: 9 }, { id: 9 }
    ] }), (error) => error.status === 400);
    await assert.rejects(service.updateProgress({ userId: 7, cardId: 9, isKnown: '1' }),
        (error) => error.status === 400);
    await assert.rejects(service.deleteSet({ userId: 7, setId: '8 OR 1=1' }),
        (error) => error.status === 400);
    assert.equal(db.events.length, 0);
});
