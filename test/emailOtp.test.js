const test = require('node:test');
const assert = require('node:assert/strict');
const { issueOtp, checkOtp, consumeOtp, releaseOtp, MAX_ATTEMPTS } = require('../services/emailOtp');
const { rateLimit } = require('../services/rateLimit');

// One email_otps table in memory, answering the few statements emailOtp.js sends.
function fakeOtpDatabase() {
    const rows = new Map();
    const execute = async (sql, args) => {
        if (sql.startsWith('SELECT')) return [[rows.get(args[0])].filter(Boolean)];
        if (sql.startsWith('INSERT INTO email_otps')) {
            const [email, otp_hash, expires_at_ms, sent_at_ms, window_start_ms, sends_in_window] = args;
            rows.set(email, { otp_hash, expires_at_ms, attempts: 0, sent_at_ms, window_start_ms, sends_in_window });
        } else if (sql.startsWith('UPDATE email_otps SET attempts')) rows.get(args[0]).attempts += 1;
        else if (sql.startsWith('UPDATE email_otps SET sent_at_ms = 0')) Object.assign(rows.get(args[0]), { sent_at_ms: 0, expires_at_ms: 0 });
        else if (sql.startsWith('DELETE')) rows.delete(args[0]);
        else throw new Error('unexpected SQL ' + sql);
        return [{}];
    };
    const db = { execute };
    const withTransaction = async (_db, operation) => operation(db);
    return { db, rows, withTransaction };
}

test('an OTP is stored hashed, resent no sooner than a minute and at most five times an hour', async () => {
    const { db, rows, withTransaction } = fakeOtpDatabase();
    const first = await issueOtp(withTransaction, db, ' Hoc@Example.com ', 0);
    assert.match(first.otp, /^\d{6}$/);
    assert.equal(rows.size, 1);
    assert.ok(!rows.get('hoc@example.com').otp_hash.toString('utf8').includes(first.otp));
    assert.equal((await issueOtp(withTransaction, db, 'hoc@example.com', 30_000)).status, 429);
    for (let minute = 1; minute < 5; minute += 1) {
        assert.ok((await issueOtp(withTransaction, db, 'hoc@example.com', minute * 61_000)).otp);
    }
    assert.equal((await issueOtp(withTransaction, db, 'hoc@example.com', 10 * 61_000)).status, 429);
    assert.ok((await issueOtp(withTransaction, db, 'hoc@example.com', 61 * 60_000)).otp);
});

test('a wrong OTP counts against the limit and locks the code after five tries', async () => {
    const { db, withTransaction } = fakeOtpDatabase();
    const { otp } = await issueOtp(withTransaction, db, 'a@b.vn', 0);
    const wrong = otp === '000000' ? '111111' : '000000';
    for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt += 1) assert.equal(await checkOtp(db, 'a@b.vn', wrong, 1000), 'wrong');
    assert.equal(await checkOtp(db, 'a@b.vn', wrong, 1000), 'locked');
    assert.equal(await checkOtp(db, 'a@b.vn', otp, 1000), 'locked');
});

test('a right OTP passes once, expires after five minutes and is void after a failed send', async () => {
    const { db, withTransaction } = fakeOtpDatabase();
    const { otp } = await issueOtp(withTransaction, db, 'a@b.vn', 0);
    assert.equal(await checkOtp(db, 'A@B.vn', otp, 1000), 'ok');
    assert.equal(await checkOtp(db, 'a@b.vn', otp, 5 * 60_000 + 1), 'expired');
    await consumeOtp(db, 'a@b.vn');
    assert.equal(await checkOtp(db, 'a@b.vn', otp, 1000), 'missing');
    const again = await issueOtp(withTransaction, db, 'a@b.vn', 0);
    await releaseOtp(db, 'a@b.vn');
    assert.equal(await checkOtp(db, 'a@b.vn', again.otp, 1000), 'missing');
    assert.ok((await issueOtp(withTransaction, db, 'a@b.vn', 1000)).otp, 'a failed mail can be resent at once');
});

test('the rate limiter answers 429 past the limit and lets requests through when the table is missing', async () => {
    const buckets = new Map();
    const database = { query: async (sql, args) => {
        if (sql.startsWith('INSERT')) {
            const [bucket, now, expired] = args;
            const row = buckets.get(bucket);
            if (!row || row.window_start_ms <= expired) buckets.set(bucket, { hits: 1, window_start_ms: now });
            else row.hits += 1;
            return [{}];
        }
        if (sql.startsWith('SELECT')) return [[buckets.get(args[0])]];
        return [{}];
    } };
    const limiter = rateLimit({ name: 't', limit: 2, windowMs: 60_000, key: () => 'ip', database });
    const run = async (middleware) => {
        const res = { statusCode: 200, headers: {}, set(k, v) { this.headers[k] = v; }, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; } };
        let passed = false;
        await middleware({}, res, () => { passed = true; });
        return { passed, res };
    };
    assert.equal((await run(limiter)).passed, true);
    assert.equal((await run(limiter)).passed, true);
    const blocked = await run(limiter);
    assert.equal(blocked.passed, false);
    assert.equal(blocked.res.statusCode, 429);
    assert.ok(Number(blocked.res.headers['Retry-After']) > 0);

    const broken = rateLimit({ name: 't', limit: 1, windowMs: 60_000, key: () => 'ip',
        database: { query: async () => { throw Object.assign(new Error('no table'), { code: 'ER_NO_SUCH_TABLE' }); } } });
    assert.equal((await run(broken)).passed, true);
});
