const crypto = require('node:crypto');
const bcrypt = require('bcrypt');
const { OAuth2Client } = require('google-auth-library');
const { normalizeForRouting, hasForeignOwnerCue } = require('./aiIntentRouter');
const { parsePeriod, dateSql, SEARCH_SCOPE } = require('./aiHistoryInsights');
const { generateTopicDeck } = require('./aiDeckGenerator');
const { ActionResolutionError, ActionStateError } = require('./aiActionService');
const { parseActionRequest } = require('./aiActionService');

const TYPES = new Set(['create_deck', 'rename_deck', 'add_card', 'edit_card', 'remove_set_from_folder', 'clear_history', 'delete_account', 'create_folder', 'rename_folder', 'add_set_to_folder', 'workflow']);
const CLEAN = (value) => String(value || '').trim().replace(/[.!?。！？]+$/u, '').trim();
const NAME = (value, max = 255) => typeof value === 'string' && value.length > 0 && value.length <= max && !/[<>\x00-\x1f\x7f]/u.test(value);

function parseSingle(question) {
    const original = CLEAN(question).normalize('NFKC');
    const text = normalizeForRouting(original);
    if (hasForeignOwnerCue(original)) return { error: 'Sensei chỉ giúp được với tài khoản bạn đang đăng nhập.' };
    const historyDeck = original.match(/(?:tạo|lập|tao|lap)\s+(?:một\s+|1\s+)?(?:bộ\s*thẻ|bo\s*the|flashcard)(?:\s+(?:tên|ten)\s+(.+?))?\s+(?:từ|tu)\s+(?:các\s+)?(?:từ|tu)\s+(?:đã\s+)?(?:tra|tìm)/iu);
    if (historyDeck) {
        const period = parsePeriod(original);
        if (!period || period.invalid) return { error: 'Bạn muốn lấy từ đã tra trong khoảng nào? Bạn có thể nói “hôm qua”, “hôm kia”, “7 ngày qua” hoặc ghi rõ ngày, ví dụ “từ ngày 2026-11-01 đến ngày 2026-11-07”.' };
        return { type: 'create_deck', source: 'history', title: CLEAN(historyDeck[1]) || `Từ đã tra ${period.label}`, period };
    }
    if (/\b(tao|lap)\b.{0,25}\b(bo the|flashcard)\b/u.test(text) && /\b(chu de|tu vung)\b/u.test(text)) {
        const countMatch = original.match(/(\d{1,2})\s*(?:từ|tu|thẻ|the)(?=\s|$|[.!?])/iu);
        const topicMatch = original.match(/(?:chủ\s*đề|chu\s*de)\s+(.+?)\s+\d{1,2}\s*(?:từ|tu|thẻ|the)/iu)
            || original.match(/(?:chủ\s*đề|chu\s*de)\s+(.+)$/iu);
        const topic = CLEAN(topicMatch?.[1]);
        if (!NAME(topic, 120)) return { error: 'Bạn muốn ôn từ về chủ đề gì? Bạn thử nêu tên ngắn gọn, chẳng hạn “du lịch” hoặc “đồ ăn”.' };
        if (!countMatch) return { choice: 'deck_count', topic };
        if (Number(countMatch[1]) < 10 || Number(countMatch[1]) > 30) return { error: 'Bạn chọn từ 10 đến 30 từ cho một bộ nhé.' };
        return { type: 'create_deck', source: 'topic', title: `Từ vựng ${topic}`, topic, count: Number(countMatch[1]) };
    }
    const rename = original.match(/(?:đổi\s*tên|doi\s*ten|sửa\s*tên|sua\s*ten)\s+(?:bộ\s*thẻ|bo\s*the|flashcard)\s+(.+?)\s+(?:thành|thanh|sang)\s+(.+)$/iu);
    if (rename) return { type: 'rename_deck', setTitle: CLEAN(rename[1]), newTitle: CLEAN(rename[2]) };
    const add = original.match(/(?:thêm|them|tạo|tao)\s+(?:thẻ|the|từ|tu)\s+(.+?)\s+(?:nghĩa|nghia|mặt sau|mat sau)\s+(.+?)\s+(?:vào|vao|cho)\s+(?:bộ\s*thẻ|bo\s*the|flashcard)\s+(.+)$/iu);
    if (add) return { type: 'add_card', front: CLEAN(add[1]), back: CLEAN(add[2]), setTitle: CLEAN(add[3]) };
    const edit = original.match(/(?:sửa|sua|đổi|doi)\s+(?:thẻ|the|từ|tu)\s+(.+?)\s+(?:trong|ở|o)\s+(?:bộ\s*thẻ|bo\s*the|flashcard)\s+(.+?)\s+(?:thành|thanh|sang|nghĩa mới|nghia moi)\s+(.+)$/iu);
    if (edit) {
        const replacement = CLEAN(edit[3]).split(/\s*(?::|→|=>)\s*/u);
        return replacement.length === 2
            ? { type: 'edit_card', oldFront: CLEAN(edit[1]), setTitle: CLEAN(edit[2]), newFront: CLEAN(replacement[0]), newBack: CLEAN(replacement[1]) }
            : { type: 'edit_card', oldFront: CLEAN(edit[1]), setTitle: CLEAN(edit[2]), newFront: CLEAN(edit[1]), newBack: CLEAN(edit[3]) };
    }
    const remove = original.match(/(?:gỡ|go|bỏ|bo|loại|loai)\s+(?:bộ\s*thẻ|bo\s*the|flashcard)\s+(.+?)\s+(?:khỏi|khoi)\s+(?:thư\s*mục|thu\s*muc|folder)\s+(.+)$/iu);
    if (remove) return { type: 'remove_set_from_folder', setTitle: CLEAN(remove[1]), folderName: CLEAN(remove[2]) };
    if (/\b(xoa|xoa sach|don sach)\b.{0,20}\b(lich su|tra cuu|tim kiem)\b/u.test(text)) {
        const period = parsePeriod(original);
        if (period?.invalid) return { error: 'Khoảng ngày không hợp lệ.' };
        return { type: 'clear_history', period };
    }
    if (/\b(xoa|huy)\b.{0,15}\btai khoan\b/u.test(text)) return { type: 'delete_account' };
    return null;
}

function parseAdvancedAction(question) {
    const bulkRemove = CLEAN(question).match(/(?:gỡ|go|bỏ|bo|loại|loai)\s+(?:các\s+)?(?:bộ\s*thẻ|bo\s*the|flashcard)\s+(.+?)\s+(?:khỏi|khoi)\s+(?:thư\s*mục|thu\s*muc|folder)\s+(.+)$/iu);
    if (bulkRemove && /,|\s+và\s+/iu.test(bulkRemove[1])) {
        const titles = bulkRemove[1].split(/\s*,\s*|\s+và\s+/iu).map(CLEAN).filter(Boolean);
        if (titles.length < 2 || titles.length > 5 || new Set(titles).size !== titles.length) return { error: 'Mỗi lô cần 2–5 tên bộ thẻ khác nhau.' };
        return { type: 'workflow', steps: titles.map((setTitle) => ({ type: 'remove_set_from_folder', setTitle, folderName: CLEAN(bulkRemove[2]) })) };
    }
    const bulkCards = CLEAN(question).match(/(?:thêm|them)\s+(?:các\s+)?(?:thẻ|the)\s+(.+?)\s+(?:vào|vao)\s+(?:bộ\s*thẻ|bo\s*the|flashcard)\s+(.+)$/iu);
    if (bulkCards && bulkCards[1].includes(',')) {
        const pairs = bulkCards[1].split(/\s*,\s*/u).map((item) => item.split(/\s*:\s*/u));
        if (pairs.length < 2 || pairs.length > 5 || pairs.some((pair) => pair.length !== 2 || !pair[0] || !pair[1])) return { error: 'Thêm hàng loạt 2–5 thẻ theo mẫu “Thêm các thẻ từ 1: nghĩa 1, từ 2: nghĩa 2 vào bộ thẻ N5”.' };
        return { type: 'workflow', steps: pairs.map(([front, back]) => ({ type: 'add_card', front: CLEAN(front), back: CLEAN(back), setTitle: CLEAN(bulkCards[2]) })) };
    }
    const pieces = String(question).split(/\s+(?:rồi|sau đó|đồng thời)\s+|\s+(?:và|va)\s+(?=(?:thêm|them|tạo|tao|đổi|doi|gỡ|go|sửa|sua)\b)|[;\n]+/iu).map(CLEAN).filter(Boolean);
    if (pieces.length > 1) {
        if (pieces.length > 5) return { error: 'Mỗi chuỗi tối đa 5 bước.' };
        const steps = pieces.map((piece) => {
            const advanced = parseSingle(piece);
            if (advanced) return advanced;
            const legacy = parseActionRequest(piece);
            if (!legacy.supported || !legacy.type || !['create_folder', 'rename_folder', 'add_set_to_folder'].includes(legacy.type)) return null;
            return legacy.type === 'create_folder' ? { type: 'create_folder', folderName: legacy.name }
                : legacy.type === 'rename_folder' ? { type: 'rename_folder', oldName: legacy.oldName, newName: legacy.newName }
                    : { type: 'add_set_to_folder', setTitle: legacy.setTitle, folderName: legacy.folderName };
        });
        if (steps.some((step) => !step || step.error || step.type === 'delete_account' || step.type === 'clear_history')) {
            return { error: 'Chuỗi này có bước chưa rõ hoặc có thao tác xóa nhạy cảm. Hãy tách thành các yêu cầu riêng.' };
        }
        return { type: 'workflow', steps };
    }
    return parseSingle(question);
}

async function uniqueNamed(db, table, field, userId, value) {
    if (!NAME(value, field === 'name' ? 100 : 255)) throw new Error('Tên không hợp lệ.');
    const [rows] = await db.query(`SELECT id, ${field} AS label FROM ${table} WHERE user_id = ? AND ${field} = ? ORDER BY id LIMIT 2`, [userId, value]);
    const type = table === 'folders' ? 'thư mục' : 'bộ thẻ';
    if (rows.length > 1) throw new Error(`Bạn có nhiều ${type} trùng tên “${value}”. Hãy đổi tên mục bạn muốn dùng rồi hỏi lại nhé.`);
    if (!rows.length || rows[0].label !== value) throw new Error(`Sensei chưa thấy ${type} nào tên “${value}”. Bạn kiểm tra lại tên nhé.`);
    return Number(rows[0].id);
}

async function accountImpact(db, userId) {
    const count = async (sql) => {
        const [[row]] = await db.query(sql, [userId]);
        return Number(row.n);
    };
    return {
        sets: await count('SELECT COUNT(*) AS n FROM flashcard_sets WHERE user_id = ?'),
        cards: await count('SELECT COUNT(*) AS n FROM flashcards c JOIN flashcard_sets s ON s.id = c.set_id WHERE s.user_id = ?'),
        folders: await count('SELECT COUNT(*) AS n FROM folders WHERE user_id = ?'),
        history: await count('SELECT COUNT(*) AS n FROM search_history WHERE user_id = ?'),
        progress: await count('SELECT COUNT(*) AS n FROM user_progress WHERE user_id = ?'),
        scores: await count('SELECT COUNT(*) AS n FROM match_scores WHERE user_id = ?'),
        comments: await count('SELECT COUNT(*) AS n FROM vocab_comments WHERE user_id = ?'),
        suggestions: await count('SELECT COUNT(*) AS n FROM vocab_suggestions WHERE user_id = ?')
    };
}

async function prepareStep(step, userId, db, generate = generateTopicDeck, context = { createdFolders: new Set() }) {
    if (!TYPES.has(step.type) || step.type === 'workflow') throw new Error('Hành động chưa được hỗ trợ.');
    if (step.type === 'create_deck') {
        if (!NAME(step.title)) throw new Error('Tên bộ thẻ không hợp lệ.');
        let cards;
        if (step.source === 'topic') cards = await generate({ topic: step.topic, count: step.count });
        else if (step.source === 'history' && step.period) {
            const { clause, args } = dateSql(step.period);
            const [rows] = await db.query(
                `SELECT search_key FROM search_history WHERE user_id = ?${clause}
                 ORDER BY last_searched DESC, id DESC LIMIT 30`, [userId, ...args]
            );
            if (!rows.length) throw new Error('Sensei chưa thấy từ nào có lần tra cuối rơi vào khoảng bạn chọn. Bạn thử chọn khoảng ngày khác nhé.');
            const [meanings] = await db.query(
                `SELECT word, meaning_vi FROM vocabularies WHERE word IN (${rows.map(() => '?').join(',')})`,
                rows.map((row) => row.search_key)
            );
            const meaningByWord = new Map(meanings.map((item) => [item.word, item.meaning_vi]));
            cards = rows.map((row) => ({ front: row.search_key, back: meaningByWord.get(row.search_key) || 'Cần bổ sung nghĩa' }));
        } else throw new Error('Nguồn tạo bộ thẻ không hợp lệ.');
        if (!Array.isArray(cards) || cards.length < 1 || cards.length > 30
            || cards.some((card) => !card || !NAME(card.front, 120) || !NAME(card.back, 1000))) {
            throw new Error('Danh sách thẻ không hợp lệ.');
        }
        return { ...step, cards, preview: `Bộ “${step.title}” gồm ${cards.length} thẻ. ${step.source === 'history' ? SEARCH_SCOPE : 'Bạn xem lại cách đọc và nghĩa của các từ trước khi chọn nhé.'}` };
    }
    if (step.type === 'clear_history') {
        const { clause, args } = dateSql(step.period);
        const [[row]] = await db.query(`SELECT COUNT(*) AS count FROM search_history WHERE user_id = ?${clause}`, [userId, ...args]);
        const target = step.period
            ? `${row.count} từ có lần tra cuối rơi vào khoảng bạn chọn (${step.period.label})`
            : `${row.count} từ trong lịch sử tra cứu của bạn`;
        return { ...step, count: Number(row.count), preview: `Bạn sắp xóa vĩnh viễn ${target}. Cả số lần tra đã lưu của những từ này cũng sẽ bị xóa.` };
    }
    if (step.type === 'delete_account') {
        const [rows] = await db.query('SELECT username, password, google_id FROM users WHERE id = ?', [userId]);
        if (rows.length !== 1) throw new Error('Không tìm thấy tài khoản.');
        if (!rows[0].password && !rows[0].google_id) throw new Error('Tài khoản chưa có cách xác thực lại được hỗ trợ.');
        const impact = await accountImpact(db, userId);
        return { type: 'delete_account', username: rows[0].username, authMode: rows[0].password ? 'password' : 'google', impact, preview: `Bạn sắp xóa vĩnh viễn tài khoản “${rows[0].username}”, gồm ${impact.sets} bộ thẻ, ${impact.cards} thẻ, ${impact.folders} thư mục, lịch sử của ${impact.history} từ, ${impact.progress} mục tiến độ học, ${impact.scores} kết quả ghép thẻ, ${impact.comments} bình luận và ${impact.suggestions} góp ý. Để tiếp tục, hãy nhập lại tên tài khoản và ${rows[0].password ? 'mật khẩu hiện tại' : 'đăng nhập lại bằng Google'}.` };
    }
    if (step.type === 'create_folder') {
        if (!NAME(step.folderName, 100)) throw new Error('Tên thư mục không hợp lệ.');
        const [existing] = await db.query('SELECT id FROM folders WHERE user_id = ? AND name = ? LIMIT 1', [userId, step.folderName]);
        if (existing.length || context.createdFolders.has(step.folderName)) throw new Error('Thư mục đã tồn tại.');
        context.createdFolders.add(step.folderName);
        return { ...step, preview: `Tạo thư mục “${step.folderName}”.` };
    }
    if (step.type === 'rename_folder') {
        const folderId = await uniqueNamed(db, 'folders', 'name', userId, step.oldName);
        if (!NAME(step.newName, 100)) throw new Error('Tên thư mục mới không hợp lệ.');
        return { ...step, folderId, preview: `Đổi tên thư mục “${step.oldName}” thành “${step.newName}”.` };
    }
    const setId = await uniqueNamed(db, 'flashcard_sets', 'title', userId, step.setTitle);
    if (step.type === 'add_set_to_folder') {
        const folderId = context.createdFolders.has(step.folderName) ? null : await uniqueNamed(db, 'folders', 'name', userId, step.folderName);
        if (folderId !== null) {
            const [links] = await db.query('SELECT 1 FROM folder_sets WHERE folder_id = ? AND set_id = ?', [folderId, setId]);
            if (links.length) throw new Error('Bộ thẻ đã ở trong thư mục.');
        }
        return { ...step, setId, folderId, preview: `Thêm bộ “${step.setTitle}” vào thư mục “${step.folderName}”.` };
    }
    if (step.type === 'rename_deck') {
        if (!NAME(step.newTitle)) throw new Error('Tên mới không hợp lệ.');
        return { ...step, setId, preview: `Đổi tên bộ “${step.setTitle}” thành “${step.newTitle}”.` };
    }
    if (step.type === 'add_card') {
        if (!NAME(step.front, 120) || !NAME(step.back, 1000)) throw new Error('Nội dung thẻ không hợp lệ.');
        return { ...step, setId, preview: `Thêm thẻ “${step.front}” → “${step.back}” vào bộ “${step.setTitle}”.` };
    }
    if (step.type === 'edit_card') {
        if (!NAME(step.oldFront, 120) || !NAME(step.newFront, 120) || !NAME(step.newBack, 1000)) throw new Error('Nội dung thẻ không hợp lệ.');
        const [cards] = await db.query('SELECT id, back_html FROM flashcards WHERE set_id = ? AND front_html = ? ORDER BY id LIMIT 2', [setId, step.oldFront]);
        if (cards.length > 1) throw new Error('Có nhiều thẻ giống nhau ở mặt trước. Bạn mở bộ thẻ để chọn đúng thẻ muốn sửa nhé.');
        if (!cards.length) throw new Error('Sensei chưa tìm thấy thẻ này. Bạn kiểm tra lại chữ ở mặt trước nhé.');
        return { ...step, setId, cardId: Number(cards[0].id), oldBack: cards[0].back_html, preview: `Sửa thẻ “${step.oldFront}” trong bộ “${step.setTitle}” thành “${step.newFront}” → “${step.newBack}” (nghĩa cũ: “${cards[0].back_html}”).` };
    }
    const folderId = await uniqueNamed(db, 'folders', 'name', userId, step.folderName);
    const [links] = await db.query('SELECT 1 FROM folder_sets WHERE folder_id = ? AND set_id = ?', [folderId, setId]);
    if (links.length !== 1) throw new Error('Bộ thẻ hiện không nằm trong thư mục này.');
    return { ...step, setId, folderId, preview: `Gỡ bộ “${step.setTitle}” khỏi thư mục “${step.folderName}”. Bộ thẻ vẫn còn trong tài khoản.` };
}

async function createAdvancedProposal({ userId, candidate, requestId, db = require('../config/db'), generate }) {
    const steps = candidate.type === 'workflow' ? candidate.steps : [candidate];
    if (steps.length < 1 || steps.length > 5) throw new Error('Số bước không hợp lệ.');
    const prepared = [];
    const context = { createdFolders: new Set() };
    for (const step of steps) {
        try { prepared.push(await prepareStep(step, userId, db, generate, context)); }
        catch (error) {
            if (error.code || error.sql) throw error;
            throw new ActionResolutionError(error.message);
        }
    }
    const payload = { version: 1, family: 'advanced', steps: prepared };
    const id = crypto.randomUUID();
    const expires = new Date(Date.now() + 5 * 60 * 1000);
    const type = candidate.type === 'workflow' ? 'workflow' : candidate.type;
    await db.query(
        `INSERT INTO ai_action_proposals (id, user_id, action_type, folder_name, payload_json, status, request_id, expires_at)
         VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`,
        [id, userId, type, '[Sensei]', JSON.stringify(payload), requestId, expires]
    );
    return publicProposal({ id, action_type: type, payload_json: payload, expires_at: expires });
}

function publicProposal(row) {
    const payload = typeof row.payload_json === 'string' ? JSON.parse(row.payload_json) : row.payload_json;
    if (payload?.version !== 1 || payload.family !== 'advanced' || !Array.isArray(payload.steps) || payload.steps.length < 1 || payload.steps.length > 5) return null;
    return { id: row.id, type: row.action_type, title: row.action_type === 'workflow' ? 'Chuỗi hành động' : 'Đề xuất Sensei', steps: payload.steps.map((s) => ({ type: s.type, preview: s.preview, cards: s.type === 'create_deck' ? s.cards : undefined })), requiresTypedConfirmation: ['clear_history', 'delete_account'].includes(row.action_type), confirmationName: row.action_type === 'delete_account' ? payload.steps[0].username : row.action_type === 'clear_history' ? 'XÓA LỊCH SỬ' : null, requiresPassword: row.action_type === 'delete_account' && payload.steps[0].authMode === 'password', requiresGoogleReauth: row.action_type === 'delete_account' && payload.steps[0].authMode === 'google', expiresAt: new Date(row.expires_at).toISOString() };
}

async function listAdvancedProposals({ userId, db = require('../config/db') }) {
    const [rows] = await db.query(
        `SELECT id, action_type, payload_json, expires_at FROM ai_action_proposals
         WHERE user_id = ? AND status = 'pending' AND expires_at > ? AND folder_name = '[Sensei]'
         ORDER BY created_at DESC LIMIT 10`, [userId, new Date()]
    );
    return rows.reverse().map(publicProposal).filter(Boolean);
}

function sameCards(left, right) {
    return JSON.stringify(left) === JSON.stringify(right);
}

async function performStep(step, userId, connection) {
    if (step.type === 'create_folder') {
        const [existing] = await connection.query('SELECT id FROM folders WHERE user_id = ? AND name = ? LIMIT 1 FOR UPDATE', [userId, step.folderName]);
        if (existing.length || !NAME(step.folderName, 100)) throw new Error('Tên thư mục đã thay đổi hoặc không hợp lệ.');
        const [created] = await connection.query('INSERT INTO folders (user_id, name) VALUES (?, ?)', [userId, step.folderName]);
        return { type: step.type, folderId: created.insertId };
    }
    if (step.type === 'rename_folder') {
        const [folders] = await connection.query('SELECT id, name FROM folders WHERE id = ? AND user_id = ? FOR UPDATE', [step.folderId, userId]);
        if (folders.length !== 1 || folders[0].name !== step.oldName || !NAME(step.newName, 100)) throw new Error('Thư mục đã thay đổi.');
        await connection.query('UPDATE folders SET name = ? WHERE id = ? AND user_id = ?', [step.newName, step.folderId, userId]);
        return { type: step.type, folderId: step.folderId };
    }
    if (step.type === 'create_deck') {
        if (!NAME(step.title) || !Array.isArray(step.cards) || step.cards.length < 1 || step.cards.length > 30
            || step.cards.some((c) => !NAME(c.front, 120) || !NAME(c.back, 350))) throw new Error('Nội dung bộ thẻ không còn hợp lệ.');
        if (step.source === 'history') {
            const { clause, args } = dateSql(step.period);
            const [history] = await connection.query(
                `SELECT search_key FROM search_history WHERE user_id = ?${clause} ORDER BY last_searched DESC, id DESC LIMIT 30`,
                [userId, ...args]
            );
            if (!sameCards(history.map((h) => h.search_key), step.cards.map((c) => c.front))) throw new Error('Lịch sử đã thay đổi; hãy tạo lại đề xuất.');
        }
        const [created] = await connection.query('INSERT INTO flashcard_sets (user_id, title) VALUES (?, ?)', [userId, step.title]);
        for (let index = 0; index < step.cards.length; index += 1) {
            await connection.query('INSERT INTO flashcards (set_id, front_html, back_html, order_index) VALUES (?, ?, ?, ?)', [created.insertId, step.cards[index].front, step.cards[index].back, index]);
        }
        return { type: 'create_deck', setId: created.insertId, title: step.title, cards: step.cards };
    }
    if (step.type === 'clear_history') {
        const { clause, args } = dateSql(step.period);
        const [[current]] = await connection.query(`SELECT COUNT(*) AS count FROM search_history WHERE user_id = ?${clause}`, [userId, ...args]);
        if (Number(current.count) !== step.count) throw new Error('Lịch sử đã thay đổi; hãy xem trước lại.');
        const [deleted] = await connection.query(`DELETE FROM search_history WHERE user_id = ?${clause}`, [userId, ...args]);
        return { type: 'clear_history', deleted: deleted.affectedRows };
    }
    if (step.type === 'delete_account') throw new Error('Xóa tài khoản phải được xử lý riêng.');
    const [sets] = await connection.query('SELECT id, title FROM flashcard_sets WHERE id = ? AND user_id = ? FOR UPDATE', [step.setId, userId]);
    if (sets.length !== 1 || sets[0].title !== step.setTitle) throw new Error('Bộ thẻ đã thay đổi; hãy hỏi lại.');
    if (step.type === 'rename_deck') {
        if (!NAME(step.newTitle)) throw new Error('Tên bộ thẻ không hợp lệ.');
        await connection.query('UPDATE flashcard_sets SET title = ? WHERE id = ? AND user_id = ?', [step.newTitle, step.setId, userId]);
        return { type: step.type, setId: step.setId, title: step.newTitle };
    }
    if (step.type === 'add_set_to_folder') {
        let folderId = step.folderId;
        if (folderId === null) {
            const [matches] = await connection.query('SELECT id FROM folders WHERE user_id = ? AND name = ? ORDER BY id LIMIT 2 FOR UPDATE', [userId, step.folderName]);
            if (matches.length !== 1) throw new Error('Thư mục chưa được tạo hoặc đã thay đổi.');
            folderId = matches[0].id;
        } else {
            const [folders] = await connection.query('SELECT name FROM folders WHERE id = ? AND user_id = ? FOR UPDATE', [folderId, userId]);
            if (folders.length !== 1 || folders[0].name !== step.folderName) throw new Error('Thư mục đã thay đổi.');
        }
        const [created] = await connection.query('INSERT IGNORE INTO folder_sets (folder_id, set_id) VALUES (?, ?)', [folderId, step.setId]);
        if (created.affectedRows !== 1) throw new Error('Bộ thẻ đã nằm trong thư mục.');
        return { type: step.type, folderId, setId: step.setId };
    }
    if (step.type === 'add_card') {
        if (!NAME(step.front, 120) || !NAME(step.back, 1000)) throw new Error('Nội dung thẻ không hợp lệ.');
        const [existing] = await connection.query('SELECT id FROM flashcards WHERE set_id = ? AND front_html = ? LIMIT 1', [step.setId, step.front]);
        if (existing.length) throw new Error('Bộ đã có thẻ này.');
        const [[position]] = await connection.query('SELECT COALESCE(MAX(order_index), -1) + 1 AS nextIndex FROM flashcards WHERE set_id = ?', [step.setId]);
        const [created] = await connection.query('INSERT INTO flashcards (set_id, front_html, back_html, order_index) VALUES (?, ?, ?, ?)', [step.setId, step.front, step.back, position.nextIndex]);
        return { type: step.type, setId: step.setId, cardId: created.insertId };
    }
    if (step.type === 'edit_card') {
        const [cards] = await connection.query('SELECT id, front_html, back_html FROM flashcards WHERE id = ? AND set_id = ? FOR UPDATE', [step.cardId, step.setId]);
        if (cards.length !== 1 || cards[0].front_html !== step.oldFront || cards[0].back_html !== step.oldBack || !NAME(step.newFront, 120) || !NAME(step.newBack, 1000)) throw new Error('Thẻ đã thay đổi; hãy hỏi lại.');
        await connection.query('UPDATE flashcards SET front_html = ?, back_html = ? WHERE id = ? AND set_id = ?', [step.newFront, step.newBack, step.cardId, step.setId]);
        return { type: step.type, setId: step.setId, cardId: step.cardId };
    }
    if (step.type === 'remove_set_from_folder') {
        const [folders] = await connection.query('SELECT id, name FROM folders WHERE id = ? AND user_id = ? FOR UPDATE', [step.folderId, userId]);
        if (folders.length !== 1 || folders[0].name !== step.folderName) throw new Error('Thư mục đã thay đổi; hãy hỏi lại.');
        const [removed] = await connection.query('DELETE FROM folder_sets WHERE folder_id = ? AND set_id = ?', [step.folderId, step.setId]);
        if (removed.affectedRows !== 1) throw new Error('Bộ thẻ không còn trong thư mục.');
        return { type: step.type, setId: step.setId, folderId: step.folderId };
    }
    throw new Error('Bước chưa được hỗ trợ.');
}

async function settleAdvancedProposal({ proposalId, userId, decision, confirmationText, password, googleCredential, db = require('../config/db') }) {
    if (!/^[0-9a-f-]{36}$/i.test(String(proposalId)) || !['confirm', 'cancel', 'download'].includes(decision)) throw new Error('Đề xuất không hợp lệ.');
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.query(
            'SELECT id, user_id, action_type, payload_json, status, expires_at, auth_attempts FROM ai_action_proposals WHERE id = ? AND user_id = ? AND folder_name = ? FOR UPDATE',
            [proposalId, userId, '[Sensei]']
        );
        if (!rows.length) {
            await connection.rollback();
            return null;
        }
        const row = rows[0];
        const payload = typeof row.payload_json === 'string' ? JSON.parse(row.payload_json) : row.payload_json;
        if (payload?.family !== 'advanced') {
            await connection.rollback();
            return null;
        }
        if (!TYPES.has(row.action_type)) throw new Error('Loại hành động không hợp lệ.');
        if (row.status === 'confirmed' && decision === 'confirm') {
            await connection.commit();
            return { status: 'confirmed', type: row.action_type, replay: true };
        }
        if (row.status === 'downloaded' && decision === 'download' && row.action_type === 'create_deck'
            && payload?.version === 1 && payload.steps?.length === 1 && Array.isArray(payload.steps[0].cards)) {
            await connection.commit();
            return { status: 'downloaded', type: 'create_deck', cards: payload.steps[0].cards, replay: true };
        }
        if (row.status !== 'pending') throw new Error('Đề xuất đã kết thúc.');
        if (new Date(row.expires_at).getTime() <= Date.now()) {
            await connection.query("UPDATE ai_action_proposals SET status = 'expired', completed_at = CURRENT_TIMESTAMP(3) WHERE id = ?", [proposalId]);
            await connection.commit();
            return { status: 'expired' };
        }
        if (decision === 'cancel') {
            await connection.query("UPDATE ai_action_proposals SET status = 'cancelled', completed_at = CURRENT_TIMESTAMP(3) WHERE id = ?", [proposalId]);
            await connection.commit();
            return { status: 'cancelled' };
        }
        if (!payload || payload.version !== 1 || !Array.isArray(payload.steps) || payload.steps.length < 1 || payload.steps.length > 5
            || payload.steps.some((s) => !TYPES.has(s.type) || s.type === 'workflow')) throw new Error('Nội dung đề xuất không hợp lệ.');
        if (decision === 'download') {
            if (row.action_type !== 'create_deck' || payload.steps.length !== 1 || payload.steps[0].type !== 'create_deck'
                || !Array.isArray(payload.steps[0].cards) || payload.steps[0].cards.length < 1 || payload.steps[0].cards.length > 30
                || payload.steps[0].cards.some((card) => !card || typeof card.front !== 'string' || typeof card.back !== 'string')) {
                throw new Error('Đề xuất tải tệp không hợp lệ.');
            }
            await connection.query("UPDATE ai_action_proposals SET status = 'downloaded', completed_at = CURRENT_TIMESTAMP(3) WHERE id = ?", [proposalId]);
            await connection.commit();
            return { status: 'downloaded', type: 'create_deck', cards: payload.steps[0].cards };
        }
        if (row.action_type === 'clear_history' && confirmationText !== 'XÓA LỊCH SỬ') throw new Error('Hãy nhập đúng XÓA LỊCH SỬ.');
        if (row.action_type === 'delete_account') {
            const step = payload.steps[0];
            if (payload.steps.length !== 1 || confirmationText !== step.username) throw new Error('Cần nhập đúng tên tài khoản.');
            const [users] = await connection.query('SELECT username, password, google_id FROM users WHERE id = ? FOR UPDATE', [userId]);
            if (users.length !== 1 || users[0].username !== step.username) throw new Error('Tài khoản đã thay đổi.');
            let reauthenticated = false;
            if (step.authMode === 'password') {
                reauthenticated = Boolean(users[0].password && typeof password === 'string' && password && await bcrypt.compare(password, users[0].password));
            } else if (step.authMode === 'google') {
                if (users[0].google_id && typeof googleCredential === 'string' && googleCredential.length <= 5000 && process.env.GOOGLE_CLIENT_ID) {
                    try {
                        const ticket = await new OAuth2Client(process.env.GOOGLE_CLIENT_ID).verifyIdToken({ idToken: googleCredential, audience: process.env.GOOGLE_CLIENT_ID });
                        const identity = ticket.getPayload();
                        const ageSeconds = Date.now() / 1000 - identity?.iat;
                        reauthenticated = identity?.sub === users[0].google_id && identity.email_verified === true
                            && Number.isFinite(ageSeconds) && ageSeconds >= -60 && ageSeconds <= 300;
                    } catch { reauthenticated = false; }
                }
            } else throw new Error('Cách xác thực không hợp lệ.');
            if (!reauthenticated) {
                const attempts = Number(row.auth_attempts) + 1;
                await connection.query('UPDATE ai_action_proposals SET auth_attempts = ?, status = ? WHERE id = ?', [attempts, attempts >= 3 ? 'invalidated' : 'pending', proposalId]);
                await connection.commit();
                return { status: 'reauth_failed', attemptsRemaining: Math.max(0, 3 - attempts) };
            }
            const currentImpact = await accountImpact(connection, userId);
            if (Object.keys(currentImpact).length !== Object.keys(step.impact || {}).length
                || Object.keys(currentImpact).some((key) => currentImpact[key] !== step.impact[key])) {
                throw new Error('Dữ liệu đã thay đổi; hãy xem trước lại.');
            }
            const [foreign] = await connection.query(
                `SELECT 1 FROM folder_sets fs JOIN flashcard_sets s ON s.id = fs.set_id JOIN folders f ON f.id = fs.folder_id
                 WHERE (s.user_id = ? AND f.user_id <> ?) OR (f.user_id = ? AND s.user_id <> ?) LIMIT 1`, [userId, userId, userId, userId]
            );
            if (foreign.length) throw new Error('Có dữ liệu liên kết tài khoản khác; Sensei không thể xóa.');
            const [foreignProgress] = await connection.query(
                `SELECT 1 FROM user_progress p JOIN flashcards c ON c.id = p.card_id
                 JOIN flashcard_sets s ON s.id = c.set_id WHERE s.user_id = ? AND p.user_id <> ? LIMIT 1`, [userId, userId]
            );
            const [foreignScores] = await connection.query(
                `SELECT 1 FROM match_scores m JOIN flashcard_sets s ON s.id = m.set_id
                 WHERE s.user_id = ? AND m.user_id <> ? LIMIT 1`, [userId, userId]
            );
            if (foreignProgress.length || foreignScores.length) throw new Error('Có tiến độ hoặc điểm của tài khoản khác liên kết với bộ thẻ; Sensei không thể xóa.');
            await connection.query('DELETE FROM match_scores WHERE user_id = ?', [userId]);
            await connection.query('DELETE FROM user_progress WHERE user_id = ?', [userId]);
            await connection.query('DELETE FROM search_history WHERE user_id = ?', [userId]);
            await connection.query('DELETE FROM flashcard_sets WHERE user_id = ?', [userId]);
            const [deleted] = await connection.query('DELETE FROM users WHERE id = ?', [userId]);
            if (deleted.affectedRows !== 1) throw new Error('Tài khoản đã thay đổi.');
            await connection.commit();
            return { status: 'confirmed', type: 'delete_account' };
        }
        const results = [];
        for (const step of payload.steps) results.push(await performStep(step, userId, connection));
        await connection.query("UPDATE ai_action_proposals SET status = 'confirmed', completed_at = CURRENT_TIMESTAMP(3) WHERE id = ?", [proposalId]);
        await connection.commit();
        return { status: 'confirmed', type: row.action_type, results };
    } catch (error) {
        await connection.rollback();
        if (error.code || error.sql || error instanceof SyntaxError) throw error;
        throw new ActionStateError(409, error.message);
    } finally {
        connection.release();
    }
}

module.exports = { TYPES, parseAdvancedAction, prepareStep, createAdvancedProposal, publicProposal, listAdvancedProposals, settleAdvancedProposal, uniqueNamed, accountImpact };
