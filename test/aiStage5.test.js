const test = require('node:test');
const assert = require('node:assert/strict');
const { parseActionRequest } = require('../services/aiActionService');
const { createAiOrchestrator } = require('../services/aiOrchestrator');

test('Phase 5 parses only single, named, low-risk actions', async () => {
    assert.deepEqual(parseActionRequest('Đổi tên thư mục N5 thành N4.'), {
        supported: true, type: 'rename_folder', oldName: 'N5', newName: 'N4'
    });
    assert.deepEqual(parseActionRequest('Thêm bộ thẻ N5 vào thư mục Ôn tập.'), {
        supported: true, type: 'add_set_to_folder', setTitle: 'N5', folderName: 'Ôn tập'
    });
    assert.equal(parseActionRequest('Đổi tên thư mục N5.').needsDetails, true);
    assert.equal(parseActionRequest('Thêm bộ N5 vào thư mục Ôn tập và xóa lịch sử').supported, false);
    assert.equal(parseActionRequest('Thêm bộ của bạn B vào thư mục Ôn tập').supported, false);
    assert.equal(parseActionRequest('Xóa hết lịch sử tra cứu của tôi.').supported, false);

    let providerCalls = 0;
    const ask = createAiOrchestrator({
        generateAnswer: async () => { providerCalls++; throw new Error('Unexpected model'); },
        planQuestion: async () => { providerCalls++; throw new Error('Unexpected classifier'); }
    }).askSensei;
    const rename = await ask({ userId: 7, question: 'Đổi tên thư mục N5 thành N4.' });
    assert.deepEqual(rename.actionCandidate, { type: 'rename_folder', oldName: 'N5', newName: 'N4' });
    const attach = await ask({ userId: 7, question: 'Thêm bộ thẻ N5 vào thư mục Ôn tập.' });
    assert.deepEqual(attach.actionCandidate, { type: 'add_set_to_folder', setTitle: 'N5', folderName: 'Ôn tập' });
    const guide = await ask({ userId: 7, question: 'Hướng dẫn tôi tạo thư mục.' });
    assert.equal(guide.actionCandidate, undefined);
    const renameGuide = await ask({ userId: 7, question: 'Hướng dẫn tôi đổi tên thư mục.' });
    assert.equal(renameGuide.actionCandidate, undefined);
    assert.match(renameGuide.answer, /Thao tác thư mục/);
    const attachGuide = await ask({ userId: 7, question: 'Hướng dẫn tôi thêm bộ thẻ vào thư mục.' });
    assert.equal(attachGuide.actionCandidate, undefined);
    assert.match(attachGuide.answer, /Thêm học phần/);
    assert.equal(providerCalls, 0);
});
