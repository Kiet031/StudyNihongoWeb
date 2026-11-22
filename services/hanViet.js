const readings = require('./data/hanVietReadings.json');

const NO_HAN_VIET = 'Không có';
const UNKNOWN_HAN_VIET = 'Chưa xác định';
const ideograph = /[\p{Unified_Ideograph}〇]/u;
const japaneseWriting = /^[\p{Unified_Ideograph}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}々〇ー・]+$/u;

// Prefer familiar modern Vietnamese forms when the reference lists several readings.
const preferred = {
    内: 'NỘI', 勉: 'MIỄN', 単: 'ĐƠN', 單: 'ĐƠN', 台: 'ĐÀI', 場: 'TRƯỜNG',
    強: 'CƯỜNG', 料: 'LIỆU', 時: 'THỜI', 本: 'BẢN', 校: 'HIỆU', 水: 'THỦY',
    火: 'HỎA', 理: 'LÝ', 生: 'SINH', 綺: 'Ỷ', 美: 'MỸ'
};
const compoundReadings = {
    銀行: 'NGÂN HÀNG',
    銀行員: 'NGÂN HÀNG VIÊN',
    品行: 'PHẨM HẠNH',
    重複: 'TRÙNG PHỨC',
    二重: 'NHỊ TRÙNG',
    好悪: 'HIẾU Ố',
    音楽: 'ÂM NHẠC',
    楽器: 'NHẠC KHÍ',
    楽しい: 'LẠC',
    楽しむ: 'LẠC',
    楽しみ: 'LẠC',
    楽園: 'LẠC VIÊN'
};

function getHanViet(word) {
    const spelling = typeof word === 'string' ? word.trim().normalize('NFKC') : '';
    if (!spelling) return UNKNOWN_HAN_VIET;
    if (Object.hasOwn(compoundReadings, spelling)) return compoundReadings[spelling];

    const characters = [];
    let preceding = '';
    for (const character of spelling) {
        if (ideograph.test(character)) {
            characters.push(character);
            preceding = character;
        } else if (character === '々' && preceding) {
            characters.push(preceding);
        } else {
            preceding = '';
        }
    }
    if (!characters.length) return NO_HAN_VIET;

    const result = characters.map((character) => preferred[character] ?? readings[character]?.split(' ')[0]);
    return result.every(Boolean) ? result.join(' ') : UNKNOWN_HAN_VIET;
}

function getHanVietForJapaneseText(text) {
    const spelling = text.normalize('NFKC');
    return japaneseWriting.test(spelling) && /[\p{Letter}〇]/u.test(spelling) ? getHanViet(spelling) : undefined;
}

module.exports = { getHanViet, getHanVietForJapaneseText, NO_HAN_VIET, UNKNOWN_HAN_VIET };
