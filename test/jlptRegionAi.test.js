const assert = require('node:assert/strict');
const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, after } = require('node:test');
const express = require('express');
const sharp = require('sharp');
const { normalizeAiRead } = require('../services/jlptRegionAi');
const { createJlptImportRouter } = require('../routes/jlptImportRoutes');

test('the model answer becomes a question with code-point underline spans', () => {
    const read = normalizeAiRead(JSON.stringify({ prompt: 'A「そうなんだ。（　　）ね。」\nB「𠮷野家の前で」', underlined: ['𠮷野家', 'ない語'],
        choices: [' 見つかってよかった ', '見つかるほうがいい', '見つかったようだ', '見つかりそうだった', '5th'] }));
    assert.equal(read.prompt, 'A「そうなんだ。（　　）ね。」\nB「𠮷野家の前で」');
    assert.deepEqual(read.promptUnderlines, [[18, 21]]);
    assert.equal(Array.from(read.prompt).slice(18, 21).join(''), '𠮷野家');
    assert.deepEqual(read.choices, [{ id: 1, text: '見つかってよかった' }, { id: 2, text: '見つかるほうがいい' },
        { id: 3, text: '見つかったようだ' }, { id: 4, text: '見つかりそうだった' }]);
});

test('control characters and oversized fields are cut; unusable answers are refused', () => {
    const read = normalizeAiRead({ prompt: 'a\u0000b'.padEnd(3000, 'x'), choices: [1, 'ok'], underlined: 'no' });
    assert.equal(read.prompt.length, 2000);
    assert.ok(!read.prompt.includes('\u0000'));
    assert.deepEqual(read.choices, [{ id: 1, text: '' }, { id: 2, text: 'ok' }]);
    assert.equal(read.promptUnderlines, undefined);
    for (const raw of ['not json', '[]', '{"prompt":"","choices":[]}', 'null']) {
        assert.throws(() => normalizeAiRead(raw), /^Error: AI /, raw);
    }
});

const home = mkdtempSync(path.join(os.tmpdir(), 'jlpt-ai-test-'));
mkdirSync(path.join(home, 'src'));
writeFileSync(path.join(home, 'src', 'ocr.py'), '');
const seen = [];
const app = express();
app.use((req, _res, next) => { req.user = { id: Number(req.get('X-User')) }; next(); });
app.use('/on', createJlptImportRouter({ python: process.execPath, ocrHome: home, aiReader: async input => {
    seen.push(input);
    if (input.section === 'reading') throw new Error('network down');
    return { prompt: '問', choices: [{ id: 1, text: 'あ' }] };
} }));
app.use('/off', createJlptImportRouter({ python: process.execPath, ocrHome: home, aiReader: null }));
const server = app.listen(0);
after(() => { server.close(); rmSync(home, { recursive: true, force: true }); });
const post = (base, body, type = 'image/png', query = '', user = 1) =>
    fetch(`http://127.0.0.1:${server.address().port}/${base}/read-region-ai${query}`,
        { method: 'POST', headers: { 'Content-Type': type, 'X-User': String(user) }, body });

test('the AI endpoint checks the image, limits calls and hides model errors', async () => {
    const png = await sharp({ create: { width: 120, height: 40, channels: 3, background: '#fff' } }).png().toBuffer();
    const tiny = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#fff' } }).png().toBuffer();
    assert.equal((await (await fetch(`http://127.0.0.1:${server.address().port}/on/status`)).json()).ai, true);
    assert.equal((await (await fetch(`http://127.0.0.1:${server.address().port}/off/status`)).json()).ai, false);
    assert.equal((await post('off', png)).status, 503);
    assert.equal((await post('on', png, 'image/gif')).status, 400);
    assert.equal((await post('on', Buffer.from('not an image'))).status, 400);
    assert.equal((await post('on', png, 'image/jpeg')).status, 400, 'the bytes must match the declared type');
    assert.equal((await post('on', tiny)).status, 400);
    assert.equal((await post('on', png, 'image/png', '?section=math')).status, 400);
    const ok = await post('on', png, 'image/png', '?section=grammar');
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { prompt: '問', choices: [{ id: 1, text: 'あ' }] });
    assert.equal(seen.at(-1).mimeType, 'image/png');
    assert.equal(seen.at(-1).section, 'grammar');
    const failed = await post('on', png, 'image/png', '?section=reading');
    assert.equal(failed.status, 502);
    assert.doesNotMatch((await failed.json()).message, /network/);
    const statuses = [];
    for (let call = 0; call < 7; call++) statuses.push((await post('on', png, 'image/png', '', 9)).status);
    assert.deepEqual(statuses, [200, 200, 200, 200, 200, 200, 429]);
});
