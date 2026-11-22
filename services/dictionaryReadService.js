const { getHanViet, UNKNOWN_HAN_VIET } = require('./hanViet');
const { searchVocabulary } = require('./vocabularySearch');

const MAX_DICTIONARY_QUERY_LENGTH = 100;

function createLazyDatabase(database) {
    let resolvedDatabase = database;

    return {
        query(...args) {
            if (!resolvedDatabase) {
                // Do not connect to the database merely by importing this service.
                resolvedDatabase = require('../config/db');
            }

            return resolvedDatabase.query(...args);
        }
    };
}

function pickValue(row, ...keys) {
    for (const key of keys) {
        if (row && row[key] !== undefined && row[key] !== null) return row[key];
    }

    return '';
}

function parseRelationField(value) {
    if (Array.isArray(value)) return value;
    if (typeof value !== 'string' || !value.trim()) return [];

    try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return value
            .split(/[;,]+/u)
            .map((item) => item.trim())
            .filter(Boolean);
    }
}

function mapDictionaryRow(row) {
    const word = pickValue(row, 'word', 'kanji');
    const entry = {
        word,
        reading: pickValue(row, 'reading'),
        hanTu: getHanViet(word),
        meaningVi: pickValue(row, 'meaningVi', 'meaning_vi'),
        partOfSpeech: pickValue(row, 'partOfSpeech', 'part_of_speech', 'roles', 'type'),
        jlptLevel: pickValue(row, 'jlptLevel', 'jlpt_level'),
        examplesJa: pickValue(row, 'examplesJa', 'examples_ja'),
        examplesVi: pickValue(row, 'examplesVi', 'examples_vi'),
        synonyms: parseRelationField(pickValue(row, 'synonyms')),
        antonyms: parseRelationField(pickValue(row, 'antonyms'))
    };

    const requiredFields = [
        ['word', entry.word],
        ['reading', entry.reading],
        ['meaningVi', entry.meaningVi],
        ['hanTu', entry.hanTu === UNKNOWN_HAN_VIET ? '' : entry.hanTu],
        ['partOfSpeech', entry.partOfSpeech],
        ['jlptLevel', entry.jlptLevel],
        ['examplesJa', entry.examplesJa],
        ['examplesVi', entry.examplesVi]
    ];

    const missingFields = requiredFields
        .filter(([, value]) => typeof value !== 'string' || value.trim() === '')
        .map(([field]) => field);

    return {
        entry,
        complete: missingFields.length === 0,
        ...(missingFields.length > 0 ? { missingFields } : {})
    };
}

function validateQuery(query) {
    if (typeof query !== 'string' || query.trim() === '') {
        throw new Error('Dictionary query must be a non-empty string.');
    }

    const cleanQuery = query.normalize('NFKC')
        .trim()
        .replace(/^[\s"'“”‘’「」『』.,!?;:。！？、，]+|[\s"'“”‘’「」『』.,!?;:。！？、，]+$/gu, '')
        .trim();
    if (!cleanQuery) throw new Error('Dictionary query must be a non-empty string.');
    if (cleanQuery.length > MAX_DICTIONARY_QUERY_LENGTH) {
        throw new Error('Dictionary query is too long.');
    }

    return cleanQuery;
}

function createDictionaryReadService({ db } = {}) {
    const database = createLazyDatabase(db);

    return {
        async lookupDictionary({ arguments: toolArguments = {}, query } = {}) {
            const cleanQuery = validateQuery(toolArguments.query ?? query);
            const columns = `id,
                    word,
                    reading,
                    han_tu AS hanTu,
                    meaning_vi AS meaningVi,
                    roles AS partOfSpeech,
                    jlpt_level AS jlptLevel,
                    examples_ja AS examplesJa,
                    examples_vi AS examplesVi,
                    synonyms,
                    antonyms`;

            const { rows, match } = await searchVocabulary(database, cleanQuery, {
                columns, includeMeanings: true, allowNumericId: true
            });

            if (!rows || rows.length === 0) {
                return {
                    complete: false,
                    found: false,
                    query: cleanQuery,
                    message: 'Không tìm thấy mục từ trong kho từ điển read-only.'
                };
            }

            const mappedRow = mapDictionaryRow(rows[0]);
            return {
                found: true,
                query: cleanQuery,
                match,
                ...mappedRow
            };
        }
    };
}

module.exports = {
    MAX_DICTIONARY_QUERY_LENGTH,
    createDictionaryReadService,
    mapDictionaryRow,
    validateQuery
};
