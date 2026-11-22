const { buildRecommendations, dictionaryEntry, lookupSignal, wordKey } = require('../public/Global/practice-recommendations');

function flashcardSignal(record) {
    const word = wordKey(String(record.front_html || '')
        .replace(/<r[tp]\b[^>]*>[\s\S]*?<\/r[tp]>/giu, '')
        .replace(/<\/?(?:br|div|p|li)\b[^>]*>/giu, ' ')
        .replace(/<[^>]*>/gu, '')
        .replace(/&nbsp;/giu, ' ')
        .trim());
    if (!word || word.length > 80 || !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(word)) return null;
    const kind = Number(record.is_known) === 1 ? 'known' : Number(record.is_starred) === 1 ? 'starred' : 'learning';
    return { word, kind, deck: String(record.deck || '').trim().slice(0, 64), time: record.last_reviewed };
}

async function loadEntries(database, signals) {
    const terms = [...new Set(signals.map(signal => signal.word))];
    if (!terms.length) return new Map();
    const termKeys = new Set(terms);
    const params = terms.map(() => '?').join(', ');
    const columns = 'id, word, reading, meaning_vi, examples_ja, examples_vi';
    // Keep both exact lookups eligible for their respective indexes.
    const [[byWord], [byReading]] = await Promise.all([
        database.query(`SELECT ${columns} FROM vocabularies WHERE word IN (${params}) ORDER BY id`, terms),
        database.query(`SELECT ${columns} FROM vocabularies WHERE reading IN (${params}) ORDER BY id`, terms)
    ]);
    const entries = new Map();
    for (const [rows, field] of [[byWord, 'word'], [byReading, 'reading']]) {
        for (const row of rows) {
            const term = wordKey(row[field]);
            if (!termKeys.has(term) || entries.has(term)) continue;
            const entry = dictionaryEntry(row);
            if (entry) entries.set(term, entry);
        }
    }
    return entries;
}

async function getDictionaryRecommendations({ userId, db = require('../config/db'), now = new Date() }) {
    const id = Number(userId);
    if (!Number.isSafeInteger(id) || id < 1) throw new TypeError('Invalid recommendation user');
    const [[history], [progress]] = await Promise.all([
        db.query(`SELECT search_key, search_count, last_searched, is_learned FROM search_history
                  WHERE user_id = ? ORDER BY last_searched DESC, id DESC LIMIT 24`, [id]),
        db.query(`SELECT f.front_html, p.last_reviewed, p.is_known, p.is_starred, s.title AS deck
                  FROM user_progress p
                  JOIN flashcards f ON f.id = p.card_id
                  JOIN flashcard_sets s ON s.id = f.set_id AND s.user_id = p.user_id
                  WHERE p.user_id = ? AND (p.is_known IS NOT NULL OR p.is_starred = 1)
                  ORDER BY p.last_reviewed DESC, p.id DESC LIMIT 32`, [id])
    ]);
    const signals = [...history.map(lookupSignal), ...progress.map(flashcardSignal)].filter(Boolean);
    const entries = await loadEntries(db, signals);
    return buildRecommendations({ signals, entries, now });
}

module.exports = { getDictionaryRecommendations };
