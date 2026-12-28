const assert = require('node:assert/strict');
const test = require('node:test');
const bcrypt = require('bcrypt');
const express = require('express');
const { OAuth2Client } = require('google-auth-library');

// users and rate_limits in memory, answering the statements the sign-in routes send.
function fakeDatabase(users) {
    const buckets = new Map();
    const find = (test) => [users.filter(test)];
    const query = async (sql, args = []) => {
        if (sql.startsWith('INSERT INTO rate_limits')) {
            const row = buckets.get(args[0]);
            if (row) row.hits += 1; else buckets.set(args[0], { hits: 1, window_start_ms: args[1] });
            return [{}];
        }
        if (sql.startsWith('UPDATE rate_limits')) { buckets.get(args[0]).hits -= 1; return [{}]; }
        if (sql.includes('FROM rate_limits')) return [[buckets.get(args[0])].filter(Boolean)];
        if (sql.includes('google_id = ? OR email = ?')) return find((u) => u.google_id === args[0] || u.email === args[1]);
        if (sql.includes('FROM users WHERE google_id = ?')) return find((u) => u.google_id === args[0]);
        if (sql.includes('FROM users WHERE username = ?')) return find((u) => u.username === args[0]);
        if (sql.startsWith('INSERT INTO users')) {
            const [username, email, google_id, avatar] = args;
            if ([...username].length > 50) throw Object.assign(new Error('too long'), { code: 'ER_DATA_TOO_LONG' });
            if (users.some((u) => u.username.toLowerCase() === username.toLowerCase() || u.email === email || u.google_id === google_id)) {
                throw Object.assign(new Error('duplicate'), { code: 'ER_DUP_ENTRY' });
            }
            users.push({ id: users.length + 1, username, email, google_id, avatar });
            return [{ insertId: users.length }];
        }
        throw new Error('unexpected SQL ' + sql);
    };
    return { buckets, query, execute: query };
}

async function startAuth(t, users) {
    const database = fakeDatabase(users);
    const modules = ['../config/db', '../services/authSessions', '../middleware/authRequestOrigin',
        '../controllers/authController', '../routes/authRoutes'].map((path) => require.resolve(path));
    const sessions = require('../services/authSessions');
    modules.forEach((path) => { delete require.cache[path]; });
    require.cache[modules[0]] = { exports: database };
    require.cache[modules[1]] = { exports: { ...sessions,
        createSession: async (_db, id) => ({ id }),
        sendSession: (res, _session, body) => res.json(body) } };
    require.cache[modules[2]] = { exports: (_req, _res, next) => next() };
    const previousVercel = process.env.VERCEL;
    process.env.VERCEL = '1'; // read the client address from x-real-ip
    const app = express();
    app.use(express.json());
    app.use('/', require('../routes/authRoutes'));
    const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    t.after(() => {
        server.close();
        server.closeAllConnections();
        modules.forEach((path) => { delete require.cache[path]; });
        if (previousVercel === undefined) delete process.env.VERCEL; else process.env.VERCEL = previousVercel;
    });
    const post = async (path, body, ip = '10.0.0.1') => {
        const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'x-real-ip': ip }, body: JSON.stringify(body)
        });
        return { status: response.status, body: await response.json() };
    };
    return { database, post };
}

const learner = async () => ({ id: 1, username: 'hana', email: 'hana@example.test', password: await bcrypt.hash('dung-mat-khau', 4) });

test('correct sign-ins never use up the limit', async (t) => {
    const { database, post } = await startAuth(t, [await learner()]);
    for (let i = 0; i < 60; i += 1) {
        assert.equal((await post('/login', { username: 'hana', password: 'dung-mat-khau' })).status, 200);
    }
    assert.ok([...database.buckets.values()].every((row) => row.hits === 0));
});

test('ten wrong passwords lock the account for that address only', async (t) => {
    const { post } = await startAuth(t, [await learner()]);
    for (let i = 0; i < 10; i += 1) assert.equal((await post('/login', { username: 'hana', password: 'sai' })).status, 401);
    assert.equal((await post('/login', { username: 'hana', password: 'dung-mat-khau' })).status, 429);
    assert.equal((await post('/login', { username: 'hana', password: 'dung-mat-khau' }, '10.0.0.2')).status, 200);
});

test('guesses on one account spread over many addresses still reach a ceiling', async (t) => {
    const { post } = await startAuth(t, [await learner()]);
    for (let i = 0; i < 100; i += 1) {
        assert.equal((await post('/login', { username: 'hana', password: 'sai' }, `10.0.1.${i}`)).status, 401);
    }
    assert.equal((await post('/login', { username: 'hana', password: 'sai' }, '10.0.2.1')).status, 429);
});

test('one address is stopped after fifty wrong sign-ins across accounts', async (t) => {
    const { post } = await startAuth(t, []);
    const codes = await Promise.all(Array.from({ length: 55 }, (_, i) => post('/login', { username: `ten${i}`, password: 'sai' })));
    assert.equal(codes.filter(({ status }) => status === 401).length, 50);
    assert.equal(codes.filter(({ status }) => status === 429).length, 5);
});

test('Google sign-up works when the name is taken, too long or missing', async (t) => {
    const users = [{ id: 1, username: 'Hana', email: 'first@example.test', google_id: 'g1' }];
    const { post } = await startAuth(t, users);
    let payload;
    t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async () => ({ getPayload: () => payload }));
    const signIn = (next) => { payload = next; return post('/google', { credential: 'fixture' }); };

    const taken = await signIn({ sub: 'g2', email: 'second@example.test', name: 'Hana' });
    assert.equal(taken.status, 200);
    assert.match(taken.body.username, /^Hana \d{4,6}$/);
    const again = await signIn({ sub: 'g2', email: 'second@example.test', name: 'Hana' });
    assert.equal(again.body.username, taken.body.username, 'the same person keeps the same account');

    const long = '花'.repeat(80);
    assert.equal((await signIn({ sub: 'g3', email: 'third@example.test', name: long })).body.username, '花'.repeat(50));
    const longTaken = await signIn({ sub: 'g4', email: 'fourth@example.test', name: long });
    assert.equal(longTaken.status, 200);
    assert.ok([...longTaken.body.username].length <= 50);

    assert.equal((await signIn({ sub: 'g5', email: 'fifth@example.test' })).body.username, 'fifth');
    assert.equal(users.length, 5);
});

test('two Google sign-ups sent at once by the same person end in one account', async (t) => {
    const users = [];
    const { post } = await startAuth(t, users);
    t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async () => ({
        getPayload: () => ({ sub: 'g1', email: 'hana@example.test', name: 'Hana' })
    }));
    const results = await Promise.all([1, 2, 3].map(() => post('/google', { credential: 'fixture' })));
    assert.deepEqual(results.map(({ status }) => status), [200, 200, 200]);
    assert.equal(users.length, 1);
});
