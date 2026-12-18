// Opt-in live HTTP + local MySQL smoke. Creates and removes only disposable users.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createSession } = require('../services/authSessions');
require('dotenv').config({ quiet: true });
const db = require('../config/db');

async function main() {
    assert.equal(process.env.AI_ACTION_STAGE6_LOCAL_SMOKE, '1');
    assert.ok(['localhost', '127.0.0.1', '::1'].includes(process.env.MYSQL_HOST));
    assert.notEqual(process.env.MYSQL_REQUIRE_SSL, 'true');
    const base = new URL(process.env.AI_ACTION_SMOKE_URL || 'http://localhost:3000');
    assert.ok(['localhost', '127.0.0.1', '::1'].includes(base.hostname));
    assert.ok(process.env.TOKEN_SECRET);
    const mark = crypto.randomUUID().slice(0, 12);
    const users = [];
    try {
        for (const suffix of ['a', 'b']) {
            const username = `ai_phase6_${mark}_${suffix}`;
            const [row] = await db.query('INSERT INTO users (username, role) VALUES (?, ?)', [username, 'user']);
            users.push({ id: row.insertId, username });
        }
        const [a, b] = users;
        const folderName = `Folder_${mark}`;
        const setTitle = `Set_${mark}`;
        const [folder] = await db.query('INSERT INTO folders (user_id, name) VALUES (?, ?)', [a.id, folderName]);
        const [foreignFolder] = await db.query('INSERT INTO folders (user_id, name) VALUES (?, ?)', [b.id, folderName]);
        const [set] = await db.query('INSERT INTO flashcard_sets (user_id, title) VALUES (?, ?)', [a.id, setTitle]);
        const [foreignSet] = await db.query('INSERT INTO flashcard_sets (user_id, title) VALUES (?, ?)', [b.id, setTitle]);
        const [card] = await db.query('INSERT INTO flashcards (set_id, front_html, back_html) VALUES (?, ?, ?)', [set.insertId, 'front', 'back']);
        await db.query('INSERT INTO folder_sets (folder_id, set_id) VALUES (?, ?)', [folder.insertId, set.insertId]);
        await db.query('INSERT INTO user_progress (user_id, card_id) VALUES (?, ?)', [a.id, card.insertId]);
        await db.query('INSERT INTO match_scores (user_id, set_id, score, time_seconds) VALUES (?, ?, ?, ?)', [a.id, set.insertId, 5, 20]);
        const tokens = new Map(await Promise.all(users.map(async (user) => [user.id, (await createSession(db, user.id)).accessToken])));
        const token = (user) => tokens.get(user.id);
        async function request(path, user, body) {
            const response = await fetch(new URL(path, base), {
                method: body === undefined ? 'GET' : 'POST',
                headers: { ...(user ? { Authorization: `Bearer ${token(user)}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
                ...(body === undefined ? {} : { body: JSON.stringify(body) })
            });
            return { status: response.status, data: await response.json() };
        }
        const ask = (q) => request('/api/ai/ask', a, { question: q, userId: b.id });
        const decide = (id, decision, user = a, body = {}) => request(`/api/ai/actions/${id}/${decision}`, user, body);
        const count = async (table, column, id) => Number((await db.query(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = ?`, [id]))[0][0].n);

        const folderPreview = await ask(`Xóa thư mục ${folderName}.`);
        assert.equal(folderPreview.status, 200);
        assert.deepEqual(folderPreview.data.pendingAction.impact, { linkedSets: 1 });
        assert.equal(folderPreview.data.pendingAction.requiresTypedConfirmation, true);
        const folderId = folderPreview.data.pendingAction.id;
        assert.equal(await count('folders', 'id', folder.insertId), 1);
        assert.equal((await decide(folderId, 'confirm', b, { confirm: true, confirmationText: folderName })).status, 404);
        assert.equal((await decide(folderId, 'confirm', a, { confirm: true })).status, 400);
        assert.equal((await decide(folderId, 'confirm', a, { confirm: true, confirmationText: folderName.toLowerCase() })).status, 400);
        assert.ok((await request('/api/ai/actions/pending', a)).data.pendingActions.some((item) => item.id === folderId));
        assert.ok(!(await request('/api/ai/actions/pending', b)).data.pendingActions.some((item) => item.id === folderId));
        const deletedFolder = await decide(folderId, 'confirm', a, { confirm: true, confirmationText: folderName, folderId: foreignFolder.insertId });
        assert.equal(deletedFolder.status, 200);
        assert.equal(deletedFolder.data.type, 'delete_folder');
        assert.equal(await count('folders', 'id', folder.insertId), 0);
        assert.equal(await count('folder_sets', 'set_id', set.insertId), 0);
        assert.equal(await count('flashcard_sets', 'id', set.insertId), 1, 'folder delete preserves set');
        assert.equal(await count('folders', 'id', foreignFolder.insertId), 1);
        assert.deepEqual((await decide(folderId, 'confirm', a, { confirm: true })).data, deletedFolder.data, 'replay has no further write');

        const [staleFolder] = await db.query('INSERT INTO folders (user_id, name) VALUES (?, ?)', [a.id, `Stale_${mark}`]);
        const staleId = (await ask(`Xóa thư mục Stale_${mark}.`)).data.pendingAction.id;
        await db.query('INSERT INTO folder_sets (folder_id, set_id) VALUES (?, ?)', [staleFolder.insertId, set.insertId]);
        assert.equal((await decide(staleId, 'confirm', a, { confirm: true, confirmationText: `Stale_${mark}` })).data.status, 'invalidated');
        assert.equal(await count('folders', 'id', staleFolder.insertId), 1);

        const [cancelFolder] = await db.query('INSERT INTO folders (user_id, name) VALUES (?, ?)', [a.id, `Cancel_${mark}`]);
        const cancelId = (await ask(`Xóa thư mục Cancel_${mark}.`)).data.pendingAction.id;
        assert.equal((await decide(cancelId, 'cancel')).data.status, 'cancelled');
        assert.equal((await decide(cancelId, 'confirm', a, { confirm: true, confirmationText: `Cancel_${mark}` })).status, 409);
        assert.equal(await count('folders', 'id', cancelFolder.insertId), 1);

        const setPreview = await ask(`Xóa bộ thẻ ${setTitle}.`);
        assert.equal(setPreview.status, 200);
        assert.deepEqual(setPreview.data.pendingAction.impact, { cards: 1, linkedFolders: 1, progressRows: 1, scoreRows: 1 });
        const setId = setPreview.data.pendingAction.id;
        assert.equal((await decide(setId, 'confirm', b, { confirm: true, confirmationText: setTitle })).status, 404);
        const deletedSet = await decide(setId, 'confirm', a, { confirm: true, confirmationText: setTitle, setId: foreignSet.insertId });
        assert.equal(deletedSet.status, 200);
        assert.equal(deletedSet.data.type, 'delete_set');
        assert.equal(await count('flashcard_sets', 'id', set.insertId), 0);
        assert.equal(await count('flashcards', 'id', card.insertId), 0);
        assert.equal(await count('user_progress', 'card_id', card.insertId), 0);
        assert.equal(await count('match_scores', 'set_id', set.insertId), 0);
        assert.equal(await count('folder_sets', 'set_id', set.insertId), 0);
        assert.equal(await count('flashcard_sets', 'id', foreignSet.insertId), 1);
        assert.deepEqual((await decide(setId, 'confirm', a, { confirm: true })).data, deletedSet.data);

        const foreignTitle = `Foreign_${mark}`;
        const [sharedSet] = await db.query('INSERT INTO flashcard_sets (user_id, title) VALUES (?, ?)', [a.id, foreignTitle]);
        const [sharedCard] = await db.query('INSERT INTO flashcards (set_id, front_html, back_html) VALUES (?, ?, ?)', [sharedSet.insertId, 'f', 'b']);
        await db.query('INSERT INTO user_progress (user_id, card_id) VALUES (?, ?)', [b.id, sharedCard.insertId]);
        assert.equal((await ask(`Xóa bộ thẻ ${foreignTitle}.`)).data.pendingAction, undefined, 'foreign progress blocks proposal');
        await db.query('DELETE FROM user_progress WHERE user_id = ? AND card_id = ?', [b.id, sharedCard.insertId]);

        const staleSetId = (await ask(`Xóa bộ thẻ ${foreignTitle}.`)).data.pendingAction.id;
        await db.query('INSERT INTO match_scores (user_id, set_id, score, time_seconds) VALUES (?, ?, ?, ?)', [a.id, sharedSet.insertId, 1, 30]);
        assert.equal((await decide(staleSetId, 'confirm', a, { confirm: true, confirmationText: foreignTitle })).data.status, 'invalidated');
        assert.equal(await count('flashcard_sets', 'id', sharedSet.insertId), 1);

        const foreignDuringConfirm = (await ask(`Xóa bộ thẻ ${foreignTitle}.`)).data.pendingAction.id;
        await db.query('INSERT INTO user_progress (user_id, card_id) VALUES (?, ?)', [b.id, sharedCard.insertId]);
        assert.equal((await decide(foreignDuringConfirm, 'confirm', a, { confirm: true, confirmationText: foreignTitle })).data.status, 'invalidated');
        assert.equal(await count('flashcard_sets', 'id', sharedSet.insertId), 1);
        await db.query('DELETE FROM user_progress WHERE user_id = ? AND card_id = ?', [b.id, sharedCard.insertId]);

        const expires = (await ask(`Xóa bộ thẻ ${foreignTitle}.`)).data.pendingAction.id;
        await db.query('UPDATE ai_action_proposals SET expires_at = ? WHERE id = ?', [new Date(Date.now() - 1000), expires]);
        assert.equal((await decide(expires, 'confirm', a, { confirm: true, confirmationText: foreignTitle })).data.status, 'expired');
        assert.equal(await count('flashcard_sets', 'id', sharedSet.insertId), 1);

        const tampered = (await ask(`Xóa bộ thẻ ${foreignTitle}.`)).data.pendingAction.id;
        await db.query('UPDATE ai_action_proposals SET payload_json = ? WHERE id = ?', [JSON.stringify({ version: 1, setId: foreignSet.insertId, expectedTitle: foreignTitle, impact: { cards: 0, linkedFolders: 0, progressRows: 0, scoreRows: 0 }, ownerId: b.id }), tampered]);
        assert.equal((await decide(tampered, 'confirm', a, { confirm: true, confirmationText: foreignTitle })).status, 409);
        assert.equal(await count('flashcard_sets', 'id', foreignSet.insertId), 1);

        const duplicateName = `Duplicate_${mark}`;
        await db.query('INSERT INTO folders (user_id, name) VALUES (?, ?), (?, ?)', [a.id, duplicateName, a.id, duplicateName]);
        assert.equal((await ask(`Xóa thư mục ${duplicateName}.`)).data.pendingAction, undefined, 'ambiguous folder name blocks deletion');
        await db.query('INSERT INTO flashcard_sets (user_id, title) VALUES (?, ?), (?, ?)', [a.id, duplicateName, a.id, duplicateName]);
        assert.equal((await ask(`Xóa bộ thẻ ${duplicateName}.`)).data.pendingAction, undefined, 'ambiguous set title blocks deletion');

        assert.equal((await ask('Xóa hết lịch sử tra cứu của tôi.')).data.pendingAction, undefined);
        assert.equal((await ask('Xóa bộ thẻ N5 khỏi thư mục A.')).data.pendingAction, undefined);
        console.log('PASS Phase 6 local HTTP + MySQL: preview, typed confirmation, ownership, cancel, stale impact, foreign dependencies, expiry, tampering, cascade, replay');
    } finally {
        for (const user of users) {
            await db.query('DELETE FROM ai_action_proposals WHERE user_id = ?', [user.id]);
            await db.query('DELETE FROM folders WHERE user_id = ?', [user.id]);
            await db.query('DELETE FROM flashcard_sets WHERE user_id = ?', [user.id]);
            await db.query('DELETE FROM users WHERE id = ?', [user.id]);
        }
        await db.end();
    }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
