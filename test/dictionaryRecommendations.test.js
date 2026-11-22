const assert = require('node:assert/strict');
const test = require('node:test');
const { buildRecommendations, dictionaryEntry, lookupSignal } = require('../public/Global/practice-recommendations');
const { getDictionaryRecommendations } = require('../services/dictionaryRecommendations');

const now = new Date('2026-11-22T05:00:00Z');
const vocab = {
    id: 'library-entry', word: '図書館', reading: 'としょかん',
    meaning_vi: 'Thư viện', examples_ja: '図書館で勉強します。', examples_vi: 'Tôi học ở thư viện.'
};

test('popular recommendations are usable and stable within a Vietnam calendar day', () => {
    const first = buildRecommendations({ now });
    assert.equal(first.featured.reason, 'Từ thông dụng');
    assert.ok(first.featured.exampleJa);
    assert.equal(first.topics.length, 3);
    assert.ok(first.topics.every(topic => topic.words.length === 2));
    assert.deepEqual(buildRecommendations({ now: new Date('2026-11-22T16:59:59Z') }), first);
    assert.notEqual(buildRecommendations({ now: new Date('2026-11-22T17:00:00Z') }).featured.word, first.featured.word);
});

test('local lookups support both older history and a saved dictionary entry', () => {
    const signals = [
        lookupSignal({ search_key: '図書館', search_count: 4, last_searched: now, practiceEntry: dictionaryEntry(vocab) }),
        lookupSignal({ search_key: '駅', search_count: 2, last_searched: now, meaning: 'Nhà ga' }),
        lookupSignal({ search_key: '時計', search_count: 3, last_searched: now, meaning: 'Đồng hồ' })
    ];
    const recommendation = buildRecommendations({ signals, now });
    assert.equal(recommendation.featured.word, '図書館');
    assert.equal(recommendation.featured.id, 'library-entry');
    assert.equal(recommendation.featured.reason, 'Bạn đã tra từ này 4 lần');
    assert.equal(recommendation.topics[0].label, 'Ôn lại');
    assert.deepEqual(recommendation.topics[0].words.map(entry => entry.word), ['時計']);
    assert.equal(recommendation.topics[1].label, 'Đi lại');
});

test('recent study prioritizes starred cards and suppresses known words without an active study signal', () => {
    const entries = new Map([['図書館', dictionaryEntry(vocab)]]);
    const recommendation = buildRecommendations({
        now, entries, signals: [
            { kind: 'known', word: '駅' },
            { kind: 'lookup', word: '駅', count: 10, time: now },
            { kind: 'starred', word: '図書館', deck: 'Ôn N5', time: now },
            { kind: 'lookup', word: '水', count: 2, time: new Date('2026-10-01') }
        ]
    });
    assert.equal(recommendation.featured.word, '図書館');
    assert.equal(recommendation.featured.reason, 'Thẻ bạn đã gắn sao trong bộ “Ôn N5”');
    assert.ok(recommendation.topics.every(topic => !topic.words.some(entry => entry.word === '駅')));
});

test('dictionary examples use the same sense index and keep missing translations empty', () => {
    const entry = dictionaryEntry({ ...vocab, meaning_vi: '; Thư viện', examples_ja: 'Một nghĩa khác; 図書館で読みます。', examples_vi: 'Một nghĩa khác' });
    assert.equal(entry.exampleJa, '図書館で読みます。');
    assert.equal(entry.exampleVi, '');
    assert.equal(dictionaryEntry({ ...vocab, meaningSource: 'gemini-failed' }), null);
});

test('service reads only the authenticated account and resolves old flashcard readings in a bounded exact batch', async () => {
    const history = [
        { search_key: '駅', search_count: 2, last_searched: now },
        { search_key: '未収録', search_count: 10, last_searched: now }
    ];
    const progress = [{ front_html: '<p>としょかん</p>', is_known: 0, is_starred: 1, last_reviewed: now, deck: 'Đọc sách' }];
    const queries = [];
    const db = {
        async query(sql, params) {
            queries.push({ sql, params });
            if (sql.includes('FROM search_history')) return [history];
            if (sql.includes('FROM user_progress')) return [progress];
            if (sql.includes('WHERE reading IN')) return [[vocab]];
            if (sql.includes('WHERE word IN')) return [[]];
            throw Error('Unexpected query');
        }
    };
    const recommendation = await getDictionaryRecommendations({ userId: 7, db, now });
    assert.deepEqual(queries.slice(0, 2).map(query => query.params), [[7], [7]]);
    assert.match(queries[1].sql, /s\.user_id = p\.user_id/);
    assert.equal(queries.length, 4);
    assert.deepEqual(queries[2].params, ['駅', '未収録', 'としょかん']);
    assert.equal(recommendation.featured.word, '図書館');
    assert.equal(recommendation.featured.id, 'library-entry');
    await assert.rejects(getDictionaryRecommendations({ userId: 0, db, now }), /Invalid recommendation user/);
    assert.equal(queries.length, 4);
});

test('new account returns popular words without querying vocabulary', async () => {
    let reads = 0;
    const result = await getDictionaryRecommendations({
        userId: 5, now, db: { async query() { reads++; return [[]]; } }
    });
    assert.equal(reads, 2);
    assert.deepEqual(result, buildRecommendations({ now }));
});
