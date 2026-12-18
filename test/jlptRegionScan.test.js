const assert = require('node:assert/strict');
const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, after } = require('node:test');
const express = require('express');
const { createJlptImportRouter, parseRegion } = require('../routes/jlptImportRoutes');

test('a region needs a page, a sane box and known hints', () => {
    assert.deepEqual(parseRegion({ page: '3', box: '10,20,300,400', section: 'grammar', group: '2', profile: '2020' }),
        { page: 3, box: [10, 20, 300, 400], section: 'grammar', group: 2, profile: '2020', layout: null, thorough: false });
    assert.deepEqual(parseRegion({ page: '1', box: '0,0,24,24' }),
        { page: 1, box: [0, 0, 24, 24], section: null, group: null, profile: 'auto', layout: null, thorough: false });
    assert.deepEqual(parseRegion({ page: '1', box: '0,0,100,100', layout: 'grid-cols', thorough: '1' }),
        { page: 1, box: [0, 0, 100, 100], section: null, group: null, profile: 'auto', layout: 'grid-cols', thorough: true });
    for (const query of [
        {}, { page: '0', box: '0,0,100,100' }, { page: '1.5', box: '0,0,100,100' }, { page: '1', box: '0,0,100' },
        { page: '1', box: '-1,0,100,100' }, { page: '1', box: '0,0,100,100,5' }, { page: '1', box: '50,0,40,100' },
        { page: '1', box: '0,0,20,100' }, { page: '1', box: '0,0,100,10001' }, { page: '1', box: '1e3,0,2000,100' },
        { page: '1', box: ['0,0,100,100'] }, { page: '1', box: '0,0,100,100', section: 'math' },
        { page: '1', box: '0,0,100,100', group: '101' }, { page: '1', box: '0,0,100,100', profile: 'other' },
        { page: '1', box: '0,0,100,100', section: ['grammar'] }, { page: '1', box: '0,0,100,100', layout: 'diagonal' },
        { page: '1', box: '0,0,100,100', layout: ['row4'] }, { page: '1', box: '0,0,100,100', thorough: 'yes' }
    ]) assert.equal(parseRegion(query), null, JSON.stringify(query));
});

// A router that counts as ready: a fake OCR home and node standing in for python (it rejects `-X utf8` at once, so a
// request that passes validation fails fast with 500 instead of scanning).
const home = mkdtempSync(path.join(os.tmpdir(), 'jlpt-region-test-'));
mkdirSync(path.join(home, 'src'));
writeFileSync(path.join(home, 'src', 'ocr.py'), '');
const app = express();
app.use((req, _res, next) => { req.user = { id: Number(req.get('X-User')) }; next(); });
app.use('/', createJlptImportRouter({ python: process.execPath, ocrHome: home }));
const server = app.listen(0);
after(() => { server.close(); rmSync(home, { recursive: true, force: true }); });
const post = (query, body = Buffer.from('%PDF-1.4'), type = 'application/pdf', user = 1) =>
    fetch(`http://127.0.0.1:${server.address().port}/scan-region?${new URLSearchParams(query)}`,
        { method: 'POST', headers: { 'Content-Type': type, 'X-User': String(user) }, body });

test('the endpoint rejects bad boxes, missing files and pages beyond an image before scanning', async () => {
    assert.equal((await post({ page: '1', box: '0,0,10,10' })).status, 400);
    assert.equal((await post({ page: '1', box: '0,0,100,100' }, Buffer.alloc(0))).status, 400);
    assert.equal((await post({ page: '1', box: '0,0,100,100' }, Buffer.from('x'), 'text/plain')).status, 400);
    assert.equal((await post({ page: '2', box: '0,0,100,100' }, Buffer.from('png'), 'image/png')).status, 400);
    const response = await post({ page: '1', box: '0,0,100,100', sample: '1' });
    assert.equal(response.status, 400, 'no sample is configured');
});

test('each admin gets a limited number of region scans per minute', async () => {
    const statuses = [];
    for (let call = 0; call < 11; call++) statuses.push((await post({ page: '1', box: '0,0,100,100' }, undefined, undefined, 7)).status);
    assert.deepEqual(statuses.slice(0, 10), Array(10).fill(500));
    assert.equal(statuses[10], 429);
    assert.equal((await post({ page: '1', box: '0,0,100,100' }, undefined, undefined, 8)).status, 500, 'another admin is not limited');
});

test('scan uploads go to disk up to the configured limit and larger ones are refused', async () => {
    const small = express();
    small.use((req, _res, next) => { req.user = { id: 1 }; next(); });
    small.use('/', createJlptImportRouter({ python: process.execPath, ocrHome: home, sourceMegabytes: 1 }));
    const listener = small.listen(0);
    try {
        const send = body => fetch(`http://127.0.0.1:${listener.address().port}/scan-region?page=1&box=0,0,100,100`,
            { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body });
        const refused = await send(Buffer.alloc(1024 * 1024 + 1));
        assert.equal(refused.status, 413);
        assert.match((await refused.json()).message, /1 MB/);
        assert.equal((await send(Buffer.alloc(1024 * 1024))).status, 500, 'within the limit it reaches the scanner');
        const status = await (await fetch(`http://127.0.0.1:${listener.address().port}/status`)).json();
        assert.equal(status.maxMegabytes, 1);
    } finally {
        listener.close();
    }
});
