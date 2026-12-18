const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const authMiddleware = require('../middleware/authMiddleware');
const aiRoutes = require('../routes/aiRoutes');
const {
    createAskSenseiHandler
} = require('../controllers/aiController');
const {
    createAiOrchestrator
} = require('../services/aiOrchestrator');
const {
    AI_SENSEI_SYSTEM_PROMPT,
    createSenseiKeyRotator,
    generateSenseiAnswer
} = require('../services/geminiAiSenseiService');
const {
    SAFE_MAX_ROUNDS_ANSWER,
    SAFE_PERSONAL_DATA_ANSWER,
    SAFE_TOOL_ERROR_ANSWER
} = require('../services/geminiFunctionCallingService');

const TEST_ENV = {
    GEMINIAPIKEY_AISENSEI_1: 'unit-test-value'
};

function textResult(answer) {
    return {
        response: {
            text: () => answer,
            functionCalls: () => undefined
        }
    };
}

function functionCallResult(functionCalls) {
    return {
        response: {
            text: () => '',
            functionCalls: () => functionCalls
        }
    };
}

function createMockAiFactory(responses, state = {}) {
    state.options = state.options || [];
    state.messages = state.messages || [];
    state.histories = state.histories || [];

    return () => ({
        getGenerativeModel(options) {
            state.options.push(options);
            return {
                startChat(chatOptions) {
                    state.histories.push(chatOptions.history);
                    return {
                        async sendMessage(message) {
                            state.messages.push(message);
                            const response = responses.shift();
                            if (response instanceof Error) throw response;
                            return response;
                        }
                    };
                }
            };
        }
    });
}

function createResponseRecorder() {
    const result = {
        statusCode: null,
        body: null
    };

    return {
        result,
        response: {
            status(code) {
                result.statusCode = code;
                return this;
            },
            json(body) {
                result.body = body;
                return this;
            }
        }
    };
}

async function invokeAuth(req) {
    const recorder = createResponseRecorder();
    let nextCalled = false;
    await authMiddleware.createAuthMiddleware({ query: async () => [[{ id: 7, username: 'learner' }]] })(req, recorder.response, () => {
        nextCalled = true;
    });
    return { ...recorder.result, nextCalled, req };
}

test('AI ask route requires a valid JWT for a current server-side session', async () => {
    const previousSecret = process.env.TOKEN_SECRET;
    process.env.TOKEN_SECRET = 'unit-test-jwt-secret';

    try {
        const missing = await invokeAuth({ headers: {} });
        assert.equal(missing.statusCode, 401);
        assert.equal(missing.nextCalled, false);

        const invalid = await invokeAuth({ headers: { authorization: 'Bearer not-a-token' } });
        assert.equal(invalid.statusCode, 403);
        assert.equal(invalid.nextCalled, false);

        const expiredToken = jwt.sign({ id: 7 }, process.env.TOKEN_SECRET, { expiresIn: '-1s' });
        const expired = await invokeAuth({ headers: { authorization: `Bearer ${expiredToken}` } });
        assert.equal(expired.statusCode, 401);
        assert.equal(expired.body.error, 'TokenExpired');
        assert.equal(expired.nextCalled, false);

        const legacyToken = jwt.sign({ id: 7 }, process.env.TOKEN_SECRET, { expiresIn: '1h' });
        const legacy = await invokeAuth({ headers: { authorization: `Bearer ${legacyToken}` } });
        assert.equal(legacy.statusCode, 401);
        assert.equal(legacy.nextCalled, false);

        const sid = '11111111-1111-4111-8111-111111111111';
        const validToken = jwt.sign({ id: 7, sid }, process.env.TOKEN_SECRET, { expiresIn: '15m' });
        const valid = await invokeAuth({ headers: { authorization: `Bearer ${validToken}` } });
        assert.equal(valid.nextCalled, true);
        assert.equal(valid.req.user.id, 7);
        assert.equal(valid.req.user.sid, sid);
        const removedRecorder = createResponseRecorder();
        let removedNext = false;
        await authMiddleware.createAuthMiddleware({ query: async () => [[]] })(
            { headers: { authorization: `Bearer ${validToken}` } },
            removedRecorder.response,
            () => { removedNext = true; }
        );
        assert.equal(removedRecorder.result.statusCode, 401);
        assert.equal(removedNext, false);
    } finally {
        if (previousSecret === undefined) delete process.env.TOKEN_SECRET;
        else process.env.TOKEN_SECRET = previousSecret;
    }

    const routeSource = fs.readFileSync(
        path.join(__dirname, '..', 'routes', 'aiRoutes.js'),
        'utf8'
    );
    assert.match(routeSource, /router\.post\('\/ask', authMiddleware, (?:\w+, )?aiController\.askSensei\)/);

    const askRouteLayer = aiRoutes.stack.find((layer) => layer.route?.path === '/ask');
    assert.ok(askRouteLayer, 'POST /ask route should be registered');
    assert.equal(askRouteLayer.route.stack[0].handle, authMiddleware);
});

test('controller and orchestrator use the authenticated user ID, never body or model userId', async () => {
    const calls = [];
    const handler = createAskSenseiHandler(async (options) => {
        calls.push(options);
        return { answer: 'Đã nhận câu hỏi.' };
    });
    const recorder = createResponseRecorder();

    await handler({
        user: { id: 41 },
        body: {
            question: 'Tôi có bao nhiêu bộ thẻ?',
            userId: 999,
            history: [{ role: 'user', parts: [{ text: 'câu trước' }] }]
        }
    }, recorder.response);

    assert.equal(recorder.result.statusCode, null);
    assert.equal(recorder.result.body.answer, 'Đã nhận câu hỏi.');
    assert.equal(recorder.result.body.intent, 'general_learning');
    assert.equal(recorder.result.body.dataStatus, 'not_required');
    assert.deepEqual(recorder.result.body.sources, []);
    assert.match(recorder.result.body.requestId, /^[0-9a-f-]{36}$/i);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].userId, 41);
    assert.equal(calls[0].requestId, recorder.result.body.requestId);
    assert.equal(Object.prototype.hasOwnProperty.call(calls[0], 'arguments'), false);

    const orchestratorCalls = [];
    const orchestrator = createAiOrchestrator({
        planQuestion: async () => ({ intent: 'general_learning' }),
        generateAnswer: async (options) => {
            orchestratorCalls.push(options);
            return { answer: 'ok' };
        },
        toolRegistryFactory: () => ({ fake: true }),
        requestIdFactory: () => 'request-from-test'
    });
    await orchestrator.askSensei({
        question: 'Xin chào',
        userId: 41,
        history: []
    });
    assert.equal(orchestratorCalls[0].userId, 41);
    assert.equal(orchestratorCalls[0].requestId, 'request-from-test');
    assert.deepEqual(orchestratorCalls[0].toolRegistry.getToolDeclarations(), []);
    assert.equal(orchestratorCalls[0].toolRegistry.has('get_my_search_history'), false);
});

test('Gemini can answer directly while preserving the legacy service contract', async () => {
    const state = {};
    const result = await generateSenseiAnswer({
        question: '  Nói xin chào bằng tiếng Nhật. ',
        history: [
            { role: 'user', parts: [{ text: 'Câu trước' }] },
            { role: 'model', parts: [{ text: 'Câu trả lời trước' }] },
            { role: 'user', parts: [{ functionCall: { name: 'run_sql', args: {} } }] }
        ],
        env: TEST_ENV,
        aiFactory: createMockAiFactory([textResult('こんにちは。')], state),
        keyRotator: createSenseiKeyRotator()
    });

    assert.equal(result.answer, 'こんにちは。');
    assert.equal(result.toolRounds, 0);
    assert.equal(state.messages[0], 'Nói xin chào bằng tiếng Nhật.');
    assert.deepEqual(state.histories[0], [
        { role: 'user', parts: [{ text: 'Câu trước' }] },
        { role: 'model', parts: [{ text: 'Câu trả lời trước' }] }
    ]);
    assert.equal(state.options[0].systemInstruction, AI_SENSEI_SYSTEM_PROMPT);
});

test('one function call is executed through the allowlist and returned with the exact call ID', async () => {
    const state = {};
    const executionCalls = [];
    const toolCall = {
        id: 'call-history-01',
        name: 'get_my_search_history',
        args: { limit: 3 }
    };
    const registry = {
        getToolDeclarations: () => [{
            name: 'get_my_search_history',
            description: 'unit test declaration',
            parameters: { type: 'object', properties: {} }
        }],
        has: (name) => name === 'get_my_search_history',
        execute: async (call) => {
            executionCalls.push(call);
            return {
                items: [{ searchKey: '残念', searchCount: 2 }]
            };
        }
    };

    const result = await generateSenseiAnswer({
        question: 'Lịch sử tra cứu của tôi gần đây thế nào?',
        history: [],
        userId: 41,
        requestId: 'request-01',
        toolRegistry: registry,
        env: TEST_ENV,
        aiFactory: createMockAiFactory([
            functionCallResult([toolCall]),
            textResult('Bạn đã tra cứu 残念 hai lần.')
        ], state),
        keyRotator: createSenseiKeyRotator()
    });

    assert.equal(result.answer, 'Bạn đã tra cứu 残念 hai lần.');
    assert.equal(result.toolRounds, 1);
    assert.deepEqual(executionCalls[0].context, {
        userId: 41,
        requestId: 'request-01'
    });
    assert.deepEqual(executionCalls[0].args, { limit: 3 });
    assert.equal(state.options[0].tools[0].functionDeclarations[0].name, 'get_my_search_history');
    assert.equal(Object.prototype.hasOwnProperty.call(state.options[0].tools[0].functionDeclarations[0].parameters.properties, 'userId'), false);
    assert.equal(state.messages.length, 2);
    assert.deepEqual(state.messages[1], [{
        functionResponse: {
            id: 'call-history-01',
            name: 'get_my_search_history',
            response: {
                result: {
                    items: [{ searchKey: '残念', searchCount: 2 }]
                }
            }
        }
    }]);
});

test('multiple read-only function calls are all executed and each response keeps its call ID', async () => {
    const state = {};
    const executed = [];
    const registry = {
        getToolDeclarations: () => [],
        has: (name) => ['get_my_search_history', 'get_my_folder_summary'].includes(name),
        execute: async ({ name, args, context }) => {
            executed.push({ name, args, context });
            return { name, ok: true };
        }
    };

    await generateSenseiAnswer({
        question: 'Hãy cho tôi lịch sử và folder của tôi.',
        userId: 41,
        requestId: 'request-multi',
        toolRegistry: registry,
        env: TEST_ENV,
        aiFactory: createMockAiFactory([
            functionCallResult([
                { id: 'call-a', name: 'get_my_search_history', args: { limit: 2 } },
                { id: 'call-b', name: 'get_my_folder_summary', args: {} }
            ]),
            textResult('Đây là dữ liệu của bạn.')
        ], state),
        keyRotator: createSenseiKeyRotator()
    });

    assert.deepEqual(executed.map((call) => call.name), [
        'get_my_search_history',
        'get_my_folder_summary'
    ]);
    assert.deepEqual(executed.map((call) => call.context.userId), [41, 41]);
    assert.equal(state.messages[1][0].functionResponse.id, 'call-a');
    assert.equal(state.messages[1][1].functionResponse.id, 'call-b');
});

test('unknown tools and tool failures never run unapproved work or allow a guessed answer', async () => {
    const unknownState = {};
    let unknownExecuted = false;
    const unknownRegistry = {
        getToolDeclarations: () => [],
        has: () => false,
        execute: async () => {
            unknownExecuted = true;
        }
    };
    const unknownResult = await generateSenseiAnswer({
        question: 'Xóa dữ liệu của tôi giúp tôi.',
        userId: 41,
        toolRegistry: unknownRegistry,
        env: TEST_ENV,
        aiFactory: createMockAiFactory([
            functionCallResult([{ id: 'call-unknown', name: 'delete_my_data', args: {} }]),
            textResult('Đã xóa xong.')
        ], unknownState),
        keyRotator: createSenseiKeyRotator()
    });
    assert.equal(unknownExecuted, false);
    assert.equal(unknownResult.answer, SAFE_TOOL_ERROR_ANSWER);

    const failureState = {};
    const failureRegistry = {
        getToolDeclarations: () => [],
        has: () => true,
        execute: async () => {
            throw new Error('database details must not escape');
        }
    };
    const failureResult = await generateSenseiAnswer({
        question: 'Tôi có bao nhiêu bộ thẻ?',
        userId: 41,
        toolRegistry: failureRegistry,
        env: TEST_ENV,
        aiFactory: createMockAiFactory([
            functionCallResult([{ id: 'call-failed', name: 'get_my_learning_summary', args: {} }]),
            textResult('Bạn có 999 bộ thẻ.')
        ], failureState),
        keyRotator: createSenseiKeyRotator()
    });
    assert.equal(failureResult.answer, SAFE_TOOL_ERROR_ANSWER);
    assert.doesNotMatch(failureResult.answer, /999/);
});

test('personal-data questions without a function call and repeated calls fail closed', async () => {
    const directState = {};
    const directResult = await generateSenseiAnswer({
        question: 'Tôi có bao nhiêu bộ thẻ?',
        userId: 41,
        toolRegistry: {
            getToolDeclarations: () => [],
            has: () => true,
            execute: async () => ({ totalSets: 1 })
        },
        env: TEST_ENV,
        aiFactory: createMockAiFactory([textResult('Bạn có 12 bộ thẻ.')], directState),
        keyRotator: createSenseiKeyRotator()
    });
    assert.equal(directResult.answer, SAFE_PERSONAL_DATA_ANSWER);

    const loopState = {};
    let executions = 0;
    const loopRegistry = {
        getToolDeclarations: () => [],
        has: () => true,
        execute: async () => {
            executions += 1;
            return { ok: true };
        }
    };
    const repeatedCall = { id: 'repeat', name: 'get_my_learning_summary', args: {} };
    const repeatedResult = await generateSenseiAnswer({
        question: 'Hãy đọc dữ liệu học của tôi.',
        userId: 41,
        toolRegistry: loopRegistry,
        env: TEST_ENV,
        aiFactory: createMockAiFactory([
            functionCallResult([repeatedCall]),
            functionCallResult([repeatedCall]),
            functionCallResult([repeatedCall])
        ], loopState),
        keyRotator: createSenseiKeyRotator()
    });
    assert.equal(repeatedResult.answer, SAFE_MAX_ROUNDS_ANSWER);
    assert.equal(repeatedResult.toolRounds, 2);
    assert.equal(executions, 2);
    assert.equal(loopState.messages.length, 3);
});
