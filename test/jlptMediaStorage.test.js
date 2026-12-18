const assert = require('node:assert/strict');
const { promises: fs } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const { test } = require('node:test');
const express = require('express');
const sharp = require('sharp');
const { createExamStore } = require('../services/jlptExamStore');
const { createJlptExamRouter } = require('../routes/jlptExamRoutes');
const { diskStorage, r2Settings, r2Storage } = require('../services/jlptMediaStorage');

const id = '00000000-0000-4000-8000-0000000000aa';
const other = '00000000-0000-4000-8000-0000000000bb';
const digest = 'a'.repeat(64);

// A bucket in memory that lists two objects a page, as R2 pages at 1000.
function bucket() {
    const objects = new Map();
    let gets = 0;
    return { objects, get gets() { return gets; }, async send({ constructor: { name }, input }) {
        if (name === 'PutObjectCommand') {
            const body = Buffer.concat(await input.Body.toArray());
            assert.equal(body.length, input.ContentLength);
            objects.set(input.Key, { body, type: input.ContentType });
            return {};
        }
        if (name === 'ListObjectsV2Command') {
            const keys = [...objects.keys()].filter(key => key.startsWith(input.Prefix)).sort();
            const start = Number(input.ContinuationToken ?? 0);
            return { Contents: keys.slice(start, start + 2).map(Key => ({ Key, Size: objects.get(Key).body.length })),
                NextContinuationToken: start + 2 < keys.length ? String(start + 2) : undefined };
        }
        if (name === 'DeleteObjectsCommand') {
            input.Delete.Objects.forEach(({ Key }) => objects.delete(Key));
            return {};
        }
        gets++;
        if (!objects.has(input.Key)) throw Object.assign(new Error(), { name: 'NoSuchKey' });
        return { Body: Readable.from([objects.get(input.Key).body]) };
    } };
}

async function folder(t) {
    const work = await fs.mkdtemp(path.join(os.tmpdir(), 'nihongo-jlpt-storage-'));
    t.after(() => fs.rm(work, { recursive: true, force: true }));
    return work;
}

test('disk and R2 storage keep, list, hand out and remove an exam\'s files the same way', async t => {
    const work = await folder(t);
    const client = bucket();
    const kinds = { disk: diskStorage(path.join(work, 'disk')), r2: r2Storage({ client, bucket: 'b', prefix: 'db', cache: path.join(work, 'cache') }) };
    for (const [kind, storage] of Object.entries(kinds)) {
        assert.equal((await storage.list(id)).size, 0, kind);
        for (const [exam, name] of [[id, '1'], [id, '2'], [id, '3'], [other, '1']]) {
            const file = path.join(work, `${kind}-upload`);
            await fs.writeFile(file, `body ${name}`);
            await storage.put(exam, name.repeat(64), file, 'image/webp');
        }
        assert.deepEqual([...await storage.list(id)].sort(), ['1', '2', '3'].map(name => [name.repeat(64), 6]), kind);
        assert.equal(await fs.readFile(await storage.local(id, '2'.repeat(64)), 'utf8'), 'body 2');
        await storage.remove(id, ['1'.repeat(64)]);
        assert.equal((await storage.list(id)).size, 2);
        await storage.remove(id);
        assert.equal((await storage.list(id)).size, 0);
        assert.equal((await storage.list(other)).size, 1, 'another exam keeps its files');
    }
    assert.equal(client.objects.get(`db/${other}/${'1'.repeat(64)}`).type, 'image/webp');
});

test('a local copy from R2 is fetched once, and a missing object leaves nothing behind', async t => {
    const cache = path.join(await folder(t), 'cache');
    const client = bucket();
    const storage = r2Storage({ client, bucket: 'b', prefix: 'db', cache });
    client.objects.set(`db/${id}/${digest}`, { body: Buffer.from('pdf') });
    await storage.local(id, digest);
    await storage.local(id, digest);
    assert.equal(client.gets, 1);
    await assert.rejects(storage.local(id, 'b'.repeat(64)), error => error.status === 404);
    assert.deepEqual(await fs.readdir(cache), [digest]);
});

test('R2 settings are all or nothing, and links are signed, expiring and named', async () => {
    const env = { R2_ACCOUNT_ID: 'acc', R2_ACCESS_KEY_ID: 'key', R2_SECRET_ACCESS_KEY: 'hidden', R2_BUCKET: 'kho-de', MYSQL_DBNAME: 'db' };
    assert.equal(r2Settings({ MYSQL_DBNAME: 'db' }), null);
    assert.throws(() => r2Settings({ ...env, R2_BUCKET: '' }), /R2_BUCKET/);
    const { url } = await r2Storage({ ...r2Settings(env), cache: '' }).serve(id, digest, { mimeType: 'application/pdf', filename: "Đề (N3)'.pdf" });
    const link = new URL(url);
    assert.equal(link.hostname, 'kho-de.acc.r2.cloudflarestorage.com');
    assert.equal(link.pathname, `/db/${id}/${digest}`);
    assert.equal(link.searchParams.get('X-Amz-Expires'), '21600');
    assert.equal(link.searchParams.get('response-content-disposition'), "attachment; filename*=UTF-8''%C4%90%E1%BB%81%20%28N3%29%27.pdf");
    assert.equal(url.includes('hidden'), false);
});

test('an exam saved to R2 uploads its files, serves them by redirect and drops unused ones', async t => {
    const work = await folder(t);
    const client = bucket();
    let row;
    const execute = async (sql, values) => {
        if (sql.startsWith('SELECT')) return [row ? [{ ...row }] : []];
        if (sql.startsWith('INSERT')) row = { id, revision: 0, operationId: values[1], document: '{}', assets: '{}', isPublic: 0 };
        if (sql.startsWith('UPDATE')) row = { ...row, revision: row.revision + 1, operationId: values[0], document: values[9], assets: values[10], isPublic: values[11] };
        return [{}];
    };
    const connection = { execute, query: async () => [{}], beginTransaction() {}, commit() {}, async rollback() {}, release() {} };
    const store = createExamStore({ db: { execute, getConnection: async () => connection }, staging: work,
        storage: r2Storage({ client, bucket: 'b', prefix: 'db', cache: path.join(work, 'cache'),
            sign: async (_client, { input }) => `https://r2.test/${input.Key}` }) });
    const png = color => sharp({ create: { width: 40, height: 40, channels: 3, background: color } }).png().toBuffer();
    await fs.writeFile(path.join(work, 'source.png'), await png('red'));
    const figure = async color => ({ page: 1, width: 40, height: 40, src: `data:image/png;base64,${(await png(color)).toString('base64')}` });
    const input = async (revision, color) => ({ title: 'Đề', level: 'N3', operationId: `00000000-0000-4000-8000-00000000000${revision + 1}`,
        revision, isPublic: true, totalPages: 1, pages: [{ number: 1, width: 40, height: 40, kind: 'questions', blocks: [] }], passages: [], sections: [],
        records: [{ id: 1, page: 1, number: 1, group: 1, section: 'grammar', prompt: '問', choices: [{ id: 1, text: 'a' }, { id: 2, text: 'b' }],
            correctChoice: 1, reviewStatus: 'reviewed', figure: await figure(color) }] });
    const stage = async () => { const dir = await fs.mkdtemp(path.join(work, 'save-')); return dir; };
    await store.save(id, await input(0, 'blue'), { source: { path: path.join(work, 'source.png'), filename: 'de.png', mimeType: 'image/png' } }, 1, await stage());
    assert.equal(client.objects.size, 2);
    const before = [...client.objects.keys()];
    await store.save(id, await input(1, 'green'), {}, 1, await stage());
    assert.equal(client.objects.size, 2, 'the replaced figure is removed');
    const source = JSON.parse(row.document).source.assetId;
    const image = Object.keys(JSON.parse(row.assets)).find(name => name !== source);
    assert.equal(before.includes(`db/${id}/${image}`), false);

    await assert.rejects(store.asset(id, source, true), error => error.status === 404, 'learners never get a link to the source');
    const server = express().use('/exams', createJlptExamRouter(store, { sourceMegabytes: 1, audioMegabytes: 1 })).listen(0);
    t.after(() => server.close());
    const response = await fetch(`http://127.0.0.1:${server.address().port}/exams/${id}/media/${image}`, { redirect: 'manual' });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), `https://r2.test/db/${id}/${image}`);

    client.objects.delete(`db/${id}/${source}`);
    await assert.rejects(store.save(id, await input(2, 'green'), {}, 1, await stage()), error => error.status === 409);
    assert.equal(await store.remove(id, 2), true);
    assert.equal(client.objects.size, 0);
});
