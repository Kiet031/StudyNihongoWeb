const jwt = require('jsonwebtoken');

function createAuthMiddleware(database, { optional = false } = {}) {
    return async (req, res, next) => {
        const token = /^Bearer (\S+)$/i.exec(req.headers.authorization || '')?.[1];
        const reject = (status, error) => optional ? next() : res.status(status).json({ error });

        if (req.headers.authorization || !optional) res.set?.('Cache-Control', 'private, no-store');
        if (!token) return reject(401, 'Bạn cần đăng nhập để thực hiện');

        try {
            const verified = jwt.verify(token, process.env.TOKEN_SECRET, { algorithms: ['HS256'] });
            if (!Number.isSafeInteger(verified.id) || verified.id <= 0 || !Number.isSafeInteger(verified.exp)
                || typeof verified.sid !== 'string' || !/^[a-f0-9-]{36}$/.test(verified.sid)) {
                return reject(401, 'SessionRevoked');
            }

            const [users] = await (database || require('../config/db')).query(
                `SELECT u.id, u.username, u.google_id, u.role FROM auth_sessions s JOIN users u ON u.id = s.user_id
                 WHERE s.id = ? AND s.user_id = ? AND s.expires_at_ms > ?`,
                [verified.sid, verified.id, Date.now()]
            );
            if (users.length !== 1) return reject(401, 'SessionRevoked');

            req.user = {
                id: verified.id, sid: verified.sid, username: users[0].username, googleId: users[0].google_id, role: users[0].role
            };
            return next();
        } catch (error) {
            if (error.name === 'TokenExpiredError') return reject(401, 'TokenExpired');
            if (error.name === 'JsonWebTokenError' || error.name === 'NotBeforeError') {
                return reject(403, 'Token không hợp lệ');
            }
            return reject(503, 'Chưa thể xác thực tài khoản lúc này.');
        }
    };
}

module.exports = createAuthMiddleware();
module.exports.createAuthMiddleware = createAuthMiddleware;
module.exports.optional = createAuthMiddleware(undefined, { optional: true });
