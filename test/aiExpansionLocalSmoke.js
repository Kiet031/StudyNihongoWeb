// Opt in: AI_EXPANSION_LOCAL_SMOKE=1 node test/aiExpansionLocalSmoke.js
// Creates and deletes only its own fixture account. No AI provider is called.
if (process.env.AI_EXPANSION_LOCAL_SMOKE !== '1') process.exit(0);

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const bcrypt = require('bcrypt');
const db = require('../config/db');
const { createFlashcardService } = require('../services/flashcardService');
const { createAdvancedProposal, settleAdvancedProposal, parseAdvancedAction, accountImpact } = require('../services/aiAdvancedActions');
const { answerHistoryInsight } = require('../services/aiHistoryInsights');
const { answerRecentStudy } = require('../services/aiStudyInsights');

async function main() {
    let userId;
    const username = `ai_smoke_${crypto.randomUUID().slice(0, 12)}`;
    const password = crypto.randomUUID();
    try {
        const [created] = await db.query('INSERT INTO users (username, password) VALUES (?, ?)', [username, await bcrypt.hash(password, 4)]);
        userId = created.insertId;
        const [set] = await db.query('INSERT INTO flashcard_sets (user_id, title) VALUES (?, ?)', [userId, 'N5 Smoke']);
        const [card] = await db.query('INSERT INTO flashcards (set_id, front_html, back_html) VALUES (?, ?, ?)', [set.insertId, '家族', 'gia đình']);
        const [folder] = await db.query('INSERT INTO folders (user_id, name) VALUES (?, ?)', [userId, 'Ôn Smoke']);
        await db.query('INSERT INTO folder_sets (folder_id, set_id) VALUES (?, ?)', [folder.insertId, set.insertId]);
        await db.query('INSERT INTO search_history (user_id, search_key, search_count, last_searched) VALUES (?, ?, ?, CURRENT_TIMESTAMP)', [userId, '家族', 3]);
        const insight = await answerHistoryInsight({ question: 'Tôi đã tra bao nhiêu từ hôm nay?', userId, db });
        assert.match(insight.answer, /1 từ/);
        assert.match(insight.answer, /tra lần cuối hôm nay/);
        await createFlashcardService({ db }).updateProgress({ userId, cardId: card.insertId, isKnown: 1 });
        const study = await answerRecentStudy({ userId, db });
        assert.match(study.answer, /N5 Smoke/);
        const scoreResponse = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; } };
        await require('../controllers/minigameController').saveMatchScore({ user: { id: userId }, body: { setId: set.insertId, score: 10, timeSeconds: 20.5 } }, scoreResponse);
        assert.equal(scoreResponse.statusCode, 200);
        assert.match((await answerRecentStudy({ userId, db })).answer, /lưu điểm ghép thẻ/);

        async function confirm(question, options = {}, generate) {
            const candidate = parseAdvancedAction(question);
            assert.ok(candidate?.type, question);
            const preview = await createAdvancedProposal({ userId, candidate, requestId: crypto.randomUUID(), db, generate });
            assert.ok(preview.id);
            if (candidate.type === 'create_deck') {
                const [before] = await db.query('SELECT id FROM flashcard_sets WHERE user_id = ? AND title = ?', [userId, candidate.title]);
                assert.equal(before.length, 0, 'proposal must not write a deck before confirmation');
            }
            const foreign = await settleAdvancedProposal({ proposalId: preview.id, userId: 999999999, decision: 'confirm', db });
            assert.equal(foreign, null, 'another account must not settle this proposal');
            return settleAdvancedProposal({ proposalId: preview.id, userId, decision: 'confirm', db, ...options });
        }

        const generated = await confirm('Tạo bộ thẻ chủ đề du lịch 10 từ', {}, async () => Array.from({ length: 10 }, (_, i) => ({ front: `単語${i}`, back: `nghĩa ${i}` })));
        assert.equal(generated.results[0].cards.length, 10);
        const downloadCandidate = parseAdvancedAction('Tạo bộ thẻ chủ đề nhà bếp 10 từ');
        const downloadPreview = await createAdvancedProposal({ userId, candidate: downloadCandidate, requestId: crypto.randomUUID(), db,
            generate: async () => Array.from({ length: 10 }, (_, i) => ({ front: `台所${i}`, back: `nghĩa ${i}` })) });
        const foreignDownload = await settleAdvancedProposal({ proposalId: downloadPreview.id, userId: 999999999, decision: 'download', db });
        assert.equal(foreignDownload, null, 'another account cannot download the preview');
        const downloaded = await settleAdvancedProposal({ proposalId: downloadPreview.id, userId, decision: 'download', db });
        assert.equal(downloaded.status, 'downloaded');
        assert.equal(downloaded.cards.length, 10);
        assert.equal((await settleAdvancedProposal({ proposalId: downloadPreview.id, userId, decision: 'download', db })).replay, true);
        await assert.rejects(settleAdvancedProposal({ proposalId: downloadPreview.id, userId, decision: 'confirm', db }), /đã kết thúc/);
        const [downloadOnlySets] = await db.query('SELECT id FROM flashcard_sets WHERE user_id = ? AND title = ?', [userId, downloadCandidate.title]);
        assert.equal(downloadOnlySets.length, 0, 'downloading must never create a deck');
        const added = await confirm('Thêm các thẻ 猫: mèo, 犬: chó vào bộ thẻ N5 Smoke');
        assert.equal(added.results.length, 2);
        const staleCandidate = parseAdvancedAction('Sửa thẻ 家族 trong bộ thẻ N5 Smoke thành 家族: bản sửa không dùng');
        const stale = await createAdvancedProposal({ userId, candidate: staleCandidate, requestId: crypto.randomUUID(), db });
        await db.query('UPDATE flashcards SET back_html = ? WHERE id = ?', ['nghĩa vừa đổi', card.insertId]);
        await assert.rejects(settleAdvancedProposal({ proposalId: stale.id, userId, decision: 'confirm', db }), /đã thay đổi/);
        await db.query('UPDATE flashcards SET back_html = ? WHERE id = ?', ['gia đình', card.insertId]);
        await confirm('Sửa thẻ 家族 trong bộ thẻ N5 Smoke thành 家族: gia đình tôi');
        await confirm('Đổi tên bộ thẻ N5 Smoke thành N5 Smoke Mới');
        const chain = await confirm('Tạo thư mục Chuỗi Smoke rồi Thêm bộ thẻ N5 Smoke Mới vào thư mục Chuỗi Smoke');
        assert.equal(chain.results.length, 2);
        await confirm('Gỡ bộ thẻ N5 Smoke Mới khỏi thư mục Ôn Smoke');
        const [links] = await db.query('SELECT 1 FROM folder_sets WHERE folder_id = ? AND set_id = ?', [folder.insertId, set.insertId]);
        assert.equal(links.length, 0);
        await confirm('Xóa lịch sử tra cứu của tôi', { confirmationText: 'XÓA LỊCH SỬ' });
        const [[history]] = await db.query('SELECT COUNT(*) AS n FROM search_history WHERE user_id = ?', [userId]);
        assert.equal(Number(history.n), 0);
        const deletionPreview = await createAdvancedProposal({ userId, candidate: parseAdvancedAction('Xóa tài khoản của tôi'), requestId: crypto.randomUUID(), db });
        const rejectedPassword = await settleAdvancedProposal({ proposalId: deletionPreview.id, userId, decision: 'confirm', confirmationText: username, password: 'wrong-fixture-password', db });
        assert.deepEqual(rejectedPassword, { status: 'reauth_failed', attemptsRemaining: 2 });
        const [proposalRows] = await db.query('SELECT payload_json FROM ai_action_proposals WHERE id = ?', [deletionPreview.id]);
        const storedPayload = typeof proposalRows[0].payload_json === 'string' ? JSON.parse(proposalRows[0].payload_json) : proposalRows[0].payload_json;
        assert.deepEqual(await accountImpact(db, userId), storedPayload.steps[0].impact);
        const deletion = await settleAdvancedProposal({ proposalId: deletionPreview.id, userId, decision: 'confirm', confirmationText: username, password, db });
        assert.equal(deletion.type, 'delete_account');
        const [remaining] = await db.query('SELECT id FROM users WHERE id = ?', [userId]);
        assert.equal(remaining.length, 0);
        userId = null;
        console.log('AI_EXPANSION_LOCAL_SMOKE_OK');
    } finally {
        if (userId) {
            await db.query('DELETE FROM search_history WHERE user_id = ?', [userId]);
            await db.query('DELETE FROM user_progress WHERE user_id = ?', [userId]);
            await db.query('DELETE FROM flashcard_sets WHERE user_id = ?', [userId]);
            await db.query('DELETE FROM users WHERE id = ?', [userId]);
        }
        await db.end();
    }
}

main().catch((error) => { console.error('AI_EXPANSION_LOCAL_SMOKE_FAILED', error.message); process.exitCode = 1; });
