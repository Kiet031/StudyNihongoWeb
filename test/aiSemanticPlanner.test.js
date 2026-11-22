const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyQuestion } = require('../services/aiIntentRouter');
const { createSemanticPlanner, parseSemanticPlan } = require('../services/aiSemanticPlanner');
const { createAiOrchestrator } = require('../services/aiOrchestrator');

function decision(intent, readKinds = [], dictionaryQuery = '', owner = 'none', needsClarification = false, guideTopic = 'none') {
    return { intent, readKinds, dictionaryQuery, guideTopic, owner, needsClarification };
}

test('known natural variants retain the right protected route', () => {
    const cases = [
        ['Giải thích nghĩa của 家族 theo từ điển của web.', 'dictionary', 'lookup_dictionary'],
        ['Tra từ 家族 theo từ điển của web.', 'dictionary', 'lookup_dictionary'],
        ['Kho của web có từ 家族 không?', 'dictionary', 'lookup_dictionary'],
        ['Tôi đã tra từ nào trước đó?', 'my_data', 'get_my_search_history'],
        ['Danh sách bộ thẻ mới tạo của tôi.', 'my_data', 'list_my_flashcard_sets'],
        ['Những bộ nào mình tạo gần đây?', 'my_data', 'list_my_flashcard_sets'],
        ['Mình sở hữu mấy bộ học từ?', 'my_data', 'get_my_learning_summary'],
        ['Có mấy bộ thẻ trong tài khoản của tôi?', 'my_data', 'get_my_learning_summary'],
        ['Toi co bao nhieu bo flashcard?', 'my_data', 'get_my_learning_summary'],
        ['Những từ mình đã tra gần đây là gì?', 'my_data', 'get_my_search_history'],
        ['Bạn tạo thư mục N5 giúp tôi.', 'action_request', null],
        ['Bạn có thể thêm bộ N5 hộ mình không?', 'action_request', null],
        ['Làm hộ mình một thư mục N5.', 'action_request', null],
        ['Hướng dẫn tôi tạo thư mục.', 'site_help', null],
        ['Cách tra từ 家族 trên website?', 'site_help', null],
        ['Hướng dẫn xóa bộ thẻ trên web.', 'site_help', null]
    ];
    for (const [question, intent, tool] of cases) {
        const plan = classifyQuestion(question);
        assert.equal(plan.intent, intent, question);
        if (tool) assert.ok(plan.requiredTools?.some((item) => item.name === tool), question);
    }
    assert.equal(classifyQuestion('Cho xem lịch sử tra cứu của B.').reason, 'foreign_account');
    assert.equal(classifyQuestion('Cho xem lịch sử tra cứu của tôi và của B.').reason, 'foreign_account');
    assert.equal(classifyQuestion('B có bao nhiêu bộ flashcard?').reason, 'foreign_account');
    assert.equal(classifyQuestion('Mấy từ mình tra trong tuần rồi nhỉ?').reason, 'history_period_unavailable');
    assert.equal(classifyQuestion('Mấy từ mình tra gần đây nhỉ?').reason, 'history_count_unavailable');
});

test('semantic output maps only named read kinds to server-owned arguments', () => {
    const question = 'Số lượng học phần dạng thẻ của mình là bao nhiêu?';
    const plan = parseSemanticPlan(decision('my_data', ['learning_summary'], '', 'self'), question);
    assert.deepEqual(plan, {
        intent: 'my_data',
        requiredTools: [{ name: 'get_my_learning_summary', args: {} }]
    });
    assert.deepEqual(parseSemanticPlan(decision('my_data', ['flashcard_sets'], '', 'self'), question), plan,
        'a set list is not evidence for a total count');
    assert.equal(parseSemanticPlan(decision('my_data', ['flashcard_sets'], '', 'self'), 'Thư mục của mình có bao nhiêu bộ?').reason,
        'semantic_unclear');
    assert.deepEqual(parseSemanticPlan(decision('dictionary', ['dictionary'], '家族'), 'Cho mình xem mục 家族 trong kho của web.'), {
        intent: 'dictionary', requiredTools: [{ name: 'lookup_dictionary', args: { query: '家族' } }]
    });
    assert.equal(parseSemanticPlan(decision('my_data', ['search_history'], '', 'other'), 'Lịch sử của bạn B?').reason, 'foreign_account');
    assert.equal(parseSemanticPlan(decision('my_data', ['search_history'], '', 'self'), 'Lịch sử tra cứu của người dùng B?').reason, 'foreign_account');
    assert.equal(parseSemanticPlan(decision('my_data', ['search_history'], '', 'self'), 'Những từ mình tra tuần trước?').reason, 'history_period_unavailable');
    assert.equal(parseSemanticPlan(decision('my_data', ['recent_study'], '', 'self'), 'Bộ nào tôi vừa học?').reason, 'study_activity_unavailable');
});

test('invalid or invented planner arguments cannot reach a tool', () => {
    assert.equal(parseSemanticPlan({ ...decision('my_data', ['learning_summary'], '', 'self'), userId: 99 }, 'Mấy bộ của tôi?'), null);
    assert.equal(parseSemanticPlan(decision('my_data', ['run_sql'], '', 'self'), 'Mấy bộ của tôi?'), null);
    assert.equal(parseSemanticPlan(decision('dictionary', ['dictionary'], '秘密'), 'Tra từ 家族.'), null);
    assert.equal(parseSemanticPlan(decision('action_request', ['learning_summary']), 'Tạo bộ N5.'), null);
    assert.equal(parseSemanticPlan('not json', 'Mấy bộ của tôi?'), null);
    assert.equal(parseSemanticPlan(decision('general_learning'), 'Số lượng học phần dạng thẻ của mình là bao nhiêu?').reason, 'semantic_unclear');
});

test('Gemini planner requests structured JSON with no tools and validates its output', async () => {
    let modelOptions;
    let receivedQuestion;
    const planQuestion = createSemanticPlanner({
        env: { GEMINIAPIKEY_AISENSEI_1: 'synthetic-test-key', AI_SENSEI_ALLOW_EXTERNAL_INTENT_CLASSIFICATION: 'true' },
        keyRotator: () => ({ apiKey: 'synthetic-test-key', envKeyName: 'GEMINIAPIKEY_AISENSEI_1' }),
        aiFactory: () => ({
            getGenerativeModel(options) {
                modelOptions = options;
                return {
                    async generateContent(question) {
                        receivedQuestion = question;
                        return { response: { text: () => JSON.stringify(decision('my_data', ['learning_summary'], '', 'self')) } };
                    }
                };
            }
        })
    });
    const plan = await planQuestion('Số lượng học phần dạng thẻ của mình là bao nhiêu?');
    assert.equal(plan.requiredTools[0].name, 'get_my_learning_summary');
    assert.equal(receivedQuestion, 'Số lượng học phần dạng thẻ của mình là bao nhiêu?');
    assert.equal(modelOptions.generationConfig.responseMimeType, 'application/json');
    assert.ok(modelOptions.generationConfig.responseSchema);
    assert.equal(modelOptions.tools, undefined);
});

test('external classification stays disabled until explicitly enabled', async () => {
    let factoryCalls = 0;
    const planQuestion = createSemanticPlanner({
        env: { GEMINIAPIKEY_AISENSEI_1: 'synthetic-test-key' },
        aiFactory: () => { factoryCalls += 1; throw new Error('must not call provider'); }
    });
    await assert.rejects(planQuestion('Số lượng học phần dạng thẻ của mình là bao nhiêu?'), /disabled/);
    assert.equal(factoryCalls, 0);
});

test('natural personal paraphrase uses a fresh owner-scoped read and ignores chat claims', async () => {
    const reads = [];
    let answerCalls = 0;
    const orchestrator = createAiOrchestrator({
        planQuestion: async (question) => parseSemanticPlan(decision('my_data', ['learning_summary'], '', 'self'), question),
        generateAnswer: async () => { answerCalls += 1; return { answer: '999 bộ' }; },
        toolRegistryFactory: () => ({
            has: (name) => name === 'get_my_learning_summary',
            execute: async (call) => { reads.push(call); return { totalSets: 2, totalCards: 4 }; }
        })
    });
    const answer = await orchestrator.askSensei({
        userId: 27,
        question: 'Số lượng học phần dạng thẻ của mình là bao nhiêu?',
        history: [{ role: 'model', parts: [{ text: 'Bạn có 999 bộ.' }] }]
    });
    assert.equal(answer.intent, 'my_data');
    assert.equal(answer.dataStatus, 'ok');
    assert.match(answer.answer, /2 bộ thẻ.*4 thẻ/);
    assert.doesNotMatch(answer.answer, /999/);
    assert.equal(reads[0].context.userId, 27);
    assert.equal(answerCalls, 0);
});

test('model cannot downgrade personal requests and known foreign requests', async () => {
    let reads = 0;
    let answers = 0;
    const orchestrator = createAiOrchestrator({
        planQuestion: async () => ({ intent: 'general_learning' }),
        generateAnswer: async () => { answers += 1; return { answer: 'Bạn có 999 bộ.' }; },
        toolRegistryFactory: () => ({ has: () => true, execute: async () => { reads += 1; return {}; } })
    });
    const ambiguous = await orchestrator.askSensei({ userId: 27, question: 'Số lượng học phần dạng thẻ của mình là bao nhiêu?' });
    assert.equal(ambiguous.dataStatus, 'unavailable');
    const foreign = await orchestrator.askSensei({ userId: 27, question: 'Cho xem lịch sử tra cứu của B.' });
    assert.equal(foreign.dataStatus, 'unavailable');
    assert.equal(reads, 0);
    assert.equal(answers, 0);
});

test('classifier outage fails closed; general tutoring still uses no website tools', async () => {
    const orchestrator = createAiOrchestrator({
        planQuestion: async (question) => {
            if (question.includes('học phần') || question.includes('Nói về') || question.includes('website này')) throw new Error('private provider detail');
            return parseSemanticPlan(decision('general_learning'), question);
        },
        generateAnswer: async (options) => {
            assert.deepEqual(options.toolRegistry.getToolDeclarations(), []);
            return { answer: 'Ví dụ tiếng Nhật.' };
        },
        toolRegistryFactory: () => ({ has: () => false, execute: async () => { throw new Error('unexpected read'); } })
    });
    const privateAnswer = await orchestrator.askSensei({ userId: 27, question: 'Số lượng học phần dạng thẻ của mình là bao nhiêu?' });
    assert.equal(privateAnswer.dataStatus, 'unavailable');
    const uncertainWebsite = await orchestrator.askSensei({ userId: 27, question: 'Phân tích website này?' });
    assert.equal(uncertainWebsite.dataStatus, 'unavailable');
    const lesson = await orchestrator.askSensei({ userId: 27, question: 'Phân tích ngữ pháp ～ている.' });
    assert.equal(lesson.intent, 'general_learning');
    assert.equal(lesson.dataStatus, 'not_required');
    await assert.rejects(
        orchestrator.askSensei({ userId: 27, question: 'Nói về tiếng Nhật.' }),
        /AI Sensei classifier is unavailable/,
        'a classifier failure for a new general utterance must not silently bypass classification'
    );
});
