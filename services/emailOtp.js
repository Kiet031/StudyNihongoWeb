// Mã OTP đăng ký lưu trong bảng email_otps (thay cho object trong RAM, vốn mất khi đổi instance trên Vercel).
const { createHmac, randomInt, timingSafeEqual } = require('node:crypto');

const OTP_AGE_MS = 5 * 60 * 1000;
const RESEND_AFTER_MS = 60 * 1000;
const SEND_WINDOW_MS = 60 * 60 * 1000;
const MAX_SENDS_PER_WINDOW = 5;
const MAX_ATTEMPTS = 5;

const normalizeEmail = (email) => String(email).trim().toLowerCase();
const hashOtp = (email, otp) => createHmac('sha256', process.env.TOKEN_SECRET || 'nihongo-otp')
    .update(`${normalizeEmail(email)}\n${otp}`).digest();

// Tạo mã mới cho email. Trả { otp } hoặc { status: 429, retryAfter } khi gửi quá nhanh hoặc quá nhiều.
async function issueOtp(withTransaction, db, email, now = Date.now()) {
    const key = normalizeEmail(email);
    return withTransaction(db, async (connection) => {
        const [[row]] = await connection.execute('SELECT sent_at_ms, expires_at_ms, window_start_ms, sends_in_window FROM email_otps WHERE email = ? FOR UPDATE', [key]);
        const sentAt = Number(row?.sent_at_ms ?? 0);
        // expires_at_ms = 0: the last mail failed (releaseOtp), so the learner may ask again at once.
        if (row && Number(row.expires_at_ms) !== 0 && now - sentAt < RESEND_AFTER_MS) {
            return { status: 429, retryAfter: Math.ceil((sentAt + RESEND_AFTER_MS - now) / 1000) };
        }
        const freshWindow = !row || now - Number(row.window_start_ms) >= SEND_WINDOW_MS;
        const sends = freshWindow ? 0 : Number(row.sends_in_window);
        if (sends >= MAX_SENDS_PER_WINDOW) {
            return { status: 429, retryAfter: Math.ceil((Number(row.window_start_ms) + SEND_WINDOW_MS - now) / 1000) };
        }
        const otp = String(randomInt(0, 1_000_000)).padStart(6, '0');
        await connection.execute(
            `INSERT INTO email_otps (email, otp_hash, expires_at_ms, attempts, sent_at_ms, window_start_ms, sends_in_window)
             VALUES (?, ?, ?, 0, ?, ?, ?)
             ON DUPLICATE KEY UPDATE otp_hash = VALUES(otp_hash), expires_at_ms = VALUES(expires_at_ms), attempts = 0,
                 sent_at_ms = VALUES(sent_at_ms), window_start_ms = VALUES(window_start_ms), sends_in_window = VALUES(sends_in_window)`,
            [key, hashOtp(key, otp), now + OTP_AGE_MS, now, freshWindow ? now : Number(row.window_start_ms), sends + 1]
        );
        return { otp };
    });
}

// Gửi mail lỗi: mã cũ không còn dùng được và người học có thể yêu cầu lại ngay.
async function releaseOtp(db, email) {
    await db.execute('UPDATE email_otps SET sent_at_ms = 0, expires_at_ms = 0 WHERE email = ?', [normalizeEmail(email)]);
}

// Kiểm tra mã trong transaction của người gọi (đã khóa dòng). Trả 'ok' | 'missing' | 'expired' | 'locked' | 'wrong'.
// Lần nhập sai được ghi lại ngay trên connection này, nên người gọi phải commit cả khi mã sai.
async function checkOtp(connection, email, otp, now = Date.now()) {
    const key = normalizeEmail(email);
    const [[row]] = await connection.execute('SELECT otp_hash, expires_at_ms, attempts FROM email_otps WHERE email = ? FOR UPDATE', [key]);
    if (!row || Number(row.expires_at_ms) === 0) return 'missing';
    if (Number(row.expires_at_ms) < now) return 'expired';
    const attempts = Number(row.attempts);
    if (attempts >= MAX_ATTEMPTS) return 'locked';
    const expected = Buffer.from(row.otp_hash);
    const actual = hashOtp(key, String(otp));
    if (expected.length === actual.length && timingSafeEqual(expected, actual)) return 'ok';
    await connection.execute('UPDATE email_otps SET attempts = attempts + 1 WHERE email = ?', [key]);
    return attempts + 1 >= MAX_ATTEMPTS ? 'locked' : 'wrong';
}

async function consumeOtp(connection, email) {
    await connection.execute('DELETE FROM email_otps WHERE email = ?', [normalizeEmail(email)]);
}

module.exports = { issueOtp, releaseOtp, checkOtp, consumeOtp, normalizeEmail, MAX_ATTEMPTS };
