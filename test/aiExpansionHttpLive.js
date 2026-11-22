// Opt in: AI_EXPANSION_HTTP_LIVE=1 node test/aiExpansionHttpLive.js
// Default: two provider requests, 20 seconds apart, against port 3000.
// AI_EXPANSION_HTTP_LIVE_DIAG=1 runs one request for focused diagnosis.
if (process.env.AI_EXPANSION_HTTP_LIVE !== '1') process.exit(0);

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const db = require('../config/db');

async function main() {
    const username = `ai_http_${crypto.randomUUID().slice(0, 12)}`;
    const [created] = await db.query('INSERT INTO users (username, password) VALUES (?, ?)', [username, await bcrypt.hash(crypto.randomUUID(), 4)]);
    const userId = created.insertId;
    const token = jwt.sign({ id: userId, username }, process.env.TOKEN_SECRET, { expiresIn: '10m' });
    try {
        const questions = process.env.AI_EXPANSION_HTTP_LIVE_DIAG === '1'
            ? ['Tạo bộ thẻ chủ đề gia đình 10 từ']
            : ['Tạo bộ thẻ chủ đề thời tiết 10 từ', 'Tạo bộ thẻ chủ đề gia đình 12 từ'];
        for (const [index, question] of questions.entries()) {
            if (index) await new Promise((resolve) => setTimeout(resolve, 20000));
            const response = await fetch('http://localhost:3000/api/ai/ask', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ question })
            });
            const body = await response.json();
            if (!response.ok) throw new Error(`HTTP ${response.status}: ${body.error || 'unknown'}`);
            if (!body.pendingAction) throw new Error(`No proposal: ${body.answer || body.error || 'unknown'}`);
            assert.equal(body.pendingAction.type, 'create_deck');
            assert.equal(body.pendingAction.steps[0].cards.length, process.env.AI_EXPANSION_HTTP_LIVE_DIAG === '1' ? 10 : index ? 12 : 10);
            console.log(`LIVE_AI_${index + 1}_OK ${body.pendingAction.steps[0].cards.length}_CARDS`);
            const decision = index === 0 ? 'confirm' : 'cancel';
            const settled = await fetch(`http://localhost:3000/api/ai/actions/${body.pendingAction.id}/${decision}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify(decision === 'confirm' ? { confirm: true } : {})
            });
            assert.equal(settled.ok, true);
            const outcome = await settled.json();
            assert.equal(outcome.status, decision === 'confirm' ? 'confirmed' : 'cancelled');
        }
        const [[sets]] = await db.query('SELECT COUNT(*) AS n FROM flashcard_sets WHERE user_id = ?', [userId]);
        assert.equal(Number(sets.n), 1);
        console.log('AI_EXPANSION_HTTP_LIVE_OK');
    } finally {
        await db.query('DELETE FROM flashcard_sets WHERE user_id = ?', [userId]);
        await db.query('DELETE FROM users WHERE id = ?', [userId]);
        await db.end();
    }
}

main().catch((error) => { console.error('AI_EXPANSION_HTTP_LIVE_FAILED', error.message); process.exitCode = 1; });
