const JAPANESE_TEXT = /[\p{Unified_Ideograph}\p{Script=Hiragana}\p{Script=Katakana}〇]/u;
const COLLATION_RANK = 5;
const PREFIX_RANK = 20;
const CONTAINS_RANK = 40;

const fieldRanks = {
    word: 0,
    reading: 1,
    han_tu: 2,
    meaning_vi: 3,
    meaning_en: 4
};

const escapeLike = (term) => term.replace(/[!%_]/gu, '!$&');
const withoutMatchRank = ({ match_rank, ...row }) => row;

function rankedVocabularyFilter(term, fields, numericId = false) {
    const prefix = `${escapeLike(term)}%`;
    const contains = `%${prefix}`;
    const where = fields.map((field) => `${field} LIKE ? ESCAPE '!'`);
    const whereParams = fields.map(() => contains);
    const ranks = [];
    const rankParams = [];

    for (const field of fields) {
        ranks.push(`WHEN CAST(${field} AS BINARY) = CAST(? AS BINARY) THEN ${fieldRanks[field]}`);
        rankParams.push(term);
    }
    for (const field of fields) {
        ranks.push(`WHEN ${field} = ? THEN ${COLLATION_RANK + fieldRanks[field]}`);
        rankParams.push(term);
    }
    if (numericId) {
        where.push('id = ?');
        whereParams.push(term);
        ranks.push('WHEN id = ? THEN 10');
        rankParams.push(term);
    }
    for (const field of fields) {
        ranks.push(`WHEN ${field} LIKE ? ESCAPE '!' THEN ${PREFIX_RANK + fieldRanks[field]}`);
        rankParams.push(prefix);
    }
    for (const field of fields) {
        ranks.push(`WHEN ${field} LIKE ? ESCAPE '!' THEN ${CONTAINS_RANK + fieldRanks[field]}`);
        rankParams.push(contains);
    }

    return {
        where: `(${where.join(' OR ')})`,
        whereParams,
        rank: `CASE ${ranks.join(' ')} ELSE 100 END`,
        rankParams
    };
}

async function findRankedMatches(database, term, { columns, fields, limit, numericId = false, excludeHeadwords = false }) {
    const { where, whereParams, rank, rankParams } = rankedVocabularyFilter(term, fields, numericId);
    const outsideHeadwordRange = excludeHeadwords ? " AND word NOT LIKE ? ESCAPE '!' AND reading NOT LIKE ? ESCAPE '!'" : '';
    const prefix = `${escapeLike(term)}%`;
    const [rows] = await database.query(
        `SELECT ${columns}, ${rank} AS match_rank
         FROM vocabularies
         WHERE ${where}${outsideHeadwordRange}
         ORDER BY match_rank, CHAR_LENGTH(word), id
         LIMIT ?`,
        [...rankParams, ...whereParams, ...(excludeHeadwords ? [prefix, prefix] : []), limit]
    );
    return rows;
}

async function findHeadwordMatches(database, term, { columns, limit, exactOnly }) {
    const comparison = exactOnly ? '= ?' : "LIKE ? ESCAPE '!'";
    const search = exactOnly ? term : `${escapeLike(term)}%`;
    // Separate ranges let each branch use its own index. Each contributes at most
    // one result page. A row that matches both keeps its strongest rank.
    const branch = (field) => `SELECT id,
        CASE
            WHEN CAST(${field} AS BINARY) = CAST(? AS BINARY) THEN ${fieldRanks[field]}
            WHEN ${field} = ? THEN ${COLLATION_RANK + fieldRanks[field]}
            ELSE ${PREFIX_RANK + fieldRanks[field]}
        END AS match_rank,
        CHAR_LENGTH(word) AS word_length
        FROM vocabularies
        WHERE ${field} ${comparison}
        ORDER BY match_rank, word_length, id
        LIMIT ?`;
    const [rows] = await database.query(
        `SELECT ${columns}, matches.match_rank
         FROM vocabularies
         INNER JOIN (
             SELECT id, MIN(match_rank) AS match_rank, MIN(word_length) AS word_length
             FROM (
                 SELECT * FROM (${branch('word')}) AS headwords
                 UNION ALL
                 SELECT * FROM (${branch('reading')}) AS readings
             ) AS candidates
             GROUP BY id
         ) AS matches USING (id)
         ORDER BY matches.match_rank, matches.word_length, vocabularies.id
         LIMIT ?`,
        [term, term, search, limit, term, term, search, limit, limit]
    );
    return rows;
}

async function searchVocabulary(database, term, {
    columns,
    limit = 1,
    includeMeanings = false,
    exactHeadwordsOnly = false,
    allowNumericId = false
}) {
    let rows = [];
    const isJapanese = JAPANESE_TEXT.test(term);
    if (exactHeadwordsOnly || (isJapanese && limit === 1)) {
        rows = await findHeadwordMatches(database, term, { columns, limit, exactOnly: true });
    }
    if (!exactHeadwordsOnly && rows.length === 0 && isJapanese) {
        rows = await findHeadwordMatches(database, term, { columns, limit, exactOnly: false });
    }
    if (!exactHeadwordsOnly && rows.length === 0) {
        const fields = ['word', 'reading', 'han_tu'];
        if (includeMeanings) fields.push('meaning_vi', 'meaning_en');
        rows = await findRankedMatches(database, term, {
            columns, fields, limit, numericId: allowNumericId && /^\d+$/u.test(term)
        });
    }
    return {
        match: rows.length ? (rows[0].match_rank >= PREFIX_RANK ? 'partial' : 'exact') : null,
        rows: rows.map(withoutMatchRank)
    };
}

async function suggestVocabulary(database, term, { columns, limit, mode }) {
    const fields = ['word', 'reading', 'han_tu', 'meaning_vi', 'meaning_en'];
    if (!JAPANESE_TEXT.test(term)) {
        const rows = await findRankedMatches(database, term, { columns, fields, limit });
        return { rows: rows.map(withoutMatchRank), hasRelated: false };
    }

    const headwords = mode === 'related' ? [] : await findHeadwordMatches(database, term, {
        columns, limit, exactOnly: false
    });
    if (headwords.length === limit || (mode === 'primary' && headwords.length > 0)) {
        return { rows: headwords.map(withoutMatchRank), hasRelated: headwords.length < limit };
    }

    const related = await findRankedMatches(database, term, {
        columns, fields, limit: limit - headwords.length, excludeHeadwords: true
    });
    return { rows: [...headwords, ...related].map(withoutMatchRank), hasRelated: false };
}

async function searchVocabularyByMeaning(database, term, columns, language) {
    const field = language === 'vi' ? 'meaning_vi' : 'meaning_en';
    const [row] = await findRankedMatches(database, term, { columns, fields: [field], limit: 1 });
    return row ? withoutMatchRank(row) : null;
}

module.exports = { rankedVocabularyFilter, searchVocabulary, searchVocabularyByMeaning, suggestVocabulary };
