// Server-owned routing for questions that need current website data.
// An uncertain data request never falls through to unrestricted model prose.
function normalizeForRouting(value) {
    return String(value ?? '')
        .normalize('NFKC')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/\s+/g, ' ')
        .trim();
}

function extractDictionaryQuery(question) {
    const original = String(question ?? '').normalize('NFKC').trim();
    const japanese = original.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー]+/gu);
    if (japanese && japanese.length > 0) {
        return japanese.sort((a, b) => b.length - a.length)[0];
    }

    return original
        .replace(/^(?:hãy\s+)?(?:tra\s*(?:cứu\s*)?từ|nghĩa\s+của|từ\s+điển\s*:?)\s*/iu, '')
        .replace(/\s*(?:là\s+gì|nghĩa\s+(?:là\s+)?gì|theo\s+từ\s+điển\s+của\s+web|trong\s+kho\s+từ(?:\s+điển)?|trong\s+kho)\s*$/iu, '')
        .replace(/^[\s"'“”‘’「」『』.,!?;:。！？、，]+|[\s"'“”‘’「」『』.,!?;:。！？、，]+$/gu, '')
        .trim();
}

function hasProtectedCue(question) {
    const folded = normalizeForRouting(question);
    const original = String(question ?? '').normalize('NFKC').trim();
    if (/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー]+[?!.。！？]*$/u.test(original)) return true;
    if (/\b(cua toi|cua minh|cua em|tai khoan cua|du lieu cua|lich su|tu dien|kho tu|website|trang web|trang nay|thu muc|folder|flashcard|bo the|the ghi nho|luyen nghe)\b/u.test(folded)) return true;
    if (/\b(toi|minh|em)\b/u.test(folded)
        && /\b(bao nhieu|may|so luong|tong|gan day|vua|hom qua|da|so huu)\b/u.test(folded)
        && /\b(bo|the|tu|hoc|tra|tim|luu|tao|xem)\b/u.test(folded)) return true;
    if (/\b(tra tu|tra cuu tu|nghia cua)\b/u.test(folded) && /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(original)) return true;
    if (/\b(tao|xoa|sua|cap nhat|them|doi ten|chuyen|luu)\b.{0,40}\b(bo|the|lich su|thu muc|folder|tai khoan)\b/u.test(folded)) return true;
    return false;
}

function hasForeignOwnerCue(question) {
    const folded = normalizeForRouting(question);
    const namedSubject = folded.match(/^(?:(?:ban|anh|chi|nguoi dung|tai khoan)\s+)?([a-z][a-z0-9_-]*)\s+co\s+(?:bao nhieu|may)\b/u);
    return Boolean(namedSubject && !['toi', 'minh', 'em'].includes(namedSubject[1]))
        || /\b(?:cua|thuoc)\s+(?:nguoi khac|tai khoan khac|ban\s+[a-z0-9]+|nguoi dung\s+(?:[a-z]|\d+)|tai khoan\s+(?:[a-z]|\d+)|[a-z])\b/u.test(folded)
        || /\b(?:tai khoan|nguoi dung)\s+(?:[a-z]|\d+)\b/u.test(folded);
}

function unsupportedHistoryScope(question) {
    const folded = normalizeForRouting(question);
    if (/\b(trong tuan|tuan roi|tuan nay|tuan truoc|7 ngay qua|hom qua|hom nay|hom kia|trong thang|thang nay|thang roi|thang truoc|tu ngay|den ngay|ngay \d+)\b/u.test(folded)) {
        return 'history_period_unavailable';
    }
    if (/\b(bao nhieu|may|so luong|dem|tong)\b/u.test(folded)
        && /\b(tu|muc|ban ghi|lan tra)\b/u.test(folded)) return 'history_count_unavailable';
    return null;
}

function classifyQuestion(question) {
    const folded = normalizeForRouting(question);
    if (/^(?:\s*(?:cau\s*)?\d+\s*[-:.]?\s*[a-d]\s*[,; ]*)+$/u.test(folded)) {
        return { intent: 'general_learning', routeHint: 'clear_learning' };
    }
    const original = String(question ?? '').normalize('NFKC').trim();
    const shortJapanese = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー]+[?!.。！？]*$/u.test(
        original
    );
    const hasJapanese = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(original);
    const self = /\b(toi|minh|em|my)\b/u.test(folded);
    const foreignOwner = hasForeignOwnerCue(question);
    const dataNoun = /\b(lich su|du lieu|tai khoan|bo the|flashcard|thu muc|folder|tien do|tien trinh|thong ke|so bo|so the)\b/u.test(folded);
    const learningQuestion = /\b(giai thich|ngu phap|su khac nhau|phan biet|vi du|cach dung|bai tap|kiem tra kien thuc|quiz|trac nghiem|luyen tap|sua cau|cham dap an|dap an cua)\b/u.test(folded);

    const howTo = /\b(cach|lam sao|huong dan|chi toi|chi minh)\b/u.test(folded);
    const actionVerb = '(?:tao|xoa|sua|cap nhat|them|doi ten|chuyen|luu)';
    const directAction = new RegExp(`^(?:(?:hay|ban(?: co the)?|lam on|vui long|toi muon|minh muon|em muon|cho toi|cho minh)\\s+)*(?:${actionVerb})\\b`, 'u').test(folded)
        || new RegExp(`\\b(?:giup toi|giup minh|giup em|ban co the|lam on)\\b.{0,25}\\b${actionVerb}\\b`, 'u').test(folded);
    const websiteObject = /\b(thu muc|folder|bo the|flashcard|lich su|the ghi nho|tai khoan|bo|the)\b/u.test(folded);
    const implicitAction = /\b(lam ho|lam giup|lap giup|dung giup|khoi tao)\b/u.test(folded)
        || (self && /\b(muon|can)\b/u.test(folded) && /\b(moi)\b/u.test(folded));
    if ((directAction || implicitAction) && websiteObject && !howTo && !/\b(giai thich|dich|vi du|cau tieng nhat)\b/u.test(folded)) {
        return { intent: 'action_request', reason: 'read_only' };
    }

    if (howTo && /\b(web|website|trang|excel|flashcard|bo the|luyen nghe|thu muc|folder|nut|lich su)\b/u.test(folded)) {
        return { intent: 'site_help', reason: 'site_guide_unavailable' };
    }

    const searchHistory = /lich su.{0,25}(tra|tim)|(?:gan day|vua|da).{0,25}tra tu.{0,25}(nao|gi)|tra tu nao|nhung tu.{0,20}(da|tung).{0,10}tra/u.test(folded)
        || (self && /\b(tra|tim)\b/u.test(folded) && /\btu\b/u.test(folded)
            && /\b(nao|nhung|may|gan day|tuan roi|truoc do)\b/u.test(folded)
            && !/\b(nghia|dich|cach doc)\b/u.test(folded));
    const unsupportedHistoryReason = searchHistory ? unsupportedHistoryScope(question) : null;
    if (unsupportedHistoryReason) return { intent: 'my_data', reason: unsupportedHistoryReason };
    const preferHistory = searchHistory && (self || /lich su/u.test(folded))
        && /lich su|tra tu.{0,25}nao|nhung tu|may tu|tuan roi|truoc do/u.test(folded);

    const dictionaryQuestion = shortJapanese
        || /\b(tra tu|tra cuu tu|tu dien|kho tu|kho cua web|web co tu|nghia cua|nghia gi)\b/u.test(folded);
    if (!preferHistory && dictionaryQuestion && (hasJapanese || /\b(tra tu|tra cuu tu|tu dien|kho tu)\b/u.test(folded))) {
        const query = extractDictionaryQuery(question);
        return query && query.length <= 100
            ? { intent: 'dictionary', requiredTools: [{ name: 'lookup_dictionary', args: { query } }] }
            : { intent: 'dictionary', reason: 'dictionary_query_ambiguous' };
    }

    const studyRecency = /(?:vua hoc|hoc gan day|gan day.{0,15}hoc|hoc bo the nao gan day)/u.test(folded)
        && /bo|the|flashcard/u.test(folded);
    const setCount = (/bao nhieu bo|so luong bo|tong so bo|co may bo|thong ke hoc|tien do hoc|bo flashcard/u.test(folded)
        || (self && /\b(bao nhieu|may|so luong|tong|dem)\b/u.test(folded)
            && /\b(bo hoc tu|bo the|flashcard)\b/u.test(folded)))
        && (self || /bao nhieu|so luong|tong so|co may|thong ke|tien do/u.test(folded));
    const setList = /danh sach.{0,20}(bo|flashcard)|(?:bo the|flashcard).{0,20}moi tao|nhung bo the/u.test(folded)
        || (self && /\b(liet ke|nhung bo|bo nao)\b/u.test(folded)
            && (/\b(bo hoc tu|bo the|flashcard)\b/u.test(folded)
                || /\bnhung bo\b.{0,25}\b(tao|gan day)\b/u.test(folded)));
    const folders = /(?:thu muc|folder)/u.test(folded)
        && (self || /bao nhieu|danh sach|thong ke|co may/u.test(folded))
        && !/cach tao|lam sao tao|huong dan tao/u.test(folded);

    if (studyRecency) return { intent: 'my_data', reason: 'study_activity_unavailable' };

    const requiredTools = [];
    if (searchHistory) requiredTools.push({ name: 'get_my_search_history', args: { limit: 10 } });
    if (setCount) requiredTools.push({ name: 'get_my_learning_summary', args: {} });
    if (setList) requiredTools.push({ name: 'list_my_flashcard_sets', args: { limit: 20, sort: 'newest' } });
    if (folders) requiredTools.push({ name: 'get_my_folder_summary', args: {} });
    if (requiredTools.length > 0) {
        return foreignOwner
            ? { intent: 'my_data', reason: 'foreign_account' }
            : { intent: 'my_data', requiredTools };
    }

    const personalRecordQuestion = self
        && /\b(da|vua|gan day|dot vua roi|hom qua|bao nhieu|may|nhung gi|nao|danh sach)\b/u.test(folded)
        && /\b(tra|tim|hoc|on|luu|tao|xem)\b/u.test(folded);
    if ((self && dataNoun) || personalRecordQuestion) {
        return { intent: 'my_data', reason: 'ambiguous_personal_data' };
    }

    if (learningQuestion) return { intent: 'general_learning', routeHint: 'clear_learning' };

    if (dictionaryQuestion) {
        const query = extractDictionaryQuery(question);
        return query && query.length <= 100
            ? { intent: 'dictionary', requiredTools: [{ name: 'lookup_dictionary', args: { query } }] }
            : { intent: 'dictionary', reason: 'dictionary_query_ambiguous' };
    }

    if (/\b(cach|lam sao|huong dan|o dau|nut|trang nay)\b/u.test(folded)
        && /\b(web|website|trang|excel|flashcard|bo the|luyen nghe|thu muc|nut)\b/u.test(folded)) {
        return { intent: 'site_help', reason: 'site_guide_unavailable' };
    }

    if (/(?:\b(lich su|du lieu|tai khoan|thong ke|gan day|vua hoc)\b)/u.test(folded)) {
        return { intent: 'my_data', reason: 'ambiguous_personal_data' };
    }

    return { intent: 'general_learning' };
}

module.exports = { classifyQuestion, extractDictionaryQuery, hasForeignOwnerCue, hasProtectedCue, normalizeForRouting, unsupportedHistoryScope };
