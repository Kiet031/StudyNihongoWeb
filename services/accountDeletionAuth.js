const bcrypt = require('bcrypt');
const { OAuth2Client } = require('google-auth-library');
const { lockSession, matchesDeletionChallenge } = require('./authSessions');

const google = new OAuth2Client();
const deletionError = 'Vui lòng xác thực lại bằng mật khẩu hiện tại hoặc tài khoản Google đã liên kết.';

async function readGoogleIdentity(credential) {
    if (typeof credential !== 'string' || !credential || credential.length > 5000 || !process.env.GOOGLE_CLIENT_ID) return null;
    try {
        const ticket = await google.verifyIdToken({ idToken: credential, audience: process.env.GOOGLE_CLIENT_ID });
        return ticket.getPayload();
    } catch {
        return null;
    }
}

async function verifyDeletionProof(connection, account, actor, targetId, { password, identity }) {
    const session = account && await lockSession(connection, actor);
    if (!session) return 401;
    if (account.google_id) {
        if (identity?.sub !== account.google_id || !matchesDeletionChallenge(session, identity.nonce, targetId)) return 403;
        await connection.execute(
            'UPDATE auth_sessions SET delete_nonce_hash = NULL, delete_nonce_expires_at_ms = NULL, delete_target_id = NULL WHERE id = ?',
            [actor.sid]
        );
        return 200;
    }
    if (!account.password || typeof password !== 'string' || !password || password.length > 100) return 403;
    return await bcrypt.compare(password, account.password) ? 200 : 403;
}

async function deleteUserData(connection, userId) {
    for (const table of ['user_progress', 'match_scores', 'search_history', 'comments', 'vocab_comments', 'vocab_suggestions']) {
        try {
            await connection.execute('DELETE FROM ' + table + ' WHERE user_id = ?', [userId]);
        } catch (error) {
            // Some older installations use a different comments table.
            if (error.code !== 'ER_NO_SUCH_TABLE') throw error;
        }
    }
    await connection.execute(
        'DELETE FROM flashcards WHERE set_id IN (SELECT id FROM flashcard_sets WHERE user_id = ?)', [userId]
    );
    await connection.execute('DELETE FROM flashcard_sets WHERE user_id = ?', [userId]);
    await connection.execute('DELETE FROM users WHERE id = ?', [userId]);
}

module.exports = { readGoogleIdentity, verifyDeletionProof, deletionError, deleteUserData };
