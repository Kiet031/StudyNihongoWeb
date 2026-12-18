// Opt-in HTTP + local MySQL action smoke test. Requires Phase 4 and 5 migrations.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createSession } = require('../services/authSessions');
require('dotenv').config({ quiet: true });
const db = require('../config/db');

async function main() {
    assert.equal(process.env.AI_ACTION_STAGE5_LOCAL_SMOKE, '1', 'Set AI_ACTION_STAGE5_LOCAL_SMOKE=1 to opt in');
    assert.ok(['localhost', '127.0.0.1', '::1'].includes(process.env.MYSQL_HOST), 'Local MySQL required');
    assert.notEqual(process.env.MYSQL_REQUIRE_SSL, 'true', 'Cloud DB is outside this test');
    const base = new URL(process.env.AI_ACTION_SMOKE_URL || 'http://localhost:3000');
    assert.ok(['localhost', '127.0.0.1', '::1'].includes(base.hostname), 'Local HTTP required');
    assert.ok(process.env.TOKEN_SECRET, 'TOKEN_SECRET required');
    const marker = crypto.randomUUID().replaceAll('-', '').slice(0, 12);
    const users = [];
    try {
        for (const suffix of ['a', 'b']) {
            const username = `ai_phase5_${marker}_${suffix}`;
            const [created] = await db.query('INSERT INTO users (username, role) VALUES (?, ?)', [username, 'user']);
            users.push({ id: created.insertId, username });
        }
        const [a, b] = users;
        const folderName = `F_${marker}`;
        const setTitle = `S_${marker}`;
        const [folderA] = await db.query('INSERT INTO folders (user_id, name) VALUES (?, ?)', [a.id, folderName]);
        const [folderB] = await db.query('INSERT INTO folders (user_id, name) VALUES (?, ?)', [b.id, folderName]);
        const [setA] = await db.query('INSERT INTO flashcard_sets (user_id, title) VALUES (?, ?)', [a.id, setTitle]);
        await db.query('INSERT INTO flashcard_sets (user_id, title) VALUES (?, ?)', [b.id, `B_${marker}`]);
        const tokens = new Map(await Promise.all(users.map(async (user) => [user.id, (await createSession(db, user.id)).accessToken])));
        const token = (user) => tokens.get(user.id);
        async function post(path, user, body) {
            const response = await fetch(new URL(path, base), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${token(user)}` } : {}) },
                body: JSON.stringify(body)
            });
            return { status: response.status, data: await response.json() };
        }
        async function get(path, user) {
            const response = await fetch(new URL(path, base), {
                headers: user ? { Authorization: `Bearer ${token(user)}` } : {}
            });
            return { status: response.status, data: await response.json() };
        }
        const ask = (question) => post('/api/ai/ask', a, { question, userId: b.id });
        const decide = (id, decision, user = a, body = { confirm: true }) => post(`/api/ai/actions/${id}/${decision}`, user, body);
        const nameAfter = `${folderName}_new`;
        const rename = await ask(`Đổi tên thư mục ${folderName} thành ${nameAfter}.`);
        assert.equal(rename.status, 200);
        assert.equal(rename.data.pendingAction.type, 'rename_folder');
        const renameId = rename.data.pendingAction.id;
        assert.equal((await get('/api/ai/actions/pending', null)).status, 401);
        assert.equal((await get('/api/ai/actions/pending', b)).data.pendingActions.length, 0);
        assert.ok((await get('/api/ai/actions/pending', a)).data.pendingActions.some((action) => action.id === renameId));
        const [[before]] = await db.query('SELECT name FROM folders WHERE id = ? AND user_id = ?', [folderA.insertId, a.id]);
        assert.equal(before.name, folderName, 'proposal must not rename before confirmation');
        assert.equal((await decide(renameId, 'confirm', b)).status, 404);
        assert.equal((await decide(renameId, 'confirm', a, {})).status, 400);
        const renamed = await decide(renameId, 'confirm', a, { confirm: true, folderId: folderB.insertId, newName: 'forged' });
        assert.equal(renamed.status, 200);
        assert.equal(renamed.data.type, 'rename_folder');
        assert.equal(renamed.data.folderId, folderA.insertId);
        assert.equal(renamed.data.folderName, nameAfter);
        assert.deepEqual((await decide(renameId, 'confirm')).data, renamed.data, 'rename replay must be idempotent');
        assert.ok(!(await get('/api/ai/actions/pending', a)).data.pendingActions.some((action) => action.id === renameId));
        const [[ownerB]] = await db.query('SELECT name FROM folders WHERE id = ?', [folderB.insertId]);
        assert.equal(ownerB.name, folderName);

        const staleRename = (await ask(`Đổi tên thư mục ${nameAfter} thành ${nameAfter}_stale.`)).data.pendingAction.id;
        const changedName = `${nameAfter}_changed`;
        await db.query('UPDATE folders SET name = ? WHERE id = ? AND user_id = ?', [changedName, folderA.insertId, a.id]);
        assert.equal((await decide(staleRename, 'confirm')).data.status, 'invalidated');
        const [[current]] = await db.query('SELECT name FROM folders WHERE id = ?', [folderA.insertId]);
        assert.equal(current.name, changedName);

        const occupiedName = `O_${marker}`;
        await db.query('INSERT INTO folders (user_id, name) VALUES (?, ?)', [a.id, occupiedName]);
        const occupied = await ask(`Đổi tên thư mục ${changedName} thành ${occupiedName}.`);
        assert.equal(occupied.data.pendingAction, undefined, 'occupied target name must not produce a proposal');
        const lateOccupiedName = `L_${marker}`;
        const lateOccupied = (await ask(`Đổi tên thư mục ${changedName} thành ${lateOccupiedName}.`)).data.pendingAction.id;
        await db.query('INSERT INTO folders (user_id, name) VALUES (?, ?)', [a.id, lateOccupiedName]);
        assert.equal((await decide(lateOccupied, 'confirm')).data.status, 'invalidated');
        assert.equal((await db.query('SELECT name FROM folders WHERE id = ?', [folderA.insertId]))[0][0].name, changedName);

        const attach = await ask(`Thêm bộ thẻ ${setTitle} vào thư mục ${changedName}.`);
        assert.equal(attach.status, 200);
        assert.equal(attach.data.pendingAction.type, 'add_set_to_folder');
        const attachId = attach.data.pendingAction.id;
        const linkCount = async (setId = setA.insertId) => Number((await db.query('SELECT COUNT(*) AS n FROM folder_sets WHERE folder_id = ? AND set_id = ?', [folderA.insertId, setId]))[0][0].n);
        assert.equal(await linkCount(), 0, 'proposal must not add a link');
        assert.equal((await decide(attachId, 'confirm', b)).status, 404);
        const racing = await Promise.all([decide(attachId, 'confirm'), decide(attachId, 'confirm')]);
        assert.deepEqual(racing.map((item) => item.status), [200, 200]);
        assert.equal(racing[0].data.type, 'add_set_to_folder');
        assert.equal(racing[0].data.setId, setA.insertId);
        assert.equal(await linkCount(), 1, 'concurrent confirmation must add one link');
        const duplicate = await ask(`Thêm bộ thẻ ${setTitle} vào thư mục ${changedName}.`);
        assert.equal(duplicate.data.pendingAction, undefined);
        assert.equal(duplicate.data.dataStatus, 'unavailable');
        const foreign = await ask(`Thêm bộ thẻ B_${marker} vào thư mục ${changedName}.`);
        assert.equal(foreign.data.pendingAction, undefined);

        const secondTitle = `S2_${marker}`;
        const [setA2] = await db.query('INSERT INTO flashcard_sets (user_id, title) VALUES (?, ?)', [a.id, secondTitle]);
        const staleAttach = (await ask(`Thêm bộ thẻ ${secondTitle} vào thư mục ${changedName}.`)).data.pendingAction.id;
        await db.query('UPDATE flashcard_sets SET title = ? WHERE id = ? AND user_id = ?', [`${secondTitle}_changed`, setA2.insertId, a.id]);
        assert.equal((await decide(staleAttach, 'confirm')).data.status, 'invalidated');
        assert.equal(await linkCount(setA2.insertId), 0);

        const duplicateName = `D_${marker}`;
        await db.query('INSERT INTO folders (user_id, name) VALUES (?, ?), (?, ?)', [a.id, duplicateName, a.id, duplicateName]);
        const ambiguous = await ask(`Đổi tên thư mục ${duplicateName} thành ${duplicateName}_new.`);
        assert.equal(ambiguous.data.pendingAction, undefined);
        assert.equal(ambiguous.data.dataStatus, 'unavailable');

        const cancelName = `C_${marker}`;
        await db.query('INSERT INTO folders (user_id, name) VALUES (?, ?)', [a.id, cancelName]);
        const cancel = (await ask(`Thêm bộ thẻ ${secondTitle}_changed vào thư mục ${cancelName}.`)).data.pendingAction.id;
        assert.equal((await decide(cancel, 'cancel', a, {})).data.status, 'cancelled');
        assert.equal((await decide(cancel, 'confirm')).status, 409);
        const [[cancelLinks]] = await db.query('SELECT COUNT(*) AS n FROM folder_sets WHERE folder_id IN (SELECT id FROM folders WHERE user_id = ? AND name = ?) AND set_id = ?', [a.id, cancelName, setA2.insertId]);
        assert.equal(Number(cancelLinks.n), 0);

        const tampered = (await ask(`Đổi tên thư mục ${changedName} thành ${changedName}_tampered.`)).data.pendingAction.id;
        await db.query('UPDATE ai_action_proposals SET payload_json = ? WHERE id = ? AND user_id = ?', [JSON.stringify({ version: 1, folderId: folderB.insertId, expectedName: folderName, newName: `${changedName}_tampered`, userId: b.id }), tampered, a.id]);
        assert.equal((await decide(tampered, 'confirm')).status, 409);
        const deleteRequest = await ask('Xóa hết lịch sử tra cứu của tôi.');
        assert.equal(deleteRequest.data.pendingAction, undefined);
        const guidance = await ask('Hướng dẫn tôi thêm bộ thẻ vào thư mục.');
        assert.equal(guidance.data.intent, 'site_help');
        assert.equal(guidance.data.pendingAction, undefined);
        assert.match(guidance.data.answer, /Thêm học phần/);
        console.log('PASS Phase 5 local HTTP + MySQL: rename, attach, ownership, uniqueness, stale state, replay, race, cancel, tampering');
    } finally {
        for (const user of users) {
            await db.query('DELETE FROM ai_action_proposals WHERE user_id = ?', [user.id]);
            await db.query('DELETE FROM folder_sets WHERE folder_id IN (SELECT id FROM folders WHERE user_id = ?)', [user.id]);
            await db.query('DELETE FROM folders WHERE user_id = ?', [user.id]);
            await db.query('DELETE FROM flashcard_sets WHERE user_id = ?', [user.id]);
            await db.query('DELETE FROM users WHERE id = ?', [user.id]);
        }
        await db.end();
    }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
