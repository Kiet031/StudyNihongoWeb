// What to say aloud for a flashcard: the reading written on the card, not the kanji. A voice guesses a kanji's
// reading from the word alone (開く → ひらく, 道 → どう) while the card says あく and みち.
(function (root, factory) {
    const speech = factory();
    if (typeof module === 'object' && module.exports) module.exports = speech;
    else root.NihongoCardSpeech = speech;
}(globalThis, function () {
    const KANA = 'ぁ-ゖァ-ヺー・ゝゞヽヾ〜～';
    const KANJI = /[\p{Unified_Ideograph}々〆]/u;
    // "あく - Tự ĐT (I) - …", "バスてい — trạm xe buýt", "みち": the kana that opens the back, before a separator.
    const LEADING_READING = new RegExp(`^([${KANA}]+(?:[ 　][${KANA}]+)*)\\s*(?:$|[-–—:：(（/／,，、|｜;；]|\\s)`, 'u');
    // "開く（あく）" on the front, or "gia đình (かぞく)" on the back.
    const BRACKETED_READING = new RegExp(`[(（]\\s*([${KANA}]+)\\s*[)）]`, 'u');
    const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();

    // front, back: the card's faces as plain text. Returns the text to speak (the front when no reading is written).
    function cardSpeech(front, back) {
        const term = clean(front);
        if (!KANJI.test(term)) return term;   // kana only: nothing to misread
        const bracketed = BRACKETED_READING.exec(term);
        if (bracketed) return bracketed[1];
        const answer = clean(back);
        const reading = LEADING_READING.exec(answer) ?? BRACKETED_READING.exec(answer);
        return reading ? reading[1] : term;
    }

    return { cardSpeech };
}));
