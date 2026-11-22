const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const {
    createAiReadService
} = require('../services/aiReadService');
const {
    createDictionaryReadService
} = require('../services/dictionaryReadService');
const {
    TOOL_NAMES,
    createAiToolRegistry
} = require('../services/aiToolRegistry');

function createQueuedDatabase(responses) {
    const queries = [];

    return {
        queries,
        async query(sql, params) {
            queries.push({ sql, params });
            assert.match(sql, /^\s*SELECT\b/i);
            assert.doesNotMatch(sql, /\b(INSERT|UPDATE|DELETE|REPLACE|CALL)\b/i);
            return [responses.shift() || []];
        }
    };
}

test('read services use only SELECT and return no flashcard HTML or user secrets', async () => {
    const database = createQueuedDatabase([
        [
            {
                searchKey: '残念',
                searchCount: '2',
                lastSearched: '2026-09-03 09:00:00'
            }
        ],
        [{ totalSets: '2' }],
        [{ totalCards: '3', knownCards: '1', learningCards: '2', starredCards: '1' }],
        [{ totalFolders: '1' }],
        [{ totalSearches: '5' }],
        [
            {
                id: 10,
                title: 'Bộ của A',
                totalCards: '2',
                knownCards: '0',
                learningCards: '2',
                starredCards: '1',
                createdAt: '2026-09-02 10:00:00'
            },
            {
                id: 11,
                title: 'Bộ đã thuộc',
                totalCards: '1',
                knownCards: '1',
                learningCards: '0',
                starredCards: '0',
                createdAt: '2026-09-01 10:00:00'
            }
        ],
        [
            {
                id: 10,
                title: 'Bộ của A',
                totalCards: '2',
                knownCards: '1',
                learningCards: '1',
                starredCards: '1',
                createdAt: '2026-09-02 10:00:00'
            }
        ],
        [
            {
                id: 20,
                name: 'Ôn N5',
                totalSets: '1',
                createdAt: '2026-09-01 08:00:00'
            }
        ]
    ]);
    const readService = createAiReadService({ db: database });

    const history = await readService.getMySearchHistory({
        userId: 101,
        arguments: { limit: 1 }
    });
    const summary = await readService.getMyLearningSummary({ userId: 101 });
    const sets = await readService.listMyFlashcardSets({
        userId: 101,
        arguments: { limit: 1, sort: 'oldest' }
    });
    const folders = await readService.getMyFolderSummary({ userId: 101 });

    assert.deepEqual(history.items[0], {
        searchKey: '残念',
        searchCount: 2,
        lastSearched: '2026-09-03 09:00:00'
    });
    assert.equal(history.limit, 1);
    assert.equal(summary.totalSets, 2);
    assert.equal(summary.totalCards, 3);
    assert.equal(summary.knownCards, 1);
    assert.equal(summary.learningCards, 2);
    assert.equal(summary.starredCards, 1);
    assert.equal(summary.totalFolders, 1);
    assert.equal(summary.totalSearches, 5);
    assert.equal(summary.weakestSets[0].unknownRate, 1);
    assert.match(summary.weakestSetsRule, /learningCards \/ totalCards/);
    assert.equal(sets.items[0].totalCards, 2);
    assert.equal(sets.sort, 'oldest');
    assert.deepEqual(folders.items[0], {
        id: 20,
        name: 'Ôn N5',
        totalSets: 1,
        createdAt: '2026-09-01 08:00:00'
    });

    const serializedResult = JSON.stringify({ history, summary, sets, folders });
    assert.doesNotMatch(serializedResult, /front_html|back_html|password|refresh_token|google_id/i);
    assert.equal(database.queries.length, 8);
    assert.deepEqual(database.queries[0].params, [101, 1]);
    assert.deepEqual(database.queries[1].params, [101]);
    assert.deepEqual(database.queries[2].params, [101, 101]);
    assert.deepEqual(database.queries[6].params, [101, 101, 1]);
    assert.deepEqual(database.queries[7].params, [101, 101]);
    assert.match(database.queries[6].sql, /ORDER BY s\.created_at ASC, s\.id ASC/);
    database.queries
        .filter((query) => /learningCards/.test(query.sql))
        .forEach((query) => assert.match(query.sql, /f\.id IS NOT NULL AND COALESCE\(up\.is_known, 0\) = 0/));
});

test('tool registry exposes only the five read-only tools and rejects model-supplied user IDs', async () => {
    const calls = [];
    const fakeAiReadService = {
        getMySearchHistory: async (context) => {
            calls.push(['history', context]);
            return { ok: true };
        },
        getMyLearningSummary: async (context) => {
            calls.push(['summary', context]);
            return { ok: true };
        },
        listMyFlashcardSets: async (context) => {
            calls.push(['sets', context]);
            return { ok: true };
        },
        getMyFolderSummary: async (context) => {
            calls.push(['folders', context]);
            return { ok: true };
        }
    };
    const fakeDictionaryReadService = {
        lookupDictionary: async (context) => {
            calls.push(['dictionary', context]);
            return { complete: false };
        }
    };
    const registry = createAiToolRegistry({
        aiReadService: fakeAiReadService,
        dictionaryReadService: fakeDictionaryReadService
    });

    assert.deepEqual(registry.getToolDeclarations().map((tool) => tool.name), TOOL_NAMES);
    assert.doesNotMatch(JSON.stringify(registry.getToolDeclarations()), /userId/i);
    assert.equal(registry.has('get_my_learning_summary'), true);
    assert.equal(registry.has('admin_delete_user'), false);

    const result = await registry.execute({
        name: 'get_my_search_history',
        args: { limit: 3 },
        context: { userId: 101, requestId: 'request-1' }
    });
    assert.deepEqual(result, { ok: true });
    assert.equal(calls[0][1].userId, 101);
    assert.equal(calls[0][1].arguments.limit, 3);

    await assert.rejects(
        () => registry.execute({
            name: 'get_my_search_history',
            args: { limit: 3, userId: 202 },
            context: { userId: 101, requestId: 'request-2' }
        }),
        (error) => error.code === 'AI_TOOL_ARGUMENT_INVALID'
    );
    await assert.rejects(
        () => registry.execute({
            name: 'lookup_dictionary',
            args: { query: 'x'.repeat(101) },
            context: { userId: 101 }
        }),
        (error) => error.code === 'AI_TOOL_ARGUMENT_INVALID'
    );
    await assert.rejects(
        () => registry.execute({
            name: 'list_my_flashcard_sets',
            args: { sort: 'admin' },
            context: { userId: 101 }
        }),
        (error) => error.code === 'AI_TOOL_ARGUMENT_INVALID'
    );
    await assert.rejects(
        () => registry.execute({
            name: 'get_my_search_history',
            args: { limit: 31 },
            context: { userId: 101 }
        }),
        (error) => error.code === 'AI_TOOL_ARGUMENT_INVALID'
    );
    await assert.rejects(
        () => registry.execute({
            name: 'run_sql',
            args: { sql: 'DELETE FROM users' },
            context: { userId: 101 }
        }),
        (error) => error.code === 'AI_TOOL_NOT_ALLOWED'
    );
    assert.equal(calls.length, 1);
});

test('dictionary read service uses explicit SELECT data and never calls dictionary enrichment', async () => {
    const database = createQueuedDatabase([
        [{
            id: 'v-1',
            word: '残念',
            reading: 'ざんねん',
            hanTu: 'TÀN NIỆM',
            meaningVi: 'đáng tiếc',
            partOfSpeech: 'Tính từ đuôi Na',
            jlptLevel: 'N3',
            examplesJa: '残念です。',
            examplesVi: 'Thật đáng tiếc.',
            synonyms: '[[{"word":"遺憾","reading":"いかん","meaning":"đáng tiếc"}]]',
            antonyms: '[]'
        }]
    ]);
    const dictionaryService = createDictionaryReadService({ db: database });

    const result = await dictionaryService.lookupDictionary({
        arguments: { query: '  残念  ' }
    });

    assert.equal(result.found, true);
    assert.equal(result.complete, true);
    assert.equal(result.entry.word, '残念');
    assert.equal(result.entry.meaningVi, 'đáng tiếc');
    assert.equal(result.entry.hanTu, 'TÀN NIỆM');
    assert.deepEqual(result.entry.synonyms, [[
        { word: '遺憾', reading: 'いかん', meaning: 'đáng tiếc' }
    ]]);
    assert.equal(Object.prototype.hasOwnProperty.call(result.entry, 'meaningEn'), false);
    assert.equal(database.queries.length, 1);
    assert.deepEqual(database.queries[0].params, ['残念', '残念', '残念', 1, '残念', '残念', '残念', 1, 1]);

    const serviceSource = fs.readFileSync(
        path.join(__dirname, '..', 'services', 'dictionaryReadService.js'),
        'utf8'
    );
    assert.doesNotMatch(serviceSource, /dictionaryController|generateDictionaryEntry/);
    assert.doesNotMatch(serviceSource, /\b(?:INSERT INTO|UPDATE\s+\w+|DELETE FROM|REPLACE INTO|CALL\s+\w+)\b/i);
});

test('dictionary read service marks missing core metadata as incomplete', async () => {
    const database = createQueuedDatabase([
        [{
            word: '学ぶ',
            reading: 'まなぶ',
            meaningVi: 'học',
            hanTu: '',
            partOfSpeech: 'Động từ',
            jlptLevel: '',
            examplesJa: '',
            examplesVi: '',
            synonyms: '努力, 勉強'
        }]
    ]);
    const dictionaryService = createDictionaryReadService({ db: database });

    const result = await dictionaryService.lookupDictionary({
        arguments: { query: '学ぶ' }
    });

    assert.equal(result.complete, false);
    assert.deepEqual(result.missingFields, ['jlptLevel', 'examplesJa', 'examplesVi']);
    assert.equal(result.entry.hanTu, 'HỌC');
    assert.deepEqual(result.entry.synonyms, ['努力', '勉強']);
});

test('dictionary read service reports incomplete or missing data instead of inventing it', async () => {
    const database = createQueuedDatabase([[], [], []]);
    const dictionaryService = createDictionaryReadService({ db: database });

    const result = await dictionaryService.lookupDictionary({
        arguments: { query: '存在しない' }
    });

    assert.deepEqual(result, {
        complete: false,
        found: false,
        query: '存在しない',
        message: 'Không tìm thấy mục từ trong kho từ điển read-only.'
    });
    assert.equal(database.queries.length, 3);
    assert.match(database.queries[2].sql, /word LIKE \?/);
});
