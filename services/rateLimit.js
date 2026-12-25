// Giới hạn tần suất theo cửa sổ cố định, đếm trong bảng rate_limits để mọi instance (kể cả serverless) dùng chung.
// Khi bảng chưa có hoặc DB lỗi, request vẫn được cho qua (fail open) để trang không sập vì thiếu migration.
const MINUTE = 60 * 1000;
let warned = false;

function clientIp(req) {
    if (process.env.VERCEL) {
        const forwarded = (req.get('x-forwarded-for') || '').split(',')[0].trim();
        return req.get('x-real-ip') || forwarded || req.socket?.remoteAddress || 'unknown';
    }
    return req.socket?.remoteAddress || req.ip || 'unknown';
}

const bucketKey = (bucket) => String(bucket).slice(0, 191);

// Tăng bộ đếm của bucket và trả về { allowed, remaining, retryAfter } (retryAfter tính bằng giây).
async function hit(db, bucket, limit, windowMs, now = Date.now()) {
    const key = bucketKey(bucket);
    const expired = now - windowMs;
    // Cả hai biểu thức chỉ đọc window_start_ms cũ, nên đúng với cả MySQL và TiDB.
    await db.query(
        `INSERT INTO rate_limits (bucket, window_start_ms, hits) VALUES (?, ?, 1)
         ON DUPLICATE KEY UPDATE hits = IF(window_start_ms <= ?, 1, hits + 1),
                                 window_start_ms = IF(window_start_ms <= ?, ?, window_start_ms)`,
        [key, now, expired, expired, now]
    );
    const [[row]] = await db.query('SELECT hits, window_start_ms FROM rate_limits WHERE bucket = ?', [key]);
    if (Math.random() < 0.01) {
        db.query('DELETE FROM rate_limits WHERE window_start_ms < ?', [now - 24 * 60 * MINUTE]).catch(() => {});
    }
    const hits = Number(row?.hits ?? 0);
    const retryAfter = Math.max(1, Math.ceil((Number(row?.window_start_ms ?? now) + windowMs - now) / 1000));
    return { allowed: hits <= limit, remaining: Math.max(0, limit - hits), retryAfter };
}

// Middleware Express. key(req) trả về chuỗi định danh (IP, user id...) hoặc null để bỏ qua bucket đó.
function rateLimit({ name, limit, windowMs, key = clientIp, message, database }) {
    return async (req, res, next) => {
        const id = key(req);
        if (id === null || id === undefined || id === '') return next();
        try {
            const db = database || require('../config/db');
            const result = await hit(db, `${name}:${id}`, limit, windowMs);
            if (result.allowed) {
                (req.rateLimitHits ||= []).push({ db, bucket: bucketKey(`${name}:${id}`) });
                return next();
            }
            res.set('Retry-After', String(result.retryAfter));
            return res.status(429).json({
                error: message || `Bạn thao tác quá nhanh. Hãy thử lại sau ${result.retryAfter} giây.`
            });
        } catch (error) {
            if (!warned) {
                warned = true;
                console.warn('[rate-limit] Không đếm được tần suất, tạm cho qua. Hãy chạy migrations/2026-12-17_email_otps_rate_limits.sql.', error.code || error.name);
            }
            return next();
        }
    };
}

// Trả lại các lượt đã đếm cho request này, để đăng nhập đúng không bị tính vào giới hạn.
// Đếm trước rồi trả lại (thay vì chỉ đếm khi sai) để nhiều request gửi cùng lúc không vượt được giới hạn.
async function refundHits(req) {
    const counted = req.rateLimitHits || [];
    req.rateLimitHits = [];
    await Promise.all(counted.map(({ db, bucket }) =>
        db.query('UPDATE rate_limits SET hits = hits - 1 WHERE bucket = ? AND hits > 0', [bucket])
            .catch((error) => console.warn('[rate-limit] Không trả lại được lượt đã đếm.', error.code || error.name))));
}

const byUser = (req) => req.user?.id ? `u${req.user.id}` : null;

module.exports = { rateLimit, refundHits, hit, clientIp, byUser, MINUTE };
