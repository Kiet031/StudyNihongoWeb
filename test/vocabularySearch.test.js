const test = require('node:test');
const assert = require('node:assert/strict');
const { rankedVocabularyFilter, searchVocabulary, suggestVocabulary } = require('../services/vocabularySearch');

test('Japanese detail lookup stops after a ranked exact word or reading match', async () => {
    const database = {
        async query(sql, params) {
            assert.match(sql, /WHERE word = \?/);
            assert.match(sql, /WHERE reading = \?/);
            assert.match(sql, /ORDER BY matches\.match_rank/);
            assert.ok(!sql.includes('LIKE'));
            assert.equal(params[0], '言葉');
            return [[{ id: '1264540', word: '言葉', match_rank: 0 }]];
        }
    };
    const result = await searchVocabulary(database, '言葉', { columns: 'id, word' });
    assert.deepEqual(result, { match: 'exact', rows: [{ id: '1264540', word: '言葉' }] });
});

test('Japanese suggestions keep exact and prefix results ahead of the contains results', async () => {
    const calls = [];
    const database = {
        async query(sql, params) {
            calls.push(sql);
            if (sql.includes('AS headwords')) {
                assert.equal(params[2], '言葉%');
                return [[{ id: '2', word: '言葉', match_rank: 0 }, { id: '3', word: '言葉遣い', match_rank: 20 }]];
            }
            assert.match(sql, /word NOT LIKE \? ESCAPE '!' AND reading NOT LIKE \? ESCAPE '!'/);
            return [[{ id: '1', word: '棄言葉', match_rank: 40 }]];
        }
    };
    const options = { columns: 'id, word', limit: 8 };
    const primary = await suggestVocabulary(database, '言葉', { ...options, mode: 'primary' });
    assert.equal(calls.length, 1);
    assert.equal(primary.hasRelated, true);
    assert.deepEqual(primary.rows.map(row => row.word), ['言葉', '言葉遣い']);

    const full = await suggestVocabulary(database, '言葉', options);
    assert.deepEqual(full.rows.map(row => row.word), ['言葉', '言葉遣い', '棄言葉']);
});

test('lookup wildcard characters are searched as literal input', () => {
    const filter = rankedVocabularyFilter('100%_!', ['word']);
    assert.deepEqual(filter.whereParams, ['%100!%!_!!%']);
    assert.deepEqual(filter.rankParams, ['100%_!', '100%_!', '100!%!_!!%', '%100!%!_!!%']);
});
