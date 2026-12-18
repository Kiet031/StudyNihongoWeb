// Opt-in HTTP + local MySQL smoke test. Run after applying Phase 4 migration.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createSession } = require('../services/authSessions');
require('dotenv').config({ quiet: true });
const db = require('../config/db');

async function main() {
    assert.equal(process.env.AI_ACTION_LOCAL_SMOKE, '1', 'Set AI_ACTION_LOCAL_SMOKE=1 to opt in');
    assert.ok(['localhost', '127.0.0.1', '::1'].includes(process.env.MYSQL_HOST), 'Local MySQL required');
    assert.notEqual(process.env.MYSQL_REQUIRE_SSL, 'true', 'Cloud DB is outside this test');
    const base = new URL(process.env.AI_ACTION_SMOKE_URL || 'http://localhost:3000');
    assert.ok(['localhost', '127.0.0.1', '::1'].includes(base.hostname), 'Local HTTP required');
    assert.ok(process.env.TOKEN_SECRET, 'TOKEN_SECRET required');
    const marker = crypto.randomUUID().replaceAll('-', '').slice(0, 12);
    const users = [];
    try {
        for (const suffix of ['a', 'b']) {
            const [created] = await db.query('INSERT INTO users (username, role) VALUES (?, ?)', [`ai_phase4_${marker}_${suffix}`, 'user']);
            users.push({ id: created.insertId, username: `ai_phase4_${marker}_${suffix}` });
        }
        const [a, b] = users;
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
        const name = `Phase4_${marker}`;
        const ask = (question) => post('/api/ai/ask', a, { question, userId: b.id });
        const first = await ask(`Tạo thư mục ${name} giúp tôi.`);
        assert.equal(first.status, 200);
        assert.equal(first.data.pendingAction.folderName, name);
        assert.equal(first.data.pendingAction.type, 'create_folder');
        const proposalId = first.data.pendingAction.id;
        const count = async () => Number((await db.query('SELECT COUNT(*) AS n FROM folders WHERE user_id = ? AND name = ?', [a.id, name]))[0][0].n);
        assert.equal(await count(), 0, 'proposal must not create a folder');
        assert.equal((await post(`/api/ai/actions/${proposalId}/confirm`, null, { confirm: true })).status, 401);
        assert.equal((await post(`/api/ai/actions/${proposalId}/confirm`, b, { confirm: true })).status, 404);
        assert.equal((await post(`/api/ai/actions/${proposalId}/confirm`, a, {})).status, 400);
        assert.equal(await count(), 0);
        const confirmed = await post(`/api/ai/actions/${proposalId}/confirm`, a, { confirm: true, userId: b.id, folderName: 'forged' });
        assert.equal(confirmed.status, 200);
        assert.equal(confirmed.data.status, 'confirmed');
        assert.equal(await count(), 1);
        const repeated = await post(`/api/ai/actions/${proposalId}/confirm`, a, { confirm: true });
        assert.equal(repeated.status, 200);
        assert.equal(repeated.data.folderId, confirmed.data.folderId);
        assert.equal(await count(), 1, 'confirmation replay must not duplicate the write');

        const raceName = `${name}_race`;
        const raceProposal = (await ask(`Tạo thư mục ${raceName} giúp tôi.`)).data.pendingAction.id;
        const racing = await Promise.all([
            post(`/api/ai/actions/${raceProposal}/confirm`, a, { confirm: true }),
            post(`/api/ai/actions/${raceProposal}/confirm`, a, { confirm: true })
        ]);
        assert.deepEqual(racing.map((item) => item.status), [200, 200]);
        assert.equal(racing[0].data.folderId, racing[1].data.folderId);
        const [[raceCount]] = await db.query('SELECT COUNT(*) AS n FROM folders WHERE user_id = ? AND name = ?', [a.id, raceName]);
        assert.equal(Number(raceCount.n), 1, 'concurrent confirmations must create one folder');

        const cancelledProposal = (await ask(`Tạo thư mục ${name}_cancel giúp tôi.`)).data.pendingAction.id;
        assert.equal((await post(`/api/ai/actions/${cancelledProposal}/cancel`, a, {})).data.status, 'cancelled');
        assert.equal((await post(`/api/ai/actions/${cancelledProposal}/confirm`, a, { confirm: true })).status, 409);
        const expiredProposal = (await ask(`Tạo thư mục ${name}_expire giúp tôi.`)).data.pendingAction.id;
        await db.query('UPDATE ai_action_proposals SET expires_at = DATE_SUB(NOW(3), INTERVAL 1 MINUTE) WHERE id = ? AND user_id = ?', [expiredProposal, a.id]);
        assert.equal((await post(`/api/ai/actions/${expiredProposal}/confirm`, a, { confirm: true })).data.status, 'expired');
        assert.equal(await count(), 1);
        const tamperedProposal = (await ask(`Tạo thư mục ${name}_bad giúp tôi.`)).data.pendingAction.id;
        await db.query('UPDATE ai_action_proposals SET action_type = ? WHERE id = ? AND user_id = ?', ['delete_everything', tamperedProposal, a.id]);
        assert.equal((await post(`/api/ai/actions/${tamperedProposal}/confirm`, a, { confirm: true })).status, 409);
        const unknown = await ask('Xóa hết lịch sử tra cứu của tôi.');
        assert.equal(unknown.data.pendingAction, undefined);
        const missing = await ask('Tạo thư mục cho tôi.');
        assert.equal(missing.data.pendingAction, undefined);
        console.log('PASS Phase 4 local HTTP + MySQL: proposal, ownership, confirmation, concurrent idempotency, cancel, expiry, allowlist');
    } finally {
        for (const user of users) {
            await db.query('DELETE FROM ai_action_proposals WHERE user_id = ?', [user.id]);
            await db.query('DELETE FROM folders WHERE user_id = ?', [user.id]);
            await db.query('DELETE FROM users WHERE id = ?', [user.id]);
        }
        await db.end();
    }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
