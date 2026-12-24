const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { createListeningVideos, videoIdOf } = require('../services/listeningVideos');
const { createVideoRouter, createVideoAdminRouter } = require('../routes/videoRoutes');

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 24);
const ID = 'aB3-_xYz012';
const own = { levels: ['N4'], topic: 'Vlog đời sống', intro: 'Một buổi tối đi dạo quanh ga Tokyo.' };

function fakeDatabase(reply = () => [[]]) {
    const events = [];
    return { events, query: async (sql, params) => { events.push({ sql, params }); return reply(sql, params); } };
}
const writes = db => db.events.filter(event => /^\s*(INSERT|UPDATE|DELETE)/.test(event.sql));

// A video as videos.list answers it, with the parts a test wants to change.
function video(id, { snippet, contentDetails, status } = {}) {
    return {
        id,
        snippet: { title: '夜の東京駅を散歩します', channelTitle: 'Tokyo Walk', liveBroadcastContent: 'none', thumbnails: { maxres: { width: 1280 } }, ...snippet },
        contentDetails: { duration: 'PT12M5S', contentRating: {}, ...contentDetails },
        status: { embeddable: true, madeForKids: false, privacyStatus: 'public', ...status }
    };
}
function fakeYouTube(items, { status = 200, body } = {}) {
    const requests = [];
    const fetcher = async (url, options) => {
        requests.push({ url: new URL(url), options });
        const asked = new URL(url).searchParams.get('id').split(',');
        return { ok: status === 200, status, json: async () => body ?? { items: items.filter(item => asked.includes(item.id)) } };
    };
    return { requests, fetcher };
}
const service = (db, youtube, options) => createListeningVideos({ db, apiKey: 'key', fetcher: youtube?.fetcher, clock: () => NOW, ...options });

test('every kind of YouTube link gives the video id, anything else is refused', () => {
    for (const link of [
        ID, ` https://www.youtube.com/watch?v=${ID} `, `https://www.youtube.com/watch?list=PL123&v=${ID}&t=30s`, `youtube.com/watch?v=${ID}`,
        `https://m.youtube.com/watch?v=${ID}`, `https://music.youtube.com/watch?v=${ID}`, `https://youtu.be/${ID}?si=abc&t=5`,
        `https://www.youtube.com/shorts/${ID}`, `https://www.youtube.com/live/${ID}?feature=share`, `https://www.youtube-nocookie.com/embed/${ID}`
    ]) assert.equal(videoIdOf(link), ID, link);
    for (const link of [
        '', undefined, ['a'], 'xin chào', 'https://www.youtube.com/@kenhnao', 'https://www.youtube.com/playlist?list=PL123', 'https://www.youtube.com/watch',
        `https://vimeo.com/${ID}`, `https://youtube.com.evil.example/watch?v=${ID}`, `https://evil.example/?u=https://youtu.be/${ID}`, 'https://youtu.be/short'
    ]) assert.equal(videoIdOf(link), null, String(link));
});

test('a video is added with what YouTube says about it and the three things the admin wrote', async () => {
    const db = fakeDatabase();
    const youtube = fakeYouTube([video(ID)]);
    await service(db, youtube).add({ link: `https://youtu.be/${ID}`, ...own, topic: '  Vlog   đời sống ', intro: `${own.intro}\n` });
    assert.deepEqual(writes(db)[0].params, [[ID, '夜の東京駅を散歩します', 'Tokyo Walk', 725, true, 'N4', 'Vlog đời sống', own.intro, NOW]]);

    const [{ url, options }] = youtube.requests;
    assert.equal(url.origin + url.pathname, 'https://youtube.googleapis.com/youtube/v3/videos');
    assert.equal(url.searchParams.get('part'), 'snippet,contentDetails,status');
    assert.equal(options.headers['X-Goog-Api-Key'], 'key');
    assert.doesNotMatch(url.href, /key=/, 'the API key stays out of the address');
});

test('a video learners could not watch is refused with the reason', async () => {
    for (const [change, reason] of [
        [{ status: { madeForKids: true } }, /dành cho trẻ em/],
        [{ status: { embeddable: false } }, /không cho phát/],
        [{ contentDetails: { contentRating: { ytRating: 'ytAgeRestricted' } } }, /độ tuổi/],
        [{ contentDetails: { regionRestriction: { blocked: ['US', 'VN'] } } }, /Việt Nam/],
        [{ contentDetails: { regionRestriction: { allowed: ['JP'] } } }, /Việt Nam/],
        [{ snippet: { liveBroadcastContent: 'live' } }, /trực tiếp/],
        [{ contentDetails: { duration: 'P0D' } }, /trực tiếp/]
    ]) {
        const db = fakeDatabase();
        await assert.rejects(service(db, fakeYouTube([video(ID, change)])).add({ link: ID, ...own }),
            error => error.status === 422 && reason.test(error.message));
        assert.equal(writes(db).length, 0);
    }
    await assert.rejects(service(fakeDatabase(), fakeYouTube([])).lookup(ID), error => error.status === 422 && /Không tìm thấy/.test(error.message));

    const allowed = video(ID, { contentDetails: { duration: 'PT1H2M', regionRestriction: { allowed: ['JP', 'VN'] } }, snippet: { thumbnails: {} } });
    assert.deepEqual(await service(fakeDatabase(), fakeYouTube([allowed])).lookup(ID),
        { youtubeId: ID, title: '夜の東京駅を散歩します', channel: 'Tokyo Walk', seconds: 3720, hd: false });
});

test('a video can suit several levels: kept easiest first and each once, given back as a list', async () => {
    const db = fakeDatabase(() => [{ affectedRows: 1 }]);
    await service(db).update('3', { ...own, levels: ['N3', 'N5', 'N4', 'N5'] });
    assert.equal(writes(db)[0].params[0], 'N5,N4,N3');
    const videos = service(fakeDatabase(() => [[{ youtubeId: ID, level: 'N5,N4' }]]));
    assert.deepEqual((await videos.list())[0].levels, ['N5', 'N4']);
    assert.deepEqual((await videos.listAll())[0].levels, ['N5', 'N4']);
});

test('a level and a topic are required before YouTube is asked, the introduction can stay empty', async () => {
    const youtube = fakeYouTube([video(ID)]);
    for (const wrong of [{ levels: ['N6'] }, { levels: [] }, { levels: undefined }, { levels: 'N5' }, { topic: ' ' }, { topic: 'a'.repeat(41) }, { intro: 'a'.repeat(301) }]) {
        await assert.rejects(service(fakeDatabase(), youtube).add({ link: ID, ...own, ...wrong }), error => error.status === 400);
        await assert.rejects(service(fakeDatabase(), youtube).update('3', { ...own, ...wrong }), error => error.status === 400);
    }
    await assert.rejects(service(fakeDatabase(), youtube).add(), error => error.status === 400);
    assert.equal(youtube.requests.length, 0);

    const db = fakeDatabase();
    for (const intro of ['', undefined]) await service(db, youtube).add({ link: ID, ...own, intro });
    assert.deepEqual(writes(db).map(({ params: [row] }) => row[7]), ['', '']);
});

test('a video is listed once, also when two admins add it at the same moment', async () => {
    const youtube = fakeYouTube([video(ID)]);
    await assert.rejects(service(fakeDatabase(() => [[{ id: 1 }]]), youtube).lookup(ID), error => error.status === 409);
    assert.equal(youtube.requests.length, 0);
    const race = fakeDatabase(sql => {
        if (/^INSERT/.test(sql)) throw Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' });
        return [[]];
    });
    await assert.rejects(service(race, youtube).add({ link: ID, ...own }), error => error.status === 409);
});

test('without a working API key nothing is added, and the admin reads what to fix', async () => {
    await assert.rejects(service(fakeDatabase(), null, { apiKey: undefined }).lookup(ID), error => error.status === 503 && /YOUTUBE_API_KEY/.test(error.message));
    const refused = (status, reason) => fakeYouTube([], { status, body: { error: { code: status, errors: [{ reason }] } } });
    for (const [youtube, message] of [
        [refused(400, 'badRequest'), /từ chối YOUTUBE_API_KEY/], [refused(403, 'accessNotConfigured'), /từ chối YOUTUBE_API_KEY/],
        [refused(403, 'quotaExceeded'), /hết số lượt/], [refused(500, 'backendError'), /thử lại sau ít phút/],
        [fakeYouTube([], { body: {} }), /thử lại sau ít phút/],
        [{ fetcher: async () => { throw new TypeError('fetch failed'); } }, /thử lại sau ít phút/]
    ]) await assert.rejects(service(fakeDatabase(), youtube).lookup(ID), error => error.status === 502 && message.test(error.message));
});

test('learners get playable videos only, the admin gets all of them with the reason', async () => {
    const details = { youtubeId: ID, title: 'T', channel: 'C', seconds: 725, topic: 'Du lịch', intro: 'I' };
    const row = { ...details, level: 'N4' };
    const open = fakeDatabase(() => [[{ ...row, hd: 1 }]]);
    assert.deepEqual(await service(open).list(), [{ ...details, levels: ['N4'], hd: true }]);
    assert.match(open.events[0].sql, /WHERE status = 'ok' AND fetched_at_ms > \?/);
    assert.deepEqual(open.events[0].params, [NOW - 29 * DAY]);

    const all = await service(fakeDatabase(() => [[
        { id: 3, ...row, status: 'ok', fetchedAt: NOW - DAY }, { id: 2, ...row, status: 'embed_off', fetchedAt: NOW }, { id: 1, ...row, status: 'ok', fetchedAt: NOW - 40 * DAY }
    ]])).listAll();
    assert.deepEqual(all[0], { id: 3, ...details, levels: ['N4'], problem: null });
    assert.match(all[1].problem, /không cho phát/);
    assert.match(all[2].problem, /30 ngày/);
});

test('the daily check hides a video that is gone or locked, shows it again when it is back, and asks fifty at a time', async () => {
    const ids = Array.from({ length: 51 }, (_, index) => `video-${String(index).padStart(5, '0')}`);
    const db = fakeDatabase(sql => /^SELECT/.test(sql) ? [ids.map(youtubeId => ({ youtubeId }))] : [{ affectedRows: 1 }]);
    const youtube = fakeYouTube(ids.slice(1).map((id, index) => video(id, index === 0 ? { status: { embeddable: false } } : {})));
    await service(db, youtube).refresh();
    assert.deepEqual(db.events[0].params, [NOW - 20 * 60 * 60 * 1000]);
    assert.deepEqual(youtube.requests.map(({ url }) => url.searchParams.get('id').split(',').length), [50, 1]);

    const saved = new Map(writes(db).slice(0, 51).map(({ sql, params }) => [params.at(-1), { sql, params }]));
    assert.match(saved.get(ids[0]).sql, /SET status = 'gone'/);
    assert.doesNotMatch(saved.get(ids[0]).sql, /fetched_at_ms/, 'a stored title keeps its age when YouTube says nothing about it');
    assert.deepEqual(saved.get(ids[1]).params, ['夜の東京駅を散歩します', 'Tokyo Walk', 725, true, 'embed_off', NOW, ids[1]]);
    assert.equal(saved.get(ids[2]).params[4], 'ok');
});

test('when YouTube cannot be asked nothing is hidden, but a title is not kept past the limit', async () => {
    const db = fakeDatabase(sql => /^SELECT/.test(sql) ? [[{ youtubeId: ID }]] : [{ affectedRows: 1 }]);
    await assert.rejects(service(db, fakeYouTube([], { status: 503, body: {} })).refresh(), error => error.status === 502);
    const [drop, ...others] = writes(db);
    assert.equal(others.length, 0);
    assert.match(drop.sql, /SET title = '', channel = '', duration_seconds = 0/);
    assert.deepEqual(drop.params, [NOW - 29 * DAY]);
});

test('changing or deleting asks for a real id and says when the video is no longer there', async () => {
    const db = fakeDatabase(() => [{ affectedRows: 1 }]);
    assert.equal(await service(db).update('3', { ...own, levels: ['N3'] }), 3);
    assert.deepEqual(writes(db)[0].params, ['N3', 'Vlog đời sống', own.intro, 3]);
    assert.equal(await service(db).remove('3'), 3);
    for (const id of ['0', '1.5', '3 OR 1=1', undefined]) await assert.rejects(service(db).remove(id), error => error.status === 400);
    const missing = fakeDatabase(() => [{ affectedRows: 0 }]);
    await assert.rejects(service(missing).update('3', own), error => error.status === 404);
    await assert.rejects(service(missing).remove('3'), error => error.status === 404);
});

test('the routes answer with data, the reason for a refusal, or a plain message when the server fails', async () => {
    const app = express();
    app.use(express.json());
    const refuse = Object.assign(new Error('Video này đã có trong danh sách.'), { status: 409 });
    const videos = {
        ready: false, list: async () => [{ youtubeId: ID }], listAll: async () => { throw new Error('ER_SECRET at 10.0.0.1'); },
        lookup: async link => ({ link }), add: async () => { throw refuse; }
    };
    app.use('/api/videos', createVideoRouter(videos));
    app.use('/admin', createVideoAdminRouter(videos));
    const server = app.listen(0);
    try {
        const base = `http://127.0.0.1:${server.address().port}`;
        const open = await fetch(`${base}/api/videos`);
        assert.equal(open.headers.get('cache-control'), 'no-cache');
        assert.deepEqual(await open.json(), { videos: [{ youtubeId: ID }] });
        assert.deepEqual(await (await fetch(`${base}/admin/lookup?link=abc`)).json(), { video: { link: 'abc' } });
        const known = await fetch(`${base}/admin`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        assert.deepEqual([known.status, await known.json()], [409, { error: 'Video này đã có trong danh sách.' }]);
        const broken = await fetch(`${base}/admin`);
        assert.equal(broken.status, 500);
        assert.doesNotMatch(await broken.text(), /SECRET/);
    } finally {
        server.close();
    }
});

test('only the admin routes can change the list', () => {
    const source = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    const admin = source('routes/adminRoutes.js');
    assert.ok(admin.indexOf('router.use(adminMiddleware)') < admin.indexOf("router.use('/videos'"));
    assert.match(source('server.js'), /app\.use\('\/api\/videos', require\('\.\/routes\/videoRoutes'\)\.createVideoRouter\(\)\)/);
});

test('the daily job needs its secret, and answers after the video check even when the news part fails', async t => {
    const db = fakeDatabase(sql => {
        if (!sql.includes('listening_videos')) throw new Error('no news tables');
        return [[{ youtubeId: ID }]];
    });
    const file = require.resolve('../config/db');
    require.cache[file] = { id: file, filename: file, loaded: true, exports: db };
    Object.assign(process.env, { CRON_SECRET: 'secret', YOUTUBE_API_KEY: 'key' });
    t.mock.method(console, 'warn', () => {});
    t.mock.method(globalThis, 'fetch', async () => {
        await new Promise(resolve => setTimeout(resolve, 20));
        return { ok: true, status: 200, json: async () => ({ items: [video(ID)] }) };
    });
    const { cron } = require('../controllers/rssController');
    const call = async authorization => {
        const res = { set() {}, sendStatus(code) { res.code = code; }, status(code) { res.code = code; return res; }, json() {} };
        await cron({ get: () => authorization }, res);
        return res.code;
    };

    assert.equal(await call('Bearer wrong'), 401);
    assert.equal(writes(db).length, 0);
    assert.equal(await call('Bearer secret'), 503);
    assert.ok(writes(db).some(event => event.params.includes('夜の東京駅を散歩します')), 'the title was fetched again before the answer');
});
