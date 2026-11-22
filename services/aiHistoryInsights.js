const { normalizeForRouting } = require('./aiIntentRouter');
const { SOURCE_LABELS, displayDate } = require('./aiGroundedAnswer');

const SOURCE = SOURCE_LABELS.get_my_search_history;
const SEARCH_SCOPE = 'Sensei chọn từ theo ngày bạn tra gần nhất, dựa trên lịch sử đã lưu.';

function localDate(date = new Date()) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

function addDays(ymd, days) {
    const date = new Date(`${ymd}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

function dateValue(text) {
    const match = String(text).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const date = new Date(`${text}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : null;
}

function parsePeriod(question, now = new Date()) {
    const folded = normalizeForRouting(question);
    const today = localDate(now);
    const exact = String(question).match(/(?:từ|tu)\s+(?:ngày|ngay)\s*(\d{4}-\d{2}-\d{2})\s+(?:đến|den)\s+(?:ngày|ngay)\s*(\d{4}-\d{2}-\d{2})/iu);
    if (exact) {
        const from = dateValue(exact[1]);
        const to = dateValue(exact[2]);
        return from && to && from <= to && (new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000 <= 366
            ? { from, to, label: `từ ${from.split('-').reverse().join('/')} đến ${to.split('-').reverse().join('/')}` } : { invalid: true };
    }
    if (/\bhom kia\b/u.test(folded)) return { from: addDays(today, -2), to: addDays(today, -2), label: 'hôm kia' };
    if (/\bhom qua\b/u.test(folded)) return { from: addDays(today, -1), to: addDays(today, -1), label: 'hôm qua' };
    if (/\bhom nay\b/u.test(folded)) return { from: today, to: today, label: 'hôm nay' };
    if (/\b(7 ngay qua|tuan qua|tuan nay)\b/u.test(folded)) return { from: addDays(today, -6), to: today, label: '7 ngày gần đây' };
    if (/\b(30 ngay qua|thang qua|thang nay)\b/u.test(folded)) return { from: addDays(today, -29), to: today, label: '30 ngày gần đây' };
    return null;
}

function dateSql(period) {
    return period ? { clause: ' AND last_searched >= ? AND last_searched < ?', args: [`${period.from} 00:00:00`, `${addDays(period.to, 1)} 00:00:00`] }
        : { clause: '', args: [] };
}

function detectHistoryInsight(question) {
    const text = normalizeForRouting(question);
    if (!/\b(tra cuu|tra tu|tu tra|tim kiem|lich su|tu vua tra|tu da tra)\b/u.test(text)
        && !/\b(tra|tim)\b.{0,25}\b(tu|lan)\b/u.test(text)) return null;
    const period = parsePeriod(question);
    if (period?.invalid) return { kind: 'invalid_period' };
    if (/\b(tao|lap|dung)\b.{0,45}\b(bo the|flashcard)\b/u.test(text)) return null;
    if (/\b(tan suat|bao nhieu lan|so lan)\b/u.test(text)) return { kind: 'frequency', period };
    if (/\b(nhieu nhat|it nhat)\b/u.test(text)) return { kind: 'extremes', period };
    if (/\b(bao nhieu|dem|tong so|thong ke|so luong)\b/u.test(text)) return { kind: 'summary', period };
    if (/\b(vua tra|gan nhat)\b/u.test(text)) return { kind: 'latest', period };
    if (period) return { kind: 'list', period };
    return null;
}

async function answerHistoryInsight({ question, userId, db = require('../config/db') }) {
    const plan = detectHistoryInsight(question);
    if (!plan) return null;
    if (plan.kind === 'invalid_period') return { answer: 'Bạn kiểm tra lại ngày bắt đầu và ngày kết thúc nhé. Ví dụ “từ ngày 2026-11-01 đến ngày 2026-11-07”. Hai ngày cách nhau tối đa 366 ngày.', intent: 'my_data', dataStatus: 'unavailable', sources: [] };
    const { clause, args } = dateSql(plan.period);
    const params = [userId, ...args];
    const periodLabel = plan.period?.label;
    const when = periodLabel?.endsWith('ngày gần đây') ? `trong ${periodLabel}` : periodLabel;
    const noWords = periodLabel
        ? `Sensei chưa thấy từ nào bạn tra lần cuối ${when}.`
        : 'Sensei chưa thấy từ nào trong lịch sử tra cứu của bạn.';
    let answer;
    let dataStatus = 'ok';
    if (plan.kind === 'latest') {
        const [rows] = await db.query(`SELECT search_key, search_count, last_searched FROM search_history WHERE user_id = ?${clause} ORDER BY last_searched DESC, id DESC LIMIT 1`, params);
        if (!rows.length) dataStatus = 'empty';
        const date = displayDate(rows[0]?.last_searched);
        answer = rows.length
            ? `Từ bạn tra gần nhất${when ? ` ${when}` : ''} là “${rows[0].search_key}”${date ? `, lúc ${date}` : ''}.`
            : noWords;
    } else if (plan.kind === 'summary' || plan.kind === 'frequency') {
        const [[row]] = await db.query(`SELECT COUNT(*) AS words, COALESCE(SUM(search_count), 0) AS total FROM search_history WHERE user_id = ?${clause}`, params);
        if (Number(row.words) === 0) dataStatus = 'empty';
        answer = dataStatus === 'empty' ? noWords : periodLabel
            ? `Có ${Number(row.words)} từ bạn tra lần cuối ${when}.`
            : `Lịch sử của bạn có ${Number(row.words)} từ khác nhau, với tổng cộng ${Number(row.total)} lượt tra đã lưu.`;
        if (periodLabel) answer += ' Sensei chưa đếm được bạn đã tra bao nhiêu lần riêng trong khoảng này.';
        if (plan.kind === 'frequency' && dataStatus !== 'empty') {
            const [rows] = await db.query(`SELECT search_key, search_count FROM search_history WHERE user_id = ?${clause} ORDER BY search_count DESC, search_key ASC LIMIT 10`, params);
            if (rows.length) answer += `\n\nSố lần tra đã lưu từ trước đến nay của ${rows.length} từ:\n\n${rows.map((item) => `- ${item.search_key} — ${item.search_count} lần`).join('\n')}`;
        }
    } else if (plan.kind === 'extremes') {
        const [most] = await db.query(`SELECT search_key, search_count FROM search_history WHERE user_id = ?${clause} ORDER BY search_count DESC, search_key ASC LIMIT 1`, params);
        const [least] = await db.query(`SELECT search_key, search_count FROM search_history WHERE user_id = ?${clause} ORDER BY search_count ASC, search_key ASC LIMIT 1`, params);
        if (!most.length) dataStatus = 'empty';
        answer = most.length && least.length
            ? `${when ? `Với những từ bạn tra lần cuối ${when}, Sensei so sánh tổng số lượt tra đã lưu từ trước đến nay` : 'Theo lịch sử đã lưu'}:\n\n- Tra nhiều nhất: ${most[0].search_key} (${most[0].search_count} lần).\n- Tra ít nhất: ${least[0].search_key} (${least[0].search_count} lần).\n\nNếu có các từ cùng số lượt, Sensei chỉ nêu một từ ở mỗi dòng.`
            : noWords;
    } else {
        const [rows] = await db.query(`SELECT search_key FROM search_history WHERE user_id = ?${clause} ORDER BY last_searched DESC, id DESC LIMIT 30`, params);
        if (!rows.length) dataStatus = 'empty';
        answer = rows.length
            ? `Đây là ${rows.length} từ bạn tra lần cuối ${when}: ${rows.map((row) => row.search_key).join(', ')}.${rows.length === 30 ? ' Sensei hiển thị tối đa 30 từ, từ tra gần nhất đứng đầu.' : ''}`
            : noWords;
    }
    return { answer, intent: 'my_data', dataStatus, sources: [SOURCE] };
}

module.exports = { parsePeriod, dateSql, detectHistoryInsight, answerHistoryInsight, SEARCH_SCOPE };
