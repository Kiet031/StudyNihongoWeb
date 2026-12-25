const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..', 'public');
const origin = 'https://hanano.test';
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// Chạy sw.js thật với Cache Storage giả; network quyết định mạng trả gì.
function worker(network) {
    const stores = new Map();
    const keyOf = key => new URL(typeof key === 'string' ? key : key.url, origin).href;
    const open = async name => {
        if (!stores.has(name)) stores.set(name, new Map());
        const store = stores.get(name);
        return {
            put: async (key, response) => { store.set(keyOf(key), response); },
            match: async key => store.get(keyOf(key))?.clone(),
            addAll: async requests => { for (const request of requests) store.set(keyOf(request), new Response(`saved ${keyOf(request)}`)); }
        };
    };
    const handlers = {};
    const self = {
        location: { origin }, clients: { claim: async () => {} }, skipWaiting: async () => {},
        addEventListener: (type, handler) => { handlers[type] = handler; }
    };
    class SiteRequest extends Request { constructor(url, options) { super(new URL(url, origin), options); } }
    const context = {
        self, URL, Request: SiteRequest, Promise, console,
        caches: { open, keys: async () => [...stores.keys()], delete: async name => stores.delete(name) },
        fetch: async request => network(typeof request === 'string' ? request : request.url)
    };
    vm.runInNewContext(read('sw.js'), context);
    async function lifecycle(type) { const waits = []; handlers[type]({ waitUntil: wait => waits.push(wait) }); await Promise.all(waits); }
    async function request(url, { mode = 'no-cors', method = 'GET', headers = {} } = {}) {
        const waits = [];
        let answer = null;
        handlers.fetch({
            request: { url: new URL(url, origin).href, mode, method, headers: new Headers(headers) },
            respondWith: response => { answer = response; }, waitUntil: wait => waits.push(wait)
        });
        const response = answer && await answer;
        await Promise.all(waits);
        return response && response.text();
    }
    const saved = () => [...stores.values()].flatMap(store => [...store.keys()]);
    return { lifecycle, request, saved, stores };
}

test('API calls, uploads, audio and writes never go through the service worker', async () => {
    const sw = worker(async () => new Response('network'));
    for (const url of ['/api/auth/me', '/api/flashcards/review?limit=1', '/uploads/avatars/user_1_2.png', '/sounds/stamp.mp3', '/sw.js', 'https://accounts.google.com/gsi/client']) {
        assert.equal(await sw.request(url), null, url);
    }
    assert.equal(await sw.request('/index.html', { method: 'POST' }), null);
    assert.equal(await sw.request('/Global/a.js', { headers: { range: 'bytes=0-1' } }), null);
    assert.deepEqual(sw.saved(), []);
});

test('pages and code come from the network first, so a deploy shows at once', async () => {
    let version = 'old';
    const sw = worker(async () => new Response(version));
    assert.equal(await sw.request('/FlashCard/flashcard.html?set=3', { mode: 'navigate' }), 'old');
    assert.equal(await sw.request('/Global/nihongo.css'), 'old');
    version = 'new';
    assert.equal(await sw.request('/FlashCard/flashcard.html?set=3', { mode: 'navigate' }), 'new');
    assert.equal(await sw.request('/Global/nihongo.css'), 'new');
    assert.ok(sw.saved().every(url => !url.includes('?')), 'a page is saved without its query');
});

test('offline, a visited page opens from the saved copy and the others show the offline page', async () => {
    let online = true;
    const sw = worker(async url => { if (!online) throw new TypeError('offline'); return new Response(`live ${url}`); });
    await sw.lifecycle('install');
    await sw.request('/', { mode: 'navigate' });
    await sw.request('/AdminUI/admin.html', { mode: 'navigate' });
    online = false;
    assert.equal(await sw.request('/index.html?q=x', { mode: 'navigate' }), `live ${origin}/`);
    assert.equal(await sw.request('/JLPTUI/jlpt.html', { mode: 'navigate' }), `saved ${origin}/offline.html`);
    assert.equal(await sw.request('/AdminUI/admin.html', { mode: 'navigate' }), `saved ${origin}/offline.html`, 'admin pages are never saved');
    await assert.rejects(sw.request('/Global/never-loaded.js'));
});

test('error responses are not saved and old caches go away', async () => {
    const sw = worker(async () => new Response('broken', { status: 500 }));
    await sw.request('/index.html', { mode: 'navigate' });
    await sw.request('https://cdnjs.cloudflare.com/x.css');
    assert.deepEqual(sw.saved(), []);
    sw.stores.set('hanano-shell-v0', new Map());
    sw.stores.set('someone-else', new Map());
    await sw.lifecycle('activate');
    assert.ok(!sw.stores.has('hanano-shell-v0'));
    assert.ok(sw.stores.has('someone-else'));
});

test('versioned CDN files are reused, "latest" ones refresh for the next visit', async () => {
    let version = 'one';
    const sw = worker(async () => new Response(version));
    const pinned = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css';
    const latest = 'https://cdn.jsdelivr.net/npm/marked/marked.min.js';
    await sw.request(pinned);
    await sw.request(latest);
    version = 'two';
    assert.equal(await sw.request(pinned), 'one');
    assert.equal(await sw.request(latest), 'one');
    assert.equal(await sw.request(pinned), 'one');
    assert.equal(await sw.request(latest), 'two');
});

test('every file the manifest and the service worker name exists', () => {
    const manifest = JSON.parse(read('manifest.webmanifest'));
    const icons = [...manifest.icons, ...manifest.shortcuts.flatMap(shortcut => shortcut.icons)].map(icon => icon.src);
    const precached = [...read('sw.js').match(/const PRECACHE = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map(match => match[1]);
    const pages = [manifest.start_url, ...manifest.shortcuts.map(shortcut => shortcut.url)];
    for (const file of [...icons, ...precached, ...pages]) assert.ok(fs.existsSync(path.join(root, file)), file);
    assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'));
});

test('every page links the manifest, the icons and the install script', () => {
    const pages = fs.readdirSync(root, { recursive: true }).filter(file => file.endsWith('.html') && file !== 'offline.html');
    assert.ok(pages.length >= 17);
    for (const page of pages) {
        const html = read(page);
        assert.match(html, /<title>[^<]*Hanano[^<]*<\/title>/, page);
        for (const target of ['manifest.webmanifest', 'icons/apple-touch-icon-180.png', 'icons/favicon.svg', 'icons/favicon-32.png', 'Global/pwa.js']) {
            const href = html.match(new RegExp(`(?:href|src)="((?:\\.\\./)?${target.replaceAll('.', '\\.')})"`))?.[1];
            assert.ok(href, `${page}: ${target}`);
            assert.ok(fs.existsSync(path.join(root, path.dirname(page), href)), `${page}: ${href}`);
        }
    }
});

test('the version endpoint names the deployed commit and is never cached', () => {
    // server.js mở cổng ngay khi được gọi, nên chạy trong tiến trình riêng và đổi sang cổng trống (.env đặt sẵn cổng 3000).
    const script = `
        const http = require('node:http'), listen = http.Server.prototype.listen;
        http.Server.prototype.listen = function (...args) {
            this.once('listening', async () => {
                const response = await fetch('http://127.0.0.1:' + this.address().port + '/api/version');
                console.log('RESULT ' + JSON.stringify([response.headers.get('cache-control'), await response.json()]));
                process.exit();
            });
            return listen.call(this, 0, '127.0.0.1', args.at(-1));
        };
        require('./server');`;
    const run = spawnSync(process.execPath, ['-e', script], {
        cwd: path.join(root, '..'), encoding: 'utf8', timeout: 30_000, env: { ...process.env, VERCEL_GIT_COMMIT_SHA: 'abc123' }
    });
    const result = run.stdout.match(/RESULT (.*)/)?.[1];
    assert.ok(result, run.stderr);
    assert.deepEqual(JSON.parse(result), ['no-store', { version: 'abc123' }]);
});

// Đổi tên một phần tử mà quên sửa pwa.js thì nút Cập nhật có thể hiện giữa lúc đang làm bài.
test('the work that holds back the update notice still exists in the pages', () => {
    const work = read('Global/pwa.js').match(/const WORK = \[([\s\S]*?)\]\.join/)[1];
    const names = [...work.matchAll(/#([\w-]+)|\.(daily-room|msg-user)/g)].map(match => match[1] || match[2]);
    assert.ok(names.length >= 10);
    const sources = fs.readdirSync(root, { recursive: true }).filter(file => /\.(html|js)$/.test(file) && !/(sw|pwa)\.js$/.test(file)).map(read).join('\n');
    for (const name of names) assert.ok(sources.includes(name), name);
});
