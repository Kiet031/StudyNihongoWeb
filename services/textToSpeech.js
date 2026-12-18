const { createHash } = require('node:crypto');

const VOICE = 'ja-JP-NanamiNeural';
const MAX_TEXT = 500;
// Azure F0 grants 0.5M characters a month; the margin covers counting differences with Azure.
const MONTHLY_LIMIT = 490000;
// After Azure refuses (quota, rate limit or key), browsers use Web Speech until this passes.
const COOLDOWN = 60000;

const escapeXml = text => text.replace(/[<>&'"]/g, char => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[char]);
// Azure bills every kanji as two characters; <speak> and <voice> are not billed.
const billedChars = text => [...escapeXml(text)].reduce((total, char) => total + (/\p{Script=Han}/u.test(char) ? 2 : 1), 0);
const monthOf = now => new Date(now).toISOString().slice(0, 7);

function createTtsStore(db) {
    return {
        async cached(id) {
            const [[row]] = await db.execute('SELECT audio FROM tts_audio WHERE id = ?', [id]);
            return row?.audio || null;
        },
        async save(id, text, audio, now) {
            await db.execute('INSERT IGNORE INTO tts_audio (id, voice, text, audio, created_at) VALUES (?, ?, ?, ?, ?)', [id, VOICE, text, audio, now]);
        },
        // Reserves characters before calling Azure, so parallel requests cannot pass the monthly limit together.
        async reserve(month, chars, now) {
            await db.execute('INSERT IGNORE INTO tts_usage (month) VALUES (?)', [month]);
            const [result] = await db.execute('UPDATE tts_usage SET chars = chars + ? WHERE month = ? AND chars + ? <= ? AND blocked_until <= ?',
                [chars, month, chars, MONTHLY_LIMIT, now]);
            return Boolean(result.affectedRows);
        },
        async release(month, chars, blockedUntil) {
            await db.execute('UPDATE tts_usage SET chars = GREATEST(chars - ?, 0), blocked_until = GREATEST(blocked_until, ?) WHERE month = ?',
                [chars, blockedUntil, month]);
        }
    };
}

function createTextToSpeech(store, { key, region, fetcher = fetch, clock = Date.now } = {}) {
    return {
        // Returns { audio } or { status } when the browser should fall back to Web Speech.
        async speech(input) {
            const text = typeof input === 'string' ? input.replace(/\s+/g, ' ').trim() : '';
            if (!text || [...text].length > MAX_TEXT) return { status: 400 };
            const id = createHash('sha256').update(VOICE + '\n' + text).digest('hex');
            const cached = await store.cached(id);
            if (cached) return { audio: cached };
            if (!key || !/^[a-z0-9]+$/.test(region || '')) return { status: 503 };

            const now = clock();
            const month = monthOf(now);
            const chars = billedChars(text);
            if (!await store.reserve(month, chars, now)) return { status: 503 };
            let response;
            try {
                response = await fetcher('https://' + region + '.tts.speech.microsoft.com/cognitiveservices/v1', {
                    method: 'POST',
                    headers: {
                        'Ocp-Apim-Subscription-Key': key,
                        'Content-Type': 'application/ssml+xml',
                        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
                        'User-Agent': 'nihongo-study'
                    },
                    body: '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="ja-JP">' +
                        '<voice name="' + VOICE + '">' + escapeXml(text) + '</voice></speak>',
                    signal: AbortSignal.timeout(8000)
                });
            } catch {
                await store.release(month, chars, 0);
                return { status: 503 };
            }
            if (!response.ok || !/^audio\//.test(response.headers.get('content-type') || '')) {
                await response.body?.cancel();
                await store.release(month, chars, [401, 403, 429].includes(response.status) ? now + COOLDOWN : 0);
                return { status: 503 };
            }
            const audio = Buffer.from(await response.arrayBuffer());
            if (!audio.length || audio.length > 4000000) return { status: 503 };
            await store.save(id, text, audio, now);
            return { audio };
        }
    };
}

module.exports = { createTextToSpeech, createTtsStore, billedChars, MAX_TEXT, MONTHLY_LIMIT, VOICE };
