const crypto = require('node:crypto');
const { hasForeignOwnerCue, normalizeForRouting } = require('./aiIntentRouter');

const ACTION_TTL_MS = 5 * 60 * 1000;
const ACTION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cleanActionName(value) {
    return String(value || '')
        .replace(/\s*(?:giúp\s*(?:tôi|mình|em)|giup\s*(?:toi|minh|em)|hộ\s*(?:tôi|mình|em)|ho\s*(?:toi|minh|em)|cho\s*(?:tôi|mình|em)|nhé|nhe|ạ|a)\s*[.!?。！？]*$/iu, '')
        .replace(/^[\s"'“”‘’「」]+|[\s"'“”‘’「」.!?。！？]+$/gu, '')
        .trim();
}

function validName(name, maxLength) {
    return typeof name === 'string' && name.length > 0 && name.length <= maxLength
        && !/[<>\x00-\x1f\x7f]/u.test(name);
}

function validId(value) {
    return Number.isSafeInteger(value) && value > 0;
}

function parseCreateFolder(question) {
    const original = String(question || '').normalize('NFKC').trim();
    const folded = normalizeForRouting(original);
    if (!/(?:thư\s*mục|thu\s*muc|folder)/iu.test(original)) return { supported: false };
    if (!/(?:tạo|tao|lập|lap|khởi tạo|khoi tao|làm hộ|lam ho|làm giúp|lam giup)/iu.test(original)) return { supported: false };
    if (/\b(xoa|sua|doi ten|chuyen|them|luu|cap nhat)\b/u.test(folded)
        || /\b(va|roi|sau do|dong thoi)\b/u.test(folded)
        || /[;\n\r]/u.test(original)
        || /\b(?:cho|cua|thuoc)\s+(?:tai khoan|nguoi dung|ban\s+[a-z0-9])\b/u.test(folded)) {
        return { supported: false };
    }
    const match = original.match(/(?:thư\s*mục|thu\s*muc|folder)\s*(?:mới\s*)?(?:(?:tên|ten|gọi là|goi la|là|la)\s+)?(.+)$/iu);
    if (!match) return { supported: true, needsName: true };
    const name = cleanActionName(match[1]);
    if (!name || /^(?:cho\s*(?:tôi|mình|em)|giúp\s*(?:tôi|mình|em)|hộ\s*(?:tôi|mình|em)|mới|nhé)$/iu.test(name)) {
        return { supported: true, needsName: true };
    }
    if (!validName(name, 100)) return { supported: true, invalidName: true };
    return { supported: true, name };
}

function parseRenameFolder(question) {
    const original = String(question || '').normalize('NFKC').trim();
    const match = original.match(/^(?:(?:hãy|hay|bạn(?: có thể)?|ban(?: co the)?|vui lòng|vui long|làm ơn|lam on|tôi muốn|toi muon|mình muốn|minh muon|em muốn|em muon)\s+)*(?:đổi tên|doi ten)\s+(?:thư\s*mục|thu\s*muc|folder)\s+(.+?)\s+(?:thành|thanh|sang)\s+(.+)$/iu);
    if (!match) return { supported: true, needsDetails: true };
    const oldName = cleanActionName(match[1]);
    const newName = cleanActionName(match[2]);
    if (!oldName || !newName) return { supported: true, needsDetails: true };
    if (!validName(oldName, 100) || !validName(newName, 100)) return { supported: true, invalidName: true };
    return { supported: true, type: 'rename_folder', oldName, newName };
}

function parseAddSetToFolder(question) {
    const original = String(question || '').normalize('NFKC').trim();
    const match = original.match(/^(?:(?:hãy|hay|bạn(?: có thể)?|ban(?: co the)?|vui lòng|vui long|làm ơn|lam on|tôi muốn|toi muon|mình muốn|minh muon|em muốn|em muon)\s+)*(?:thêm|them)\s+(?:bộ\s*thẻ|bo\s*the|bộ\s*flashcard|bo\s*flashcard|flashcard|bộ|bo)\s+(.+?)\s+(?:vào|vao|trong)\s+(?:thư\s*mục|thu\s*muc|folder)\s+(.+)$/iu);
    if (!match) return { supported: true, needsDetails: true };
    const setTitle = cleanActionName(match[1]);
    const folderName = cleanActionName(match[2]);
    if (!setTitle || !folderName) return { supported: true, needsDetails: true };
    if (!validName(setTitle, 255) || !validName(folderName, 100)) return { supported: true, invalidName: true };
    return { supported: true, type: 'add_set_to_folder', setTitle, folderName };
}

function parseDelete(question, type) {
    const original = String(question || '').normalize('NFKC').trim();
    const object = type === 'delete_folder'
        ? '(?:thư\\s*mục|thu\\s*muc|folder)'
        : '(?:bộ\\s*thẻ|bo\\s*the|bộ\\s*flashcard|bo\\s*flashcard|flashcard)';
    const match = original.match(new RegExp(`^(?:(?:hãy|hay|bạn(?: có thể)?|ban(?: co the)?|vui lòng|vui long|làm ơn|lam on|tôi muốn|toi muon|mình muốn|minh muon|em muốn|em muon)\\s+)*(?:xóa|xoá|xoa)\\s+${object}\\s+(.+)$`, 'iu'));
    if (!match) return { supported: true, needsDetails: true };
    const name = cleanActionName(match[1]);
    if (!name) return { supported: true, needsDetails: true };
    if (!validName(name, type === 'delete_folder' ? 100 : 255)) return { supported: true, invalidName: true };
    return type === 'delete_folder'
        ? { supported: true, type, folderName: name }
        : { supported: true, type, setTitle: name };
}

function parseActionRequest(question) {
    const folded = normalizeForRouting(question);
    if (/[;\n\r]/u.test(String(question)) || /\b(va|roi|sau do|dong thoi)\b/u.test(folded)) {
        return { supported: false, reason: 'multiple_actions' };
    }
    if (hasForeignOwnerCue(question)) return { supported: false, reason: 'foreign_account' };
    if (/\bxoa\b/u.test(folded) && /\b(khoi|trong)\s+(thu muc|folder)\b/u.test(folded)) return { supported: false, reason: 'unsupported_action' };
    if (/\bxoa\b.{0,30}\b(thu muc|folder)\b/u.test(folded)) return parseDelete(question, 'delete_folder');
    if (/\bxoa\b.{0,30}\b(bo the|bo flashcard|flashcard)\b/u.test(folded)) return parseDelete(question, 'delete_set');
    if (/\bdoi ten\b.{0,80}\b(thu muc|folder)\b/u.test(folded)) return parseRenameFolder(question);
    if (/\bthem\b.{0,120}\b(bo|flashcard)\b.{0,150}\b(thu muc|folder)\b/u.test(folded)) return parseAddSetToFolder(question);
    const create = parseCreateFolder(question);
    return create.name ? { ...create, type: 'create_folder' } : create;
}

function validCount(value) {
    return Number.isSafeInteger(value) && value >= 0;
}

async function folderImpact(db, folderId) {
    const [[row]] = await db.query('SELECT COUNT(*) AS linkedSets FROM folder_sets WHERE folder_id = ?', [folderId]);
    return { linkedSets: Number(row.linkedSets) };
}

async function setImpact(db, setId) {
    const [[cards]] = await db.query('SELECT COUNT(*) AS n FROM flashcards WHERE set_id = ?', [setId]);
    const [[links]] = await db.query('SELECT COUNT(*) AS n FROM folder_sets WHERE set_id = ?', [setId]);
    const [[progress]] = await db.query('SELECT COUNT(*) AS n FROM user_progress WHERE card_id IN (SELECT id FROM flashcards WHERE set_id = ?)', [setId]);
    const [[scores]] = await db.query('SELECT COUNT(*) AS n FROM match_scores WHERE set_id = ?', [setId]);
    return { cards: Number(cards.n), linkedFolders: Number(links.n), progressRows: Number(progress.n), scoreRows: Number(scores.n) };
}

async function hasForeignDependencies(db, type, targetId, userId) {
    if (type === 'delete_folder') {
        const [rows] = await db.query(
            'SELECT 1 FROM folder_sets fs JOIN flashcard_sets s ON s.id = fs.set_id WHERE fs.folder_id = ? AND s.user_id <> ? LIMIT 1',
            [targetId, userId]
        );
        return rows.length > 0;
    }
    const [foreignLinks] = await db.query(
        'SELECT 1 FROM folder_sets fs JOIN folders f ON f.id = fs.folder_id WHERE fs.set_id = ? AND f.user_id <> ? LIMIT 1',
        [targetId, userId]
    );
    const [foreignProgress] = await db.query(
        'SELECT 1 FROM user_progress up JOIN flashcards c ON c.id = up.card_id WHERE c.set_id = ? AND up.user_id <> ? LIMIT 1',
        [targetId, userId]
    );
    const [foreignScores] = await db.query(
        'SELECT 1 FROM match_scores WHERE set_id = ? AND user_id <> ? LIMIT 1',
        [targetId, userId]
    );
    return foreignLinks.length > 0 || foreignProgress.length > 0 || foreignScores.length > 0;
}

async function lockDeletionDependents(connection, type, targetId) {
    if (type === 'delete_folder') {
        await connection.query('SELECT folder_id, set_id FROM folder_sets WHERE folder_id = ? FOR UPDATE', [targetId]);
        return;
    }
    await connection.query('SELECT id FROM flashcards WHERE set_id = ? FOR UPDATE', [targetId]);
    await connection.query('SELECT up.id FROM user_progress up JOIN flashcards c ON c.id = up.card_id WHERE c.set_id = ? FOR UPDATE', [targetId]);
    await connection.query('SELECT id FROM match_scores WHERE set_id = ? FOR UPDATE', [targetId]);
    await connection.query('SELECT folder_id, set_id FROM folder_sets WHERE set_id = ? FOR UPDATE', [targetId]);
}

function sameImpact(left, right) {
    return Object.keys(left).every((key) => left[key] === right[key]);
}

function deletionCard(type, payload, id, expiresAt) {
    return type === 'delete_folder'
        ? { id, type, title: 'Xóa thư mục', folderName: payload.expectedName, impact: payload.impact, requiresTypedConfirmation: true, expiresAt }
        : { id, type, title: 'Xóa bộ thẻ', setTitle: payload.expectedTitle, impact: payload.impact, requiresTypedConfirmation: true, expiresAt };
}

async function createFolderProposal({ userId, name, requestId }) {
    if (!validName(name, 100)) throw new ActionStateError(400, 'Tên thư mục không hợp lệ.');
    const db = require('../config/db');
    const id = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + ACTION_TTL_MS);
    await db.query(
        'INSERT INTO ai_action_proposals (id, user_id, action_type, folder_name, status, request_id, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [id, userId, 'create_folder', name, 'pending', requestId, expiresAt]
    );
    return { id, type: 'create_folder', title: 'Tạo thư mục', folderName: name, expiresAt: expiresAt.toISOString() };
}

class ActionResolutionError extends Error {
    constructor(message) {
        super(message);
        this.name = 'ActionResolutionError';
    }
}

async function createActionProposal({ userId, candidate, requestId }) {
    if (candidate?.type === 'create_folder') {
        return createFolderProposal({ userId, name: candidate.folderName, requestId });
    }
    if (!validId(Number(userId))) throw new ActionStateError(401, 'Cần đăng nhập.');
    const db = require('../config/db');
    const id = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + ACTION_TTL_MS);
    if (candidate?.type === 'delete_folder' || candidate?.type === 'delete_set') {
        const isFolder = candidate.type === 'delete_folder';
        const name = isFolder ? candidate.folderName : candidate.setTitle;
        if (!validName(name, isFolder ? 100 : 255)) throw new ActionStateError(400, 'Tên cần xóa không hợp lệ.');
        const [targets] = isFolder
            ? await db.query('SELECT id, name FROM folders WHERE user_id = ? AND name = ? ORDER BY id LIMIT 2', [userId, name])
            : await db.query('SELECT id, title FROM flashcard_sets WHERE user_id = ? AND title = ? ORDER BY id LIMIT 2', [userId, name]);
        if (targets.length !== 1 || (isFolder ? targets[0].name : targets[0].title) !== name) {
            throw new ActionResolutionError('Không tìm thấy đúng một mục có tên khớp chính xác trong tài khoản của bạn. Hãy dùng tên duy nhất.');
        }
        const targetId = Number(targets[0].id);
        if (await hasForeignDependencies(db, candidate.type, targetId, userId)) {
            throw new ActionResolutionError('Mục này có dữ liệu liên kết thuộc tài khoản khác nên Sensei không thể đề xuất xóa.');
        }
        const impact = isFolder ? await folderImpact(db, targetId) : await setImpact(db, targetId);
        const payload = isFolder
            ? { version: 1, folderId: targetId, expectedName: name, impact }
            : { version: 1, setId: targetId, expectedTitle: name, impact };
        await db.query(
            'INSERT INTO ai_action_proposals (id, user_id, action_type, folder_name, payload_json, status, request_id, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [id, userId, candidate.type, isFolder ? name : '[Bộ thẻ]', JSON.stringify(payload), 'pending', requestId, expiresAt]
        );
        return deletionCard(candidate.type, payload, id, expiresAt.toISOString());
    }
    if (candidate?.type === 'rename_folder') {
        const { oldName, newName } = candidate;
        if (!validName(oldName, 100) || !validName(newName, 100)) throw new ActionStateError(400, 'Tên thư mục không hợp lệ.');
        const [folders] = await db.query('SELECT id, name FROM folders WHERE user_id = ? AND name = ? ORDER BY id LIMIT 2', [userId, oldName]);
        if (folders.length !== 1) throw new ActionResolutionError('Không tìm thấy đúng một thư mục mang tên đó trong tài khoản của bạn. Hãy dùng tên duy nhất.');
        if (folders[0].name === newName) throw new ActionResolutionError('Thư mục đã có tên này.');
        const [nameMatches] = await db.query('SELECT id FROM folders WHERE user_id = ? AND name = ? AND id <> ? LIMIT 1', [userId, newName, folders[0].id]);
        if (nameMatches.length) throw new ActionResolutionError('Tên mới đã được dùng cho một thư mục khác trong tài khoản của bạn.');
        const payload = { version: 1, folderId: Number(folders[0].id), expectedName: folders[0].name, newName };
        await db.query(
            'INSERT INTO ai_action_proposals (id, user_id, action_type, folder_name, payload_json, status, request_id, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [id, userId, 'rename_folder', newName, JSON.stringify(payload), 'pending', requestId, expiresAt]
        );
        return { id, type: 'rename_folder', title: 'Đổi tên thư mục', oldName: payload.expectedName, newName, expiresAt: expiresAt.toISOString() };
    }
    if (candidate?.type === 'add_set_to_folder') {
        const { setTitle, folderName } = candidate;
        if (!validName(setTitle, 255) || !validName(folderName, 100)) throw new ActionStateError(400, 'Tên bộ thẻ hoặc thư mục không hợp lệ.');
        const [folders] = await db.query('SELECT id, name FROM folders WHERE user_id = ? AND name = ? ORDER BY id LIMIT 2', [userId, folderName]);
        const [sets] = await db.query('SELECT id, title FROM flashcard_sets WHERE user_id = ? AND title = ? ORDER BY id LIMIT 2', [userId, setTitle]);
        if (folders.length !== 1 || sets.length !== 1) {
            throw new ActionResolutionError('Không tìm thấy đúng một bộ thẻ và một thư mục theo tên trong tài khoản của bạn. Hãy dùng tên duy nhất.');
        }
        const payload = {
            version: 1,
            folderId: Number(folders[0].id), expectedFolderName: folders[0].name,
            setId: Number(sets[0].id), expectedSetTitle: sets[0].title
        };
        const [links] = await db.query('SELECT 1 FROM folder_sets WHERE folder_id = ? AND set_id = ? LIMIT 1', [payload.folderId, payload.setId]);
        if (links.length) throw new ActionResolutionError('Bộ thẻ này đã nằm trong thư mục.');
        await db.query(
            'INSERT INTO ai_action_proposals (id, user_id, action_type, folder_name, payload_json, status, request_id, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [id, userId, 'add_set_to_folder', payload.expectedFolderName, JSON.stringify(payload), 'pending', requestId, expiresAt]
        );
        return { id, type: 'add_set_to_folder', title: 'Thêm bộ thẻ vào thư mục', folderName: payload.expectedFolderName, setTitle: payload.expectedSetTitle, expiresAt: expiresAt.toISOString() };
    }
    throw new ActionStateError(400, 'Loại hành động không được hỗ trợ.');
}

class ActionStateError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function decodePayload(proposal) {
    let payload = proposal.payload_json;
    try {
        if (typeof payload === 'string') payload = JSON.parse(payload);
    } catch {
        return null;
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) || payload.version !== 1) return null;
    const keys = Object.keys(payload).sort().join(',');
    if (proposal.action_type === 'rename_folder') {
        return keys === 'expectedName,folderId,newName,version'
            && validId(payload.folderId) && validName(payload.expectedName, 100) && validName(payload.newName, 100)
            && payload.newName === proposal.folder_name ? payload : null;
    }
    if (proposal.action_type === 'add_set_to_folder') {
        return keys === 'expectedFolderName,expectedSetTitle,folderId,setId,version'
            && validId(payload.folderId) && validId(payload.setId)
            && validName(payload.expectedFolderName, 100) && validName(payload.expectedSetTitle, 255)
            && payload.expectedFolderName === proposal.folder_name ? payload : null;
    }
    if (proposal.action_type === 'delete_folder') {
        return keys === 'expectedName,folderId,impact,version'
            && validId(payload.folderId) && validName(payload.expectedName, 100)
            && payload.expectedName === proposal.folder_name
            && Object.keys(payload.impact || {}).sort().join(',') === 'linkedSets'
            && validCount(payload.impact.linkedSets) ? payload : null;
    }
    if (proposal.action_type === 'delete_set') {
        return keys === 'expectedTitle,impact,setId,version'
            && validId(payload.setId) && validName(payload.expectedTitle, 255)
            && proposal.folder_name === '[Bộ thẻ]'
            && Object.keys(payload.impact || {}).sort().join(',') === 'cards,linkedFolders,progressRows,scoreRows'
            && Object.values(payload.impact).every(validCount) ? payload : null;
    }
    return null;
}

function confirmedResult(proposal) {
    if (proposal.action_type === 'delete_folder' || proposal.action_type === 'delete_set') {
        const payload = decodePayload(proposal);
        if (!payload) throw new ActionStateError(409, 'Kết quả đề xuất không hợp lệ.');
        return proposal.action_type === 'delete_folder'
            ? { status: 'confirmed', type: 'delete_folder', folderId: payload.folderId, folderName: payload.expectedName, impact: payload.impact }
            : { status: 'confirmed', type: 'delete_set', setId: payload.setId, setTitle: payload.expectedTitle, impact: payload.impact };
    }
    if (!validId(Number(proposal.result_folder_id))) throw new ActionStateError(409, 'Kết quả đề xuất không hợp lệ.');
    if (proposal.action_type === 'create_folder') {
        return { status: 'confirmed', type: 'create_folder', folderId: proposal.result_folder_id, folderName: proposal.folder_name };
    }
    const payload = decodePayload(proposal);
    if (!payload) throw new ActionStateError(409, 'Nội dung đề xuất không còn hợp lệ.');
    if (proposal.action_type === 'rename_folder') {
        return { status: 'confirmed', type: 'rename_folder', folderId: payload.folderId, folderName: payload.newName };
    }
    if (proposal.action_type === 'add_set_to_folder') {
        return { status: 'confirmed', type: 'add_set_to_folder', folderId: payload.folderId, folderName: payload.expectedFolderName, setId: payload.setId, setTitle: payload.expectedSetTitle };
    }
    throw new ActionStateError(409, 'Loại hành động không hợp lệ.');
}

async function listPendingProposals({ userId }) {
    if (!validId(Number(userId))) throw new ActionStateError(401, 'Cần đăng nhập.');
    const db = require('../config/db');
    const [rows] = await db.query(
        `SELECT id, action_type, folder_name, payload_json, expires_at
         FROM ai_action_proposals
         WHERE user_id = ? AND status = 'pending' AND expires_at > ?
         ORDER BY created_at DESC LIMIT 10`,
        [userId, new Date()]
    );
    return rows.reverse().map((proposal) => {
        const base = { id: proposal.id, type: proposal.action_type, expiresAt: new Date(proposal.expires_at).toISOString() };
        if (proposal.action_type === 'create_folder' && validName(proposal.folder_name, 100)) {
            return { ...base, title: 'Tạo thư mục', folderName: proposal.folder_name };
        }
        const payload = decodePayload(proposal);
        if (!payload) return null;
        if (proposal.action_type === 'rename_folder') {
            return { ...base, title: 'Đổi tên thư mục', oldName: payload.expectedName, newName: payload.newName };
        }
        if (proposal.action_type === 'add_set_to_folder') {
            return { ...base, title: 'Thêm bộ thẻ vào thư mục', folderName: payload.expectedFolderName, setTitle: payload.expectedSetTitle };
        }
        if (proposal.action_type === 'delete_folder' || proposal.action_type === 'delete_set') {
            return deletionCard(proposal.action_type, payload, proposal.id, base.expiresAt);
        }
        return null;
    }).filter(Boolean);
}

async function settleProposal({ proposalId, userId, decision, confirmationText }) {
    if (!ACTION_ID.test(String(proposalId || '')) || !['confirm', 'cancel'].includes(decision)) {
        throw new ActionStateError(400, 'Đề xuất hoặc lựa chọn không hợp lệ.');
    }
    const connection = await require('../config/db').getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.query(
            'SELECT id, action_type, folder_name, payload_json, status, result_folder_id, expires_at FROM ai_action_proposals WHERE id = ? AND user_id = ? FOR UPDATE',
            [proposalId, userId]
        );
        const proposal = rows[0];
        if (!proposal) throw new ActionStateError(404, 'Không tìm thấy đề xuất của tài khoản này.');
        if (proposal.status === 'confirmed' && decision === 'confirm') {
            const result = confirmedResult(proposal);
            await connection.commit();
            return result;
        }
        if (proposal.status === 'cancelled' && decision === 'cancel') {
            await connection.commit();
            return { status: 'cancelled' };
        }
        if (proposal.status !== 'pending') throw new ActionStateError(409, 'Đề xuất này đã kết thúc.');
        if (new Date(proposal.expires_at).getTime() <= Date.now()) {
            await connection.query('UPDATE ai_action_proposals SET status = ?, completed_at = CURRENT_TIMESTAMP(3) WHERE id = ?', ['expired', proposalId]);
            await connection.commit();
            return { status: 'expired' };
        }
        if (decision === 'cancel') {
            await connection.query('UPDATE ai_action_proposals SET status = ?, completed_at = CURRENT_TIMESTAMP(3) WHERE id = ?', ['cancelled', proposalId]);
            await connection.commit();
            return { status: 'cancelled' };
        }
        if (proposal.action_type === 'delete_folder' || proposal.action_type === 'delete_set') {
            const payload = decodePayload(proposal);
            if (!payload) throw new ActionStateError(409, 'Nội dung đề xuất không còn hợp lệ.');
            const isFolder = proposal.action_type === 'delete_folder';
            const expected = isFolder ? payload.expectedName : payload.expectedTitle;
            if (typeof confirmationText !== 'string' || confirmationText.trim() !== expected) {
                throw new ActionStateError(400, 'Hãy nhập lại chính xác tên mục cần xóa trước khi xác nhận.');
            }
            const [targets] = isFolder
                ? await connection.query('SELECT id, name FROM folders WHERE id = ? AND user_id = ? FOR UPDATE', [payload.folderId, userId])
                : await connection.query('SELECT id, title FROM flashcard_sets WHERE id = ? AND user_id = ? FOR UPDATE', [payload.setId, userId]);
            const currentName = targets.length === 1 && (isFolder ? targets[0].name : targets[0].title) === expected;
            if (currentName) await lockDeletionDependents(connection, proposal.action_type, isFolder ? payload.folderId : payload.setId);
            const impact = currentName
                ? (isFolder ? await folderImpact(connection, payload.folderId) : await setImpact(connection, payload.setId))
                : null;
            if (!currentName || !sameImpact(impact, payload.impact)
                || await hasForeignDependencies(connection, proposal.action_type, isFolder ? payload.folderId : payload.setId, userId)) {
                await connection.query('UPDATE ai_action_proposals SET status = ?, completed_at = CURRENT_TIMESTAMP(3) WHERE id = ?', ['invalidated', proposalId]);
                await connection.commit();
                return { status: 'invalidated', type: proposal.action_type };
            }
            const [deleted] = isFolder
                ? await connection.query('DELETE FROM folders WHERE id = ? AND user_id = ? AND name = ?', [payload.folderId, userId, expected])
                : await connection.query('DELETE FROM flashcard_sets WHERE id = ? AND user_id = ? AND title = ?', [payload.setId, userId, expected]);
            if (deleted.affectedRows !== 1) throw new ActionStateError(409, 'Mục cần xóa đã thay đổi.');
            await connection.query(
                'UPDATE ai_action_proposals SET status = ?, result_folder_id = ?, completed_at = CURRENT_TIMESTAMP(3) WHERE id = ?',
                ['confirmed', isFolder ? payload.folderId : null, proposalId]
            );
            await connection.commit();
            return confirmedResult(proposal);
        }
        if (proposal.action_type === 'rename_folder' || proposal.action_type === 'add_set_to_folder') {
            const payload = decodePayload(proposal);
            if (!payload) throw new ActionStateError(409, 'Nội dung đề xuất không còn hợp lệ.');
            const [folders] = await connection.query('SELECT id, name FROM folders WHERE id = ? AND user_id = ? FOR UPDATE', [payload.folderId, userId]);
            const expectedName = proposal.action_type === 'rename_folder' ? payload.expectedName : payload.expectedFolderName;
            let current = folders.length === 1 && folders[0].name === expectedName;
            if (proposal.action_type === 'add_set_to_folder' && current) {
                const [sets] = await connection.query('SELECT id, title FROM flashcard_sets WHERE id = ? AND user_id = ? FOR UPDATE', [payload.setId, userId]);
                current = sets.length === 1 && sets[0].title === payload.expectedSetTitle;
            }
            if (!current) {
                await connection.query('UPDATE ai_action_proposals SET status = ?, completed_at = CURRENT_TIMESTAMP(3) WHERE id = ?', ['invalidated', proposalId]);
                await connection.commit();
                return { status: 'invalidated', type: proposal.action_type };
            }
            if (proposal.action_type === 'rename_folder') {
                const [nameMatches] = await connection.query('SELECT id FROM folders WHERE user_id = ? AND name = ? AND id <> ? LIMIT 1 FOR UPDATE', [userId, payload.newName, payload.folderId]);
                if (nameMatches.length) {
                    await connection.query('UPDATE ai_action_proposals SET status = ?, completed_at = CURRENT_TIMESTAMP(3) WHERE id = ?', ['invalidated', proposalId]);
                    await connection.commit();
                    return { status: 'invalidated', type: proposal.action_type };
                }
                const [updated] = await connection.query('UPDATE folders SET name = ? WHERE id = ? AND user_id = ? AND name = ?', [payload.newName, payload.folderId, userId, payload.expectedName]);
                if (updated.affectedRows !== 1) throw new ActionStateError(409, 'Thư mục đã thay đổi.');
            } else {
                await connection.query('INSERT IGNORE INTO folder_sets (folder_id, set_id) VALUES (?, ?)', [payload.folderId, payload.setId]);
            }
            await connection.query(
                'UPDATE ai_action_proposals SET status = ?, result_folder_id = ?, completed_at = CURRENT_TIMESTAMP(3) WHERE id = ?',
                ['confirmed', payload.folderId, proposalId]
            );
            await connection.commit();
            return confirmedResult({ ...proposal, result_folder_id: payload.folderId });
        }
        // Create-folder remains the only other allowed write.
        if (proposal.action_type !== 'create_folder' || !validName(proposal.folder_name, 100)) {
            throw new ActionStateError(409, 'Nội dung đề xuất không còn hợp lệ.');
        }
        const [created] = await connection.query('INSERT INTO folders (user_id, name) VALUES (?, ?)', [userId, proposal.folder_name]);
        await connection.query(
            'UPDATE ai_action_proposals SET status = ?, result_folder_id = ?, completed_at = CURRENT_TIMESTAMP(3) WHERE id = ?',
            ['confirmed', created.insertId, proposalId]
        );
        await connection.commit();
        return confirmedResult({ ...proposal, result_folder_id: created.insertId });
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

module.exports = {
    ACTION_TTL_MS, ActionStateError, ActionResolutionError,
    parseCreateFolder, parseRenameFolder, parseAddSetToFolder, parseActionRequest,
    createFolderProposal, createActionProposal, listPendingProposals, settleProposal
};
