// Cửa hàng và kho đồ: tiêu GEM kiếm được ở Bài tập mỗi ngày để mua món, rồi chọn món đang dùng ở từng chỗ trong phòng và ở mọi trang.
// Sổ GEM là bảng gem_entries: dailyExercise.js cộng khi xong ván, ở đây trừ khi mua. Dòng mua hàng cũng là món người học đang có.
const { PLACES, ITEMS } = require('../public/DailyUI/shop-items');
const { withTransaction } = require('./authSessions');
const { createDailyExerciseService, placeBit, placesInUse, DailyExerciseError } = require('./dailyExercise');

const WORD_SET = 'Đồ trong phòng';   // bộ thẻ nhận các từ của món đã mua
const itemOf = ref => ITEMS.find(({ id, hold }) => hold ? ref.startsWith(`${id}-`) : ref === id);   // bùa ghi 'omamori-1', 'omamori-2'…
const choicesAt = place => ITEMS.filter(({ places, hold }) => places.includes(place) && !hold).map(({ id }) => id);

function createGemShopService({ db, now = Date.now } = {}) {
    const getDatabase = () => db || require('../config/db');
    const daily = createDailyExerciseService({ db, now });

    // Số dư và các dòng mua hàng. lock: đọc bản mới nhất và giữ tới hết giao dịch, để hai tab cùng mua không tiêu trùng một số dư.
    // shortcut: đọc cả sổ, mỗi ngày thêm nhiều nhất ba dòng; sổ dài vài nghìn dòng thì cộng số dư bằng SQL.
    async function ledger(userId, queryable = getDatabase(), lock = false) {
        const [entries] = await queryable.query(`SELECT reason, ref, amount, placed FROM gem_entries WHERE user_id = ?${lock ? ' FOR UPDATE' : ''}`, [userId]);
        return { balance: entries.reduce((sum, { amount }) => sum + amount, 0), bought: entries.filter(({ reason }) => reason === 'buy') };
    }

    // owned: id các món đã có. placed: món đang dùng ở từng chỗ. charms: số bùa giữ chuỗi đã mua từ trước tới nay; số còn giữ nằm trong streak.
    async function state({ userId }) {
        const [{ balance, bought }, streak] = await Promise.all([ledger(userId), daily.streak({ userId })]);
        const kept = bought.filter(({ ref }) => !itemOf(ref)?.hold);
        return {
            balance, owned: kept.map(({ ref }) => ref), placed: placesInUse(kept),
            charms: bought.length - kept.length, streak
        };
    }

    // Dùng món id ở chỗ place, món đang ở đó về kho; id là null thì để chỗ đó như ban đầu. Chỗ còn lại của các món vẫn giữ nguyên.
    function put(queryable, userId, place, id) {
        const bit = placeBit(PLACES.find(entry => entry.id === place));
        return queryable.query(
            "UPDATE gem_entries SET placed = (placed & ?) + IF(ref <=> ?, ?, 0) WHERE user_id = ? AND reason = 'buy' AND ref IN (?)", [3 - bit, id, bit, userId, choicesAt(place)]
        );
    }

    return {
        state,

        // Món dùng chung cho mọi trang: hoa văn nền giấy, món trên thanh đầu trang và hiệu ứng bay.
        async decor({ userId }) {
            const { placed: { paper, header, air } } = await daily.wallet({ userId });
            return { paper, header, air };
        },

        // owned: trang đang thấy người học đã mua món này mấy lần. Trong sổ nhiều hơn là lần trước mất phản hồi hoặc bấm hai lần: không trừ thêm.
        async buy({ userId, id, owned }) {
            const item = ITEMS.find(entry => entry.id === id);
            if (!item || !Number.isSafeInteger(owned) || owned < 0) throw new DailyExerciseError(400, 'Món này không có trong cửa hàng.');
            await withTransaction(getDatabase(), async connection => {
                await connection.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
                const { balance, bought } = await ledger(userId, connection, true);
                const times = bought.filter(({ ref }) => itemOf(ref) === item).length;
                if (times > (item.hold ? owned : 0)) return;
                if (item.hold && (await daily.streak({ userId }, connection)).charms >= item.hold) throw new DailyExerciseError(409, `Bạn đã giữ đủ ${item.hold} bùa.`);
                if (balance < item.price) throw new DailyExerciseError(409, `Bạn còn thiếu ${item.price - balance} GEM.`);
                await connection.query(
                    "INSERT INTO gem_entries (user_id, reason, ref, amount, created_at_ms) VALUES (?, 'buy', ?, ?, ?)",
                    [userId, item.hold ? `${id}-${times + 1}` : id, -item.price, now()]
                );
                if (!item.hold) for (const place of item.places) await put(connection, userId, place, id);
                if (!times) await addWords(connection, userId, item.words);
            });
            return state({ userId });
        },

        async place({ userId, place, id }) {
            const choices = choicesAt(place);
            if (!choices.length || (id !== null && !choices.includes(id))) throw new DailyExerciseError(400, 'Món này không dùng ở chỗ đó được.');
            if (id !== null && !(await state({ userId })).owned.includes(id)) throw new DailyExerciseError(409, 'Bạn chưa mua món này.');
            await put(getDatabase(), userId, place, id);
            return state({ userId });
        }
    };
}

async function addWords(connection, userId, words) {
    const [[set]] = await connection.query('SELECT id FROM flashcard_sets WHERE user_id = ? AND title = ? ORDER BY id LIMIT 1', [userId, WORD_SET]);
    const setId = set?.id ?? (await connection.query('INSERT INTO flashcard_sets (user_id, title) VALUES (?, ?)', [userId, WORD_SET]))[0].insertId;
    await connection.query(
        'INSERT INTO flashcards (set_id, front_html, back_html) VALUES ?',
        [words.map(([word, reading, meaning]) => [setId, word, `${reading} - ${meaning}`])]
    );
}

module.exports = { createGemShopService };
