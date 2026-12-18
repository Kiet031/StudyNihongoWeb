const test = require('node:test');
const assert = require('node:assert/strict');
const { createFlashcardService } = require('../services/flashcardService');

function fakeDatabase(reply) {
    const events = [];
    const query = async (sql, params) => {
        events.push({ sql, params });
        return reply(sql, params);
    };
    const connection = {
        query, async beginTransaction() { events.push({ sql: 'BEGIN' }); }, async commit() { events.push({ sql: 'COMMIT' }); },
        async rollback() { events.push({ sql: 'ROLLBACK' }); }, release() {}
    };
    return { events, query, async getConnection() { return connection; } };
}
const writes = db => db.events.filter(event => /^\s*(INSERT|UPDATE|DELETE)/.test(event.sql));

test('only the owner publishes a set, and the first publication date is kept', async () => {
    const owned = fakeDatabase(sql => sql.includes('FROM flashcard_sets WHERE') ? [[{ id: 8 }]] : [{ affectedRows: 1 }]);
    await createFlashcardService({ db: owned }).setVisibility({ userId: 7, setId: 8, isPublic: true });
    const update = writes(owned)[0];
    assert.match(update.sql, /IFNULL\(published_at, NOW\(\)\)[\s\S]*WHERE id = \? AND user_id = \?/);
    assert.deepEqual(update.params, [1, true, 8, 7]);

    const foreign = fakeDatabase(() => [[]]);
    const service = createFlashcardService({ db: foreign });
    await assert.rejects(service.setVisibility({ userId: 7, setId: 8, isPublic: true }), error => error.status === 403);
    await assert.rejects(service.setVisibility({ userId: 7, setId: 8, isPublic: 'yes' }), error => error.status === 400);
    assert.equal(writes(foreign).length, 0);
});

test('the public list searches titles literally, pages by twenty and only shows public sets', async () => {
    const rows = Array.from({ length: 21 }, (_, index) => ({ id: index + 1 }));
    const db = fakeDatabase(() => [rows]);
    const service = createFlashcardService({ db });
    const result = await service.listPublic({ q: ' 100%_N5 ', sort: 'popular', page: '2' });
    assert.equal(result.sets.length, 20);
    assert.equal(result.hasMore, true);
    const [event] = db.events;
    assert.match(event.sql, /WHERE s\.is_public = 1 AND s\.title LIKE \? ESCAPE '!'/);
    assert.match(event.sql, /ORDER BY s\.copy_count DESC/);
    assert.deepEqual(event.params, ['%100!%!_N5%', 21, 20]);

    await service.listPublic({});
    assert.doesNotMatch(db.events[1].sql, /LIKE/);
    assert.deepEqual(db.events[1].params, [21, 0]);
    for (const bad of [{ sort: 'random' }, { page: 0 }, { page: '1; DROP' }]) {
        await assert.rejects(service.listPublic(bad), error => error.status === 400);
    }
});

test('a private or missing set is not found; a public one comes with its cards and a still-public source', async () => {
    const missing = fakeDatabase(() => [[]]);
    await assert.rejects(createFlashcardService({ db: missing }).getPublicSet({ setId: 8 }), error => error.status === 404);
    assert.equal(missing.events.length, 1, 'cards are not read for a set that is not public');
    assert.match(missing.events[0].sql, /s\.is_public = 1/);

    const db = fakeDatabase(sql => sql.includes('FROM flashcard_sets AS s')
        ? [[{ id: 8, title: 'N5', author: 'kiet', copies: 2, sourceId: 3, sourceTitle: 'Gốc', sourceAuthor: 'an' }]]
        : [[{ id: 1, frontHTML: '家族', backHTML: 'かぞく' }]]);
    assert.deepEqual(await createFlashcardService({ db }).getPublicSet({ setId: '8' }), {
        id: 8, title: 'N5', author: 'kiet', copies: 2, source: { id: 3, title: 'Gốc', author: 'an' },
        cards: [{ id: 1, frontHTML: '家族', backHTML: 'かぞく' }]
    });
});

test('copying makes the user a snapshot of the cards in one transaction and counts the copy', async () => {
    const db = fakeDatabase(sql => {
        if (sql.includes('FOR UPDATE')) return [[{ id: 8, userId: 3, title: 'N5' }]];
        if (sql.includes('SELECT front_html')) return [[{ front_html: 'A', back_html: 'a' }, { front_html: 'B', back_html: 'b' }]];
        if (sql.includes('INSERT INTO flashcard_sets')) return [{ insertId: 50 }];
        return [{ affectedRows: 1 }];
    });
    assert.equal(await createFlashcardService({ db }).copyPublicSet({ userId: 7, setId: 8 }), 50);
    const [set, cards, count] = writes(db);
    assert.deepEqual(set.params, [7, 'N5', 8]);
    assert.deepEqual(cards.params, [[[50, 'A', 'a', 0], [50, 'B', 'b', 1]]]);
    assert.match(count.sql, /copy_count = copy_count \+ 1/);
    assert.equal(db.events.at(-1).sql, 'COMMIT');

    for (const [reply, status] of [
        [() => [[]], 404],                                                       // private or gone
        [sql => sql.includes('FOR UPDATE') ? [[{ id: 8, userId: 7, title: 'N5' }]] : [[]], 400]   // own set
    ]) {
        const refused = fakeDatabase(reply);
        await assert.rejects(createFlashcardService({ db: refused }).copyPublicSet({ userId: 7, setId: 8 }), error => error.status === status);
        assert.equal(writes(refused).length, 0);
        assert.equal(refused.events.at(-1).sql, 'ROLLBACK');
    }
});

const { createFlashcardModeration } = require('../services/flashcardModeration');

test('a learner reports a public set once, for a listed reason, and not their own', async () => {
    const reply = (sql) => sql.includes('SELECT user_id') ? [[{ userId: 3 }]] : [{ affectedRows: 1 }];
    const db = fakeDatabase(reply);
    const service = createFlashcardService({ db });
    await service.reportPublicSet({ userId: 7, setId: 8, reason: 'spam', note: '  quảng cáo  ' });
    assert.deepEqual(writes(db)[0].params, [8, 7, 'spam', 'quảng cáo']);
    for (const [input, status] of [
        [{ reason: 'boring' }, 400], [{ reason: 'other', note: 5 }, 400], [{ reason: 'other', userId: 3 }, 400]
    ]) {
        await assert.rejects(service.reportPublicSet({ userId: 7, setId: 8, ...input }), error => error.status === status);
    }
    await assert.rejects(createFlashcardService({ db: fakeDatabase(() => [[]]) }).reportPublicSet({ userId: 7, setId: 8, reason: 'spam' }),
        error => error.status === 404, 'a private set cannot be reported');
    const twice = fakeDatabase(sql => {
        if (sql.includes('SELECT user_id')) return [[{ userId: 3 }]];
        throw Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' });
    });
    await assert.rejects(createFlashcardService({ db: twice }).reportPublicSet({ userId: 7, setId: 8, reason: 'spam' }), error => error.status === 409);
});

test('a set taken down by an admin cannot be published again by its owner, but can be made private', async () => {
    const db = fakeDatabase(sql => sql.includes('moderated_at FROM') ? [[{ id: 8, moderated_at: new Date() }]] : [{ affectedRows: 1 }]);
    const service = createFlashcardService({ db });
    await assert.rejects(service.setVisibility({ userId: 7, setId: 8, isPublic: true }), error => error.status === 400);
    assert.equal(writes(db).length, 0);
    await service.setVisibility({ userId: 7, setId: 8, isPublic: false });
    assert.equal(writes(db).length, 1);
});

test('moderation lists reported sets with their reports and records each decision', async () => {
    const db = fakeDatabase(sql => {
        if (sql.includes('FROM flashcard_sets AS s')) return [[
            { id: 8, title: 'N5', isPublic: 1, openReports: 2, cards: 10 }, { id: 9, title: 'N4', isPublic: 1, openReports: 0, cards: 4 }]];
        if (sql.includes('FROM flashcard_set_reports AS r')) return [[{ setId: 8, reason: 'spam', note: null, reporter: 'an' }]];
        return [{ affectedRows: 1 }];
    });
    const moderation = createFlashcardModeration({ db });
    const sets = await moderation.list();
    assert.deepEqual(sets.map(set => [set.id, set.isPublic, set.reports.length]), [[8, true, 1], [9, true, 0]]);
    assert.deepEqual(db.events[1].params, [[8]], 'reports are read only for sets that have some');

    await moderation.unpublish('8');
    const [takeDown, close] = writes(db);
    assert.match(takeDown.sql, /is_public = 0, moderated_at = NOW\(\)/);
    assert.match(close.sql, /status = 'removed'[\s\S]*status = 'open'/);
    await moderation.dismiss(8);
    assert.match(writes(db)[2].sql, /status = 'dismissed'/);

    await assert.rejects(moderation.unpublish('8 OR 1=1'), error => error.status === 400);
    const none = createFlashcardModeration({ db: fakeDatabase(() => [{ affectedRows: 0 }]) });
    await assert.rejects(none.allow(8), error => error.status === 404, 'allowing a set that was never taken down');
});
