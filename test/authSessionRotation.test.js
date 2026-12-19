process.env.TOKEN_SECRET ||= 'test-secret';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const test = require('node:test');
const { rotateSession } = require('../services/authSessions');

const hash = (value) => createHash('sha256').update(value).digest();
const FIRST = 'a'.repeat(43);
const SESSION_ID = '11111111-1111-4111-8111-111111111111';

function fakeDb(overrides = {}) {
    const row = {
        id: SESSION_ID, user_id: 7, expires_at_ms: Date.now() + 60_000,
        refresh_hash: hash(FIRST), prev_refresh_hash: null, ...overrides
    };
    const connection = {
        async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
        async execute(sql, params) {
            if (sql.startsWith('SELECT')) {
                const found = row.refresh_hash.equals(params[0]) || row.prev_refresh_hash?.equals(params[1]);
                return found ? [[{ ...row }]] : [[]];
            }
            assert.match(sql, /^UPDATE auth_sessions/);
            assert.equal(params[1], row.id);
            const keepPrevious = sql.indexOf('prev_refresh_hash = refresh_hash');
            if (keepPrevious !== -1) {
                assert.ok(keepPrevious < sql.indexOf(', refresh_hash = ?'), 'phải lưu mã cũ trước khi đổi mã');
                row.prev_refresh_hash = row.refresh_hash;
            }
            row.refresh_hash = params[0];
            return [{ affectedRows: 1 }];
        }
    };
    return { row, db: { getConnection: async () => connection } };
}

test('gia hạn bình thường đổi mã và giữ lại mã vừa dùng', async () => {
    const { db, row } = fakeDb();
    const session = await rotateSession(db, FIRST, SESSION_ID);
    assert.equal(session.id, SESSION_ID);
    assert.notEqual(session.refreshSecret, FIRST);
    assert.deepEqual(row.refresh_hash, hash(session.refreshSecret));
    assert.deepEqual(row.prev_refresh_hash, hash(FIRST));
});

test('mất phản hồi: mã cũ vẫn gia hạn được, mã bị mất thì không', async () => {
    const { db } = fakeDb();
    const lost = await rotateSession(db, FIRST);
    const retried = await rotateSession(db, FIRST);
    assert.equal(retried?.id, SESSION_ID);
    assert.equal(await rotateSession(db, lost.refreshSecret), null);
    assert.ok(await rotateSession(db, retried.refreshSecret));
});

test('khi trình duyệt đã dùng mã mới thì mã cũ bị từ chối', async () => {
    const { db } = fakeDb();
    const second = await rotateSession(db, FIRST);
    assert.ok(await rotateSession(db, second.refreshSecret));
    assert.equal(await rotateSession(db, FIRST), null);
});

test('từ chối phiên hết hạn, sai sessionId và mã sai định dạng', async () => {
    assert.equal(await rotateSession(fakeDb({ expires_at_ms: Date.now() - 1 }).db, FIRST), null);
    assert.equal(await rotateSession(fakeDb().db, FIRST, '22222222-2222-4222-8222-222222222222'), null);
    assert.equal(await rotateSession(fakeDb().db, 'sai-dinh-dang'), null);
    assert.equal(await rotateSession(fakeDb().db, undefined), null);
});
