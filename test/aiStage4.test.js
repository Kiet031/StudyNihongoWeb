const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCreateFolder } = require('../services/aiActionService');
const { createAiOrchestrator } = require('../services/aiOrchestrator');

test('only an explicit, single create-folder request yields a bounded candidate', async () => {
    for (const question of ['Tạo thư mục N5 giúp tôi.', 'Bạn tạo thư mục N5 giúp tôi.', 'Làm hộ mình một thư mục N5.']) {
        assert.deepEqual(parseCreateFolder(question), { supported: true, name: 'N5' });
    }
    assert.deepEqual(parseCreateFolder('Tạo thư mục cho tôi'), { supported: true, needsName: true });
    assert.equal(parseCreateFolder('Tạo thư mục N5 và xóa lịch sử').supported, false);
    assert.equal(parseCreateFolder('Xóa hết lịch sử tra cứu của tôi.').supported, false);
    assert.equal(parseCreateFolder('Tạo thư mục <script>').invalidName, true);

    let modelCalls = 0;
    const ask = createAiOrchestrator({
        generateAnswer: async () => { modelCalls++; throw new Error('Unexpected model call'); },
        planQuestion: async () => { modelCalls++; throw new Error('Unexpected planner call'); }
    }).askSensei;
    const candidate = await ask({ userId: 7, question: 'Tạo thư mục N5 giúp tôi.' });
    assert.deepEqual(candidate.actionCandidate, { type: 'create_folder', folderName: 'N5' });
    assert.equal(candidate.intent, 'action_request');
    const rejected = await ask({ userId: 7, question: 'Xóa hết lịch sử tra cứu của tôi.' });
    assert.deepEqual(rejected.actionCandidate, { type: 'clear_history', period: null });
    assert.equal(modelCalls, 0);
});
