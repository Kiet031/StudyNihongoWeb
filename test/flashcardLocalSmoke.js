// Opt-in HTTP smoke test against a local MySQL instance and localhost:3000.
// Creates only uniquely named disposable users, then removes them in finally.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createSession } = require('../services/authSessions');
require('dotenv').config({ quiet: true });

const db = require('../config/db');

async function main() {
    assert.equal(process.env.FLASHCARD_LOCAL_SMOKE, '1', 'Set FLASHCARD_LOCAL_SMOKE=1 to opt in');
    assert.ok(['localhost', '127.0.0.1', '::1'].includes(process.env.MYSQL_HOST), 'This test requires a local database');
    assert.notEqual(process.env.MYSQL_REQUIRE_SSL, 'true', 'This test does not target a cloud database');
    assert.ok(process.env.TOKEN_SECRET, 'TOKEN_SECRET is required');

    const marker = crypto.randomUUID().replaceAll('-', '').slice(0, 16);
    const users = [];
    let mainError;
    try {
        for (const suffix of ['a', 'b']) {
            const username = `ai_phase1_smoke_${marker}_${suffix}`;
            const [result] = await db.query('INSERT INTO users (username, role) VALUES (?, ?)', [username, 'user']);
            users.push({ id: result.insertId, username });
        }
        const tokens = new Map(await Promise.all(users.map(async (user) => [user.id, (await createSession(db, user.id)).accessToken])));
        const token = (user) => tokens.get(user.id);
        async function request(user, method, path, body, expectedStatus = 200) {
            const response = await fetch(`http://localhost:3000/api/flashcards${path}`, {
                method,
                headers: {
                    Authorization: `Bearer ${token(user)}`,
                    ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
                },
                ...(body === undefined ? {} : { body: JSON.stringify(body) })
            });
            const data = await response.json();
            assert.equal(response.status, expectedStatus, `${method} ${path}: ${response.status} ${JSON.stringify(data)}`);
            return data;
        }

        const [a, b] = users;
        const createdA = await request(a, 'POST', '/create-set', {
            userId: b.id,
            title: 'AI Phase 1 smoke A',
            cards: [{ frontHTML: 'A1', backHTML: 'A1 answer' }, { frontHTML: 'A2', backHTML: 'A2 answer' }]
        });
        assert.equal(createdA.success, true);
        const setA = createdA.setId;
        const [[owner]] = await db.query('SELECT user_id FROM flashcard_sets WHERE id = ?', [setA]);
        assert.equal(owner.user_id, a.id, 'Request userId must not override the authenticated owner');
        const createdB = await request(b, 'POST', '/create-set', {
            title: 'AI Phase 1 smoke B',
            cards: [{ frontHTML: 'B1', backHTML: 'B1 answer' }]
        });
        const setB = createdB.setId;

        const missingToken = await fetch('http://localhost:3000/api/flashcards/my-sets');
        assert.equal(missingToken.status, 401);
        const invalidToken = await fetch('http://localhost:3000/api/flashcards/my-sets', {
            headers: { Authorization: 'Bearer invalid-smoke-token' }
        });
        assert.equal(invalidToken.status, 403);
        const mySets = await request(a, 'GET', '/my-sets');
        assert.ok(mySets.sets.some((set) => set.id === setA));
        assert.ok(!mySets.sets.some((set) => set.id === setB));
        console.log('PASS JWT gate and owner-scoped set listing');

        const manageA = await request(a, 'GET', `/set/${setA}/manage`);
        assert.equal(manageA.cards.length, 2);
        const cardA = manageA.cards[0].id;
        const manageB = await request(b, 'GET', `/set/${setB}/manage`);
        const cardB = manageB.cards[0].id;
        await request(a, 'GET', `/set/${setB}/manage`, undefined, 403);
        await request(a, 'GET', `/set/${setB}/study`, undefined, 403);
        await request(a, 'POST', '/update-progress', { cardId: cardB, isKnown: 1 }, 403);
        await request(a, 'POST', '/star', { cardId: cardB, isStarred: 1 }, 403);
        await request(a, 'POST', `/set/${setB}/reset-progress`, {}, 403);
        await request(a, 'DELETE', `/set/${setB}`, undefined, 403);
        console.log('PASS owner checks across read, progress, star, reset and delete');

        await request(a, 'PUT', `/set/${setA}/edit`, {
            title: 'Should roll back',
            cards: [{ id: cardB, frontHTML: 'foreign', backHTML: 'foreign' }]
        }, 403);
        const [[unchanged]] = await db.query('SELECT title FROM flashcard_sets WHERE id = ?', [setA]);
        assert.equal(unchanged.title, 'AI Phase 1 smoke A');
        assert.equal((await request(a, 'GET', `/set/${setA}/manage`)).cards.length, 2);
        console.log('PASS foreign-card edit rejected without partial changes');

        await request(a, 'PUT', `/set/${setA}/edit`, {
            title: 'AI Phase 1 updated',
            cards: [{ id: cardA, frontHTML: 'A1 updated', backHTML: 'A1 answer' }, { frontHTML: 'A3', backHTML: 'A3 answer' }]
        });
        const updated = await request(a, 'GET', `/set/${setA}/manage`);
        assert.equal(updated.cards.length, 2);
        assert.equal(updated.cards[0].frontHTML, 'A1 updated');
        await request(a, 'POST', '/update-progress', { cardId: cardA, isKnown: 1 });
        await request(a, 'POST', '/star', { cardId: cardA, isStarred: 1 });
        const studied = await request(a, 'GET', `/set/${setA}/study?filter=known`);
        assert.equal(studied.cards.length, 1);
        await request(a, 'POST', `/set/${setA}/reset-progress`, {});
        const [[progress]] = await db.query('SELECT is_known, is_starred FROM user_progress WHERE user_id = ? AND card_id = ?', [a.id, cardA]);
        assert.equal(progress.is_known, null);
        assert.equal(progress.is_starred, 1);
        console.log('PASS create, update, study filter, progress, star and reset');

        await request(a, 'DELETE', `/set/${setA}`);
        const [[residue]] = await db.query('SELECT COUNT(*) AS n FROM flashcards WHERE set_id = ?', [setA]);
        assert.equal(residue.n, 0);
        console.log('PASS owner delete and card cascade');
    } catch (error) {
        mainError = error;
    } finally {
        try {
            for (const user of users) {
                // The live local schema has no flashcard_sets -> users foreign key.
                // Remove every set owned by this disposable user before the user.
                await db.query('DELETE FROM flashcard_sets WHERE user_id = ?', [user.id]);
                const [result] = await db.query('DELETE FROM users WHERE id = ? AND username = ?', [user.id, user.username]);
                assert.equal(result.affectedRows, 1, 'Disposable user cleanup failed');
            }
            console.log(`CLEANUP ${users.length} disposable users removed`);
        } catch (cleanupError) {
            if (mainError) console.error('Original error:', mainError);
            mainError = cleanupError;
        }
        await db.end();
    }
    if (mainError) throw mainError;
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
