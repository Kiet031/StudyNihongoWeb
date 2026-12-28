// Đường dẫn API mới phải làm đúng việc của đường dẫn cũ: chạy route thật với cơ sở dữ liệu giả rồi so từng câu SQL.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.TOKEN_SECRET = 'test-secret';
test.mock.timers.enable({ apis: ['Date'], now: Date.now() });   // cũ và mới gọi cùng một thời điểm; bật trước khi nạp route
let sql = [];
let mails = 0;
const query = async (text, params) => {
    if (text.includes('FROM auth_sessions')) return [[{ id: 7, username: 'kiet', role: 'user' }]];
    if (text.includes('rate_limits')) return [[{ hits: 1, window_start_ms: Date.now() }]];
    sql.push({ text: text.replace(/\s+/g, ' ').trim(), params: (params || []).map(value => value instanceof Date ? 'date' : value) });
    if (/^\s*(INSERT|UPDATE|DELETE)/.test(text)) return [{ insertId: 99, affectedRows: 1 }];
    return [[{ id: 5, set_id: 8, title: 'N5', is_public: 1, frontHTML: 'a', backHTML: 'b', front_html: 'a', back_html: 'b',
        prev: JSON.stringify({ interval: 0, ease: 2.5, reps: 0, lapses: 0 }), prevAt: new Date() }]];
};
const connection = { query, execute: query, async beginTransaction() {}, async commit() {}, async rollback() {}, release() {} };
const stub = (name, exports) => { require.cache[require.resolve(name)] = { id: name, loaded: true, exports }; };
stub('../config/db', { query, execute: query, getConnection: async () => connection });
stub('nodemailer', { createTransport: () => ({ sendMail: async () => { mails++; } }) });

const app = express();
app.use(express.json());
app.use('/api/history', require('../routes/historyRoutes'));
app.use('/api/search-history', require('../routes/searchHistoryRoutes'));
app.use('/api/flashcards', require('../routes/flashcardRoutes'));
app.use('/api/flashcard-sets', require('../routes/flashcardSetRoutes'));
app.use('/api/public-flashcard-sets', require('../routes/publicFlashcardSetRoutes'));
app.use('/api/bug-reports', require('../routes/bugReportRoutes').router);

const token = jwt.sign({ id: 7, sid: '00000000-0000-4000-8000-000000000000' }, process.env.TOKEN_SECRET, { expiresIn: '5m' });
let server;
let base;
const quiet = ['log', 'warn', 'error'].map(name => [name, console[name]]);
let warnings = [];
test.before(async () => {
    console.log = console.error = () => {};
    console.warn = message => warnings.push(message);
    await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
    base = `http://127.0.0.1:${server.address().port}/api`;
});
test.after(() => { quiet.forEach(([name, fn]) => { console[name] = fn; }); server.close(); });

async function call(line, body, signedIn = true) {
    const [method, path] = line.split(' ');
    sql = [];
    warnings = [];
    const response = await fetch(base + path, {
        method,
        headers: { ...(signedIn ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body && JSON.stringify(body)
    });
    const text = await response.text();
    return { status: response.status, old: response.headers.get('deprecation') === 'true', warnings, sql, body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text };
}

const cards = [{ frontHTML: 'a', backHTML: 'b' }];
// [cũ, body cũ, mới, body mới, mã của đường dẫn mới, cần đăng nhập]
const pairs = [
    ['GET /history/all', null, 'GET /search-history', null, 200],
    ['DELETE /history/all', null, 'DELETE /search-history', null, 200],
    ['DELETE /history/%E7%8C%AB', null, 'DELETE /search-history/%E7%8C%AB', null, 200],
    ['POST /flashcards/create-set', { title: 'N5', cards }, 'POST /flashcard-sets', { title: 'N5', cards }, 201],
    ['GET /flashcards/my-sets', null, 'GET /flashcard-sets', null, 200],
    ['PUT /flashcards/set/8/edit', { title: 'N5', cards }, 'PUT /flashcard-sets/8', { title: 'N5', cards }, 200],
    ['DELETE /flashcards/set/8', null, 'DELETE /flashcard-sets/8', null, 200],
    ['GET /flashcards/set/8/manage', null, 'GET /flashcard-sets/8/cards', null, 200],
    ['GET /flashcards/set/8/study', null, 'GET /flashcard-sets/8/cards?order=study', null, 200],
    ['GET /flashcards/set/8/study?filter=starred', null, 'GET /flashcard-sets/8/cards?order=study&filter=starred', null, 200],
    ['PUT /flashcards/set/8/visibility', { isPublic: true }, 'PUT /flashcard-sets/8/visibility', { isPublic: true }, 200],
    ['POST /flashcards/set/8/reset-progress', null, 'DELETE /flashcard-sets/8/progress', null, 200],
    ['POST /flashcards/update-progress', { cardId: 5, isKnown: 1 }, 'PUT /flashcards/5/progress', { isKnown: 1 }, 200],
    ['POST /flashcards/update-progress', { cardId: 5, isKnown: null }, 'PUT /flashcards/5/progress', { isKnown: null }, 200],
    ['POST /flashcards/star', { cardId: 5, isStarred: 1 }, 'PUT /flashcards/5/star', { isStarred: 1 }, 200],
    ['GET /flashcards/review?limit=0', null, 'GET /flashcards/due?limit=0', null, 200],
    ['POST /flashcards/review', { cardId: 5, grade: 'good' }, 'POST /flashcards/5/reviews', { grade: 'good' }, 201],
    ['POST /flashcards/review/regrade', { cardId: 5, grade: 'good' }, 'PUT /flashcards/5/reviews/latest', { grade: 'good' }, 200],
    ['GET /flashcards/public?sort=popular', null, 'GET /public-flashcard-sets?sort=popular', null, 200, false],
    ['GET /flashcards/public/8', null, 'GET /public-flashcard-sets/8', null, 200, false],
    ['POST /flashcards/public/8/copy', null, 'POST /public-flashcard-sets/8/copies', null, 201],
    ['POST /flashcards/public/8/report', { reason: 'spam' }, 'POST /public-flashcard-sets/8/reports', { reason: 'spam' }, 201],
    ['POST /flashcards/report-bug', { description: 'lỗi' }, 'POST /bug-reports', { description: 'lỗi' }, 201]
];

for (const [oldLine, oldBody, newLine, newBody, status, needsLogin = true] of pairs) {
    test(`${newLine} thay cho ${oldLine}`, async () => {
        const before = await call(oldLine, oldBody);
        const sent = mails;
        const after = await call(newLine, newBody);
        assert.equal(before.status, 200, JSON.stringify(before.body));
        assert.equal(after.status, status, JSON.stringify(after.body));
        assert.deepEqual(after.sql, before.sql);
        assert.deepEqual(after.body, before.body);
        assert.deepEqual([before.old, after.old], [true, false]);
        assert.deepEqual([before.warnings.length, after.warnings.length], [1, 0]);
        if (newLine === 'POST /bug-reports') assert.equal(mails, sent + 1);
        else assert.ok(after.sql.length > 0);

        const visitor = await call(newLine, newBody, false);
        assert.equal(visitor.status, needsLogin ? 401 : 200);
        if (needsLogin) assert.equal(visitor.sql.length, 0);
    });
}

test('xóa từ "all" chỉ xóa đúng từ đó, và log đường dẫn cũ không chứa từ đã tra', async () => {
    for (const word of ['all', 'ALL']) {
        const { sql: [only, ...rest] } = await call(`DELETE /search-history/${word}`);
        assert.match(only.text, /search_key = \? AND user_id = \?/);
        assert.deepEqual([only.params, rest], [[word, 7], []]);
    }
    const { warnings: [line] } = await call('DELETE /history/%E7%8C%AB');
    assert.equal(line, '[api-cu] DELETE /api/history/:word');
});

test('danh sách lịch sử nhận limit từ 1 đến 100', async () => {
    const recent = await call('GET /search-history?limit=30');
    assert.match(recent.sql[0].text, /ORDER BY last_searched DESC LIMIT \?$/);
    assert.deepEqual(recent.sql[0].params, [7, 30]);
    for (const limit of ['0', '101', '-1', 'x', '']) {
        const bad = await call(`GET /search-history?limit=${limit}`);
        assert.deepEqual([bad.status, bad.sql.length], [400, 0], limit);
    }
});

test('ID thẻ trên đường dẫn thắng ID trong body, và lỗi không bị trả thành 201', async () => {
    const { sql: queries } = await call('PUT /flashcards/5/star', { cardId: 6, isStarred: 1 });
    assert.ok(queries.every(({ params }) => !params.includes(6)));
    assert.equal((await call('POST /flashcards/abc/reviews', { grade: 'good' })).status, 400);
    assert.equal((await call('POST /flashcards/5/reviews', { grade: 'sai' })).status, 400);
    assert.equal((await call('POST /bug-reports', {})).status, 400);
});
