const assert = require('node:assert/strict');
const test = require('node:test');
const { createTextToSpeech, billedChars, MONTHLY_LIMIT } = require('../services/textToSpeech');

const november = Date.parse('2026-11-30T23:59:00Z');
const december = Date.parse('2026-12-01T00:01:00Z');

// In-memory version of createTtsStore with the same reserve/release rules.
function memoryStore() {
    const audio = new Map();
    const usage = new Map();
    const row = month => usage.get(month) || usage.set(month, { chars: 0, blockedUntil: 0 }).get(month);
    return {
        audio, usage,
        cached: async id => audio.get(id) || null,
        save: async (id, _text, clip) => { audio.set(id, clip); },
        reserve: async (month, chars, now) => {
            const entry = row(month);
            if (entry.chars + chars > MONTHLY_LIMIT || entry.blockedUntil > now) return false;
            entry.chars += chars;
            return true;
        },
        release: async (month, chars, blockedUntil) => {
            const entry = row(month);
            entry.chars = Math.max(0, entry.chars - chars);
            entry.blockedUntil = Math.max(entry.blockedUntil, blockedUntil);
        }
    };
}

const mp3 = () => new Response(Buffer.from('ID3-audio'), { headers: { 'Content-Type': 'audio/mpeg' } });

test('bills kanji twice and counts escaped markup', () => {
    assert.equal(billedChars('勉強する'), 6);
    assert.equal(billedChars('A<B'), 6);
});

test('synthesizes once with Azure, then serves the cached clip', async () => {
    const store = memoryStore();
    const calls = [];
    const tts = createTextToSpeech(store, { key: 'k', region: 'japaneast', clock: () => november,
        fetcher: async (url, init) => { calls.push([url, init]); return mp3(); } });
    const first = await tts.speech('  勉強  する <b> ');
    assert.equal(first.audio.toString(), 'ID3-audio');
    assert.equal(calls[0][0], 'https://japaneast.tts.speech.microsoft.com/cognitiveservices/v1');
    assert.equal(calls[0][1].headers['Ocp-Apim-Subscription-Key'], 'k');
    assert.match(calls[0][1].body, /<voice name="ja-JP-NanamiNeural">勉強 する &lt;b&gt;<\/voice>/);
    assert.equal(store.usage.get('2026-11').chars, billedChars('勉強 する <b>'));
    assert.equal((await tts.speech('勉強 する <b>')).audio.toString(), 'ID3-audio');
    assert.equal(calls.length, 1);
});

test('falls back to Web Speech when Azure is unconfigured, text is too long or the month is used up', async () => {
    const store = memoryStore();
    let calls = 0;
    const fetcher = async () => { calls++; return mp3(); };
    assert.deepEqual(await createTextToSpeech(store, { fetcher }).speech('こんにちは'), { status: 503 });
    const tts = createTextToSpeech(store, { key: 'k', region: 'japaneast', clock: () => november, fetcher });
    assert.deepEqual(await tts.speech('あ'.repeat(501)), { status: 400 });
    assert.deepEqual(await tts.speech(''), { status: 400 });
    store.usage.set('2026-11', { chars: MONTHLY_LIMIT - 1, blockedUntil: 0 });
    assert.deepEqual(await tts.speech('日本'), { status: 503 });
    assert.equal(calls, 0);
});

test('a refused Azure call returns the characters, pauses Azure briefly, and a new month starts over', async () => {
    const store = memoryStore();
    let now = november;
    let upstream = async () => new Response('quota', { status: 429 });
    const tts = createTextToSpeech(store, { key: 'k', region: 'japaneast', clock: () => now, fetcher: () => upstream() });
    assert.deepEqual(await tts.speech('日本語'), { status: 503 });
    assert.deepEqual(store.usage.get('2026-11'), { chars: 0, blockedUntil: november + 60000 });

    upstream = async () => mp3();
    assert.deepEqual(await tts.speech('日本語'), { status: 503 }, 'still paused');
    now = december;
    assert.equal((await tts.speech('日本語')).audio.toString(), 'ID3-audio');
    assert.equal(store.usage.get('2026-12').chars, 6);

    upstream = async () => { throw new Error('timeout'); };
    assert.deepEqual(await tts.speech('学校'), { status: 503 });
    assert.deepEqual(store.usage.get('2026-12'), { chars: 6, blockedUntil: 0 });
});
