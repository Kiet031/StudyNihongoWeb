const test = require('node:test');
const assert = require('node:assert/strict');
const { cardSpeech } = require('../public/Global/card-speech.js');

test('a kanji word is spoken by the reading written on the card', () => {
    // Without it the voice guesses: 開く → ひらく, 道 → どう.
    assert.equal(cardSpeech('開く', 'あく - Tự ĐT (I) - KHAI - (Cửa) mở'), 'あく');
    assert.equal(cardSpeech('道', 'みち - N - ĐẠO - Con đường'), 'みち');
    assert.equal(cardSpeech('バス停', 'バスてい — trạm xe buýt'), 'バスてい');
    assert.equal(cardSpeech('人気', ' にんき: được hâm mộ'), 'にんき');
    assert.equal(cardSpeech('日本語', 'にほんご'), 'にほんご');
    assert.equal(cardSpeech('開く（あく）', 'mở'), 'あく');
    assert.equal(cardSpeech('家族', 'gia đình (かぞく)'), 'かぞく');
});

test('kana words and cards without a written reading keep the front', () => {
    assert.equal(cardSpeech('もしかしたら', 'Phó từ - Có khả năng'), 'もしかしたら');
    assert.equal(cardSpeech('東', 'Đông'), '東');
    assert.equal(cardSpeech('開く', 'あくmở'), '開く', 'kana glued to other text is not taken as a reading');
    assert.equal(cardSpeech('  道  ', ''), '道');
});
