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

function createFlashcardService({ db } = {}) {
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
                await connection.query(
                    'INSERT INTO ai_study_events (user_id, set_id, card_id, activity_type) VALUES (?, ?, ?, ?)',
                    [ownerId, cards[0].set_id, ownedCardId, 'card_progress']
                );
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
    FlashcardInputError,
    createFlashcardService
};
