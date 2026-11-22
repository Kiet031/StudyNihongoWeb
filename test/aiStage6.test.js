const test = require('node:test');
const assert = require('node:assert/strict');
const { parseActionRequest } = require('../services/aiActionService');
const { createAiOrchestrator } = require('../services/aiOrchestrator');

test('Phase 6 only proposes one named deletion on the signed-in account', async () => {
    assert.deepEqual(parseActionRequest('Xóa thư mục Ôn N5.'), {
        supported: true, type: 'delete_folder', folderName: 'Ôn N5'
    });
    assert.deepEqual(parseActionRequest('Bạn có thể xóa bộ thẻ Từ vựng N5 giúp tôi?'), {
        supported: true, type: 'delete_set', setTitle: 'Từ vựng N5'
    });
    for (const question of [
        'Xóa bộ thẻ N5 khỏi thư mục A.',
        'Xóa thư mục N5 và bộ thẻ A.',
        'Xóa bộ thẻ của bạn B.',
        'Xóa hết lịch sử tra cứu của tôi.'
    ]) assert.equal(parseActionRequest(question).supported, false, question);

    let providerCalls = 0;
    const ask = createAiOrchestrator({
        generateAnswer: async () => { providerCalls++; throw Error('Unexpected model'); },
        planQuestion: async () => { providerCalls++; throw Error('Unexpected planner'); }
    }).askSensei;
    const folder = await ask({ userId: 7, question: 'Xóa thư mục Ôn N5.' });
    assert.deepEqual(folder.actionCandidate, { type: 'delete_folder', folderName: 'Ôn N5' });
    const set = await ask({ userId: 7, question: 'Xóa bộ thẻ Từ vựng N5.' });
    assert.deepEqual(set.actionCandidate, { type: 'delete_set', setTitle: 'Từ vựng N5' });
    const unsupported = await ask({ userId: 7, question: 'Xóa bộ thẻ N5 khỏi thư mục A.' });
    assert.equal(unsupported.actionCandidate, undefined);
    const guide = await ask({ userId: 7, question: 'Hướng dẫn tôi xóa bộ thẻ.' });
    assert.equal(guide.actionCandidate, undefined);
    const folderGuide = await ask({ userId: 7, question: 'Hướng dẫn tôi xóa thư mục.' });
    assert.equal(folderGuide.actionCandidate, undefined);
    assert.match(folderGuide.answer, /Thao tác thư mục/);
    assert.equal(providerCalls, 0);
});
