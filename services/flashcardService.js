const { GRADES, DAY, schedule, preview, dayStart } = require('./flashcardReview');

class FlashcardInputError extends Error {
    constructor(message) {
        super(message);
        this.name = 'FlashcardInputError';
        this.status = 400;
    }
}

class FlashcardAccessError extends Error {
    constructor() {
        super('Bạn không có quyền truy cập bộ thẻ này.');
        this.name = 'FlashcardAccessError';
        this.status = 403;
    }
}

class FlashcardNotFoundError extends Error {
    constructor() {
        super('Không tìm thấy bộ thẻ công khai này.');
        this.name = 'FlashcardNotFoundError';
        this.status = 404;
    }
}

class FlashcardConflictError extends Error {
    constructor(message) {
        super(message);
        this.name = 'FlashcardConflictError';
        this.status = 409;
    }
}

const PUBLIC_PAGE_SIZE = 20;
const REPORT_REASONS = ['spam', 'inappropriate', 'copyright', 'other'];
const escapeLike = (term) => term.replace(/[!%_]/g, '!$&');

function positiveId(value, field) {
    const clean = typeof value === 'number' ? String(value) : value;
    if (typeof clean !== 'string' || !/^[1-9]\d*$/.test(clean)) {
        throw new FlashcardInputError(`${field} không hợp lệ.`);
    }
    const id = Number(clean);
    if (!Number.isSafeInteger(id)) throw new FlashcardInputError(`${field} không hợp lệ.`);
    return id;
}

function normalizeTitle(title, fallback) {
    if (title === undefined || title === null || title === '') return fallback;
    if (typeof title !== 'string' || !title.trim() || title.trim().length > 255) {
        throw new FlashcardInputError('Tiêu đề bộ thẻ không hợp lệ.');
    }
    return title.trim();
}

function normalizeCards(cards, allowEmpty) {
    if (!Array.isArray(cards) || (!allowEmpty && cards.length === 0)) {
        throw new FlashcardInputError('Bộ thẻ trống hoặc danh sách thẻ không hợp lệ.');
    }
    const ids = new Set();
    return cards.map((card) => {
        if (!card || typeof card !== 'object' || Array.isArray(card)) {
            throw new FlashcardInputError('Nội dung thẻ không hợp lệ.');
        }
        const id = card.id === undefined || card.id === null || card.id === ''
            ? null
            : positiveId(card.id, 'ID thẻ');
        if (id !== null) {
            if (ids.has(id)) throw new FlashcardInputError('Danh sách có ID thẻ trùng lặp.');
            ids.add(id);
        }
        const frontHTML = card.frontHTML ?? '';
        const backHTML = card.backHTML ?? '';
        if (typeof frontHTML !== 'string' || typeof backHTML !== 'string') {
            throw new FlashcardInputError('Nội dung thẻ phải là văn bản.');
        }
        return { id, frontHTML, backHTML };
    });
}

// the database lacks a column this code knows about (a migration not run yet)
const missingColumn = error => error?.code === 'ER_BAD_FIELD_ERROR' || error?.errno === 1054;

async function inTransaction(database, operation) {
    const connection = await database.getConnection();
    let begun = false;
    try {
        await connection.beginTransaction();
        begun = true;
        const result = await operation(connection);
        await connection.commit();
        return result;
    } catch (error) {
        if (begun) {
            try { await connection.rollback(); } catch (rollbackError) { error.rollbackError = rollbackError; }
        }
        throw error;
    } finally {
        connection.release();
    }
}

function createFlashcardService({ db, now = Date.now } = {}) {
    // whether user_progress has srs_prev / srs_prev_at (migrations/2026-12-03): null until the first grade finds out
    let regradeColumns = null;
    let database = db;
    const getDatabase = () => {
        if (!database) database = require('../config/db');
        return database;
    };

    async function assertOwnedSet(setId, userId, queryable = getDatabase(), lock = false) {
        const [rows] = await queryable.query(
            `SELECT id FROM flashcard_sets WHERE id = ? AND user_id = ?${lock ? ' FOR UPDATE' : ''}`,
            [positiveId(setId, 'ID bộ thẻ'), positiveId(userId, 'ID người dùng')]
        );
        if (!rows || rows.length === 0) throw new FlashcardAccessError();
    }

    async function assertOwnedCard(cardId, userId) {
        const [rows] = await getDatabase().query(
            `SELECT f.id FROM flashcards AS f
             JOIN flashcard_sets AS s ON s.id = f.set_id
             WHERE f.id = ? AND s.user_id = ?`,
            [positiveId(cardId, 'ID thẻ'), positiveId(userId, 'ID người dùng')]
        );
        if (!rows || rows.length === 0) throw new FlashcardAccessError();
    }

    return {
        assertOwnedSet,
        assertOwnedCard,

        async getCardsForStudy({ setId, userId, filter }) {
            const ownerId = positiveId(userId, 'ID người dùng');
            const ownedSetId = positiveId(setId, 'ID bộ thẻ');
            await assertOwnedSet(ownedSetId, ownerId);
            let sql = `SELECT f.id, f.front_html AS frontHTML, f.back_html AS backHTML,
                              up.is_known, IFNULL(up.is_starred, 0) AS is_starred, f.order_index
                       FROM flashcards AS f
                       JOIN flashcard_sets AS s ON s.id = f.set_id AND s.user_id = ?
                       LEFT JOIN user_progress AS up ON up.card_id = f.id AND up.user_id = ?
                       WHERE f.set_id = ?`;
            if (filter === 'starred') sql += ' AND up.is_starred = 1';
            else if (filter === 'learning') sql += ' AND (up.is_known = 0 OR up.is_known IS NULL)';
            else if (filter === 'known') sql += ' AND up.is_known = 1';
            sql += ' ORDER BY IFNULL(up.is_known, 0) ASC, f.order_index ASC, f.id ASC';
            const [rows] = await getDatabase().query(sql, [ownerId, ownerId, ownedSetId]);
            return rows;
        },

        async getCardsForManage({ setId, userId }) {
            const ownerId = positiveId(userId, 'ID người dùng');
            const ownedSetId = positiveId(setId, 'ID bộ thẻ');
            await assertOwnedSet(ownedSetId, ownerId);
            const [rows] = await getDatabase().query(
                `SELECT f.id, f.front_html AS frontHTML, f.back_html AS backHTML,
                        IFNULL(up.is_known, 0) AS is_known,
                        IFNULL(up.is_starred, 0) AS is_starred, f.order_index
                 FROM flashcards AS f
                 JOIN flashcard_sets AS s ON s.id = f.set_id AND s.user_id = ?
                 LEFT JOIN user_progress AS up ON up.card_id = f.id AND up.user_id = ?
                 WHERE f.set_id = ?
                 ORDER BY f.order_index ASC, f.id ASC`,
                [ownerId, ownerId, ownedSetId]
            );
            return rows;
        },

        async createSet({ userId, title, cards }) {
            const ownerId = positiveId(userId, 'ID người dùng');
            const safeTitle = normalizeTitle(title, 'Bộ thẻ chưa đặt tên');
            const safeCards = normalizeCards(cards, false);
            if (safeCards.some((card) => card.id !== null)) {
                throw new FlashcardInputError('Thẻ mới không được mang ID có sẵn.');
            }
            return inTransaction(getDatabase(), async (connection) => {
                const [setResult] = await connection.query(
                    'INSERT INTO flashcard_sets (user_id, title) VALUES (?, ?)',
                    [ownerId, safeTitle]
                );
                const setId = setResult.insertId;
                await connection.query(
                    'INSERT INTO flashcards (set_id, front_html, back_html) VALUES ?',
                    [safeCards.map((card) => [setId, card.frontHTML, card.backHTML])]
                );
                return setId;
            });
        },

        async updateSet({ setId, userId, title, cards }) {
            const ownerId = positiveId(userId, 'ID người dùng');
            const ownedSetId = positiveId(setId, 'ID bộ thẻ');
            const safeTitle = normalizeTitle(title, null);
            const safeCards = normalizeCards(cards, true);
            const retainedIds = safeCards.filter((card) => card.id !== null).map((card) => card.id);

            return inTransaction(getDatabase(), async (connection) => {
                await assertOwnedSet(ownedSetId, ownerId, connection, true);
                if (retainedIds.length > 0) {
                    const placeholders = retainedIds.map(() => '?').join(',');
                    const [rows] = await connection.query(
                        `SELECT id FROM flashcards WHERE set_id = ? AND id IN (${placeholders})`,
                        [ownedSetId, ...retainedIds]
                    );
                    if (!rows || rows.length !== retainedIds.length) throw new FlashcardAccessError();
                }
                if (safeTitle !== null) {
                    await connection.query(
                        'UPDATE flashcard_sets SET title = ? WHERE id = ? AND user_id = ?',
                        [safeTitle, ownedSetId, ownerId]
                    );
                }
                if (retainedIds.length > 0) {
                    const placeholders = retainedIds.map(() => '?').join(',');
                    await connection.query(
                        `DELETE FROM flashcards WHERE set_id = ? AND id NOT IN (${placeholders})`,
                        [ownedSetId, ...retainedIds]
                    );
                } else {
                    await connection.query('DELETE FROM flashcards WHERE set_id = ?', [ownedSetId]);
                }
                for (let index = 0; index < safeCards.length; index += 1) {
                    const card = safeCards[index];
                    if (card.id !== null) {
                        await connection.query(
                            'UPDATE flashcards SET front_html = ?, back_html = ?, order_index = ? WHERE id = ? AND set_id = ?',
                            [card.frontHTML, card.backHTML, index, card.id, ownedSetId]
                        );
                    } else {
                        await connection.query(
                            'INSERT INTO flashcards (set_id, front_html, back_html, order_index) VALUES (?, ?, ?, ?)',
                            [ownedSetId, card.frontHTML, card.backHTML, index]
                        );
                    }
                }
            });
        },

        async deleteSet({ setId, userId }) {
            const [result] = await getDatabase().query(
                'DELETE FROM flashcard_sets WHERE id = ? AND user_id = ?',
                [positiveId(setId, 'ID bộ thẻ'), positiveId(userId, 'ID người dùng')]
            );
            // The schema cascades to flashcards, progress and folder links.
            if (!result || result.affectedRows !== 1) throw new FlashcardAccessError();
        },

        async updateProgress({ cardId, userId, isKnown }) {
            if (![0, 1, null].includes(isKnown)) {
                throw new FlashcardInputError('Trạng thái học không hợp lệ.');
            }
            const ownerId = positiveId(userId, 'ID người dùng');
            const ownedCardId = positiveId(cardId, 'ID thẻ');
            await inTransaction(getDatabase(), async (connection) => {
                const [cards] = await connection.query(
                    `SELECT f.set_id FROM flashcards f JOIN flashcard_sets s ON s.id = f.set_id
                     WHERE f.id = ? AND s.user_id = ? FOR UPDATE`,
                    [ownedCardId, ownerId]
                );
                if (cards.length !== 1) throw new FlashcardAccessError();
                await connection.query(
                    `INSERT INTO user_progress (user_id, card_id, is_known)
                     VALUES (?, ?, ?)
                     ON DUPLICATE KEY UPDATE is_known = VALUES(is_known), last_reviewed = CURRENT_TIMESTAMP`,
                    [ownerId, ownedCardId, isKnown]
                );
                // A card enters the review schedule the first time it is studied: still learning → due now,
                // known → tomorrow. Later swipes leave the schedule to the review page.
                if (isKnown !== null) {
                    const first = isKnown === 1 ? schedule({}, 'good', now()) : { interval: 0, reps: 0, due: now() };
                    await connection.query(
                        `UPDATE user_progress SET srs_interval = ?, srs_reps = ?, srs_due = ?
                         WHERE user_id = ? AND card_id = ? AND srs_due IS NULL`,
                        [first.interval, first.reps, first.due, ownerId, ownedCardId]
                    );
                }
                await connection.query(
                    'INSERT INTO ai_study_events (user_id, set_id, card_id, activity_type) VALUES (?, ?, ?, ?)',
                    [ownerId, cards[0].set_id, ownedCardId, 'card_progress']
                );
            });
        },

        // Cards due for review across the user's sets, oldest due first, with what each grade would schedule.
        async reviewQueue({ userId, limit = 50 }) {
            const ownerId = positiveId(userId, 'ID người dùng');
            const size = Number(limit);
            if (!Number.isSafeInteger(size) || size < 0 || size > 100) throw new FlashcardInputError('Số thẻ cần lấy không hợp lệ.');
            const at = now();
            const owned = `FROM user_progress AS up
                 JOIN flashcards AS f ON f.id = up.card_id
                 JOIN flashcard_sets AS s ON s.id = f.set_id AND s.user_id = up.user_id
                 WHERE up.user_id = ? AND up.srs_due IS NOT NULL`;
            const [[counts]] = await getDatabase().query(
                `SELECT COUNT(CASE WHEN up.srs_due <= ? THEN 1 END) AS due,
                        COUNT(CASE WHEN up.srs_due > ? AND up.srs_due < ? THEN 1 END) AS tomorrow ${owned}`,
                [at, at, dayStart(at) + 2 * DAY, ownerId]
            );
            const [rows] = size === 0 ? [[]] : await getDatabase().query(
                `SELECT f.id, f.set_id AS setId, s.title AS setTitle, f.front_html AS frontHTML, f.back_html AS backHTML,
                        up.srs_interval AS \`interval\`, up.srs_ease AS ease, up.srs_reps AS reps, up.srs_lapses AS lapses
                 ${owned} AND up.srs_due <= ?
                 ORDER BY up.srs_due, f.id LIMIT ?`,
                [ownerId, at, size]
            );
            return {
                due: Number(counts?.due ?? 0), tomorrow: Number(counts?.tomorrow ?? 0),
                cards: rows.map(({ interval, ease, reps, lapses, ...card }) => ({ ...card, next: preview({ interval, ease, reps, lapses }, at) }))
            };
        },

        async reviewCard({ cardId, userId, grade }) {
            if (!GRADES.includes(grade)) throw new FlashcardInputError('Mức nhớ không hợp lệ.');
            const ownerId = positiveId(userId, 'ID người dùng');
            const ownedCardId = positiveId(cardId, 'ID thẻ');
            return inTransaction(getDatabase(), async (connection) => {
                const [rows] = await connection.query(
                    `SELECT f.set_id AS setId, up.srs_interval AS \`interval\`, up.srs_ease AS ease, up.srs_reps AS reps, up.srs_lapses AS lapses,
                            up.srs_due AS due, up.is_known AS known
                     FROM user_progress AS up
                     JOIN flashcards AS f ON f.id = up.card_id
                     JOIN flashcard_sets AS s ON s.id = f.set_id AND s.user_id = up.user_id
                     WHERE up.user_id = ? AND up.card_id = ? AND up.srs_due IS NOT NULL FOR UPDATE`,
                    [ownerId, ownedCardId]
                );
                if (rows.length !== 1) throw new FlashcardAccessError();
                const { setId, due, known, ...state } = rows[0];
                const at = now();
                const next = schedule(state, grade, at);
                // the schedule as it was before this answer, so the learner can change the grade later the same day
                const before = JSON.stringify({ ...state, due: Number(due), known });
                const values = [next.interval, next.ease, next.reps, next.lapses, next.due, grade === 'again' ? 0 : 1];
                const saveWithout = () => connection.query(
                    `UPDATE user_progress
                     SET srs_interval = ?, srs_ease = ?, srs_reps = ?, srs_lapses = ?, srs_due = ?,
                         is_known = ?, last_reviewed = CURRENT_TIMESTAMP
                     WHERE user_id = ? AND card_id = ?`,
                    [...values, ownerId, ownedCardId]
                );
                if (regradeColumns === false) await saveWithout();
                else {
                    try {
                        await connection.query(
                            `UPDATE user_progress
                             SET srs_interval = ?, srs_ease = ?, srs_reps = ?, srs_lapses = ?, srs_due = ?,
                                 is_known = ?, srs_prev = ?, srs_prev_at = ?, last_reviewed = CURRENT_TIMESTAMP
                             WHERE user_id = ? AND card_id = ?`,
                            [...values, before, at, ownerId, ownedCardId]
                        );
                        regradeColumns = true;
                    } catch (error) {
                        // a database without migrations/2026-12-03_flashcard_regrade.sql: grading must still work
                        if (!missingColumn(error)) throw error;
                        regradeColumns = false;
                        console.warn('user_progress has no srs_prev/srs_prev_at: run migrations/2026-12-03_flashcard_regrade.sql to allow regrading.');
                        await saveWithout();
                    }
                }
                await connection.query(
                    'INSERT INTO ai_study_events (user_id, set_id, card_id, activity_type) VALUES (?, ?, ?, ?)',
                    [ownerId, setId, ownedCardId, 'card_review']
                );
                // next: what each grade would give now, for a forgotten card shown again in this session.
                return { interval: next.interval, due: next.due, next: preview(next, now()) };
            });
        },

        // Change the grade of a card answered earlier today: the schedule is worked out again from the state it had
        // before that answer, at the time of that answer, so changing a grade never stacks one review on another.
        async regradeCard({ cardId, userId, grade }) {
            if (!GRADES.includes(grade)) throw new FlashcardInputError('Mức nhớ không hợp lệ.');
            const ownerId = positiveId(userId, 'ID người dùng');
            const ownedCardId = positiveId(cardId, 'ID thẻ');
            return inTransaction(getDatabase(), async (connection) => {
                if (regradeColumns === false) throw new FlashcardInputError('Máy chủ chưa hỗ trợ chấm lại thẻ.');
                const [rows] = await connection.query(
                    `SELECT up.srs_prev AS prev, up.srs_prev_at AS prevAt
                     FROM user_progress AS up
                     JOIN flashcards AS f ON f.id = up.card_id
                     JOIN flashcard_sets AS s ON s.id = f.set_id AND s.user_id = up.user_id
                     WHERE up.user_id = ? AND up.card_id = ? AND up.srs_prev IS NOT NULL FOR UPDATE`,
                    [ownerId, ownedCardId]
                ).catch(error => {
                    if (!missingColumn(error)) throw error;
                    regradeColumns = false;
                    throw new FlashcardInputError('Máy chủ chưa hỗ trợ chấm lại thẻ.');
                });
                if (rows.length !== 1) throw new FlashcardAccessError();
                const at = Number(rows[0].prevAt);
                if (!Number.isSafeInteger(at) || at < dayStart(now())) throw new FlashcardInputError('Chỉ chấm lại được thẻ đã ôn trong hôm nay.');
                const before = typeof rows[0].prev === 'string' ? JSON.parse(rows[0].prev) : rows[0].prev;
                const { interval, ease, reps, lapses } = before;
                const next = schedule({ interval, ease, reps, lapses }, grade, at);
                await connection.query(
                    `UPDATE user_progress
                     SET srs_interval = ?, srs_ease = ?, srs_reps = ?, srs_lapses = ?, srs_due = ?, is_known = ?
                     WHERE user_id = ? AND card_id = ?`,
                    [next.interval, next.ease, next.reps, next.lapses, next.due, grade === 'again' ? 0 : 1, ownerId, ownedCardId]
                );
                return { interval: next.interval, due: next.due, next: preview(next, now()) };
            });
        },

        async setStar({ cardId, userId, isStarred }) {
            if (![0, 1].includes(isStarred)) {
                throw new FlashcardInputError('Trạng thái gắn sao không hợp lệ.');
            }
            await assertOwnedCard(cardId, userId);
            await getDatabase().query(
                `INSERT INTO user_progress (user_id, card_id, is_starred)
                 VALUES (?, ?, ?)
                 ON DUPLICATE KEY UPDATE is_starred = VALUES(is_starred), last_reviewed = CURRENT_TIMESTAMP`,
                [positiveId(userId, 'ID người dùng'), positiveId(cardId, 'ID thẻ'), isStarred]
            );
        },

        async setVisibility({ setId, userId, isPublic }) {
            if (typeof isPublic !== 'boolean') throw new FlashcardInputError('Trạng thái công khai không hợp lệ.');
            const ownerId = positiveId(userId, 'ID người dùng');
            const ownedSetId = positiveId(setId, 'ID bộ thẻ');
            const [owned] = await getDatabase().query(
                'SELECT id, moderated_at FROM flashcard_sets WHERE id = ? AND user_id = ?', [ownedSetId, ownerId]
            );
            if (!owned || owned.length === 0) throw new FlashcardAccessError();
            if (isPublic && owned[0].moderated_at) {
                throw new FlashcardInputError('Bộ thẻ này đã bị quản trị viên gỡ khỏi trang Khám phá nên chưa thể công khai lại.');
            }
            // published_at keeps the first publication, so "newest" does not reward toggling.
            await getDatabase().query(
                `UPDATE flashcard_sets SET is_public = ?, published_at = IF(?, IFNULL(published_at, NOW()), published_at)
                 WHERE id = ? AND user_id = ?`,
                [isPublic ? 1 : 0, isPublic, ownedSetId, ownerId]
            );
        },

        // Public sets with at least one card, newest first or most copied first; 20 per page.
        async listPublic({ q = '', sort = 'recent', page = 1 } = {}) {
            const term = typeof q === 'string' ? q.trim().slice(0, 100) : '';
            const pageNumber = Number(page);
            if (!['recent', 'popular'].includes(sort) || !Number.isSafeInteger(pageNumber) || pageNumber < 1 || pageNumber > 500) {
                throw new FlashcardInputError('Bộ lọc tìm kiếm không hợp lệ.');
            }
            const order = sort === 'popular' ? 's.copy_count DESC, s.published_at DESC' : 's.published_at DESC';
            const [rows] = await getDatabase().query(
                `SELECT s.id, s.title, s.published_at AS publishedAt, s.copy_count AS copies, u.username AS author,
                        COUNT(f.id) AS cards
                 FROM flashcard_sets AS s
                 JOIN users AS u ON u.id = s.user_id
                 JOIN flashcards AS f ON f.set_id = s.id
                 WHERE s.is_public = 1${term ? " AND s.title LIKE ? ESCAPE '!'" : ''}
                 GROUP BY s.id, s.title, s.published_at, s.copy_count, u.username
                 ORDER BY ${order}, s.id DESC
                 LIMIT ? OFFSET ?`,
                [...(term ? [`%${escapeLike(term)}%`] : []), PUBLIC_PAGE_SIZE + 1, (pageNumber - 1) * PUBLIC_PAGE_SIZE]
            );
            return { sets: rows.slice(0, PUBLIC_PAGE_SIZE), page: pageNumber, hasMore: rows.length > PUBLIC_PAGE_SIZE };
        },

        // One public set with its cards; a private or missing set is "not found", whoever asks.
        async getPublicSet({ setId }) {
            const publicId = positiveId(setId, 'ID bộ thẻ');
            const [[set]] = await getDatabase().query(
                `SELECT s.id, s.title, s.published_at AS publishedAt, s.copy_count AS copies, u.username AS author,
                        src.id AS sourceId, src.title AS sourceTitle, srcu.username AS sourceAuthor
                 FROM flashcard_sets AS s
                 JOIN users AS u ON u.id = s.user_id
                 LEFT JOIN flashcard_sets AS src ON src.id = s.source_set_id AND src.is_public = 1
                 LEFT JOIN users AS srcu ON srcu.id = src.user_id
                 WHERE s.id = ? AND s.is_public = 1`,
                [publicId]
            );
            if (!set) throw new FlashcardNotFoundError();
            const [cards] = await getDatabase().query(
                `SELECT id, front_html AS frontHTML, back_html AS backHTML FROM flashcards
                 WHERE set_id = ? ORDER BY order_index ASC, id ASC`,
                [publicId]
            );
            const { sourceId, sourceTitle, sourceAuthor, ...rest } = set;
            return { ...rest, source: sourceId ? { id: sourceId, title: sourceTitle, author: sourceAuthor } : null, cards };
        },

        // A snapshot of a public set into the user's own library, where progress and review work as usual.
        async copyPublicSet({ setId, userId }) {
            const ownerId = positiveId(userId, 'ID người dùng');
            const publicId = positiveId(setId, 'ID bộ thẻ');
            return inTransaction(getDatabase(), async (connection) => {
                const [[set]] = await connection.query(
                    'SELECT id, user_id AS userId, title FROM flashcard_sets WHERE id = ? AND is_public = 1 FOR UPDATE',
                    [publicId]
                );
                if (!set) throw new FlashcardNotFoundError();
                if (set.userId === ownerId) throw new FlashcardInputError('Đây là bộ thẻ của bạn.');
                const [cards] = await connection.query(
                    'SELECT front_html, back_html FROM flashcards WHERE set_id = ? ORDER BY order_index ASC, id ASC',
                    [publicId]
                );
                if (!cards.length) throw new FlashcardInputError('Bộ thẻ này chưa có thẻ nào.');
                const [created] = await connection.query(
                    'INSERT INTO flashcard_sets (user_id, title, source_set_id) VALUES (?, ?, ?)',
                    [ownerId, set.title, publicId]
                );
                await connection.query(
                    'INSERT INTO flashcards (set_id, front_html, back_html, order_index) VALUES ?',
                    [cards.map((card, index) => [created.insertId, card.front_html, card.back_html, index])]
                );
                await connection.query('UPDATE flashcard_sets SET copy_count = copy_count + 1 WHERE id = ?', [publicId]);
                return created.insertId;
            });
        },

        // One report per learner and set; only a public set someone else owns can be reported.
        async reportPublicSet({ setId, userId, reason, note }) {
            const reporterId = positiveId(userId, 'ID người dùng');
            const publicId = positiveId(setId, 'ID bộ thẻ');
            if (!REPORT_REASONS.includes(reason)) throw new FlashcardInputError('Hãy chọn lý do báo cáo.');
            if (note != null && typeof note !== 'string') throw new FlashcardInputError('Ghi chú không hợp lệ.');
            const text = (note || '').trim().slice(0, 500) || null;
            const [[set]] = await getDatabase().query(
                'SELECT user_id AS userId FROM flashcard_sets WHERE id = ? AND is_public = 1', [publicId]
            );
            if (!set) throw new FlashcardNotFoundError();
            if (set.userId === reporterId) throw new FlashcardInputError('Không thể báo cáo bộ thẻ của chính bạn.');
            try {
                await getDatabase().query(
                    'INSERT INTO flashcard_set_reports (set_id, user_id, reason, note) VALUES (?, ?, ?, ?)',
                    [publicId, reporterId, reason, text]
                );
            } catch (error) {
                if (error.code === 'ER_DUP_ENTRY') throw new FlashcardConflictError('Bạn đã báo cáo bộ thẻ này. Quản trị viên sẽ xem xét.');
                throw error;
            }
        },

        async resetProgress({ setId, userId }) {
            await assertOwnedSet(setId, userId);
            await getDatabase().query(
                `UPDATE user_progress AS up
                 JOIN flashcards AS f ON f.id = up.card_id
                 JOIN flashcard_sets AS s ON s.id = f.set_id
                 SET up.is_known = NULL
                 WHERE s.id = ? AND s.user_id = ? AND up.user_id = ?`,
                [positiveId(setId, 'ID bộ thẻ'), positiveId(userId, 'ID người dùng'), positiveId(userId, 'ID người dùng')]
            );
        }
    };
}

module.exports = {
    FlashcardAccessError,
    FlashcardNotFoundError,
    FlashcardConflictError,
    FlashcardInputError,
    createFlashcardService
};
