const DEFAULT_SEARCH_HISTORY_LIMIT = 10;
const MAX_SEARCH_HISTORY_LIMIT = 30;
const DEFAULT_FLASHCARD_SET_LIMIT = 20;
const MAX_FLASHCARD_SET_LIMIT = 50;
const FLASHCARD_SET_SORTS = Object.freeze([
    'newest',
    'oldest',
    'name_asc',
    'name_desc'
]);

const FLASHCARD_SET_ORDER_BY = Object.freeze({
    newest: 's.created_at DESC, s.id DESC',
    oldest: 's.created_at ASC, s.id ASC',
    name_asc: 's.title ASC, s.id ASC',
    name_desc: 's.title DESC, s.id DESC'
});

const WEAK_SET_RULE = 'unknownRate = learningCards / totalCards; chỉ xét bộ có ít nhất 1 thẻ và lấy tối đa 3 bộ có tỷ lệ cao nhất.';

function createLazyDatabase(database) {
    let resolvedDatabase = database;

    return {
        query(...args) {
            if (!resolvedDatabase) {
                // Lazy require keeps unit tests and route inspection independent
                // from a live database connection.
                resolvedDatabase = require('../config/db');
            }

            return resolvedDatabase.query(...args);
        }
    };
}

function isValidUserId(userId) {
    if (Number.isInteger(userId)) return userId > 0;
    return typeof userId === 'string' && /^\d+$/.test(userId) && Number(userId) > 0;
}

function assertUserId(userId) {
    if (!isValidUserId(userId)) {
        throw new Error('AI read service requires a user ID from the authenticated request.');
    }
}

function firstRow(rows) {
    return Array.isArray(rows) && rows.length > 0 && rows[0] ? rows[0] : {};
}

function countValue(value) {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : 0;
}

function pickValue(row, ...keys) {
    for (const key of keys) {
        if (row && row[key] !== undefined && row[key] !== null) return row[key];
    }

    return undefined;
}

function mapSearchHistoryRow(row) {
    return {
        searchKey: pickValue(row, 'searchKey', 'search_key') || '',
        searchCount: countValue(pickValue(row, 'searchCount', 'search_count')),
        lastSearched: pickValue(row, 'lastSearched', 'last_searched') ?? null
    };
}

function mapFlashcardSetRow(row) {
    const totalCards = countValue(pickValue(row, 'totalCards', 'total_cards'));
    const knownCards = countValue(pickValue(row, 'knownCards', 'known_cards'));
    const learningCards = countValue(pickValue(row, 'learningCards', 'learning_cards'));
    const starredCards = countValue(pickValue(row, 'starredCards', 'starred_cards'));

    return {
        id: pickValue(row, 'id'),
        title: pickValue(row, 'title') || '',
        totalCards,
        knownCards,
        learningCards,
        starredCards,
        createdAt: pickValue(row, 'createdAt', 'created_at') ?? null
    };
}

function mapFolderRow(row) {
    return {
        id: pickValue(row, 'id'),
        name: pickValue(row, 'name') || '',
        totalSets: countValue(pickValue(row, 'totalSets', 'total_sets')),
        createdAt: pickValue(row, 'createdAt', 'created_at') ?? null
    };
}

function normalizeHistoryLimit(value) {
    if (value === undefined) return DEFAULT_SEARCH_HISTORY_LIMIT;
    if (!Number.isInteger(value) || value < 1 || value > MAX_SEARCH_HISTORY_LIMIT) {
        throw new Error('Search history limit is outside the allowed range.');
    }

    return value;
}

function normalizeSetLimit(value) {
    if (value === undefined) return DEFAULT_FLASHCARD_SET_LIMIT;
    if (!Number.isInteger(value) || value < 1 || value > MAX_FLASHCARD_SET_LIMIT) {
        throw new Error('Flashcard set limit is outside the allowed range.');
    }

    return value;
}

function normalizeSetSort(value) {
    const sort = value === undefined ? 'newest' : value;
    if (!FLASHCARD_SET_SORTS.includes(sort)) {
        throw new Error('Flashcard set sort is not supported.');
    }

    return sort;
}

function mapLearningSetRow(row) {
    const mapped = mapFlashcardSetRow(row);
    const unknownRate = mapped.totalCards > 0
        ? Math.round((mapped.learningCards / mapped.totalCards) * 10000) / 10000
        : null;

    return {
        ...mapped,
        unknownRate
    };
}

function buildWeakestSets(setStats) {
    return [...setStats]
        .filter((set) => set.totalCards > 0)
        .sort((left, right) => (
            (right.unknownRate - left.unknownRate)
            || (right.learningCards - left.learningCards)
            || String(left.title).localeCompare(String(right.title))
            || Number(left.id || 0) - Number(right.id || 0)
        ))
        .slice(0, 3)
        .map((set) => ({
            id: set.id,
            title: set.title,
            totalCards: set.totalCards,
            learningCards: set.learningCards,
            unknownRate: set.unknownRate
        }));
}

function createAiReadService({ db } = {}) {
    const database = createLazyDatabase(db);

    return {
        async getMySearchHistory({ userId, arguments: toolArguments = {} } = {}) {
            assertUserId(userId);
            const limit = normalizeHistoryLimit(toolArguments.limit);
            const [rows] = await database.query(
                `SELECT search_key AS searchKey,
                        search_count AS searchCount,
                        last_searched AS lastSearched
                 FROM search_history
                 WHERE user_id = ?
                 ORDER BY last_searched DESC, id DESC
                 LIMIT ?`,
                [userId, limit]
            );

            return {
                items: (rows || []).map(mapSearchHistoryRow),
                limit
            };
        },

        async getMyLearningSummary({ userId } = {}) {
            assertUserId(userId);

            const [setCountResult, cardCountResult, folderCountResult, searchCountResult, setStatsResult] = await Promise.all([
                database.query(
                    `SELECT COUNT(*) AS totalSets
                     FROM flashcard_sets
                     WHERE user_id = ?`,
                    [userId]
                ),
                database.query(
                    `SELECT COUNT(f.id) AS totalCards,
                            COALESCE(SUM(CASE WHEN up.is_known = 1 THEN 1 ELSE 0 END), 0) AS knownCards,
                            COALESCE(SUM(CASE WHEN f.id IS NOT NULL AND COALESCE(up.is_known, 0) = 0 THEN 1 ELSE 0 END), 0) AS learningCards,
                            COALESCE(SUM(CASE WHEN up.is_starred = 1 THEN 1 ELSE 0 END), 0) AS starredCards
                     FROM flashcard_sets AS s
                     LEFT JOIN flashcards AS f ON f.set_id = s.id
                     LEFT JOIN user_progress AS up
                       ON up.card_id = f.id
                      AND up.user_id = ?
                     WHERE s.user_id = ?`,
                    [userId, userId]
                ),
                database.query(
                    `SELECT COUNT(*) AS totalFolders
                     FROM folders
                     WHERE user_id = ?`,
                    [userId]
                ),
                database.query(
                    `SELECT COALESCE(SUM(search_count), 0) AS totalSearches
                     FROM search_history
                     WHERE user_id = ?`,
                    [userId]
                ),
                database.query(
                    `SELECT s.id,
                            s.title,
                            COUNT(f.id) AS totalCards,
                            COALESCE(SUM(CASE WHEN up.is_known = 1 THEN 1 ELSE 0 END), 0) AS knownCards,
                            COALESCE(SUM(CASE WHEN f.id IS NOT NULL AND COALESCE(up.is_known, 0) = 0 THEN 1 ELSE 0 END), 0) AS learningCards,
                            COALESCE(SUM(CASE WHEN up.is_starred = 1 THEN 1 ELSE 0 END), 0) AS starredCards,
                            s.created_at AS createdAt
                     FROM flashcard_sets AS s
                     LEFT JOIN flashcards AS f ON f.set_id = s.id
                     LEFT JOIN user_progress AS up
                       ON up.card_id = f.id
                      AND up.user_id = ?
                     WHERE s.user_id = ?
                     GROUP BY s.id, s.title, s.created_at
                     ORDER BY s.created_at DESC, s.id DESC`,
                    [userId, userId]
                )
            ]);

            const setStats = (setStatsResult[0] || []).map(mapLearningSetRow);
            const cardTotals = firstRow(cardCountResult[0]);

            return {
                totalSets: countValue(pickValue(firstRow(setCountResult[0]), 'totalSets', 'total_sets')),
                totalCards: countValue(pickValue(cardTotals, 'totalCards', 'total_cards')),
                knownCards: countValue(pickValue(cardTotals, 'knownCards', 'known_cards')),
                learningCards: countValue(pickValue(cardTotals, 'learningCards', 'learning_cards')),
                starredCards: countValue(pickValue(cardTotals, 'starredCards', 'starred_cards')),
                totalFolders: countValue(pickValue(firstRow(folderCountResult[0]), 'totalFolders', 'total_folders')),
                totalSearches: countValue(pickValue(firstRow(searchCountResult[0]), 'totalSearches', 'total_searches')),
                sets: setStats,
                weakestSets: buildWeakestSets(setStats),
                weakestSetsRule: WEAK_SET_RULE
            };
        },

        async listMyFlashcardSets({ userId, arguments: toolArguments = {} } = {}) {
            assertUserId(userId);
            const limit = normalizeSetLimit(toolArguments.limit);
            const sort = normalizeSetSort(toolArguments.sort);

            const [rows] = await database.query(
                `SELECT s.id,
                        s.title,
                        COUNT(f.id) AS totalCards,
                        COALESCE(SUM(CASE WHEN up.is_known = 1 THEN 1 ELSE 0 END), 0) AS knownCards,
                        COALESCE(SUM(CASE WHEN f.id IS NOT NULL AND COALESCE(up.is_known, 0) = 0 THEN 1 ELSE 0 END), 0) AS learningCards,
                        COALESCE(SUM(CASE WHEN up.is_starred = 1 THEN 1 ELSE 0 END), 0) AS starredCards,
                        s.created_at AS createdAt
                 FROM flashcard_sets AS s
                 LEFT JOIN flashcards AS f ON f.set_id = s.id
                 LEFT JOIN user_progress AS up
                   ON up.card_id = f.id
                  AND up.user_id = ?
                 WHERE s.user_id = ?
                 GROUP BY s.id, s.title, s.created_at
                 ORDER BY ${FLASHCARD_SET_ORDER_BY[sort]}
                 LIMIT ?`,
                [userId, userId, limit]
            );

            return {
                items: (rows || []).map(mapFlashcardSetRow),
                limit,
                sort
            };
        },

        async getMyFolderSummary({ userId } = {}) {
            assertUserId(userId);
            const [rows] = await database.query(
                `SELECT f.id,
                        f.name,
                        COUNT(s.id) AS totalSets,
                        f.created_at AS createdAt
                 FROM folders AS f
                 LEFT JOIN folder_sets AS fs ON fs.folder_id = f.id
                 LEFT JOIN flashcard_sets AS s
                   ON s.id = fs.set_id
                  AND s.user_id = ?
                 WHERE f.user_id = ?
                 GROUP BY f.id, f.name, f.created_at
                 ORDER BY f.created_at DESC, f.id DESC`,
                [userId, userId]
            );

            return {
                items: (rows || []).map(mapFolderRow)
            };
        }
    };
}

module.exports = {
    DEFAULT_FLASHCARD_SET_LIMIT,
    DEFAULT_SEARCH_HISTORY_LIMIT,
    FLASHCARD_SET_SORTS,
    MAX_FLASHCARD_SET_LIMIT,
    MAX_SEARCH_HISTORY_LIMIT,
    WEAK_SET_RULE,
    createAiReadService,
    isValidUserId
};
