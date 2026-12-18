const assert = require('node:assert/strict');
const { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, after } = require('node:test');
const express = require('express');
const { createUploadPool } = require('../services/jlptUploads');
const { createJlptImportRouter } = require('../routes/jlptImportRoutes');
const { createJlptExamRouter } = require('../routes/jlptExamRoutes');
const { ExamError } = require('../services/jlptExamMedia');

const temp = mkdtempSync(path.join(os.tmpdir(), 'jlpt-uploads-test-'));
after(() => rmSync(temp, { recursive: true, force: true }));
const settle = () => new Promise(resolve => setTimeout(resolve, 100));

function file(pool, name, bytes) {
    const folder = path.join(pool.root, name);
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, 'source.pdf'), '%PDF');
    return { path: path.join(folder, 'source.pdf'), format: 'pdf', mimeType: 'application/pdf', bytes, sha256: 'x' };
}

test('the pool keeps an upload for its owner, a day after its last use, within the per-admin and total caps', async () => {
    let clock = 0;
    const pool = createUploadPool(path.join(temp, 'pool'), { maxBytes: 100, perUser: 2, now: () => clock });
    await pool.prepare();
    const first = file(pool, 'a', 10);
    const id = pool.add(first, '1', 'de.pdf');
    assert.equal(pool.use(id, '1').filename, 'de.pdf');
    assert.equal(pool.use(id, '2'), null, 'another admin cannot use it');
    assert.equal(pool.use('missing', '1'), null);

    clock = 23 * 3600e3;
    assert.ok(pool.use(id, '1'), 'a use keeps it another day');
    clock = 46 * 3600e3;
    pool.sweep();
    assert.ok(pool.use(id, '1'));
    clock = 71 * 3600e3;
    pool.sweep();
    assert.equal(pool.use(id, '1'), null);
    await settle();
    assert.equal(existsSync(path.dirname(first.path)), false, 'an expired upload leaves the disk');

    clock = 100 * 3600e3;
    const kept = [1, 2, 3].map(index => { clock++; return pool.add(file(pool, `user-${index}`, 10), '1', 'x.pdf'); });
    assert.deepEqual(kept.map(item => Boolean(pool.use(item, '1'))), [false, true, true], 'an admin keeps the newest two');

    clock++;
    const large = pool.add(file(pool, 'large', 90), '2', 'y.pdf');
    assert.ok(pool.use(large, '2'));
    assert.deepEqual(kept.slice(1).map(item => Boolean(pool.use(item, '1'))), [false, true], 'the oldest goes over the total cap');
});

// A router that counts as ready: a fake OCR home and node standing in for python (it rejects `-X utf8` at once, so a
// request that reaches the scanner fails fast with 500).
const home = path.join(temp, 'ocr');
mkdirSync(path.join(home, 'src'), { recursive: true });
writeFileSync(path.join(home, 'src', 'ocr.py'), '');
const storedSource = path.join(temp, 'stored.pdf');
writeFileSync(storedSource, '%PDF-1.4');
const pool = createUploadPool(path.join(temp, 'routes'));
const saves = [];
const store = {
    staging: path.join(temp, 'staging'),
    async save(_id, input, uploads) {
        saves.push({ input, source: uploads.source });
        return { saved: true };
    }
};
const app = express();
app.use((req, _res, next) => { req.user = { id: Number(req.get('X-User') || 1) }; next(); });
app.use('/import', createJlptImportRouter({ python: process.execPath, ocrHome: home, uploadPool: pool,
    examSource: async id => {
        if (id !== 'saved') throw new ExamError(404, 'missing');
        return { path: storedSource, mimeType: 'application/pdf', bytes: 8 };
    } }));
app.use('/exams', createJlptExamRouter(store, { sourceMegabytes: 1, audioMegabytes: 1 }, pool));
const server = app.listen(0);
after(() => server.close());
const url = route => `http://127.0.0.1:${server.address().port}${route}`;
const post = (route, user = 1, body, type) => fetch(url(route), { method: 'POST', body,
    headers: { 'X-User': String(user), ...(type ? { 'Content-Type': type } : {}) } });

test('a source uploaded once is scanned and saved by id, and a saved exam is scanned from the store', async () => {
    const uploaded = await post('/import/uploads?name=%C4%91%E1%BB%81.pdf', 1, Buffer.from('%PDF-1.4'), 'application/pdf');
    assert.equal(uploaded.status, 201);
    const { uploadId, bytes } = await uploaded.json();
    assert.equal(bytes, 8);
    await settle();
    assert.ok(existsSync(pool.use(uploadId, '1').path), 'the upload stays on disk after its response');

    const region = 'page=1&box=0,0,100,100';
    assert.equal((await post(`/import/scan-region?${region}&upload=${uploadId}`)).status, 500, 'reaches the scanner');
    assert.equal((await post(`/import/scan?from=1&to=1&upload=${uploadId}`)).status, 500, 'reaches the scanner');
    assert.equal((await post(`/import/scan-region?${region}&upload=${uploadId}`, 2)).status, 410, 'not another admin\'s');
    assert.equal((await post(`/import/scan-region?${region}&upload=gone`)).status, 410);
    assert.equal((await post(`/import/scan-region?${region}&exam=saved`)).status, 500, 'reaches the scanner');
    assert.equal((await post(`/import/scan-region?${region}&exam=other`)).status, 404);
    assert.equal((await post('/import/uploads', 1, Buffer.from('x'), 'text/plain')).status, 400);

    const save = sourceUpload => {
        const form = new FormData();
        form.append('exam', new Blob([JSON.stringify({ title: 'Đề', sourceUpload })], { type: 'application/json' }), 'exam.json');
        return fetch(url('/exams/00000000-0000-4000-8000-000000000000'), { method: 'PUT', body: form, headers: { 'X-User': '1' } });
    };
    assert.equal((await save('gone')).status, 410);
    assert.equal((await save(uploadId)).status, 200);
    assert.deepEqual(saves.at(-1).source, { path: saves.at(-1).source.path, filename: 'đề.pdf', mimeType: 'application/pdf' });
    assert.equal(pool.use(uploadId, '1'), null, 'a saved upload is spent');
    assert.equal((await save(uploadId)).status, 410);
});
