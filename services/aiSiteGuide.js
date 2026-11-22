const { normalizeForRouting } = require('./aiIntentRouter');

const PAGE_KEYS = Object.freeze({
    ai_chat: '/AIUI/aiChat.html',
    flashcards: '/FlashCard/flashcard.html',
    creator: '/FlashCard/creator.html',
    dictionary: '/index.html'
});

const GUIDES = Object.freeze({
    import_file: Object.freeze({
        pageKey: 'creator',
        label: 'Trang Tạo học phần: nhập tệp và ghép cột',
        answer: '1. Mở [trang Tạo học phần](/FlashCard/creator.html), chọn **Tải tập tin (Excel/CSV/TXT)** và mở tệp của bạn.\n2. Chọn **Gộp** nếu muốn tạo một bộ thẻ, hoặc **Tách** nếu muốn tạo mỗi tệp thành một bộ riêng.\n3. Ở bước **Ghép cột dữ liệu tương ứng**, chọn cột từ vựng cho mặt trước và cột nghĩa cho mặt sau. Bấm **Tiếp tục xử lý**, đặt tên, rồi xem lại trước khi tạo.\n\nNếu chưa có tệp, bạn có thể hỏi Sensei “Tạo bộ thẻ chủ đề du lịch 15 từ” rồi chọn **Chỉ tải tệp**.'
    }),
    listening: Object.freeze({
        pageKey: 'flashcards',
        label: 'Trang Bộ thẻ: chế độ Luyện nghe',
        answer: 'Mở [trang Bộ thẻ](/FlashCard/flashcard.html), chọn một bộ rồi bấm **Luyện nghe**. Bộ cần ít nhất **4 thẻ** có từ tiếng Nhật và nghĩa để tạo các đáp án khác nhau. Nếu chưa nghe thấy tiếng, bạn kiểm tra âm lượng và thử mở lại trang nhé.'
    }),
    delete_set: Object.freeze({
        pageKey: 'flashcards',
        label: 'Trang Bộ thẻ: vị trí nút Xóa bộ thẻ',
        answer: 'Mở [trang Bộ thẻ](/FlashCard/flashcard.html). Trong danh sách bộ thẻ, chọn nút **Thao tác** (dấu ba chấm dọc) của bộ cần quản lý rồi chọn **Xóa bộ thẻ**. Nếu đang mở một bộ, dùng nút hình bánh răng cạnh phần tùy chọn rồi chọn **Xóa bộ thẻ**; trên giao diện di động, tùy chọn xóa cũng có trong bảng thao tác của bộ. Kiểm tra đúng tên bộ trước khi xác nhận trên giao diện. Bạn cũng có thể yêu cầu Sensei “Xóa bộ thẻ TÊN BỘ THẺ” để xem trước tác động, nhập lại tên và xác nhận riêng.'
    }),
    delete_folder: Object.freeze({
        pageKey: 'flashcards',
        label: 'Trang thư mục: vị trí nút Xóa thư mục',
        answer: 'Mở [trang Bộ thẻ](/FlashCard/flashcard.html) và chọn thư mục cần xóa. Bấm **Thao tác thư mục** (dấu ba chấm), chọn **Xóa thư mục**, rồi kiểm tra tên trước khi xác nhận. Các bộ thẻ bên trong vẫn còn trong tài khoản của bạn.'
    }),
    create_set: Object.freeze({
        pageKey: 'creator',
        label: 'Trang Tạo học phần: tạo bộ thẻ',
        answer: 'Để tự tạo một bộ, vào [trang Bộ thẻ](/FlashCard/flashcard.html) rồi bấm **Tạo Học Phần Mới**. Nếu muốn Sensei chuẩn bị giúp, bạn có thể hỏi “Tạo bộ thẻ chủ đề du lịch 15 từ” hoặc “Tạo bộ thẻ từ các từ đã tra hôm qua”. Xem lại từ và nghĩa, rồi chọn lưu bộ thẻ hoặc tải tệp về máy.'
    }),
    create_folder: Object.freeze({
        pageKey: 'flashcards',
        label: 'Thanh điều hướng: tạo thư mục',
        answer: 'Sau khi đăng nhập, mở thanh điều hướng và chọn **Thư mục mới** trong phần thư mục. Nhập tên vào hộp **Tạo thư mục mới** để xác nhận; website sẽ chuyển tới thư mục vừa tạo. Bạn cũng có thể yêu cầu Sensei “Tạo thư mục TÊN THƯ MỤC”; Sensei chỉ tạo sau khi bạn kiểm tra đề xuất và bấm xác nhận.'
    }),
    rename_folder: Object.freeze({
        pageKey: 'flashcards',
        label: 'Trang thư mục: đổi tên thư mục',
        answer: 'Mở [trang Bộ thẻ](/FlashCard/flashcard.html), chọn thư mục của bạn ở thanh điều hướng. Trong trang thư mục, mở nút **Thao tác thư mục** (dấu ba chấm) và chọn **Đổi tên thư mục**, rồi nhập tên mới. Nếu muốn Sensei chuẩn bị đề xuất, hãy hỏi rõ tên hiện tại và tên mới; thay đổi chỉ được thực hiện sau khi bạn bấm xác nhận.'
    }),
    add_set_to_folder: Object.freeze({
        pageKey: 'flashcards',
        label: 'Trang thư mục: thêm học phần',
        answer: 'Mở [trang Bộ thẻ](/FlashCard/flashcard.html), chọn thư mục của bạn ở thanh điều hướng rồi bấm **+ Thêm học phần**. Chọn bộ thẻ trong hộp **Thêm học phần**. Nếu muốn Sensei chuẩn bị đề xuất, hãy hỏi rõ tên bộ thẻ và tên thư mục; bộ thẻ chỉ được thêm sau khi bạn bấm xác nhận.'
    }),
    study_modes: Object.freeze({
        pageKey: 'flashcards',
        label: 'Trang Bộ thẻ: các chế độ học',
        answer: 'Mở [trang Bộ thẻ](/FlashCard/flashcard.html) và chọn một bộ. Ở phần học, bạn có thể chọn **Thẻ ghi nhớ**, **Học thông minh** hoặc **Luyện nghe**. Trong Học thông minh có các dạng **Trắc nghiệm**, **Tự luận** và **Trộn lẫn**. Việc chọn chế độ và ghi tiến độ thực hiện trên trang, không qua Sensei.'
    }),
    dictionary: Object.freeze({
        pageKey: 'dictionary',
        label: 'Trang chủ: tra cứu từ vựng',
        answer: 'Mở [trang Tra cứu từ vựng](/index.html), gõ từ cần tra rồi chọn một gợi ý hoặc bấm tìm kiếm. Bạn cũng có thể hỏi ngay ở đây, chẳng hạn “Tra từ 簡単”.'
    })
});

function normalizePageKey(pageKey) {
    return typeof pageKey === 'string' && Object.hasOwn(PAGE_KEYS, pageKey) ? pageKey : null;
}

function selectGuide(question) {
    const folded = normalizeForRouting(question);
    if (/\b(excel|csv|txt|tai tep|tai file|nhap tep|nhap file|nhap tu tep|nhap tu file|upload)\b/u.test(folded)) return 'import_file';
    if (/\b(luyen nghe|che do nghe|nghe o dau)\b/u.test(folded)) return 'listening';
    if (/\b(xoa|xoa bo|delete)\b/u.test(folded) && /\b(bo the|flashcard|hoc phan|bo hoc)\b/u.test(folded)) return 'delete_set';
    if (/\b(xoa|delete)\b/u.test(folded) && /\b(thu muc|folder)\b/u.test(folded)) return 'delete_folder';
    if (/\b(doi ten)\b/u.test(folded) && /\b(thu muc|folder)\b/u.test(folded)) return 'rename_folder';
    if (/\b(them)\b/u.test(folded) && /\b(bo the|flashcard|hoc phan|bo hoc)\b/u.test(folded) && /\b(thu muc|folder)\b/u.test(folded)) return 'add_set_to_folder';
    if (/\b(thu muc|folder)\b/u.test(folded) && /\b(tao|lap|them)\b/u.test(folded)) return 'create_folder';
    if (/\b(hoc thong minh|trac nghiem|tu luan|che do hoc)\b/u.test(folded)) return 'study_modes';
    if (/\b(tao|lap)\b/u.test(folded) && /\b(bo the|flashcard|hoc phan|bo hoc)\b/u.test(folded)) return 'create_set';
    if (/\b(tra tu|tra cuu|tu dien|kho tu)\b/u.test(folded)) return 'dictionary';
    return null;
}

function answerSiteHelp({ question, pageKey, guideTopic, requestId }) {
    const normalizedPageKey = normalizePageKey(pageKey);
    const folded = normalizeForRouting(question);
    const contextual = /\b(trang nay|o day|cho nay|man hinh nay)\b/u.test(folded);
    const guideKey = selectGuide(question) || (Object.hasOwn(GUIDES, guideTopic) ? guideTopic : null);
    const guide = guideKey ? GUIDES[guideKey] : null;

    if (contextual && (!normalizedPageKey || normalizedPageKey === 'ai_chat')
        && !/\b(trang bo the|trang flashcard|trang tao|trang tra cuu)\b/u.test(folded)) {
        return {
            answer: 'Bạn đang ở trang nào? Bạn gửi tên trang, chẳng hạn “Bộ thẻ” hoặc “Tạo học phần”, để Sensei chỉ đúng chỗ nhé.',
            intent: 'site_help', dataStatus: 'unavailable', sources: [], requestId
        };
    }
    if (!guide) {
        return {
            answer: 'Sensei chưa có hướng dẫn cho việc này. Bạn cho Sensei biết mình đang ở trang nào và muốn làm gì nhé.',
            intent: 'site_help', dataStatus: 'unavailable', sources: [], requestId
        };
    }
    if (contextual && normalizedPageKey && normalizedPageKey !== 'ai_chat'
        && normalizedPageKey !== guide.pageKey
        && !/\b(trang bo the|trang flashcard|trang tao|trang tra cuu)\b/u.test(folded)) {
        return {
            answer: `Bạn có thể làm việc này ở [trang này](${PAGE_KEYS[guide.pageKey]}). Nếu bạn muốn tìm một nút khác, hãy gửi tên nút cho Sensei nhé.`,
            intent: 'site_help', dataStatus: 'unavailable', sources: [], requestId
        };
    }
    return {
        answer: guide.answer,
        intent: 'site_help', dataStatus: 'ok',
        sources: [{ kind: 'site_guide', label: guide.label, pageKey: guide.pageKey, url: PAGE_KEYS[guide.pageKey] }],
        requestId
    };
}

module.exports = { PAGE_KEYS, GUIDES, normalizePageKey, selectGuide, answerSiteHelp };
