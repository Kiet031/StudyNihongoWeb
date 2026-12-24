// Bài tập mỗi ngày và chuỗi ngày học. Một ván là 10 câu trắc nghiệm, lấy từ các câu đã duyệt trong kho đề JLPT đúng cấp
// người học đã chọn; kho của cấp đó thiếu câu thì bù bằng thẻ của người học, rồi bằng từ N5. Câu sai được làm lại một lần ở
// cuối ván. Mỗi ngày (theo giờ Việt Nam) chơi bao nhiêu ván cũng được, xong một ván là ngày đó được tính vào chuỗi.
// Xong ván thì cộng GEM vào sổ (bảng gem_entries); cửa hàng tiêu GEM nằm ở gemShop.js.
const { cardSpeech } = require('../public/Global/card-speech');
const { withTransaction } = require('./authSessions');
const { GEMS, PLACES, ITEMS } = require('../public/DailyUI/shop-items');
const { DAY, dayStart } = require('./flashcardReview');
const STARTER_WORDS = require('./data/starterWords');

const LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1'];
const QUESTIONS = 10;
const CHOICES = 4;
const TRIES = 2;                      // mỗi câu trả lời một lần, sai thì làm lại một lần
const CARD_POOL = 80;                 // thẻ lấy ra mỗi lần tạo ván: 10 thẻ đầu làm câu hỏi, phần còn lại làm đáp án nhiễu
const EXAM_BATCH = 20;                // số câu trong kho đề đọc nội dung mỗi lượt; câu không dùng được thì lấy lượt nữa
const REST = 14;                      // câu trong kho đề đã gặp thì nghỉ chừng này ngày,
const REST_ROUNDS = 50;               // hoặc chừng này ván: người chơi nhiều gặp lại câu cũ đúng cấp còn hơn làm từ N5
const CARD_REST = 3;                  // thẻ vừa gặp trong chừng này ngày thì nhường chỗ cho từ N5
const MEMORY = 365;                   // chừng này ván gần nhất cho biết câu nào đã gặp
const LATE = 60 * 60 * 1000;          // ván mở trước nửa đêm được làm nốt trong một giờ, vẫn tính cho ngày đó
const VIETNAM_OFFSET = 7 * 60 * 60 * 1000;
const JAPANESE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const HAN = /\p{Script=Han}/u;
// Nhãn từ loại hay gặp trong thẻ nhập từ Excel: "N", "N・する", "Aな", "Tự ĐT (II)", "Phó từ"…
const WORD_CLASS = /^(?:[NVA](?:[\s・].*|[いな])?|adv?|(?:tự|tha|cụm)\s*(?:đt|động từ|[nva](?=$|[\sいな])).*|(?:danh|động|tính|phó|trợ|liên|thán|cụm|đại|số|lượng)\s*từ.*)$/iu;

const PARTICLE = /[(（]\s*[ぁ-ゖ]{1,2}\s*[)）]/gu;
// Thẻ viết "Nước", danh sách N5 viết "nước": viết hoa như nhau để kiểu chữ không lộ đáp án.
const capitalised = text => text.charAt(0).toUpperCase() + text.slice(1);

class DailyExerciseError extends Error {
    constructor(status, message) {
        super(message);
        this.name = 'DailyExerciseError';
        this.status = status;
    }
}

const dayNumber = now => Math.round((dayStart(now) + VIETNAM_OFFSET) / DAY);

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
// Chữ của một mặt thẻ, mỗi khối một dòng.
const plainLines = html => String(html ?? '')
    .replace(/<r[tp]\b[^>]*>[\s\S]*?<\/r[tp]>/giu, '')
    .replace(/<br\b[^>]*>|<\/(?:div|p|li|h\d|tr)>/giu, '\n')
    .replace(/<[^>]*>/gu, '')
    .replace(/&(?:#(\d+)|(\w+));/gu, (all, code, name) => code ? String.fromCodePoint(Math.min(Number(code), 0x10ffff)) : ENTITIES[name.toLowerCase()] ?? all)
    .split('\n').map(line => line.replace(/\s+/gu, ' ').trim()).filter(Boolean);

// Từ, cách đọc và nghĩa của một thẻ; null khi thẻ không theo dạng "mặt trước tiếng Nhật, mặt sau có nghĩa tiếng Việt".
function wordOfCard({ frontHTML, backHTML }) {
    const word = plainLines(frontHTML)[0] ?? '';
    const lines = plainLines(backHTML);
    if (!JAPANESE.test(word) || word.length > 40) return null;
    // "じょうぶ(な) - Aな - TRƯỢNG PHU - Chắc, bền": bỏ phần tiếng Nhật, từ loại và âm Hán Việt, nghĩa là phần còn lại đầu tiên.
    const meaning = lines.flatMap(line => line.split(/\s+[-–—|]\s+/u)).map(part => part.trim()).find(part =>
        /\p{Script=Latin}/u.test(part) && !JAPANESE.test(part) && !WORD_CLASS.test(part)
        && !(part.length > 1 && part === part.toUpperCase()));
    if (!meaning || meaning.length > 120) return null;
    // "安全(な)", "(に)答える": trợ từ trong ngoặc không phải cách đọc.
    const bare = text => text.replace(PARTICLE, '').trim();
    const spoken = cardSpeech(bare(word), bare(lines.join(' ')));
    return { word, reading: spoken === bare(word) || HAN.test(spoken) ? '' : spoken, meaning: capitalised(meaning) };
}

function shuffled(items, random) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

const senses = meaning => meaning.toLowerCase().split(/[,;/]/u).map(sense => sense.trim()).filter(Boolean);
const FIELD = { meaning: 'meaning', word: 'word', reading: 'reading' };   // loại câu → thứ người học phải chọn

// Đáp án nhiễu: khác từ và không trùng nghĩa nào với câu hỏi, để mỗi câu chỉ có một đáp án đúng.
function makeQuestion(entry, type, pool, random) {
    const field = FIELD[type];
    const own = new Set(senses(entry.meaning));
    const seen = new Set([entry[field]]);
    const wrong = [];
    let others = shuffled(pool, random);
    if (type === 'reading') {
        // Cách đọc nhiễu dài gần bằng và cùng đuôi (たべる / かえる), để không đoán được từ phần kana của từ.
        const distance = ({ reading }) => Math.abs(reading.length - entry.reading.length) + (reading.at(-1) === entry.reading.at(-1) ? 0 : 2);
        others = others.sort((a, b) => distance(a) - distance(b));
    }
    for (const other of others) {
        if (wrong.length === CHOICES - 1) break;
        if (!other[field] || seen.has(other[field]) || other.word === entry.word) continue;
        if (type !== 'reading' && senses(other.meaning).some(sense => own.has(sense))) continue;
        seen.add(other[field]);
        wrong.push(other[field]);
    }
    const choices = shuffled([entry[field], ...wrong], random);
    return { type, ...entry, choices, answer: choices.indexOf(entry[field]), tries: 0, solved: false };
}

// Câu chưa gặp đi trước, rồi đến câu gặp lâu nhất. lastSeen: key của câu → ngày gần nhất gặp nó.
const byLastSeen = (items, lastSeen) => items.sort((a, b) => (lastSeen.get(a.key) ?? 0) - (lastSeen.get(b.key) ?? 0));

function buildQuestions({ cards = [], day, random = Math.random, lastSeen = new Map(), count = QUESTIONS }) {
    const entries = [];
    const words = new Set();
    const add = entry => {
        if (!entry || words.has(entry.word)) return;
        words.add(entry.word);
        entries.push({ key: entry.word, ...entry });
    };
    cards.forEach(card => add(wordOfCard(card)));
    if (entries.filter(({ key }) => !(day - lastSeen.get(key) < CARD_REST)).length < 2 * QUESTIONS) {
        // Mỗi ngày bắt đầu ở một chỗ khác trong danh sách, nên người chưa có thẻ không gặp lại đúng 10 từ hôm qua.
        const offset = day * QUESTIONS % STARTER_WORDS.length;
        [...STARTER_WORDS.slice(offset), ...STARTER_WORDS.slice(0, offset)]
            .forEach(entry => add({ ...entry, meaning: capitalised(entry.meaning) }));
    }
    return byLastSeen(entries, lastSeen).slice(0, count).map((entry, index) => {
        const type = ['meaning', 'word', 'reading'][index % 3];
        return makeQuestion(entry, type === 'reading' && !entry.reading ? 'meaning' : type, entries, random);
    });
}

const BLANK = /[(（][^\S\r\n]*[)）]/u;
// Loại câu nhận ra từ chính câu đó, vì số 問題 mỗi cấp một khác (xếp câu là 問題2 ở N3, 問題8 ở N2).
// Riêng ba loại có gạch chân thì cần số: ở mọi cấp 問題1 là đọc chữ Hán, 問題2 là viết chữ Hán, còn lại là gần nghĩa.
function examType({ prompt, promptUnderlines, choices }, group) {
    if (prompt.includes('★')) return 'order';
    if (BLANK.test(prompt)) return 'blank';
    if (promptUnderlines?.length) return { 1: 'kanji', 2: 'writing' }[group] ?? 'synonym';
    // Không gạch chân: N5 và N4 có dạng tìm câu gần nghĩa với cả câu; cách dùng từ thì đề chỉ có một từ, mỗi đáp án là cả câu.
    if (prompt.includes('。')) return choices.every(({ text }) => text.includes('。')) ? 'same' : null;
    return choices.every(({ text }) => text.length > prompt.length) ? 'usage' : null;
}

const SLOT = /_*★_*|＿{2,}|_{2,}|[(（][^\S\r\n]*[)）]/gu;   // như GAP ở daily.js
const LISTED = /(?<!\d)[1-4](?:\s*[-–—→>・,、]\s*[1-4]){3}(?!\d)/gu;
const ORDERS = [0, 1, 2, 3].flatMap(a => [0, 1, 2, 3].flatMap(b => [0, 1, 2, 3].map(c => [a, b, c, 6 - a - b - c]))).filter(order => new Set(order).size === 4);
const lettersOf = text => text.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');
// Thứ tự đúng của bốn cụm trong câu ★, đọc từ lời giải: "Thứ tự 1–4–3–2" hoặc bốn cụm viết liền nhau theo thứ tự.
// Đề chỉ lưu cụm ở ô ★, nên lời giải phải khớp với cụm đó; không đọc ra đúng một thứ tự thì câu vẫn là câu chọn cụm ở ô ★.
function orderOf({ prompt, choices, correctChoice, explanation }) {
    const slots = prompt.match(SLOT) ?? [], star = slots.findIndex(slot => slot.includes('★'));
    if (slots.length !== 4 || choices.length !== 4 || !explanation) return undefined;
    const words = choices.map(({ text }) => lettersOf(text)), text = lettersOf(explanation);
    const listed = (explanation.normalize('NFKC').match(LISTED) ?? []).map(list => list.match(/[1-4]/g).map(number => number - 1).join());
    const found = ORDERS.filter(order => order[star] === correctChoice - 1
        && (listed.includes(order.join()) || text.includes(order.map(i => words[i]).join(''))));
    return found.length === 1 ? found[0] : undefined;
}

// Một câu của kho đề thành câu của bài; null khi không hiện đủ được trong một ván: cần đoạn văn, hình hoặc tiếng, thiếu
// gạch chân hay chỗ trống, thiếu đáp án, hai đáp án giống nhau. Đáp án giữ thứ tự như trong đề, vì lời giải thích gọi theo số.
function examQuestion({ key, group, content }) {
    const { prompt, promptUnderlines, choices, correctChoice, explanation } = content;
    const texts = choices.map(({ text }) => text);
    const type = examType(content, group);
    if (!type || content.passageId || content.figure || content.choiceFigure || content.requiresAudio || choices.some(({ figure }) => figure)) return null;
    if (texts.length < 2 || texts.some(text => !text.trim()) || new Set(texts).size < texts.length || !texts[correctChoice - 1]) return null;
    return {
        key, type, prompt, underlines: promptUnderlines, choices: texts, choiceUnderlines: choices.map(({ underlines }) => underlines ?? []),
        answer: correctChoice - 1, order: type === 'order' ? orderOf(content) : undefined, explanation, tries: 0, solved: false
    };
}

// days: các ngày có ván đã hoàn thành, bất kỳ thứ tự nào. Chuỗi còn sống đến hết hôm nay nếu hôm qua đã làm.
// charms: các ngày mua bùa giữ chuỗi, mua trước đứng trước. Mỗi bùa che một ngày lỡ, kể từ ngày mua; ngày được che nối chuỗi
// chứ không cộng thêm. Quãng nghỉ dài hơn số bùa thì chuỗi đứt và không mất cái nào.
function streakOf(days, today, charms = []) {
    const done = new Set(days);
    const left = [...charms];
    const saved = new Set();
    let longest = 0;
    let run = 0;
    let previous = null;
    const reaches = day => {
        const missed = Array.from({ length: Math.max(0, day - previous - 1) }, (_, i) => previous + 1 + i);
        if (!missed.every((lost, i) => left[i] <= lost)) return false;
        left.splice(0, missed.length);
        missed.forEach(lost => saved.add(lost));
        return true;
    };
    for (const day of [...done].sort((a, b) => a - b)) {
        run = previous !== null && reaches(day) ? run + 1 : 1;
        longest = Math.max(longest, run);
        previous = day;
    }
    // Tuần này, từ thứ Hai (1970-01-01 là thứ Năm).
    const monday = today - (today + 3) % 7;
    return {
        current: previous !== null && reaches(today) ? run : 0, longest, total: done.size, doneToday: done.has(today),
        charms: left.length, savedYesterday: saved.has(today - 1),
        week: Array.from({ length: 7 }, (_, i) => ({ done: done.has(monday + i), saved: saved.has(monday + i), today: monday + i === today }))
    };
}

// GEM của một ván đã xong; quick, redo: số câu đúng ngay và đúng khi làm lại. null khi ván không có GEM: ngoài các ván đầu trong ngày,
// hoặc làm từ trước khi có GEM (câu nào cũng thiếu gem).
function gemsOf(round, questions, { current }) {
    if (round > GEMS.rounds || questions.every(({ gem }) => gem === undefined)) return null;
    const count = kind => questions.filter(({ gem }) => gem === kind).length;
    const quick = count('quick'), redo = count('redo');
    const first = round === 1 ? GEMS.first : 0;
    const week = round === 1 && current % 7 === 0 ? GEMS.week : 0;
    return { quick, redo, first, week, total: quick * GEMS.quick + redo * GEMS.redo + first + week };
}

const reveal = ({ word, reading, meaning, explanation, answer, order }) => ({ word, reading, meaning, explanation, answer, order });
// closed: câu không phải làm nữa, vì đã đúng hoặc đã hết lượt làm lại. Mọi câu đều vậy là xong ván.
const progress = ({ tries, solved, closed }) => ({ tries, solved, closed: Boolean(solved || closed) });
const isClosed = question => progress(question).closed;
// Bài gửi xuống trang không kèm đáp án của câu còn phải làm; đáp án chỉ đến cùng kết quả chấm. arrange: câu phải xếp cả bốn cụm.
const publicQuestion = question => ({
    type: question.type,
    prompt: question.prompt ?? (question.type === 'word' ? question.meaning : question.word), underlines: question.underlines,
    choices: question.choices, choiceUnderlines: question.choiceUnderlines, ...progress(question),
    arrange: question.order && true,
    ...(isClosed(question) ? reveal(question) : {})
});
const parse = value => typeof value === 'string' ? JSON.parse(value) : value;

// Cột placed của gem_entries: 1 là món đang ở chỗ của nó trong phòng, 2 là ở chỗ dùng chung cho mọi trang, 3 là cả hai.
const placeBit = ({ site }) => site ? 2 : 1;
// { id của chỗ: id của món đang ở đó }, chỗ chưa dùng món nào thì không có.
function placesInUse(entries) {
    const inUse = {};
    for (const place of PLACES) for (const { id, places } of ITEMS) {
        if (places.includes(place.id) && entries.some(({ ref, placed }) => ref === id && placed & placeBit(place))) inUse[place.id] = id;
    }
    return inUse;
}

function createDailyExerciseService({ db, now = Date.now, random = Math.random } = {}) {
    const getDatabase = () => db || require('../config/db');

    async function streak(userId, today = dayNumber(now()), queryable = getDatabase()) {
        const [[rows], [charms]] = await Promise.all([
            queryable.query('SELECT DISTINCT day FROM daily_exercises WHERE user_id = ? AND completed_at_ms IS NOT NULL', [userId]),
            queryable.query("SELECT created_at_ms AS at FROM gem_entries WHERE user_id = ? AND reason = 'buy' AND ref LIKE 'omamori-%' ORDER BY created_at_ms", [userId])
        ]);
        return streakOf(rows.map(row => Number(row.day)), today, charms.map(({ at }) => dayNumber(Number(at))));
    }

    // Số dư, và món đang dùng ở từng chỗ.
    async function wallet(userId, queryable = getDatabase()) {
        const [[row]] = await queryable.query(
            "SELECT COALESCE(SUM(amount), 0) AS balance, GROUP_CONCAT(CASE WHEN placed > 0 THEN CONCAT(ref, ' ', placed) END) AS placed FROM gem_entries WHERE user_id = ?", [userId]
        );
        const entries = (row.placed?.split(',') ?? []).map(entry => entry.split(' '));
        return { balance: Number(row.balance), placed: placesInUse(entries.map(([ref, placed]) => ({ ref, placed }))) };
    }

    // Ván mới nhất của ngày đó.
    const latest = async (userId, day, queryable = getDatabase(), lock = false) => (await queryable.query(
        `SELECT round, level, questions, completed_at_ms IS NOT NULL AS done FROM daily_exercises
         WHERE user_id = ? AND day = ? ORDER BY round DESC LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
        [userId, day]
    ))[0][0];

    async function fromExams(level, lastSeen, resting) {
        // key tính từ đề bài: hai đề có câu giống nhau thì là một câu, và lưu lại đề ở trang Admin không làm đổi key.
        const [pool] = await getDatabase().query(
            `SELECT q.exam_id AS exam, q.position, CRC32(JSON_UNQUOTE(JSON_EXTRACT(q.content, '$.prompt'))) AS \`key\`
             FROM jlpt_exams AS e
             JOIN jlpt_exam_questions AS q ON q.exam_id = e.id
             WHERE e.level = ? AND q.section IN ('vocabulary', 'grammar')
               AND JSON_UNQUOTE(JSON_EXTRACT(q.content, '$.reviewStatus')) = 'reviewed'`,
            [level]
        );
        const rested = byLastSeen(shuffled(pool, random).filter(({ key }) => !resting.has(key)), lastSeen);
        const questions = [];
        while (rested.length && questions.length < QUESTIONS) {
            const batch = rested.splice(0, EXAM_BATCH);
            const [rows] = await getDatabase().query(
                'SELECT exam_id AS exam, position, group_number AS `group`, content FROM jlpt_exam_questions WHERE (exam_id, position) IN (?)',
                [batch.map(({ exam, position }) => [exam, position])]
            );
            for (const { exam, position, key } of batch) {
                const row = rows.find(item => item.exam === exam && item.position === position);
                const question = row && examQuestion({ key, group: row.group, content: parse(row.content) });
                if (question && questions.length < QUESTIONS && questions.every(other => other.key !== key)) questions.push(question);
            }
        }
        return questions;
    }

    async function compose(userId, level, day, at) {
        const [history] = await getDatabase().query(
            "SELECT day, JSON_EXTRACT(questions, '$[*].key') AS seen FROM daily_exercises WHERE user_id = ? ORDER BY day DESC, round DESC LIMIT ?",
            [userId, MEMORY]
        );
        const keysOf = row => parse(row.seen) ?? [];
        const resting = new Set(history.slice(0, REST_ROUNDS).filter(row => day - row.day < REST).flatMap(keysOf));
        const lastSeen = new Map(history.reverse().flatMap(row => keysOf(row).map(key => [key, Number(row.day)])));
        const questions = await fromExams(level, lastSeen, resting);
        if (questions.length === QUESTIONS) return questions;
        // Đến hạn ôn, rồi đang học, đã thuộc, chưa học; trong mỗi nhóm lấy ngẫu nhiên để các ván không giống nhau.
        const [cards] = await getDatabase().query(
            `SELECT f.front_html AS frontHTML, f.back_html AS backHTML
             FROM flashcards AS f
             JOIN flashcard_sets AS s ON s.id = f.set_id
             LEFT JOIN user_progress AS up ON up.card_id = f.id AND up.user_id = s.user_id
             WHERE s.user_id = ?
             ORDER BY CASE WHEN up.srs_due <= ? THEN 0 WHEN up.is_known = 0 THEN 1 WHEN up.is_known = 1 THEN 2 ELSE 3 END, RAND()
             LIMIT ?`,
            [userId, at, CARD_POOL]
        );
        return [...questions, ...buildQuestions({ cards, day, random, lastSeen, count: QUESTIONS - questions.length })];
    }

    // Ván đang mở của hôm nay. more: người học muốn chơi tiếp, ván trước đã xong thì mở ván mới.
    // round: ván thứ mấy trong ngày. level: cấp của ván này; chosenLevel: cấp đang chọn, dùng cho ván tạo sau đó.
    // Chưa chọn cấp thì chưa có ván nào, để trang hỏi.
    async function today({ userId, more = false }) {
        const at = now();
        const day = dayNumber(at);
        const [[user]] = await getDatabase().query('SELECT jlpt_level AS level FROM users WHERE id = ?', [userId]);
        const chosenLevel = user?.level ?? null;
        let row = await latest(userId, day);
        if (chosenLevel && (!row || (more && row.done))) {
            // Hai tab mở cùng lúc: tab đến sau dùng ván của tab đến trước.
            await getDatabase().query(
                'INSERT INTO daily_exercises (user_id, day, round, level, questions) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE day = VALUES(day)',
                [userId, day, (row?.round ?? 0) + 1, chosenLevel, JSON.stringify(await compose(userId, chosenLevel, day, at))]
            );
            row = await latest(userId, day);
        }
        const questions = row ? parse(row.questions) : [];
        const [chain, purse] = await Promise.all([streak(userId, day), wallet(userId)]);
        return {
            day, round: row?.round ?? null, level: row?.level ?? null, chosenLevel,
            questions: questions.map(publicQuestion), streak: chain,
            gems: { ...purse, earned: row?.done ? gemsOf(row.round, questions, chain) : null }
        };
    }

    return {
        streak: ({ userId }, queryable) => streak(userId, undefined, queryable),
        wallet: ({ userId }) => wallet(userId),
        today,

        async setLevel({ userId, level }) {
            if (!LEVELS.includes(level)) throw new DailyExerciseError(400, 'Cấp độ không hợp lệ.');
            const day = dayNumber(now());
            await withTransaction(getDatabase(), async connection => {
                const row = await latest(userId, day, connection, true);
                await connection.query('UPDATE users SET jlpt_level = ? WHERE id = ?', [level, userId]);
                // Ván chưa làm câu nào thì bỏ để tạo lại đúng cấp; đang làm dở thì giữ, cấp mới dùng từ ván sau.
                if (row && row.level !== level && parse(row.questions).every(question => !question.tries)) {
                    await connection.query('DELETE FROM daily_exercises WHERE user_id = ? AND day = ? AND round = ?', [userId, day, row.round]);
                }
            });
            return today({ userId, more: true });
        },

        // choice: số của đáp án; câu xếp cụm thì là bốn số, theo thứ tự các ô trong câu.
        // tries: trang đã nhận kết quả của mấy lần làm câu này.
        async answer({ userId, day, round, level, index, choice, tries }) {
            if (![day, round, index, tries].every(Number.isSafeInteger)) throw new DailyExerciseError(400, 'Câu trả lời không hợp lệ.');
            const at = now();
            const today = dayNumber(at);
            if (day !== today && !(day === today - 1 && at - dayStart(at) < LATE)) {
                throw new DailyExerciseError(409, 'Đã sang ngày mới. Tải lại trang để làm bài hôm nay.');
            }
            return withTransaction(getDatabase(), async connection => {
                const row = await latest(userId, day, connection, true);
                // Một tab khác đã đổi cấp hoặc sang ván mới: câu thứ index không còn là câu người học đang nhìn thấy.
                if (row && (row.round !== round || (row.level ?? null) !== (level ?? null))) {
                    throw new DailyExerciseError(409, 'Bài đã đổi ở một tab khác. Tải lại trang để làm tiếp.');
                }
                const questions = row ? parse(row.questions) : [];
                const question = questions[index];
                const picks = question?.order ? choice : [choice];
                if (!question || !Array.isArray(picks) || picks.length !== (question.order?.length ?? 1) || new Set(picks).size < picks.length
                    || !picks.every(pick => Number.isSafeInteger(pick) && pick >= 0 && pick < question.choices.length)) throw new DailyExerciseError(400, 'Câu trả lời không hợp lệ.');
                const correct = picks.join() === (question.order ?? [question.answer]).join();
                // Trang biết ít lần làm hơn ở đây: lần trước mất phản hồi hoặc làm ở tab khác. Câu trả lời này thay cho lần đó, không tốn lượt làm lại.
                const again = tries < question.tries;
                if (!question.solved && (again || !question.closed)) {
                    if (!again) {
                        // GEM chỉ tính câu trả lời đầu tiên của mỗi lượt: gửi lại sau khi đã thấy đáp án thì không được thêm.
                        question.gem = !correct ? 'none' : question.tries ? 'redo' : 'quick';
                        question.tries++;
                    }
                    question.solved = correct;
                    question.closed = correct || question.tries >= TRIES;
                    await connection.query(
                        'UPDATE daily_exercises SET questions = ?, completed_at_ms = ? WHERE user_id = ? AND day = ? AND round = ?',
                        [JSON.stringify(questions), questions.every(isClosed) ? at : null, userId, day, round]
                    );
                }
                const marked = { correct, ...progress(question), ...reveal(question), completed: questions.every(isClosed) };
                if (!marked.completed) return marked;
                const chain = await streak(userId, today, connection);
                const earned = gemsOf(round, questions, chain);
                if (earned) {
                    // Ván xong mà câu cuối được gửi lại thì dòng này đã có, không cộng lần nữa.
                    await connection.query(
                        "INSERT INTO gem_entries (user_id, reason, ref, amount, created_at_ms) VALUES (?, 'round', ?, ?, ?) ON DUPLICATE KEY UPDATE ref = VALUES(ref)",
                        [userId, `${day}-${round}`, earned.total, at]
                    );
                }
                return { ...marked, streak: chain, gems: { ...await wallet(userId, connection), earned } };
            });
        }
    };
}

module.exports = { createDailyExerciseService, buildQuestions, examQuestion, wordOfCard, streakOf, dayNumber, placeBit, placesInUse, DailyExerciseError };
