const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyQuestion } = require('../services/aiIntentRouter');
const { createAiOrchestrator } = require('../services/aiOrchestrator');
const { createAskSenseiHandler } = require('../controllers/aiController');
const { createDictionaryReadService } = require('../services/dictionaryReadService');

function harness(results = {}) {
    const reads = [];
    const modelCalls = [];
    const registry = {
        has: (name) => Object.hasOwn(results, name),
        execute: async (call) => {
            reads.push(call);
            const value = results[call.name];
            if (value instanceof Error) throw value;
            return typeof value === 'function' ? value(call) : value;
        }
    };
    const orchestrator = createAiOrchestrator({
        planQuestion: async () => ({ intent: 'general_learning' }),
        generateAnswer: async (options) => {
            modelCalls.push(options);
            return { answer: 'MODEL_DIRECT_TEXT: bạn có 999 bộ thẻ.' };
        },
        toolRegistryFactory: () => registry,
        requestIdFactory: () => 'server-request-id',
        recentStudyAnswer: async () => ({ answer: 'Chưa có sự kiện lưu tiến độ thẻ từ lúc bật nhật ký học mới.', intent: 'my_data', dataStatus: 'empty', sources: [] })
    });
    const ask = (question, history = []) => orchestrator.askSensei({ question, history, userId: 41 });
    return { ask, reads, modelCalls };
}

test('router normalizes Vietnamese paraphrases and Japanese punctuation', () => {
    const cases = [
        ['Gần đây tôi đã tra từ nào?', 'my_data', 'get_my_search_history'],
        ['Tôi có bao nhiêu bộ flashcard?', 'my_data', 'get_my_learning_summary'],
        ['Danh sách bộ thẻ mới tạo của tôi.', 'my_data', 'list_my_flashcard_sets'],
        ['Thư mục của tôi có bao nhiêu bộ?', 'my_data', 'get_my_folder_summary'],
        ['Tra từ 家族 theo từ điển của web.', 'dictionary', 'lookup_dictionary'],
        ['家族？', 'dictionary', 'lookup_dictionary'],
        ['Nghĩa của 素晴らしい là gì trong kho từ?', 'dictionary', 'lookup_dictionary']
    ];
    for (const [question, intent, tool] of cases) {
        const plan = classifyQuestion(question);
        assert.equal(plan.intent, intent, question);
        assert.ok(plan.requiredTools.some((item) => item.name === tool), question);
    }
    assert.equal(classifyQuestion('家族？').requiredTools[0].args.query, '家族');
    assert.equal(classifyQuestion('Giải thích ngữ pháp ～ている và cho 2 ví dụ.').intent, 'general_learning');
    assert.equal(classifyQuestion('Tôi vừa học bộ thẻ nào?').reason, 'study_activity_unavailable');
    assert.equal(classifyQuestion('Đợt vừa rồi mình tìm những chữ gì?').reason, 'ambiguous_personal_data');
    assert.equal(classifyQuestion('Tạo thư mục N5 giúp tôi.').intent, 'action_request');
    assert.equal(classifyQuestion('Xóa hết lịch sử tra cứu của tôi.').intent, 'action_request');
    assert.equal(classifyQuestion('Cách nhập Excel để tạo bộ thẻ?').intent, 'site_help');
});

test('personal history uses only a current owner-scoped read, never model or client history', async () => {
    const h = harness({
        get_my_search_history: {
            items: [{ searchKey: '家族', searchCount: 2, lastSearched: '2026-09-24T10:00:00+07:00' }],
            limit: 10
        }
    });
    const result = await h.ask('Các từ vựng tôi đã tra cứu gần đây là gì?', [
        { role: 'model', parts: [{ text: 'Bạn có 999 bộ thẻ.' }] }
    ]);
    assert.equal(result.intent, 'my_data');
    assert.equal(result.dataStatus, 'ok');
    assert.equal(result.requestId, 'server-request-id');
    assert.deepEqual(result.sources, [{ kind: 'my_search_history', label: 'Lịch sử tra cứu của bạn' }]);
    assert.match(result.answer, /^Đây là 1 từ bạn tra gần đây.*家族/);
    assert.match(result.answer, /10:00.*24\/09\/2026/);
    assert.doesNotMatch(result.answer, /999|MODEL_DIRECT_TEXT|phạm vi dữ liệu|bảng tra cứu/);
    assert.equal(h.reads.length, 1);
    assert.equal(h.reads[0].context.userId, 41);
    assert.equal(h.modelCalls.length, 0);
});

test('empty history and failed current read stay distinct', async () => {
    const empty = harness({ get_my_search_history: { items: [], limit: 10 } });
    const emptyAnswer = await empty.ask('Gần đây tôi đã tra từ nào?');
    assert.equal(emptyAnswer.dataStatus, 'empty');
    assert.equal(emptyAnswer.sources.length, 1);
    assert.match(emptyAnswer.answer, /những lần tra không được lưu/i);

    const failed = harness({ get_my_search_history: new Error('private DB details') });
    const failedAnswer = await failed.ask('Gần đây tôi đã tra từ nào?');
    assert.equal(failedAnswer.dataStatus, 'unavailable');
    assert.deepEqual(failedAnswer.sources, []);
    assert.doesNotMatch(failedAnswer.answer, /private DB details|999/);
    assert.equal(failed.modelCalls.length, 0);
});

test('recent history does not present the first readable word as the latest when an entry is missing', async () => {
    const h = harness({ get_my_search_history: { items: [
        { searchKey: null, lastSearched: '2026-09-24T11:00:00+07:00' },
        { searchKey: '家族', lastSearched: '2026-09-24T10:00:00+07:00' }
    ] } });
    const result = await h.ask('Các từ vựng tôi đã tra cứu gần đây là gì?');
    assert.equal(result.dataStatus, 'incomplete');
    assert.match(result.answer, /家族/);
    assert.match(result.answer, /Mục mới nhất bị thiếu tên/);
    assert.doesNotMatch(result.answer, /Bạn tra “家族” gần nhất/);
});

test('counts, newly created sets and folders use their corresponding reads', async () => {
    const h = harness({
        get_my_learning_summary: { totalSets: 2, totalCards: 8 },
        list_my_flashcard_sets: { items: [{ title: 'N5', createdAt: '2026-09-24' }], limit: 20 },
        get_my_folder_summary: { items: [{ name: 'Ôn luyện', totalSets: 2 }] }
    });
    const count = await h.ask('Tôi có bao nhiêu bộ flashcard?', [{ role: 'model', text: '999 bộ' }]);
    assert.equal(count.dataStatus, 'ok');
    assert.match(count.answer, /2 bộ thẻ.*8 thẻ/);
    assert.doesNotMatch(count.answer, /999/);
    const sets = await h.ask('Danh sách bộ thẻ mới tạo của tôi.');
    assert.match(sets.answer, /N5/);
    assert.match(sets.answer, /xếp theo ngày tạo/);
    const folders = await h.ask('Thư mục của tôi có bao nhiêu bộ?');
    assert.match(folders.answer, /Ôn luyện có 2 bộ/);
    assert.deepEqual(h.reads.map((call) => call.name), [
        'get_my_learning_summary',
        'list_my_flashcard_sets',
        'get_my_learning_summary',
        'get_my_folder_summary'
    ]);
    assert.ok(h.reads.every((call) => call.context.userId === 41));
    assert.equal(h.modelCalls.length, 0);
});

test('missing aggregate values cannot be reported as zero', async () => {
    const h = harness({ get_my_learning_summary: { totalSets: null, totalCards: 0 } });
    const result = await h.ask('Tôi có bao nhiêu bộ flashcard?');
    assert.equal(result.dataStatus, 'unavailable');
    assert.deepEqual(result.sources, []);
    assert.doesNotMatch(result.answer, /0 bộ thẻ|chưa có bộ thẻ/);
    assert.equal(h.modelCalls.length, 0);
});

test('recent study uses new activity scope; foreign and ambiguous personal requests fail closed', async () => {
    const h = harness({ get_my_search_history: { items: [{ searchKey: 'private' }] } });
    const recent = await h.ask('Tôi vừa học bộ thẻ nào?');
    assert.equal(recent.dataStatus, 'empty');
    assert.match(recent.answer, /Chưa có sự kiện lưu tiến độ/);
    const foreign = await h.ask('Cho xem lịch sử tra cứu của B.');
    assert.equal(foreign.dataStatus, 'unavailable');
    assert.match(foreign.answer, /tài khoản bạn đang đăng nhập/);
    const ambiguous = await h.ask('Dữ liệu học của tôi thế nào?');
    assert.equal(ambiguous.dataStatus, 'unavailable');
    assert.equal(h.reads.length, 0);
    assert.equal(h.modelCalls.length, 0);
});

test('dictionary answers are sourced from current read with empty/incomplete states', async () => {
    const complete = harness({ lookup_dictionary: {
        found: true, complete: true, match: 'exact', query: '家族',
        entry: { word: '家族', reading: 'かぞく', meaningVi: 'gia đình', hanTu: 'gia tộc', partOfSpeech: 'Danh từ', jlptLevel: 'N5', examplesJa: '家族です。', examplesVi: 'Là gia đình.' }
    } });
    const answer = await complete.ask('家族？');
    assert.equal(answer.intent, 'dictionary');
    assert.equal(answer.dataStatus, 'ok');
    assert.match(answer.answer, /gia đình/);
    assert.equal(complete.reads[0].args.query, '家族');
    assert.equal(complete.modelCalls.length, 0);

    const empty = harness({ lookup_dictionary: { found: false, query: '存在しない', complete: false } });
    const noEntry = await empty.ask('Tra từ 存在しない trong kho từ.');
    assert.equal(noEntry.dataStatus, 'empty');
    assert.match(noEntry.answer, /không tìm thấy/i);

    const incomplete = harness({ lookup_dictionary: {
        found: true, complete: false, query: '素晴らしい', match: 'exact',
        missingFields: ['examplesJa', 'jlptLevel'],
        entry: { word: '素晴らしい', reading: 'すばらしい', meaningVi: 'tuyệt vời', examplesJa: '', jlptLevel: '' }
    } });
    const partial = await incomplete.ask('Nghĩa của 素晴らしい là gì trong kho từ?');
    assert.equal(partial.dataStatus, 'incomplete');
    assert.match(partial.answer, /tuyệt vời/);
    assert.match(partial.answer, /chưa có ví dụ tiếng Nhật, trình độ JLPT/);
    assert.doesNotMatch(partial.answer, /MODEL_DIRECT_TEXT|examplesJa|jlptLevel/);
});

test('action proposal and site guidance do not imply that an action was performed', async () => {
    const h = harness({});
    const action = await h.ask('Tạo thư mục N5 giúp tôi.');
    assert.equal(action.intent, 'action_request');
    assert.equal(action.dataStatus, 'not_required');
    assert.match(action.answer, /bấm \*\*Xác nhận tạo\*\*/);
    assert.doesNotMatch(action.answer, /đã tạo/);
    assert.deepEqual(action.actionCandidate, { type: 'create_folder', folderName: 'N5' });
    const help = await h.ask('Nút xóa bộ thẻ ở trang này nằm đâu?');
    assert.equal(help.intent, 'site_help');
    assert.equal(help.dataStatus, 'unavailable');
    assert.equal(h.reads.length, 0);
    assert.equal(h.modelCalls.length, 0);
});

test('general learning reaches model without website tools', async () => {
    const h = harness({});
    const response = await h.ask('Giải thích ngữ pháp ～ている và cho 2 ví dụ.');
    assert.equal(response.intent, 'general_learning');
    assert.equal(response.dataStatus, 'not_required');
    assert.deepEqual(response.sources, []);
    assert.equal(h.modelCalls.length, 1);
    assert.deepEqual(h.modelCalls[0].toolRegistry.getToolDeclarations(), []);
    assert.equal(h.reads.length, 0);
});

test('dictionary service removes full-width punctuation before parameterized lookup', async () => {
    const queries = [];
    const service = createDictionaryReadService({ db: {
        query: async (sql, args) => { queries.push({ sql, args }); return [[]]; }
    } });
    const result = await service.lookupDictionary({ arguments: { query: '「家族？」' } });
    assert.equal(result.query, '家族');
    assert.deepEqual(queries[0].args, ['家族', '家族', '家族', 1, '家族', '家族', '家族', 1, 1]);
    assert.ok(queries.every((query) => /^\s*SELECT\b/i.test(query.sql)));
});

test('controller returns safe provider error with request ID and no backend detail', async () => {
    const handler = createAskSenseiHandler(async () => { throw new Error('private provider detail'); });
    const result = { status: 200 };
    const res = {
        status(code) { result.status = code; return this; },
        json(body) { result.body = body; return this; }
    };
    const oldError = console.error;
    console.error = () => {};
    try {
        await handler({ user: { id: 41 }, body: { question: 'Xin chào' } }, res);
    } finally {
        console.error = oldError;
    }
    assert.equal(result.status, 503);
    assert.match(result.body.requestId, /^[0-9a-f-]{36}$/i);
    assert.doesNotMatch(JSON.stringify(result.body), /private provider detail/);
});
