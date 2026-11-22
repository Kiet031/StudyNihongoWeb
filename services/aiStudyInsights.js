const { normalizeForRouting } = require('./aiIntentRouter');
const { displayDate } = require('./aiGroundedAnswer');

function isRecentStudyQuestion(question) {
    const text = normalizeForRouting(question);
    return /\b(vua hoc|hoc gan day|gan day.{0,18}hoc|hoc bo nao|bo nao.{0,15}hoc)\b/u.test(text)
        && /\b(bo|flashcard|the)\b/u.test(text);
}

async function answerRecentStudy({ userId, db = require('../config/db') }) {
    const [rows] = await db.query(
        `SELECT s.title, e.studied_at, e.activity_type FROM ai_study_events e
         JOIN flashcard_sets s ON s.id = e.set_id AND s.user_id = e.user_id
         WHERE e.user_id = ? ORDER BY e.studied_at DESC, e.id DESC LIMIT 1`,
        [userId]
    );
    const recent = rows[0];
    const date = displayDate(recent?.studied_at);
    const answer = recent
        ? `Bộ thẻ gần nhất Sensei thấy bạn học là “${recent.title}”${date ? `, lúc ${date}` : ''}. Đây là lần ${recent.activity_type === 'match_score' ? 'lưu điểm ghép thẻ' : 'lưu tiến độ học'} gần nhất của bạn. Nếu bạn chỉ mở bộ thẻ để xem, lần đó có thể chưa hiện ở đây.`
        : 'Sensei chưa thấy lần học nào được lưu, nên chưa biết bạn vừa học bộ thẻ nào.';
    return { answer, intent: 'my_data', dataStatus: recent ? 'ok' : 'empty', sources: [{ kind: 'study_events', label: 'Tiến độ và điểm ghép thẻ của bạn' }] };
}

module.exports = { isRecentStudyQuestion, answerRecentStudy };
