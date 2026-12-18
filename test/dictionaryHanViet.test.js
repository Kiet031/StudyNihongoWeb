const test = require('node:test');
const assert = require('node:assert/strict');
const { getHanViet } = require('../services/hanViet');
const { searchWordWithDependencies } = require('../controllers/dictionaryController');
const { mapDictionaryRow } = require('../services/dictionaryReadService');

test('reads only the visible Kanji in order, including Japanese forms and repeat marks', () => {
    const cases = {
        '学校': 'HỌC HIỆU',
        '帰国': 'QUY QUỐC',
        '素晴らしい': 'TỐ TÌNH',
        '食べる': 'THỰC',
        'お金': 'KIM',
        '簡単': 'GIẢN ĐƠN',
        '場合': 'TRƯỜNG HỢP',
        '銀行': 'NGÂN HÀNG',
        '旅行': 'LỮ HÀNH',
        '人々': 'NHÂN NHÂN',
        '峠': 'Chưa xác định',
        'ありがとう': 'Không có',
        'コーヒー': 'Không có',
        'ｺｰﾋｰ': 'Không có'
    };
    for (const [word, reading] of Object.entries(cases)) assert.equal(getHanViet(word), reading, word);
});

const completeWord = {
    id: 431, meaning_vi: 'cà phê', reading: 'こーひー', type: 'Danh từ',
    jlpt_level: 'N5', examples_ja: 'コーヒーを飲む。', examples_vi: 'Uống cà phê.',
    synonyms: '[]', antonyms: '[]'
};

async function search(question, dependencies, { user, status = 200 } = {}) {
    const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; } };
    await searchWordWithDependencies({ query: { q: question }, headers: {}, user, get: () => undefined, socket: {} }, response, dependencies);
    assert.equal(response.statusCode, status);
    return response.body;
}

test('complete stored entries ignore old model readings without requesting enrichment', async () => {
    for (const [word, expected] of [['コーヒー', 'Không có'], ['学校', 'HỌC HIỆU']]) {
        const sqlCalls = [];
        const body = await search(word, {
            database: { query: async (sql, args) => {
                sqlCalls.push(sql);
                assert.equal(args[0], word);
                return [[{ ...completeWord, kanji: word, han_tu: 'SÁNG TẠO' }]];
            } },
            generateEntry: async () => assert.fail('Han-Viet alone must not call Gemini')
        });
        assert.equal(body.vocab.han_tu, expected);
        assert.equal(body.vocab.meaningSource, 'database');
        assert.equal(sqlCalls.length, 1);
        assert.match(sqlCalls[0], /WHEN CAST\(word AS BINARY\) = CAST\(\? AS BINARY\) THEN 0/);
    }
});

test('saved Vietnamese meanings return immediately even when optional metadata is missing', async () => {
    const body = await search('言葉', {
        database: { query: async () => [[{
            id: 'word', kanji: '言葉', reading: 'ことば', meaning_vi: 'từ ngữ', synonyms: null
        }]] },
        generateEntry: async () => assert.fail('A saved meaning must not wait for Gemini')
    });
    assert.equal(body.vocab.kanji, '言葉');
    assert.equal(body.vocab.meaningSource, 'database');
    assert.equal(body.vocab.meaning, 'từ ngữ');
});

test('a clicked suggestion opens its own row even if the headword is shared', async () => {
    const response = { json(body) { this.body = body; } };
    await searchWordWithDependencies({ query: { q: '言葉', vocabId: 'picked' }, headers: {} }, response, {
        database: { query: async (sql, args) => {
            assert.match(sql, /WHERE id = \? AND CAST\(word AS BINARY\) = CAST\(\? AS BINARY\)/);
            assert.deepEqual(args, ['picked', '言葉']);
            return [[{ ...completeWord, id: 'picked', kanji: '言葉' }]];
        } }
    });
    assert.equal(response.body.vocab.id, 'picked');
});

test('translation fallback labels Japanese text from the written characters and leaves Vietnamese input alone', async () => {
    const dependencies = {
        database: { query: async () => [[]] },
        translate: async () => ({ text: 'bản dịch thử', index: 1 })
    };
    const signedIn = { user: { id: 7 } };
    const kana = await search('コーヒー', dependencies, signedIn);
    assert.equal(kana.isTranslation, true);
    assert.equal(kana.han_tu, 'Không có');
    assert.equal((await search('素晴らしい', dependencies, signedIn)).han_tu, 'TỐ TÌNH');
    assert.equal((await search('Hôm nay trời đẹp.', dependencies, signedIn)).han_tu, undefined);
});

test('guests get ten AI translations a day, then must sign in; long keywords never reach the AI', async () => {
    let translated = 0;
    const buckets = new Map();
    const dependencies = {
        database: { query: async (sql, args) => {
            if (sql.startsWith('INSERT INTO rate_limits')) {
                const [bucket, now, expired] = args;
                const row = buckets.get(bucket);
                if (!row || row.window_start_ms <= expired) buckets.set(bucket, { hits: 1, window_start_ms: now });
                else row.hits += 1;
                return [{}];
            }
            if (sql.startsWith('SELECT hits')) return [[buckets.get(args[0])]];
            return [[]];
        } },
        translate: async () => { translated += 1; return { text: 'bản dịch thử', index: 1 }; }
    };
    for (let use = 1; use <= 10; use += 1) {
        const body = await search('コーヒー', dependencies);
        assert.equal(body.isTranslation, true);
        assert.equal(body.guestAiRemaining, 10 - use);
    }
    const blocked = await search('コーヒー', dependencies, { status: 403 });
    assert.match(blocked.message, /Đăng nhập/u);
    assert.equal(translated, 10);

    const member = await search('コーヒー', dependencies, { user: { id: 7 } });
    assert.equal(member.guestAiRemaining, undefined);
    await search('あ'.repeat(256), dependencies, { user: { id: 7 }, status: 400 });
    assert.equal(translated, 11);
});

test('without the rate_limits table guests are asked to sign in instead of reaching the AI', async () => {
    let translated = 0;
    const body = await search('コーヒー', {
        database: { query: async (sql) => {
            if (sql.includes('rate_limits')) throw Object.assign(new Error('no table'), { code: 'ER_NO_SUCH_TABLE' });
            return [[]];
        } },
        translate: async () => { translated += 1; return { text: 'x', index: 1 }; }
    }, { status: 403 });
    assert.match(body.message, /Đăng nhập/u);
    assert.equal(translated, 0);
});

test('missing meanings still use AI and persist only the locally checked Han-Viet reading', async () => {
    const writes = [];
    const body = await search('学校', {
        database: { query: async (sql, args) => {
            if (/^SELECT/u.test(sql)) return [[{ ...completeWord, kanji: '学校', meaning_vi: null }]];
            assert.match(sql, /^UPDATE vocabularies/u);
            writes.push(args);
            return [{ affectedRows: 1 }];
        } },
        generateEntry: async () => ({ index: 2, entry: {
            ...completeWord, meaning_vi: 'trường học', han_tu: 'HỌC GIÁO', roles: 'Danh từ'
        } })
    });
    assert.equal(body.vocab.meaning, 'trường học');
    assert.equal(body.vocab.han_tu, 'HỌC HIỆU');
    assert.equal(writes.length, 1);
    assert.equal(writes[0][0], 'HỌC HIỆU');
});

test('Sensei treats kana as a complete Han-Viet field and distinguishes unconfirmed Kanji', () => {
    const row = { ...completeWord, han_tu: 'CÀ PHÊ', roles: 'Danh từ' };
    assert.equal(mapDictionaryRow({ ...row, word: 'コーヒー' }).entry.hanTu, 'Không có');
    assert.ok(!mapDictionaryRow({ ...row, word: 'コーヒー' }).missingFields);
    assert.ok(mapDictionaryRow({ ...row, word: '峠' }).missingFields.includes('hanTu'));
});
