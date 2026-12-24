const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createDailyExerciseService, buildQuestions, examQuestion, wordOfCard, streakOf, dayNumber, placeBit } = require('../services/dailyExercise');
const { createGemShopService } = require('../services/gemShop');
const { PLACES, ITEMS } = require('../public/DailyUI/shop-items');

// 2026-12-23 15:00 ở Việt Nam.
const NOW = Date.UTC(2026, 11, 23, 8);
const TODAY = dayNumber(NOW);
const HOUR = 3_600_000;

// Một câu trong kho đề, như trang Admin lưu.
const record = (prompt, extra = {}) => ({
    prompt, choices: ['ア', 'イ', 'ウ', 'エ'].map((text, i) => ({ id: i + 1, text })), correctChoice: 3, explanation: 'Vì sao.', ...extra
});
const bankOf = count => Array.from({ length: count }, (_, i) => record(`（　）${i}`));

// Sổ GEM trong bộ nhớ.
function gemTable(entries) {
    return (sql, params) => {
        const bought = entries.filter(({ reason }) => reason === 'buy');
        if (sql.startsWith('INSERT')) {
            const [, ref, amount, at] = params, reason = sql.includes("'round'") ? 'round' : 'buy';
            if (!entries.some(entry => entry.reason === reason && entry.ref === ref)) entries.push({ reason, ref, amount, at, placed: 0 });
            else assert.match(sql, /ON DUPLICATE KEY/, `${ref} twice`);
        } else if (sql.startsWith('UPDATE')) {
            const [others, id, bit, , choices] = params;
            bought.filter(({ ref }) => choices.includes(ref)).forEach(entry => { entry.placed = (entry.placed & others) + (entry.ref === id ? bit : 0); });
        } else if (sql.includes('SUM(amount)')) {
            const placed = entries.filter(entry => entry.placed).map(entry => `${entry.ref} ${entry.placed}`).join();
            return [{ balance: String(entries.reduce((sum, { amount }) => sum + amount, 0)), placed: placed || null }];
        } else if (sql.includes("LIKE 'omamori-%'")) return bought.filter(({ ref }) => ref.startsWith('omamori-'));
        return entries.map(entry => ({ ...entry }));
    };
}

// Các bảng trong bộ nhớ, đủ cho các câu lệnh của service. bank: các câu của một đề đúng cấp người học. gems: số GEM có sẵn.
function fakeDatabase({ cards = [], done = [], level = 'N5', bank = [], gems = 0 } = {}) {
    const entries = gems ? [{ reason: 'round', ref: 'gift', amount: gems, placed: 0 }] : [], ledger = gemTable(entries), saved = [];
    const rows = done.map(day => ({ day, round: 1, questions: '[]', completed: 1 }));   // các ván, theo thứ tự tạo
    const at = (day, round) => rows.findIndex(row => row.day === day && row.round === round);
    const latest = day => rows.filter(row => row.day === day).at(-1);
    const user = { level };
    async function query(sql, params) {
        if (sql.includes('gem_entries')) return [ledger(sql, params)];
        if (sql.includes('FROM flashcard_sets WHERE')) return [saved.length ? [{ id: 5 }] : []];
        if (sql.startsWith('INSERT INTO flashcard_sets')) return [{ insertId: 5 }];
        if (sql.startsWith('INSERT INTO flashcards')) { saved.push(...params[0]); return [{}]; }
        if (sql.includes('FROM users')) return [[{ ...user }]];
        if (sql.startsWith('UPDATE users')) { user.level = params[0]; return [{}]; }
        if (sql.includes('FROM jlpt_exams')) return [bank.map(({ prompt }, position) => ({ exam: 'e', position, key: prompt }))];
        if (sql.includes('FROM jlpt_exam_questions')) return [params[0].map(([exam, position]) => ({ exam, position, group: 1, content: bank[position] })).reverse()];
        if (sql.includes('FROM flashcards')) return [cards];
        if (sql.startsWith('INSERT')) {
            const [, day, round, level, questions] = params;
            if (at(day, round) < 0) rows.push({ day, round, level, questions, completed: null });
            return [{}];
        }
        if (sql.startsWith('UPDATE')) {
            const [questions, completed, , day, round] = params;
            Object.assign(rows[at(day, round)], { questions, completed });
            return [{}];
        }
        if (sql.startsWith('DELETE')) { rows.splice(at(params[1], params[2]), 1); return [{}]; }
        if (sql.includes('AS seen')) return [rows.slice(-params[1]).reverse().map(({ day, questions }) => ({ day, seen: JSON.parse(questions).map(({ key }) => key) }))];
        if (sql.startsWith('SELECT DISTINCT day')) return [[...new Set(rows.filter(({ completed }) => completed).map(({ day }) => day))].map(day => ({ day }))];
        const row = latest(params[1]);
        return [row ? [{ ...row, done: row.completed ? 1 : 0 }] : []];
    }
    const answers = day => JSON.parse(latest(day).questions).map(({ answer }) => answer);
    return { rows, entries, saved, answers, user, query, getConnection: async () => ({ query, async beginTransaction() {}, async commit() {}, async rollback() {}, release() {} }) };
}

test('days change at midnight in Vietnam', () => {
    assert.equal(dayNumber(Date.UTC(2026, 11, 23, 17)), TODAY + 1);
    assert.equal(dayNumber(Date.UTC(2026, 11, 23, 17) - 1), TODAY);
});

test('a streak lives through today until the day is missed', () => {
    const count = days => { const { current, longest, doneToday } = streakOf(days, TODAY); return [current, longest, doneToday]; };
    assert.deepEqual(count([]), [0, 0, false]);
    assert.deepEqual(count([TODAY]), [1, 1, true]);
    assert.deepEqual(count([TODAY - 1, TODAY - 2]), [2, 2, false], 'not done yet today: still alive');
    assert.deepEqual(count([TODAY - 2, TODAY - 3, TODAY - 4]), [0, 3, false], 'yesterday missed: broken');
    assert.deepEqual(count([TODAY, TODAY - 1, TODAY - 5, TODAY - 6, TODAY - 7]), [2, 3, true]);
    // 23/12/2026 là thứ Tư
    const { week } = streakOf([TODAY - 1], TODAY);
    assert.deepEqual(week.map(day => day.today), [false, false, true, false, false, false, false]);
    assert.deepEqual(week.map(day => day.done), [false, true, false, false, false, false, false]);
});

test('each charm covers one missed day from the day it was bought; a gap longer than the charms breaks the streak and uses none', () => {
    const chain = (ago, bought) => {
        const { current, longest, charms, week, savedYesterday } = streakOf(ago.map(days => TODAY - days), TODAY, bought.map(days => TODAY - days));
        assert.equal(savedYesterday, week[1].saved);
        return [current, longest, charms, week.map(({ saved }) => Number(saved)).join('')];
    };
    // hôm nay là thứ Tư
    assert.deepEqual(chain([0, 2, 3], [5]), [3, 3, 0, '0100000'], 'yesterday is covered, not counted');
    assert.deepEqual(chain([2, 3], [5, 4]), [2, 2, 1, '0100000'], 'today is not missed yet');
    assert.deepEqual(chain([3, 4], [5, 5]), [2, 2, 0, '1100000']);
    assert.deepEqual(chain([3, 4], [5]), [0, 2, 1, '0000000'], 'two days missed, one charm');
    assert.deepEqual(chain([0, 2, 3], [0]), [1, 2, 1, '0000000'], 'bought too late');
    assert.deepEqual(chain([0, 2, 3], [1]), [3, 3, 0, '0100000'], 'bought on the day that was missed');
    assert.deepEqual(chain([0, 2, 7, 8], [9]), [2, 2, 0, '0100000'], 'the long gap leaves the charm for the short one');
    assert.deepEqual(chain([], [3]), [0, 0, 1, '0000000']);
});

test('a card gives its word, reading and Vietnamese meaning, or nothing', () => {
    const card = (frontHTML, backHTML) => wordOfCard({ frontHTML, backHTML });
    assert.deepEqual(card('<div lang="ja">管理人</div>', '<div>かんりにん - N - QUẢN LÝ NHÂN - Người quản lý</div>'),
        { word: '管理人', reading: 'かんりにん', meaning: 'Người quản lý' });
    assert.deepEqual(card('安全(な)', 'あんぜん(な) - Aな - AN TOÀN - An toàn'), { word: '安全(な)', reading: 'あんぜん', meaning: 'An toàn' });
    assert.deepEqual(card('興味がある', 'きょうみがある - Cụm ĐT (I) - HỨNG VỊ - Có hứng thú').meaning, 'Có hứng thú');
    assert.deepEqual(card('俳優', 'はいゆう — diễn viên nam'), { word: '俳優', reading: 'はいゆう', meaning: 'Diễn viên nam' });
    assert.deepEqual(card('<p>猫</p>', '<p>ねこ</p><p>con mèo &amp; mèo con</p>'), { word: '猫', reading: 'ねこ', meaning: 'Con mèo & mèo con' });
    assert.equal(card('con mèo', '猫'), null);
    assert.equal(card('猫', 'ねこ'), null);
    assert.equal(card(null, null), null);
});

test('ten different words, each with four distinct choices and one right answer', () => {
    for (let day = TODAY; day < TODAY + 30; day++) {
        const questions = buildQuestions({ day });
        assert.equal(new Set(questions.map(question => question.word)).size, 10);
        for (const question of questions) {
            assert.equal(new Set(question.choices).size, 4);
            assert.equal(question.choices[question.answer], question[question.type]);
        }
    }
    assert.notEqual(buildQuestions({ day: TODAY })[0].word, buildQuestions({ day: TODAY + 1 })[0].word);
});

test('the learner\'s own cards come first, and a card with the same meaning is never a wrong choice', () => {
    const cards = Array.from({ length: 30 }, (_, i) => ({ frontHTML: `語${i}`, backHTML: `ご - ${i < 2 ? 'Điều tra, tìm hiểu' : `Nghĩa ${i}`}` }));
    const questions = buildQuestions({ cards, day: TODAY });
    assert.deepEqual(questions.map(question => question.word), cards.slice(0, 10).map(card => card.frontHTML));
    for (let round = 0; round < 40; round++) {
        const second = buildQuestions({ cards, day: TODAY })[1];
        assert.equal(second.type, 'word');
        assert.ok(!second.choices.includes('語0'), 'same meaning as the answer');
    }
});

test('a wrong question is asked once more, then the round is over either way; its answer stays on the server until then', async () => {
    const db = fakeDatabase({ done: [TODAY - 1] });
    const service = createDailyExerciseService({ db, now: () => NOW });
    const first = await service.today({ userId: 7 });
    assert.equal(first.day, TODAY);
    assert.equal(first.streak.current, 1);
    assert.ok(first.questions.every(question => !('answer' in question) && !('word' in question)));
    assert.deepEqual((await service.today({ userId: 7 })).questions, first.questions, 'reopening keeps the same questions');

    const key = db.answers(TODAY);
    const send = (index, off, tries) => service.answer({ userId: 7, day: TODAY, round: 1, level: 'N5', index, choice: (key[index] + off) % 4, tries });
    const state = ({ correct, tries, closed, completed }) => [correct, tries, closed, completed];
    for (const index of [0, 1]) assert.deepEqual(state(await send(index, 1, 0)), [false, 1, false, false]);
    for (let i = 2; i < 10; i++) assert.deepEqual(state(await send(i, 0, 0)), [true, 1, true, false]);
    assert.ok(!('answer' in (await service.today({ userId: 7 })).questions[0]), 'still to be redone');

    assert.deepEqual(state(await send(0, 0, 1)), [true, 2, true, false]);
    assert.equal((await service.streak({ userId: 7 })).doneToday, false, 'one question still to be redone');
    const last = await send(1, 1, 1);
    assert.deepEqual([...state(last), last.streak.current], [false, 2, true, true, 2], 'wrong again: the round is over all the same');

    await send(0, 1, 2);   // không có lượt thứ ba
    await send(1, 0, 2);
    const after = await service.today({ userId: 7 });
    assert.deepEqual(after.questions.slice(0, 2).map(({ tries, solved, closed, answer }) => [tries, solved, closed, answer]), [[2, true, true, key[0]], [2, false, true, key[1]]]);
    assert.deepEqual([after.streak.current, (await service.today({ userId: 7, more: true })).round], [2, 2]);
});

test('an answer sent again because its reply was lost does not cost the retry', async () => {
    const db = fakeDatabase();
    const service = createDailyExerciseService({ db, now: () => NOW });
    await service.today({ userId: 7 });
    const key = db.answers(TODAY);
    const send = async (index, off, tries) => {
        const reply = await service.answer({ userId: 7, day: TODAY, round: 1, level: 'N5', index, choice: (key[index] + off) % 4, tries });
        return [reply.tries, reply.solved, reply.closed];
    };
    for (const sent of ['lost', 'again']) assert.deepEqual(await send(0, 1, 0), [1, false, false], sent);
    assert.deepEqual(await send(0, 1, 1), [2, false, true]);
    assert.deepEqual(await send(0, 0, 1), [2, true, true], 'the retry was lost too: the answer sent again takes its place');
    for (const off of [0, 1]) assert.deepEqual(await send(1, off, 0), [1, true, true], 'once right, it stays right');
});

test('gems: 2 for a question right at once, 1 when right on the redo, 10 for the first round of the day; paid once, for three rounds a day', async () => {
    const db = fakeDatabase({ level: 'N3', bank: bankOf(80) });
    const service = createDailyExerciseService({ db, now: () => NOW });
    const send = (round, index, choice, tries = 0) => service.answer({ userId: 7, day: TODAY, round, level: 'N3', index, choice, tries });
    assert.deepEqual((await service.today({ userId: 7 })).gems, { balance: 0, placed: {}, earned: null });
    await send(1, 0, 0);
    await send(1, 1, 0);
    await send(1, 1, 2);   // lần trước đã cho thấy đáp án, gửi lại thì đúng nhưng không có GEM
    for (let i = 2; i < 10; i++) assert.equal((await send(1, i, 2)).gems, undefined);
    const earned = { quick: 8, redo: 1, first: 10, week: 0, total: 27 };
    for (const sent of ['first', 'again: its reply was lost']) assert.deepEqual((await send(1, 0, 2, 1)).gems, { balance: 27, placed: {}, earned }, sent);
    assert.deepEqual((await service.today({ userId: 7 })).gems, { balance: 27, placed: {}, earned });
    for (const [round, balance, quick] of [[2, 47, 10], [3, 67, 10], [4, 67], [5, 67]]) {
        assert.equal((await service.today({ userId: 7, more: true })).gems.earned, null);
        let last;
        for (let i = 0; i < 10; i++) last = await send(round, i, 2);
        assert.deepEqual(last.gems, { balance, placed: {}, earned: quick ? { quick, redo: 0, first: 0, week: 0, total: quick * 2 } : null }, `round ${round}`);
    }
});

test('gems: every seventh day in a row pays 30 more, and a round finished before there were gems pays nothing', async () => {
    const played = async done => {
        const db = fakeDatabase({ done });
        const service = createDailyExerciseService({ db, now: () => NOW });
        await service.today({ userId: 7 });
        const key = db.answers(TODAY);
        let last;
        for (let i = 0; i < 10; i++) last = await service.answer({ userId: 7, day: TODAY, round: 1, level: 'N5', index: i, choice: key[i], tries: 0 });
        return last.gems.earned.week;
    };
    const before = count => Array.from({ length: count }, (_, i) => TODAY - 1 - i);
    assert.deepEqual([await played(before(5)), await played(before(6)), await played(before(7)), await played(before(13))], [0, 30, 0, 30]);
    const old = createDailyExerciseService({ db: fakeDatabase({ done: [TODAY] }), now: () => NOW });
    assert.deepEqual((await old.today({ userId: 7 })).gems, { balance: 0, placed: {}, earned: null });
});

test('the shop: a thing is paid once, goes to all its places, and the one it replaces stays in the store room', async () => {
    const db = fakeDatabase({ gems: 1000 });
    const shop = createGemShopService({ db, now: () => NOW });
    const buy = (id, owned = 0) => shop.buy({ userId: 7, id, owned });
    const streak = streakOf([], TODAY);
    assert.deepEqual(await shop.state({ userId: 7 }), { balance: 1000, owned: [], placed: {}, charms: 0, streak });
    assert.deepEqual(await buy('furin'), { balance: 750, owned: ['furin'], placed: { header: 'furin', window: 'furin' }, charms: 0, streak });
    assert.deepEqual(db.saved, [[5, '風', 'かぜ - gió'], [5, '鈴', 'すず - cái chuông nhỏ'], [5, '夏', 'なつ - mùa hè']]);
    assert.equal((await buy('furin')).balance, 750, 'pressed twice');
    const { balance, owned, placed } = await buy('koinobori');
    assert.deepEqual([balance, owned, placed], [350, ['furin', 'koinobori'], { header: 'koinobori', window: 'koinobori' }]);
    assert.deepEqual((await buy('maneki')).placed, { header: 'maneki', window: 'koinobori', mat: 'maneki' }, 'one place shared, one of its own');
    await assert.rejects(buy('yama'), { status: 409, message: 'Bạn còn thiếu 10 GEM.' });
    assert.deepEqual([db.entries.length, db.saved.length], [4, 9]);

    const place = (at, id) => shop.place({ userId: 7, place: at, id }).then(state => state.placed);
    const decor = () => shop.decor({ userId: 7 });
    assert.deepEqual(await place('window', 'furin'), { header: 'maneki', window: 'furin', mat: 'maneki' });
    assert.deepEqual(await place('header', 'furin'), { header: 'furin', window: 'furin', mat: 'maneki' }, 'the cat stays on the mat');
    assert.deepEqual(await decor(), { paper: undefined, header: 'furin', air: undefined });
    assert.deepEqual(await place('window', null), { header: 'furin', mat: 'maneki' }, 'the chime stays on every page');
    assert.deepEqual(await place('header', null), { mat: 'maneki' });
    assert.deepEqual(await decor(), { paper: undefined, header: undefined, air: undefined });
    assert.deepEqual((await createDailyExerciseService({ db, now: () => NOW }).today({ userId: 7 })).gems.placed, { mat: 'maneki' });
    await assert.rejects(place('back', 'seigaiha'), { status: 409 }, 'not bought');
    db.entries.push({ user_id: 7, reason: 'complete', ref: 'x', amount: 200, placed: 0 });
    assert.deepEqual((await buy('mike')).placed, { header: 'mike', mat: 'maneki' }, 'the calico is only for the header');
    await assert.rejects(place('mat', 'mike'), { status: 400 });
    for (const [at, id] of [['mat', 'furin'], ['window', undefined], ['streak', null], ['streak', 'omamori'], ['paper', 'furin'], ['roof', null], [undefined, null]]) await assert.rejects(place(at, id), { status: 400 }, `${at} ${id}`);
    for (const [id, times] of [['omamori-1', 0], ['constructor', 0], [undefined, 0], ['furin', '0'], ['furin', null], ['furin', -1]]) await assert.rejects(buy(id, times), { status: 400 }, `${id} ${times}`);
});

test('the shop: a character holds the card instead of the cat, and stands in the header', async () => {
    const db = fakeDatabase({ gems: 1000 });
    const shop = createGemShopService({ db, now: () => NOW });
    const placed = async change => (await change).placed;
    const place = (at, id) => placed(shop.place({ userId: 7, place: at, id }));
    db.entries.push({ user_id: 7, reason: 'buy', ref: 'tanuki', amount: -300, placed: 3 });
    assert.deepEqual(await placed(shop.state({ userId: 7 })), { host: 'tanuki', header: 'tanuki' }, 'bought when it still sat on the mat');
    assert.deepEqual(await placed(shop.buy({ userId: 7, id: 'ninja', owned: 0 })), { host: 'ninja', header: 'ninja' });
    assert.deepEqual(await place('host', 'tanuki'), { host: 'tanuki', header: 'ninja' });
    assert.deepEqual((await createDailyExerciseService({ db, now: () => NOW }).today({ userId: 7 })).gems.placed, { host: 'tanuki', header: 'ninja' });
    assert.deepEqual(await place('host', null), { header: 'ninja' }, 'the cat is back');
    for (const [at, id] of [['mat', 'tanuki'], ['host', 'mike'], ['host', 'furin']]) await assert.rejects(place(at, id), { status: 400 }, `${at} ${id}`);
});

test('the shop: at most two charms at a time, and another once one is used', async () => {
    let now = NOW;
    const db = fakeDatabase({ gems: 1000, done: [TODAY, TODAY - 1] });
    const shop = createGemShopService({ db, now: () => now });
    const buy = async owned => { const { balance, charms, streak } = await shop.buy({ userId: 7, id: 'omamori', owned }); return [balance, charms, streak.charms]; };
    assert.deepEqual([await buy(0), await buy(0), await buy(1)], [[900, 1, 1], [900, 1, 1], [800, 2, 2]], 'the second press is not another charm');
    await assert.rejects(buy(2), { status: 409 });
    assert.equal(db.saved.length, 2, 'its words are saved once');
    now += 48 * HOUR;
    const { charms, streak } = await shop.state({ userId: 7 });
    assert.deepEqual([charms, streak.charms, streak.savedYesterday, streak.current], [2, 1, true, 2], 'yesterday was missed');
    assert.deepEqual(await buy(2), [700, 3, 2]);
});

test('everything on sale has a use or a place, a price and words that become cards', () => {
    assert.equal(new Set(ITEMS.map(({ id }) => id)).size, ITEMS.length);
    const air = fs.readFileSync(path.join(__dirname, '../public/Global/air.js'), 'utf8');
    for (const { id, places, price, name, reading, vi, about, act, touch, words } of ITEMS) {
        const spots = places.map(place => PLACES.find(entry => entry.id === place && entry.use));
        assert.ok(spots.length && spots.every(Boolean) && new Set(spots.map(placeBit)).size === spots.length, `${id}: one place on every page and one in the room at most`);
        assert.ok(price > 0 && name && /^[ぁ-ゖー]+$/.test(reading) && vi && about && words.length, id);
        assert.equal(Boolean(act), places.includes('host'), `${id}: only a character says how it acts`);
        assert.equal(Boolean(touch), places.includes('air'), `${id}: only an effect says what holding it does`);
        assert.equal(air.includes(`\n        ${id}: {`), places.includes('air'), `${id}: only an effect knows how to fly`);
        for (const [word, spoken, meaning] of words) {
            assert.deepEqual(wordOfCard({ frontHTML: word, backHTML: `${spoken} - ${meaning}` }), { word, reading: spoken, meaning: meaning[0].toUpperCase() + meaning.slice(1) });
        }
    }
});

test('as many rounds a day as the learner likes: new questions every time, and the day counts once', async () => {
    const db = fakeDatabase({ level: 'N3', bank: bankOf(60), done: [TODAY - 1] });
    const service = createDailyExerciseService({ db, now: () => NOW });
    const more = () => service.today({ userId: 7, more: true });
    const send = (round, index) => service.answer({ userId: 7, day: TODAY, round, level: 'N3', index, choice: 2, tries: 0 });
    const seen = new Set();
    for (let round = 1; round <= 5; round++) {
        const { questions, ...opened } = await more();
        assert.deepEqual([opened.round, questions.length], [round, 10]);
        questions.forEach(({ prompt }) => seen.add(prompt));
        for (let index = 0; index < 9; index++) await send(round, index);
        const again = await more();
        assert.deepEqual([again.round, again.questions[0].solved], [round, true], 'not finished: no new round yet');
        const { completed, streak } = await send(round, 9);
        assert.deepEqual([completed, streak.current, streak.total], [true, 2, 2]);
        assert.equal((await service.today({ userId: 7 })).round, round, 'reopening shows the round just finished');
    }
    assert.equal(seen.size, 50);
    await more();
    await assert.rejects(send(5, 0), { status: 409 }, 'a tab still showing the round before');
});

test('an exercise opened before midnight can be finished within the hour, for its own day', async () => {
    let now = Date.UTC(2026, 11, 23, 16, 55);
    const db = fakeDatabase();
    const service = createDailyExerciseService({ db, now: () => now });
    await service.today({ userId: 7 });
    const key = db.answers(TODAY);
    now += 10 * 60_000;
    let last;
    for (let i = 0; i < 10; i++) last = await service.answer({ userId: 7, day: TODAY, round: 1, level: 'N5', index: i, choice: key[i], tries: 0 });
    assert.deepEqual([last.completed, last.streak.current, last.streak.doneToday], [true, 1, false]);
    now += HOUR;
    await assert.rejects(service.answer({ userId: 7, day: TODAY, round: 1, index: 0, choice: 0, tries: 0 }), { status: 409 });
});

test('bad answers are refused', async () => {
    const service = createDailyExerciseService({ db: fakeDatabase(), now: () => NOW });
    await assert.rejects(service.answer({ userId: 7, day: TODAY, round: 1, index: 0, choice: 0, tries: 0 }), { status: 400 }, 'no exercise yet');
    await service.today({ userId: 7 });
    for (const bad of [{ index: 10, choice: 0 }, { index: 0, choice: 4 }, { index: -1, choice: 0 }, { index: '0', choice: 0 }, { index: 0 }, { index: 0, choice: 0, round: undefined }, { index: 0, choice: 0, tries: undefined }]) {
        await assert.rejects(service.answer({ userId: 7, day: TODAY, round: 1, level: 'N5', tries: 0, ...bad }), { status: 400 });
    }
    await assert.rejects(service.answer({ userId: 7, day: TODAY + 1, round: 1, index: 0, choice: 0, tries: 0 }), { status: 409 });
});

test('an exam question is recognised by its own content, and left out when a round cannot show it whole', () => {
    const typeOf = (content, group = 3) => examQuestion({ key: 1, group, content })?.type;
    const underlined = record('急に止まった。', { promptUnderlines: [[0, 1]] });
    assert.deepEqual([1, 2, 4, 5].map(group => typeOf(underlined, group)), ['kanji', 'writing', 'synonym', 'synonym']);
    assert.equal(typeOf(record('（　）に入る。', { promptUnderlines: [[0, 1]] }), 1), 'blank');
    assert.equal(typeOf(record('母は ____ ____ __★__ ____ と言った。'), 8), 'order');
    const choices = texts => ({ choices: texts.map((text, i) => ({ id: i + 1, text })) });
    const sentences = { ...choices(['急に来た。', '急な坂だ。']), correctChoice: 1 };
    assert.equal(typeOf(record('急', sentences)), 'usage');
    assert.equal(typeOf(record('急に止まった。', sentences), 4), 'same', 'N5 and N4 ask for the sentence closest in meaning');

    const blank = extra => typeOf(record('（　）に入る。', extra));
    assert.equal(blank({}), 'blank');
    for (const bad of [{ passageId: 1 }, { figure: {} }, { requiresAudio: true }, { correctChoice: null }, { correctChoice: 5 },
        choices(['ア', 'ア', 'ウ', 'エ']), choices(['ア', ' ', 'ウ', 'エ'])]) assert.equal(blank(bad), undefined, JSON.stringify(bad));
    assert.equal(typeOf(record('急に止まった。'), 1), undefined, 'the underline is missing');
});

test('questions of the chosen level: new ones first, then the longest unseen, never within 14 days', async () => {
    let now = NOW;
    const db = fakeDatabase({ level: 'N3', bank: [...bankOf(150), record('（　）0'), record('hỏng')] });
    const service = createDailyExerciseService({ db, now: () => now });
    const last = new Map();
    for (let i = 0; i < 40; i++, now += 24 * HOUR) {
        const { day, level, questions } = await service.today({ userId: 7 });
        assert.deepEqual([level, questions.length, new Set(questions.map(({ prompt }) => prompt)).size], ['N3', 10, 10]);
        for (const { type, prompt } of questions) {
            assert.equal(type, 'blank');
            assert.equal(last.has(prompt), i >= 15, 'all 150 come up once before any comes back');
            assert.ok(!(day - last.get(prompt) < 14));
            last.set(prompt, day);
        }
    }
});

test('a keen learner who has met every question gets the oldest ones again after 50 rounds, not easier words', async () => {
    const db = fakeDatabase({ level: 'N3', bank: bankOf(600) });
    const service = createDailyExerciseService({ db, now: () => NOW });
    const last = new Map();
    for (let round = 1; round <= 130; round++) {
        const { questions } = await service.today({ userId: 7, more: true });
        for (const { type, prompt } of questions) {
            assert.equal(type, 'blank');
            assert.ok(!(round - last.get(prompt) <= 50));
            last.set(prompt, round);
        }
        db.rows.at(-1).completed = 1;
    }
});

test('a level with too few questions is filled up with the learner\'s words, others than yesterday', async () => {
    let now = NOW;
    const db = fakeDatabase({ bank: bankOf(4) });
    const service = createDailyExerciseService({ db, now: () => now });
    const kinds = questions => questions.filter(({ type }) => type === 'blank').length;
    const first = await service.today({ userId: 7 });
    now += 24 * HOUR;
    const second = await service.today({ userId: 7 });
    assert.deepEqual([first, second].map(({ questions }) => [questions.length, kinds(questions)]), [[10, 4], [10, 0]]);
    const words = db.rows.flatMap(row => JSON.parse(row.questions)).filter(question => question.word).map(question => question.word);
    assert.equal(new Set(words).size, 16);
});

test('cards met in the last three days make room for other words, then come back', () => {
    const cards = Array.from({ length: 25 }, (_, i) => ({ frontHTML: `語${i}`, backHTML: `ご - Nghĩa ${i}` }));
    const own = daysAgo => buildQuestions({ cards, day: TODAY, lastSeen: new Map(cards.map(card => [card.frontHTML, TODAY - daysAgo])) })
        .filter(({ word }) => word.startsWith('語')).length;
    assert.deepEqual([0, 2, 3].map(own), [0, 0, 10]);
});

test('an exam question keeps its choice order, and its answer and explanation come only with the marking', async () => {
    const service = createDailyExerciseService({ db: fakeDatabase({ level: 'N3', bank: bankOf(20) }), now: () => NOW });
    const { questions } = await service.today({ userId: 7 });
    assert.ok(questions.every(question => question.choices.join('') === 'アイウエ' && !('answer' in question) && !('explanation' in question)));
    const wrong = await service.answer({ userId: 7, day: TODAY, round: 1, level: 'N3', index: 0, choice: 0, tries: 0 });
    assert.deepEqual([wrong.correct, wrong.answer, wrong.explanation], [false, 2, 'Vì sao.']);
    assert.ok(!('answer' in (await service.today({ userId: 7 })).questions[0]), 'still to be solved');
});

test('the order of a ★ question is read from its explanation, only when it is certain', () => {
    const orderOf = (explanation, extra = {}) => examQuestion({ key: 1, group: 2, content: record('母は ____ ____ __★__ ____ と言った。', { explanation, ...extra }) }).order;
    assert.deepEqual(orderOf('Thứ tự 2–1–3–4. ★ là ウ.'), [1, 0, 2, 3]);
    assert.deepEqual(orderOf('Thứ tự là イ → ア → ウ → エ.'), [1, 0, 2, 3]);
    assert.deepEqual(orderOf('母はイアウエと言った。(２→１→３→４)'), [1, 0, 2, 3], 'said twice, the same order');
    for (const unsure of ['', undefined, 'Vì sao.', 'Thứ tự 1–3–2–4.', 'Thứ tự 2–1–3–4, không phải 1–2–3–4.', 'Năm 2134.']) assert.equal(orderOf(unsure), undefined, unsure);
    assert.equal(orderOf('Thứ tự 2–1–3–4.', { prompt: '母は ____ __★__ と言った。' }), undefined, 'not four slots');
});

test('a ★ question with a known order is marked on the whole sentence', async () => {
    const bank = Array.from({ length: 20 }, (_, i) => record(`${i} ____ ____ __★__ ____ 。`, { explanation: 'Thứ tự 2–1–3–4.' }));
    const service = createDailyExerciseService({ db: fakeDatabase({ level: 'N3', bank }), now: () => NOW });
    const { questions } = await service.today({ userId: 7 });
    assert.ok(questions.every(question => question.arrange && !('order' in question) && !('answer' in question)));
    const send = (choice, tries = 0) => service.answer({ userId: 7, day: TODAY, round: 1, level: 'N3', index: 0, choice, tries });
    for (const bad of [2, undefined, [1, 0, 2], [1, 0, 2, 2], [1, 0, 2, 4], ['1', 0, 2, 3], [1, 0, 2, 3, 3], '1023']) await assert.rejects(send(bad), { status: 400 });
    const wrong = await send([0, 1, 2, 3]);
    assert.deepEqual([wrong.correct, wrong.order], [false, [1, 0, 2, 3]], '★ is right, the sentence is not');
    assert.equal((await send([1, 0, 2, 3], 1)).correct, true);
    assert.deepEqual((await service.today({ userId: 7 })).questions[0].order, [1, 0, 2, 3]);
});

// Hàm xếp lá nằm trong script của trang: lấy đúng đoạn đó ra chạy, thử mọi cách xếp dở, mọi lá, mọi chỗ thả.
test('a card dropped on a slot of the ★ sentence stays there, the others keep their order and move one slot at most', () => {
    const page = fs.readFileSync(path.join(__dirname, '../public/DailyUI/daily.js'), 'utf8');
    const arranged = vm.runInNewContext(`(${page.match(/function arranged\([^]*?\n {4}\}/)[0]})`);
    const cards = [0, 1, 2, 3], options = [null, ...cards];
    const starts = options.flatMap(a => options.flatMap(b => options.flatMap(c => options.map(d => [a, b, c, d]))))
        .filter(start => cards.every(card => start.indexOf(card) === start.lastIndexOf(card)));
    assert.equal(starts.length, 209);
    for (const start of starts) for (const card of cards) for (const slot of [-1, ...cards]) {
        const next = [...arranged(start, card, slot)], others = list => list.filter(item => item !== null && item !== card);
        const said = `${JSON.stringify(start)}, card ${card} to ${slot}: ${JSON.stringify(next)}`;
        assert.deepEqual([next.length, next.indexOf(card), others(next)], [4, slot, others(start)], said);
        const step = slot < 0 || [null, card].includes(start[slot]) ? 0 : 1;
        for (const item of others(start)) assert.ok(Math.abs(next.indexOf(item) - start.indexOf(item)) <= step, said);
    }
});

test('no exercise until a level is chosen; changing it replaces a round not begun, and opens a new one after a finished round', async () => {
    const db = fakeDatabase({ level: null });
    const service = createDailyExerciseService({ db, now: () => NOW });
    const asked = await service.today({ userId: 7 });
    assert.deepEqual([asked.level, asked.chosenLevel, asked.questions, db.rows.length], [null, null, [], 0]);
    for (const level of ['N6', 'n3', '', null, ['N3']]) await assert.rejects(service.setLevel({ userId: 7, level }), { status: 400 });

    assert.equal((await service.setLevel({ userId: 7, level: 'N3' })).level, 'N3');
    const changed = await service.setLevel({ userId: 7, level: 'N4' });
    assert.deepEqual([changed.round, changed.level, changed.chosenLevel, changed.questions.length], [1, 'N4', 'N4', 10]);
    const send = (level, index, choice) => service.answer({ userId: 7, day: TODAY, round: 1, level, index, choice, tries: 0 });
    await assert.rejects(send('N3', 0, 0), { status: 409 }, 'a tab still showing the old exercise');

    const key = db.answers(TODAY);
    await send('N4', 0, key[0]);
    const kept = await service.setLevel({ userId: 7, level: 'N2' });
    assert.deepEqual([kept.round, kept.level, kept.chosenLevel, kept.questions[0].tries], [1, 'N4', 'N2', 1], 'begun: kept, N2 from the next round');
    for (let i = 1; i < 10; i++) await send('N4', i, key[i]);
    const next = await service.setLevel({ userId: 7, level: 'N1' });
    assert.deepEqual([next.round, next.level, next.questions[0].tries, next.streak.doneToday], [2, 'N1', 0, true]);
    assert.deepEqual([(await service.setLevel({ userId: 7, level: 'N5' })).round, db.rows.length], [2, 2], 'not begun: replaced again');
});
