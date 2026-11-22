const test = require('node:test');
const assert = require('node:assert/strict');
const { parseAdvancedAction, publicProposal, settleAdvancedProposal } = require('../services/aiAdvancedActions');
const { detectHistoryInsight, parsePeriod, answerHistoryInsight } = require('../services/aiHistoryInsights');
const { isRecentStudyQuestion } = require('../services/aiStudyInsights');
const { generateTopicDeck, validateGeneratedCards } = require('../services/aiDeckGenerator');
const { createAiOrchestrator } = require('../services/aiOrchestrator');

test('advanced actions stay bounded and reject foreign-owner or missing-count requests', () => {
    assert.equal(parseAdvancedAction('Tạo bộ thẻ chủ đề du lịch 10 từ').count, 10);
    assert.deepEqual(parseAdvancedAction('Tạo bộ thẻ chủ đề du lịch'), { choice: 'deck_count', topic: 'du lịch' });
    assert.equal(parseAdvancedAction('Tạo bộ thẻ chủ đề du lịch 31 từ').type, undefined);
    assert.equal(parseAdvancedAction('Gỡ các bộ thẻ N5, N4 khỏi thư mục Ôn').steps.length, 2);
    assert.equal(parseAdvancedAction('Tạo thư mục Ôn rồi thêm bộ thẻ N5 vào thư mục Ôn').steps.length, 2);
    assert.equal(parseAdvancedAction('Tạo thư mục Ôn và thêm bộ thẻ N5 vào thư mục Ôn').steps.length, 2);
    assert.equal(parseAdvancedAction('Xóa tài khoản của người khác').type, undefined);
    assert.equal(parseAdvancedAction('Sửa thẻ 家族 trong bộ thẻ N5 thành かぞく: gia đình').newFront, 'かぞく');
    assert.equal(publicProposal({ id: 'legacy', action_type: 'rename_folder', payload_json: { version: 1, expectedName: 'A', newName: '[Sensei]' }, expires_at: new Date() }), null);
});

test('topic without count offers 10–30 choice without calling the provider', async () => {
    const orchestrator = createAiOrchestrator({ generateAnswer: async () => { throw new Error('unexpected provider call'); } });
    const result = await orchestrator.askSensei({ question: 'Tạo bộ thẻ chủ đề du lịch', userId: 7 });
    assert.deepEqual(result.countChoice, { topic: 'du lịch', min: 10, max: 30 });
    assert.equal(result.actionCandidate, undefined);
});

test('history dates filter by each word last lookup, never claim period event counts', async () => {
    const period = parsePeriod('từ ngày 2026-11-01 đến ngày 2026-11-05');
    assert.deepEqual([period.from, period.to], ['2026-11-01', '2026-11-05']);
    assert.equal(parsePeriod('từ ngày 2026-02-30 đến ngày 2026-03-01').invalid, true);
    assert.equal(detectHistoryInsight('Từ tra nhiều nhất').kind, 'extremes');
    const calls = [];
    const answer = await answerHistoryInsight({
        question: 'Tôi tra bao nhiêu từ hôm qua?', userId: 72,
        db: { query: async (sql, params) => { calls.push({ sql, params }); return [[{ words: 2, total: 7 }]]; } }
    });
    assert.deepEqual(calls[0].params[0], 72);
    assert.match(calls[0].sql, /user_id = \?.*last_searched >= \?.*last_searched < \?/s);
    assert.match(answer.answer, /2 từ/);
    assert.match(answer.answer, /chưa đếm được bạn đã tra bao nhiêu lần riêng trong khoảng này/);
    assert.doesNotMatch(answer.answer, /last_searched|search_count/);
    assert.doesNotMatch(answer.answer, /7 lượt/);
});

test('recent study recognizes only a deck study question', () => {
    assert.equal(isRecentStudyQuestion('Tôi vừa học bộ thẻ nào?'), true);
    assert.equal(isRecentStudyQuestion('Tôi vừa tra từ nào?'), false);
});

test('topic generation validates the 10–30 contract and hides provider failures', async () => {
    const cards = Array.from({ length: 10 }, (_, i) => ({ front: `語${i}`, back: `nghĩa ${i}` }));
    assert.equal(validateGeneratedCards({ cards }, 10).length, 10);
    assert.throws(() => validateGeneratedCards({ cards: [cards[0], cards[0], ...cards.slice(2)] }, 10), /trùng/);
    const oldKey = process.env.GEMINIAPIKEY_AISENSEI_1;
    process.env.GEMINIAPIKEY_AISENSEI_1 = 'test-key';
    try {
        await assert.rejects(generateTopicDeck({ topic: 'gia đình', count: 10, modelFactory: () => ({
            getGenerativeModel: () => ({ generateContent: async () => { throw new Error('private provider diagnostic'); } })
        }) }), (error) => !error.message.includes('private provider diagnostic') && /AI chưa tạo được/.test(error.message));
    } finally {
        if (oldKey === undefined) delete process.env.GEMINIAPIKEY_AISENSEI_1;
        else process.env.GEMINIAPIKEY_AISENSEI_1 = oldKey;
    }
});

test('download-only ends the owned proposal without saving cards and blocks later confirmation', async () => {
    const calls = [];
    const proposalId = '00000000-0000-4000-8000-000000000001';
    const cards = [{ front: '台所', back: 'だいどころ — nhà bếp' }];
    const row = { id: proposalId, user_id: 7, action_type: 'create_deck', status: 'pending', expires_at: new Date(Date.now() + 60_000),
        payload_json: JSON.stringify({ version: 1, family: 'advanced', steps: [{ type: 'create_deck', cards }] }) };
    const connection = {
        async beginTransaction() { calls.push('begin'); },
        async commit() { calls.push('commit'); },
        async rollback() { calls.push('rollback'); },
        release() { calls.push('release'); },
        async query(sql, params) {
            calls.push(sql);
            if (sql.startsWith('SELECT id, user_id')) return [params[1] === 7 ? [row] : []];
            if (sql.includes("status = 'downloaded'")) { row.status = 'downloaded'; return [{ affectedRows: 1 }]; }
            throw new Error(`Unexpected SQL: ${sql}`);
        }
    };
    const db = { async getConnection() { return connection; } };
    assert.equal(await settleAdvancedProposal({ proposalId, userId: 8, decision: 'download', db }), null);
    const first = await settleAdvancedProposal({ proposalId, userId: 7, decision: 'download', db });
    assert.deepEqual(first, { status: 'downloaded', type: 'create_deck', cards });
    assert.equal((await settleAdvancedProposal({ proposalId, userId: 7, decision: 'download', db })).replay, true);
    await assert.rejects(settleAdvancedProposal({ proposalId, userId: 7, decision: 'confirm', db }), /đã kết thúc/);
    assert.equal(calls.filter((call) => typeof call === 'string' && /INSERT INTO (flashcard_sets|flashcards)/.test(call)).length, 0);
});
