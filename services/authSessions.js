const { createHash, randomBytes, randomUUID, timingSafeEqual } = require('node:crypto');
const jwt = require('jsonwebtoken');

const REFRESH_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const DELETE_CHALLENGE_AGE_MS = 5 * 60 * 1000;
const COOKIE_NAME = '__Secure-nihongo_refresh';
const COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: 'strict', path: '/api/auth' };

const randomSecret = () => randomBytes(32).toString('base64url');
const hashSecret = (value) => createHash('sha256').update(value).digest();
const validSecret = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);

async function withTransaction(database, operation) {
    const connection = await database.getConnection();
    try {
        await connection.beginTransaction();
        const result = await operation(connection);
        await connection.commit();
        return result;
    } catch (error) {
        try { await connection.rollback(); } catch (rollbackError) { error.rollbackError = rollbackError; }
        throw error;
    } finally {
        connection.release();
    }
}

function makeSession(id, userId, expiresAt) {
    const accessToken = jwt.sign({ id: userId, sid: id }, process.env.TOKEN_SECRET, {
        algorithm: 'HS256',
        expiresIn: '15m'
    });
    return {
        id,
        accessToken,
        accessExpiresAt: jwt.decode(accessToken).exp * 1000,
        refreshSecret: randomSecret(),
        expiresAt
    };
}

async function createSession(db, userId, expectedPasswordHash) {
    return withTransaction(db, async (connection) => {
        const [[user]] = await connection.execute('SELECT password FROM users WHERE id = ? FOR UPDATE', [userId]);
        if (!user || (expectedPasswordHash !== undefined && user.password !== expectedPasswordHash)) return null;

        const now = Date.now();
        const id = randomUUID();
        const session = makeSession(id, userId, now + REFRESH_AGE_MS);
        await connection.execute('DELETE FROM auth_sessions WHERE user_id = ? AND expires_at_ms <= ?', [userId, now]);
        await connection.execute(
            'INSERT INTO auth_sessions (id, user_id, refresh_hash, expires_at_ms) VALUES (?, ?, ?, ?)',
            [id, userId, hashSecret(session.refreshSecret), session.expiresAt]
        );
        return session;
    });
}

async function rotateSession(db, refreshSecret, expectedSessionId) {
    if (!validSecret(refreshSecret)) return null;
    return withTransaction(db, async (connection) => {
        const [[row]] = await connection.execute(
            'SELECT id, user_id, expires_at_ms FROM auth_sessions WHERE refresh_hash = ? FOR UPDATE',
            [hashSecret(refreshSecret)]
        );
        if (!row || Number(row.expires_at_ms) <= Date.now()
            || (expectedSessionId && expectedSessionId !== row.id)) return null;

        const session = makeSession(row.id, row.user_id, Number(row.expires_at_ms));
        await connection.execute('UPDATE auth_sessions SET refresh_hash = ? WHERE id = ?', [
            hashSecret(session.refreshSecret), row.id
        ]);
        return session;
    });
}

function readRefreshCookie(req) {
    const cookie = req.headers.cookie?.split(';').map((part) => part.trim())
        .find((part) => part.startsWith(`${COOKIE_NAME}=`));
    return cookie?.slice(COOKIE_NAME.length + 1);
}

function sendSession(res, session, profile = {}) {
    res.cookie(COOKIE_NAME, session.refreshSecret, {
        ...COOKIE_OPTIONS,
        maxAge: Math.max(0, session.expiresAt - Date.now())
    });
    return res.json({
        ...profile, accessToken: session.accessToken, accessExpiresAt: session.accessExpiresAt, sessionId: session.id
    });
}

function clearRefreshCookie(res) {
    res.clearCookie(COOKIE_NAME, COOKIE_OPTIONS);
}

async function revokeSession(db, refreshSecret, expectedSessionId, actor) {
    if (actor) {
        return withTransaction(db, async (connection) => {
            const [[cookieSession]] = validSecret(refreshSecret)
                ? await connection.execute('SELECT id FROM auth_sessions WHERE refresh_hash = ? FOR UPDATE', [hashSecret(refreshSecret)])
                : [[]];
            await connection.execute('DELETE FROM auth_sessions WHERE id = ? AND user_id = ?', [actor.sid, actor.id]);
            return !cookieSession || cookieSession.id === actor.sid;
        });
    }
    if (!validSecret(refreshSecret)) return true;
    const [result] = await db.execute(
        'DELETE FROM auth_sessions WHERE refresh_hash = ? AND (? IS NULL OR id = ?)',
        [hashSecret(refreshSecret), expectedSessionId || null, expectedSessionId || null]
    );
    return result.affectedRows === 1 || !expectedSessionId;
}

async function lockSession(connection, { id, sid }) {
    const [[session]] = await connection.execute(
        `SELECT delete_nonce_hash, delete_nonce_expires_at_ms, delete_target_id, expires_at_ms
         FROM auth_sessions WHERE id = ? AND user_id = ? FOR UPDATE`,
        [sid, id]
    );
    return session && Number(session.expires_at_ms) > Date.now() ? session : null;
}

async function createDeletionChallenge(db, { id, sid }, targetId) {
    const nonce = randomSecret();
    const now = Date.now();
    const [result] = await db.execute(
        `UPDATE auth_sessions SET delete_nonce_hash = ?, delete_nonce_expires_at_ms = ?, delete_target_id = ?
         WHERE id = ? AND user_id = ? AND expires_at_ms > ?`,
        [hashSecret(nonce), now + DELETE_CHALLENGE_AGE_MS, targetId, sid, id, now]
    );
    return result.affectedRows === 1 ? nonce : null;
}

function matchesDeletionChallenge(session, nonce, targetId) {
    return validSecret(nonce) && session?.delete_nonce_hash && session.delete_target_id === targetId
        && Number(session.delete_nonce_expires_at_ms) > Date.now()
        && timingSafeEqual(session.delete_nonce_hash, hashSecret(nonce));
}

module.exports = {
    withTransaction, createSession, rotateSession, revokeSession, readRefreshCookie, sendSession,
    clearRefreshCookie, lockSession, createDeletionChallenge, matchesDeletionChallenge
};
