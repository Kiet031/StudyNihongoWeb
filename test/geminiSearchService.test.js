const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const legacyGeminiKeyName = ['GEMINI', 'API', 'KEY'].join('_');

const {
    JAPANESE_MEANING_SYSTEM_PROMPT,
    buildJapaneseMeaningPrompt,
    createSearchKeyRotator,
    isDescriptivePartOfSpeech,
    normalizeModelText,
    normalizePartOfSpeech,
    normalizeRelationItems,
    parseDictionaryEntry,
    serializeDictionaryEntry
} = require('../services/geminiSearchService');

const {
    AI_SENSEI_SYSTEM_PROMPT,
    createSenseiKeyRotator,
    generateSenseiAnswer,
    getConfiguredSenseiKeys
} = require('../services/geminiAiSenseiService');

test('AI Sensei rotates keys and preserves conversation history during failover', async () => {
    const env = {
        GEMINIAPIKEY_AISENSEI_1: 'aisensei-key-1',
        GEMINIAPIKEY_AISENSEI_2: 'aisensei-key-2',
        GEMINIAPIKEY_AISENSEI_3: 'aisensei-key-3',
        GEMINIAPIKEY_AISENSEI_4: 'aisensei-key-4',
        GEMINIAPIKEY_AISENSEI_5: 'aisensei-key-5'
    };
    const nextSenseiKey = createSenseiKeyRotator();
    const selectedKeys = [];
    const prompts = [];
    const histories = [];
    const questions = [];
    let attempt = 0;
    const history = [
        { role: 'user', parts: [{ text: '「残念」の意味を教えて。' }] },
        { role: 'model', parts: [{ text: 'Sensei đã giải thích về 残念.' }] }
    ];

    const aiFactory = (apiKey) => {
        selectedKeys.push(apiKey);
        return {
            getGenerativeModel(options) {
                prompts.push(options.systemInstruction);
                return {
                    startChat(options) {
                        histories.push(options.history);
                        return {
                            sendMessage(question) {
                                questions.push(question);
                                if (attempt++ === 0) throw new Error('simulated quota failure');
                                return Promise.resolve({ response: { text: () => 'Câu trả lời tiếp theo của Sensei.' } });
                            }
                        };
                    }
                };
            }
        };
    };

    const result = await generateSenseiAnswer({
        question: '  Hãy nhắc lại nghĩa của từ trên.  ',
        history,
        env,
        aiFactory,
        keyRotator: nextSenseiKey
    });

    assert.deepEqual(selectedKeys, ['aisensei-key-1', 'aisensei-key-2']);
    assert.deepEqual(histories, [history, history]);
    assert.deepEqual(questions, ['Hãy nhắc lại nghĩa của từ trên.', 'Hãy nhắc lại nghĩa của từ trên.']);
    assert.equal(result.answer, 'Câu trả lời tiếp theo của Sensei.');
    assert.equal(result.keyIndex, 2);
    assert.equal(result.keyUsed, 'GEMINIAPIKEY_AISENSEI_2');
    assert.equal(prompts[0], AI_SENSEI_SYSTEM_PROMPT);
});

test('AI Sensei only accepts AISENSEI keys and never falls back to the exposed key name', async () => {
    const env = {
        [legacyGeminiKeyName]: 'old-exposed-key',
        GEMINIAPIKEY_TRANSLATE_1: 'translation-key'
    };

    assert.deepEqual(getConfiguredSenseiKeys(env), []);
    await assert.rejects(
        () => generateSenseiAnswer({
            question: 'Xin chào',
            env,
            keyRotator: createSenseiKeyRotator()
        }),
        /GEMINIAPIKEY_AISENSEI_1.*GEMINIAPIKEY_AISENSEI_5/
    );
});

test('AI Sensei frontend keeps the sliding conversation memory contract', () => {
    const sourcePath = path.join(__dirname, '..', 'public', 'AIUI', 'aiChat.js');
    const source = fs.readFileSync(sourcePath, 'utf8');

    assert.match(source, /let conversationHistory = \[\]/);
    assert.match(source, /history: conversationHistory/);
    assert.match(source, /conversationHistory\.push\(\{ role: "user"/);
    assert.match(source, /conversationHistory\.push\(\{ role: "model"/);
});

test('AI Sensei controller does not reference the removed default Gemini key', () => {
    const controllerPath = path.join(__dirname, '..', 'controllers', 'aiController.js');
    const source = fs.readFileSync(controllerPath, 'utf8');

    assert.doesNotMatch(source, new RegExp(legacyGeminiKeyName));
    assert.match(source, /generateSenseiAnswer/);
});

test('rotates configured search keys in round-robin order', () => {
    const env = {
        GEMINIAPIKEY_SEARCH_1: 'key-1',
        GEMINIAPIKEY_SEARCH_2: 'key-2',
        GEMINIAPIKEY_SEARCH_3: 'key-3',
        GEMINIAPIKEY_SEARCH_4: 'key-4',
        GEMINIAPIKEY_SEARCH_5: 'key-5'
    };
    const nextSearchKey = createSearchKeyRotator();

    const selections = Array.from({ length: 7 }, () => nextSearchKey(env));

    assert.deepEqual(
        selections.map(selection => selection.index),
        [1, 2, 3, 4, 5, 1, 2]
    );
    assert.deepEqual(
        selections.map(selection => selection.envKeyName),
        [
            'GEMINIAPIKEY_SEARCH_1',
            'GEMINIAPIKEY_SEARCH_2',
            'GEMINIAPIKEY_SEARCH_3',
            'GEMINIAPIKEY_SEARCH_4',
            'GEMINIAPIKEY_SEARCH_5',
            'GEMINIAPIKEY_SEARCH_1',
            'GEMINIAPIKEY_SEARCH_2'
        ]
    );
});

test('skips empty search keys and never falls back to the old key names', () => {
    const env = {
        [legacyGeminiKeyName]: 'old-default-key',
        GEMINIAPIKEY_TRANSLATE_1: 'old-translate-key',
        GEMINIAPIKEY_SEARCH_2: 'key-2',
        GEMINIAPIKEY_SEARCH_4: 'key-4'
    };
    const nextSearchKey = createSearchKeyRotator();

    const selections = Array.from({ length: 4 }, () => nextSearchKey(env));

    assert.deepEqual(selections.map(selection => selection.index), [2, 4, 2, 4]);
    assert.deepEqual(selections.map(selection => selection.apiKey), [
        'key-2',
        'key-4',
        'key-2',
        'key-4'
    ]);
});

test('fails clearly when no dictionary search key is configured', () => {
    assert.throws(
        () => createSearchKeyRotator()({ [legacyGeminiKeyName]: 'old-default-key' }),
        /GEMINIAPIKEY_SEARCH_1.*GEMINIAPIKEY_SEARCH_5/
    );
});

test('builds a direct Japanese lookup prompt with the word and reading', () => {
    const prompt = buildJapaneseMeaningPrompt('人', 'ひと');

    assert.match(prompt, /人/);
    assert.match(prompt, /ひと/);
    assert.match(prompt, /nghĩa tiếng Việt/i);
    assert.doesNotMatch(prompt, /meaning_en/i);
});

test('system prompt requires structured direct Japanese dictionary data', () => {
    assert.match(JAPANESE_MEANING_SYSTEM_PROMPT, /từ điển tiếng Nhật - tiếng Việt/i);
    assert.match(JAPANESE_MEANING_SYSTEM_PROMPT, /AI Sensei/i);
    assert.match(JAPANESE_MEANING_SYSTEM_PROMPT, /Độ chính xác là ưu tiên cao nhất/i);
    assert.match(JAPANESE_MEANING_SYSTEM_PROMPT, /không dùng nghĩa tiếng Anh/i);
    assert.match(JAPANESE_MEANING_SYSTEM_PROMPT, /giữ nguyên cách viết/i);
    assert.match(JAPANESE_MEANING_SYSTEM_PROMPT, /không tự thêm Kanji/i);
    assert.match(JAPANESE_MEANING_SYSTEM_PROMPT, /partOfSpeech/);
    assert.match(JAPANESE_MEANING_SYSTEM_PROMPT, /Tính từ đuôi Na/);
    assert.match(JAPANESE_MEANING_SYSTEM_PROMPT, /đúng hai ví dụ/i);
    assert.match(JAPANESE_MEANING_SYSTEM_PROMPT, /JSON hợp lệ/i);
    assert.doesNotMatch(JAPANESE_MEANING_SYSTEM_PROMPT, /"hanTu"/);
    assert.match(JAPANESE_MEANING_SYSTEM_PROMPT, /synonyms/);
    assert.match(JAPANESE_MEANING_SYSTEM_PROMPT, /antonyms/);
    assert.match(JAPANESE_MEANING_SYSTEM_PROMPT, /trực tiếp/i);
});

test('normalizes harmless markdown and quote wrappers from model output', () => {
    assert.equal(normalizeModelText('```text\ncon người\n```'), 'con người');
    assert.equal(normalizeModelText('“con người”'), 'con người');
    assert.equal(normalizeModelText('  con người  '), 'con người');
});

test('serializes meaning groups and examples in the same semicolon/comma order', () => {
    const parsedEntry = parseDictionaryEntry(JSON.stringify({
        hanTu: 'NHÂN',
        jlptLevel: 'n5',
        partOfSpeech: ['Danh từ'],
        meanings: [
            {
                synonyms: ['người', 'con người'],
                examples: [
                    { japanese: '人が多い。', vietnamese: 'Có nhiều người.' },
                    { japanese: '人が来ました。', vietnamese: 'Có người đã đến.' }
                ]
            },
            {
                synonyms: ['nhân viên'],
                examples: [
                    { japanese: '店の人に聞きます。', vietnamese: 'Tôi hỏi nhân viên cửa hàng.' },
                    { japanese: 'あの人は店員です。', vietnamese: 'Người kia là nhân viên cửa hàng.' }
                ]
            }
        ]
    }));
    const serialized = serializeDictionaryEntry(parsedEntry, '人');

    assert.equal(serialized.han_tu, 'NHÂN');
    assert.equal(serialized.roles, 'Danh từ');
    assert.equal(serialized.jlpt_level, 'N5');
    assert.equal(serialized.meaning_vi, 'người, con người; nhân viên');
    assert.equal(
        serialized.examples_ja,
        '人が多い。, 人が来ました。; 店の人に聞きます。, あの人は店員です。'
    );
    assert.equal(
        serialized.examples_vi,
        'Có nhiều người., Có người đã đến.; Tôi hỏi nhân viên cửa hàng., Người kia là nhân viên cửa hàng.'
    );
});

test('serializes synonyms and antonyms by the same meaning-group order', () => {
    const serialized = serializeDictionaryEntry({
        hanTu: 'NHÂN',
        jlptLevel: 'N5',
        partOfSpeech: ['Danh từ'],
        meanings: [
            {
                meaning: ['người', 'con người'],
                synonyms: [
                    { word: '人間', reading: 'にんげん', meaning: 'con người' },
                    { word: '人類', reading: 'じんるい', meaning: 'nhân loại' }
                ],
                antonyms: [
                    { word: '物', reading: 'もの', meaning: 'vật' }
                ],
                examples: [
                    { japanese: '人が多い。', vietnamese: 'Có nhiều người.' },
                    { japanese: '人が来ました。', vietnamese: 'Có người đã đến.' }
                ]
            },
            {
                meaning: ['nhân viên'],
                synonyms: [],
                antonyms: [],
                examples: [
                    { japanese: '店の人に聞きます。', vietnamese: 'Tôi hỏi nhân viên cửa hàng.' },
                    { japanese: 'あの人は店員です。', vietnamese: 'Người kia là nhân viên cửa hàng.' }
                ]
            }
        ]
    });

    assert.deepEqual(JSON.parse(serialized.synonyms), [
        [
            { word: '人間', reading: 'にんげん', meaning: 'con người' },
            { word: '人類', reading: 'じんるい', meaning: 'nhân loại' }
        ],
        []
    ]);
    assert.deepEqual(JSON.parse(serialized.antonyms), [
        [{ word: '物', reading: 'もの', meaning: 'vật' }],
        []
    ]);
    assert.equal(serialized.meaning_vi, 'người, con người; nhân viên');
});

test('does not reinterpret legacy Vietnamese meaning labels as Japanese synonyms', () => {
    const parsedEntry = parseDictionaryEntry(JSON.stringify({
        meanings: [{
            synonyms: ['người', 'con người'],
            examples: [
                { japanese: '人が多い。', vietnamese: 'Có nhiều người.' },
                { japanese: '人が来ました。', vietnamese: 'Có người đã đến.' }
            ]
        }]
    }));

    assert.deepEqual(parsedEntry.meanings[0].meanings, ['người', 'con người']);
    assert.deepEqual(parsedEntry.meanings[0].synonyms, []);
    assert.deepEqual(parsedEntry.meanings[0].antonyms, []);
    assert.deepEqual(normalizeRelationItems('人間, 人類'), [
        { word: '人間', reading: '', meaning: '' },
        { word: '人類', reading: '', meaning: '' }
    ]);
});

test('normalizes delimiter punctuation inside an individual meaning or example', () => {
    const serialized = serializeDictionaryEntry({
        hanTu: 'NHÂN',
        jlptLevel: 'N5',
        partOfSpeech: ['Danh từ'],
        meanings: [{
            synonyms: ['người, cá nhân'],
            examples: [
                { japanese: '人、来ました。', vietnamese: 'Một người, đã đến.' },
                { japanese: '人; います。', vietnamese: 'Có người; ở đây.' }
            ]
        }]
    });

    assert.equal(serialized.meaning_vi, 'người， cá nhân');
    assert.equal(serialized.examples_ja, '人、来ました。, 人； います。');
    assert.equal(serialized.examples_vi, 'Một người， đã đến., Có người； ở đây.');
});

test('expands legacy part-of-speech codes', () => {
    const parsedEntry = parseDictionaryEntry(JSON.stringify({
        hanTu: 'tàn niệm',
        jlptLevel: 'N4',
        partOfSpeech: ['adj-na', 'n'],
        meanings: [{
            synonyms: ['tiếc nuối'],
            examples: [
                { japanese: '残念です。', vietnamese: 'Thật đáng tiếc.' },
                { japanese: '残念ですね。', vietnamese: 'Đáng tiếc nhỉ.' }
            ]
        }]
    }));

    assert.equal(parsedEntry.roles, 'Tính từ đuôi Na, Danh từ');
    assert.equal(normalizePartOfSpeech('adj-na, n'), 'Tính từ đuôi Na, Danh từ');
    assert.equal(isDescriptivePartOfSpeech('Tính từ đuôi Na, Danh từ'), true);
    assert.equal(isDescriptivePartOfSpeech('adj-na, n'), false);
});

test('derives Han-Viet from the actual word even if Gemini returns a plausible but wrong reading', () => {
    const serialized = serializeDictionaryEntry({
        hanTu: 'TÀN Ý',
        partOfSpeech: ['adj-na'],
        meanings: [{
            synonyms: ['tiếc nuối'],
            examples: [
                { japanese: '残念です。', vietnamese: 'Thật đáng tiếc.' },
                { japanese: '残念ですね。', vietnamese: 'Đáng tiếc nhỉ.' }
            ]
        }]
    }, '残念');

    assert.equal(serialized.han_tu, 'TÀN NIỆM');
    assert.equal(serialized.roles, 'Tính từ đuôi Na');
});

test('dictionary controller no longer references Google GTX for the old-vocabulary path', () => {
    const controllerPath = path.join(__dirname, '..', 'controllers', 'dictionaryController.js');
    const controllerSource = fs.readFileSync(controllerPath, 'utf8');

    assert.doesNotMatch(controllerSource, /translate\.googleapis\.com\/translate_a\/single/);
    assert.doesNotMatch(controllerSource, /foundWord\.meaning_en\s*,\s*['"]en['"]\s*,\s*['"]vi['"]/);
    assert.doesNotMatch(controllerSource, /COALESCE\(NULLIF\(meaning_vi, ''\), meaning_en\)/);
    assert.match(controllerSource, /generateDictionaryEntry/);
    assert.match(controllerSource, /word AS kanji/);
    assert.match(controllerSource, /roles = \?/);
    assert.match(controllerSource, /han_tu/);
    assert.match(controllerSource, /examples_ja/);
    assert.match(controllerSource, /examples_vi/);
    assert.match(controllerSource, /synonyms/);
    assert.match(controllerSource, /antonyms/);
    assert.match(controllerSource, /synonyms = \?/);
    assert.match(controllerSource, /antonyms = \?/);
});

test('dictionary UI uses a keyboard-operable animated sense toggle and hides the count', () => {
    const scriptPath = path.join(__dirname, '..', 'public', 'script.js');
    const stylePath = path.join(__dirname, '..', 'public', 'style.css');
    const scriptSource = fs.readFileSync(scriptPath, 'utf8');
    const styleSource = fs.readFileSync(stylePath, 'utf8');

    assert.match(scriptSource, /data-dictionary-sense-toggle/);
    assert.match(scriptSource, /aria-expanded="true"/);
    assert.match(scriptSource, /hasMultipleMeanings/);
    assert.match(scriptSource, /fa-chevron-down/);
    assert.match(scriptSource, /renderDictionaryRelations/);
    assert.match(scriptSource, /data-dictionary-related-term/);
    assert.match(scriptSource, /data-lookup-word/);
    assert.match(scriptSource, /bindDictionaryRelationLookups/);
    assert.match(scriptSource, /Đồng nghĩa/);
    assert.match(scriptSource, /Trái nghĩa/);
    assert.doesNotMatch(scriptSource, /dictionary-senses__count/);
    assert.doesNotMatch(styleSource, /content:\s*["']⌄["']/);
    assert.match(styleSource, /grid-template-rows 280ms/);
    assert.match(styleSource, /min-height:\s*2\.75rem/);
    assert.match(styleSource, /dictionary-related-term:focus-visible/);
    assert.match(styleSource, /prefers-reduced-motion/);
});
