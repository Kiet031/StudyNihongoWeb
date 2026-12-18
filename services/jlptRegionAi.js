// Reads one region of an exam page (an image the admin cropped) with a Gemini vision model, as a second opinion beside
// the OCR. The model's answer is untrusted text: it is parsed against a fixed shape and normalized before use.
const { GoogleGenerativeAI, SchemaType } = require('@google/generative-ai');

const MODEL = 'gemini-3.5-flash-lite';
const TIMEOUT = 45 * 1000;
const SECTIONS = { vocabulary: 'vocabulary (文字・語彙)', grammar: 'grammar (文法)', reading: 'reading (読解)', listening: 'listening (聴解)' };

const schema = {
    type: SchemaType.OBJECT,
    properties: {
        prompt: { type: SchemaType.STRING },
        choices: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
        underlined: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } }
    },
    required: ['prompt', 'choices']
};

function instruction(section) {
    return [
        'The image is one question cut from a printed Japanese JLPT exam page.',
        section ? `It belongs to the ${SECTIONS[section]} part.` : '',
        'Transcribe it exactly as printed, character by character. Do not correct, translate, explain or answer it.',
        'Wrong choices are often deliberately misspelled or non-existent words (for example 観祭 beside 観察, or a wrong',
        'okurigana): copy every kanji and kana exactly as printed, even when it is not a real word.',
        'prompt: the question text without its question number. Keep line breaks between dialogue lines (A「…」 B「…」).',
        'Write a parenthesis blank as （　　）. Write the four answer slots of a star question as "____ ____ __★__ ____",',
        'with __★__ at the slot where the star is printed.',
        'choices: the text of choices 1, 2, 3, 4 in number order, without the numbers. Choices may be printed in a',
        'grid read by column (1 3 / 2 4): still return them in number order. Return fewer only if fewer are printed.',
        'underlined: each underlined part of the prompt, copied exactly as it appears in prompt.',
        'Ignore furigana (small readings above kanji), page furniture and watermarks.'
    ].filter(Boolean).join('\n');
}

const clean = (value, limit) => typeof value === 'string'
    ? value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, limit) : '';

// The model's JSON -> { prompt, promptUnderlines, choices: [{ id, text }] }, or throws when it is not usable.
function normalizeAiRead(raw) {
    let data;
    try {
        data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch {
        throw new Error('AI trả về dữ liệu không đọc được.');
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('AI trả về dữ liệu không đúng dạng.');
    const prompt = clean(data.prompt, 2000);
    const choices = Array.isArray(data.choices) ? data.choices.slice(0, 4).map(text => clean(text, 300)) : [];
    if (!prompt && !choices.some(Boolean)) throw new Error('AI không đọc được chữ nào trong vùng này.');
    // Underlines become [start, end) code-point spans, found in order in the prompt; a text that is not there is dropped.
    const chars = Array.from(prompt);
    const spans = [];
    let from = 0;
    for (const part of (Array.isArray(data.underlined) ? data.underlined.slice(0, 10) : []).map(text => clean(text, 100))) {
        if (!part) continue;
        const needle = Array.from(part);
        for (let start = from; start + needle.length <= chars.length; start++) {
            if (needle.every((char, offset) => chars[start + offset] === char)) {
                spans.push([start, start + needle.length]);
                from = start + needle.length;
                break;
            }
        }
    }
    return { prompt, ...(spans.length ? { promptUnderlines: spans } : {}),
        choices: choices.map((text, index) => ({ id: index + 1, text })) };
}

// A reader bound to the configured keys, or null when no key is set. JLPT_OCR_GEMINI_KEY is the feature's own key;
// without it the AI Sensei keys of the same project are used in turn.
function createRegionAiReader(env = process.env) {
    const own = typeof env.JLPT_OCR_GEMINI_KEY === 'string' ? env.JLPT_OCR_GEMINI_KEY.trim() : '';
    const keys = own ? [own] : [1, 2, 3, 4, 5].map(index => (env[`GEMINIAPIKEY_AISENSEI_${index}`] || '').trim()).filter(Boolean);
    if (!keys.length) return null;
    const model = (env.JLPT_OCR_GEMINI_MODEL || '').trim() || MODEL;
    let turn = 0;
    return async function readRegion({ image, mimeType, section }) {
        let lastError;
        for (let attempt = 0; attempt < Math.min(2, keys.length); attempt++) {
            const key = keys[turn++ % keys.length];
            try {
                const client = new GoogleGenerativeAI(key).getGenerativeModel({ model,
                    generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0 } },
                { timeout: TIMEOUT });
                const result = await client.generateContent([
                    { inlineData: { mimeType, data: image.toString('base64') } },
                    { text: instruction(section) }
                ]);
                return normalizeAiRead(result.response.text());
            } catch (error) {
                lastError = error;
                if (error.message?.startsWith('AI ')) throw error;   // the model answered, but unusably: no retry
            }
        }
        throw lastError;
    };
}

module.exports = { createRegionAiReader, normalizeAiRead };
