(function (root, factory) {
    const practice = factory();
    if (typeof module === 'object' && module.exports) module.exports = practice;
    else root.NihongoPractice = practice;
}(globalThis, function () {
    const DAY = 86_400_000;
    const VIETNAM_OFFSET = 7 * 60 * 60 * 1000;
    const TOPICS = [
        { label: 'Giao tiếp', entries: [
            ['挨拶', 'あいさつ', 'Lời chào', '朝、先生に挨拶します。', 'Buổi sáng, tôi chào thầy cô.'],
            ['会話', 'かいわ', 'Hội thoại', '日本語で会話します。', 'Tôi trò chuyện bằng tiếng Nhật.'],
            ['ありがとう', 'ありがとう', 'Cảm ơn', '手伝ってくれてありがとう。', 'Cảm ơn bạn đã giúp tôi.'],
            ['質問', 'しつもん', 'Câu hỏi', '質問があります。', 'Tôi có một câu hỏi.'],
            ['名前', 'なまえ', 'Tên', '名前を教えてください。', 'Hãy cho tôi biết tên bạn.']
        ] },
        { label: 'Đi lại', entries: [
            ['駅', 'えき', 'Nhà ga', '駅まで歩きます。', 'Tôi đi bộ đến nhà ga.'],
            ['電車', 'でんしゃ', 'Tàu điện', '電車で学校へ行きます。', 'Tôi đến trường bằng tàu điện.'],
            ['切符', 'きっぷ', 'Vé', '駅で切符を買います。', 'Tôi mua vé ở nhà ga.'],
            ['道', 'みち', 'Đường', 'この道をまっすぐ行ってください。', 'Hãy đi thẳng theo đường này.'],
            ['空港', 'くうこう', 'Sân bay', 'バスで空港へ行きます。', 'Tôi đi xe buýt đến sân bay.']
        ] },
        { label: 'Ăn uống', entries: [
            ['料理', 'りょうり', 'Món ăn', 'この料理はおいしいです。', 'Món này ngon.'],
            ['注文', 'ちゅうもん', 'Gọi món', 'ここで注文します。', 'Tôi gọi món ở đây.'],
            ['水', 'みず', 'Nước', '水を飲みます。', 'Tôi uống nước.'],
            ['ご飯', 'ごはん', 'Cơm', '家でご飯を食べます。', 'Tôi ăn cơm ở nhà.'],
            ['お茶', 'おちゃ', 'Trà', '温かいお茶をください。', 'Cho tôi trà nóng.']
        ] }
    ].map(({ label, entries }) => ({
        label, entries: entries.map(([word, reading, meaning, exampleJa, exampleVi]) => ({
            word, reading, meaning, exampleJa, exampleVi
        }))
    }));
    const common = TOPICS.flatMap(topic => topic.entries);
    const clean = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
    const wordKey = value => clean(value, 255).normalize('NFKC');
    const curated = new Map(common.map(entry => [wordKey(entry.word), entry]));
    const dayNumber = value => {
        if (value === null || value === undefined || value === '') return null;
        const time = new Date(value).getTime();
        return Number.isFinite(time) ? Math.floor((time + VIETNAM_OFFSET) / DAY) : null;
    };
    const groups = value => typeof value === 'string' ? value.split(';').map(item => item.trim()) : [];

    function dictionaryEntry(row) {
        const word = clean(row?.word ?? row?.kanji, 255);
        const meanings = groups(row?.meaning_vi ?? row?.meaning);
        const meaningIndex = meanings.findIndex(Boolean);
        if (!word || word.length > 80 || meaningIndex < 0 || row.meaningSource === 'gemini-failed') return null;
        const exampleJa = clean(groups(row.examples_ja)[meaningIndex]?.split(/\r?\n/)[0], 150);
        const exampleVi = clean(groups(row.examples_vi)[meaningIndex]?.split(/\r?\n/)[0], 180);

        return {
            id: clean(String(row.id ?? ''), 50),
            word,
            reading: clean(row.reading, 80),
            meaning: clean(meanings[meaningIndex], 160),
            exampleJa,
            exampleVi: exampleJa ? exampleVi : ''
        };
    }

    function lookupSignal(record) {
        const count = Number(record?.search_count);
        const word = wordKey(record?.search_key);
        if (!word || !Number.isSafeInteger(count) || count < 1) return null;
        return {
            word, count, time: record.last_searched,
            kind: Number(record.is_learned) === 1 ? 'known' : 'lookup',
            entry: record.practiceEntry !== undefined ? record.practiceEntry : (!curated.has(word) ? dictionaryEntry({
                word: record.search_key, meaning: record.meaning
            }) : null)
        };
    }

    function buildRecommendations({ signals = [], entries = new Map(), now = new Date() } = {}) {
        const day = dayNumber(now);
        const offset = (day % common.length + common.length) % common.length;
        const known = new Set();
        const ranked = new Map();

        for (const signal of signals) {
            if (!signal || !signal.word) continue;
            const key = wordKey(signal.word);
            const entry = signal.entry || entries.get(key) || curated.get(key);
            if (!entry) continue;
            const entryKey = wordKey(entry.word);
            if (signal.kind === 'known') {
                known.add(entryKey);
                continue;
            }

            const candidate = ranked.get(entryKey) || { entry, lookup: 0, review: 0 };
            const age = day - (dayNumber(signal.time) ?? day - 30);
            const recent = Math.max(0, 14 - Math.max(0, age));
            if (signal.kind === 'lookup') {
                const score = Math.min(signal.count, 10) * 3 + recent;
                if (score > candidate.lookup) {
                    candidate.lookup = score;
                    candidate.count = signal.count;
                }
            } else {
                const score = (signal.kind === 'starred' ? 37 : 30) + recent;
                if (score > candidate.review) {
                    candidate.review = score;
                    candidate.kind = signal.kind;
                    candidate.deck = signal.deck;
                }
            }
            ranked.set(entryKey, candidate);
        }

        const candidates = [...ranked.values()]
            .filter(candidate => candidate.review || !known.has(wordKey(candidate.entry.word)))
            .sort((a, b) => (b.lookup + b.review) - (a.lookup + a.review)
                || (a.entry.word < b.entry.word ? -1 : 1));
        const top = candidates[0];
        const rotated = common.slice(offset).concat(common.slice(0, offset));
        const featured = top?.entry || rotated.find(entry => !known.has(wordKey(entry.word))) || rotated[0];
        const reason = top?.review
            ? (top.kind === 'starred' ? 'Thẻ bạn đã gắn sao' : 'Thẻ bạn đang học') + (top.deck ? ` trong bộ “${top.deck}”` : '')
            : top ? `Bạn đã tra từ này ${top.count} lần` : 'Từ thông dụng';
        const positions = new Map(candidates.map(({ entry }, index) => [wordKey(entry.word), index]));
        const topicRank = entry => positions.get(wordKey(entry.word)) ?? Number.MAX_SAFE_INTEGER;
        const topics = TOPICS.map(({ label, entries: words }) => {
            const shift = offset % words.length;
            const ordered = words.slice(shift).concat(words.slice(0, shift)).sort((a, b) => topicRank(a) - topicRank(b));
            const unseen = ordered.filter(word => !known.has(wordKey(word.word)) && word.word !== featured.word);
            return { label, rank: Math.min(...ordered.map(topicRank)), words: (unseen.length ? unseen : ordered).slice(0, 2) };
        }).sort((a, b) => a.rank - b.rank);
        const outsideTopics = candidates.filter(({ entry }) => !curated.has(wordKey(entry.word)) && entry.word !== featured.word).slice(0, 2);
        if (outsideTopics.length) topics.unshift({ label: 'Ôn lại', words: outsideTopics.map(({ entry }) => entry) });

        return {
            featured: { ...featured, reason },
            topics: topics.map(({ label, words }) => ({ label, words: words.map(({ id, word }) => ({ id, word })) }))
        };
    }

    return { wordKey, dictionaryEntry, lookupSignal, buildRecommendations };
}));
