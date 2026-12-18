# Tiến độ thiết kế lại theo Genkō (giai đoạn 3)

Nguồn chuẩn: [DESIGN.md](DESIGN.md), biến `--ds-*` trong `public/Global/nihongo.css`, bộ hiệu ứng `public/Global/motion.css` + `motion.js`.
Ảnh trước/sau: `design-mockups/redesign/<trang>/<before|after>-<375|768|1440>.png`.

Trạng thái: `[ ]` chưa làm · `[~]` đang làm · `[x]` xong · `[!]` lỗi

| # | Trạng thái | Trang | File liên quan |
|---|---|---|---|
| 1 | [x] | Trang chủ | `public/index.html`, `public/style.css`, `public/script.js` |
| 2 | [x] | FlashCard | `FlashCard/flashcard.html` + `flashcard.css/js`, `learn.css/js`, `listening.css/js`, `arrangement.js`; `FlashCard/creator.html` + `creator.css/js` |
| 3 | [x] | JLPT | `JLPTUI/jlpt.html`, `jlpt.css`, `jlpt.js`, `exam-session.js` |
| 4 | [x] | Đọc báo | `RssNews/news.html`, `news.css`, `news.js`; `RssNews/article.html` |
| 5 | [x] | Hồ sơ | `ProfileUI/profile.html`, `profile.css`, `profile.js` |
| 6 | [x] | AI Sensei | `AIUI/aiChat.html`, `aiChat.css`, `aiChat.js`, `safeMarkdown.js` |
| 7 | [x] | Ghép từ | `MatchGame/matchword.html`, `matchword.css`, `matchword.js` |
| 8 | [x] | Dịch thuật | `TranslateUI/translate.html`, `translate.css`, `translate.js` |
| 9 | [x] | Viết tay (làm cùng trang chủ) | `handwriting/pad.css`, `pad.js` |
| 10 | [x] | Lịch sử | `HistoryUI/history.html`, `history.css`, `history.js` |
| 11 | [x] | Báo cáo | `ReportUI/report.html`, `report.css`, `report.js` |
| 12 | [x] | Giới thiệu | `AboutUI/about.html`, `about.css`, `about.js` |
| 13 | [x] | Quản trị | `AdminUI/admin.html`, `admin.css`, `admin.js`, `jlpt-import.css/js`, `jlpt-answer-key.js` |

## Ghi chú từng trang

### 0. Khung dùng chung (làm cùng trang chủ, áp dụng cho mọi trang)
- **File:** `Global/nihongo.css` (khối "Genkō shell"), `Global/gloabal.css` (bỏ glow, `[lang=ja]:not(.ds-kanji)`), `Global/global-utils.js` (logo thêm class `ds-kanji`), `Global/motion.css` (keyframe `ds-marker-in`).
- **Thay đổi:** nền ô ly cho vùng nội dung; thanh trên viền mực 2px, logo con dấu vuông 日; mục đang mở có vệt bút dạ; menu bên, menu tài khoản, hộp đăng nhập, hộp xác nhận, toast theo Genkō (bỏ kính mờ, bỏ vạch màu một bên); màu chọn chữ, con trỏ nhập, thanh cuộn; font giao diện Be Vietnam Pro.
- **Lưu ý:** các biến cũ `--primary`, `--bg-color`, `--panel-bg`, `--text-main`, `--text-muted`, `--border-color` giờ trỏ sang `--ds-*`, nên các trang chưa làm đã đổi tông nhẹ (chàm → mực). Biến `--nihongo-*` giữ nguyên cho tới khi từng trang được làm.

### 1. Trang chủ + 9. Viết tay — [x]
- **File đã sửa:** `public/index.html`, `public/style.css` (viết lại), `public/script.js` (bỏ style nội tuyến ở kết quả dịch, khu bình luận, thông báo lỗi; thêm skeleton khi tra; thoát ký tự cho `sourceLang`, `targetLang`, `kanji` trước đây chưa thoát), `public/handwriting/pad.css` (viết lại).
- **Bố cục:** tiêu đề trên nền ô ly; ô tra cứu là tờ giấy viền mực có bóng chồng giấy; "Tra cứu" là nút son duy nhất của màn; chip "Tra thử" gạch bút dạ; 6 công cụ là thẻ có kanji trong ô genkō (先 覚 読 訳 合 作); "Một từ, một câu" đặt kanji Mincho vào từng ô genkō bằng nền CSS (không thêm thẻ HTML); kết quả tra là tờ giấy riêng, tiêu đề từ bằng Mincho, số nghĩa trong ô vuông.
- **Hiệu ứng đã thêm:** một chuỗi xuất hiện khi tải (tiêu đề → nút lịch sử → tờ tra cứu → chip, rồi kanji hôm nay phóng nhẹ vào ô); cột ôn nhanh và lưới công cụ hiện lần lượt khi cuộn (`data-reveal-stagger`); thẻ công cụ nhấc lên để lộ mép giấy chồng, kanji đổi sang son khi hover; nút nhấc/ấn (`ds-press`); skeleton khi đang tra; kết quả trượt lên, các nghĩa hiện nối tiếp như đang viết; mở nghĩa, mở "Xem cách đọc", mở danh sách gợi ý đều trượt lên; vệt bút dạ vẽ dưới tab bình luận đang chọn; bảng viết tay và chữ gợi ý hiện lần lượt. Tất cả chỉ dùng transform/opacity, tắt khi bật giảm chuyển động.
- **Ảnh:** trước `design-mockups/redesign/home/before-{375,768,1440}.png`; sau `after-{375,768,1440}.png` và cả trang `after-{375,768,1440}-full.png`; luồng `flow-*.png` (gợi ý, kết quả, viết tay, menu bên, mở nghĩa, focus).
- **Đã kiểm tra:** không cuộn ngang ở 375/768/1440; mọi nút ≥ 44px; tra cứu, gợi ý, viết tay (vẽ → 10 chữ gợi ý → Xong), mở/đóng nghĩa, tab bình luận/đóng góp, "Xem cách đọc", menu bên, Tab bàn phím đều chạy; giảm chuyển động không ẩn nội dung. Lỗi console chỉ có 3 lỗi cũ (401 refresh-token, 403, Google Sign-In origin).
- **Còn tồn tại:** ô nhập chưa phải "ô chữ genkō" từng ký tự (cần đổi cơ chế nhập, để sau); Gemini đang trả lỗi nên phần nghĩa hiện "Chưa lấy được dữ liệu" (lỗi phía server, không thuộc giao diện); trình quét impeccable chạy trên trang thật bị quá thời gian vì trang gọi mạng liên tục, nên chỉ quét tĩnh được; ở 320px hai nút đăng nhập/đăng ký xuống dòng (không tràn ngang); chưa thử zoom 200%. Đã thêm kiểm tra 320, 1024 (sửa thanh trên bị xuống dòng), 1920 và 812×375 ngang: không cuộn ngang.

### 2. FlashCard (danh sách bộ thẻ, thẻ học, học thông minh, luyện nghe, tạo bộ thẻ) — [x]
- **Công cụ dùng chung mới:** `design-mockups/redesign/genko_migrate.py`: script tự đổi màu, bo góc, bóng, font, chữ in hoa cứng sang token `--ds-*` theo vai trò màu (có tự kiểm tra). `design-mockups/redesign/mock-session.js`: giả lập đăng nhập và dữ liệu trong Playwright (chặn mọi lệnh ghi, không đụng cơ sở dữ liệu).
- **File đã sửa:** `FlashCard/flashcard.css` (viết lại phần thẻ học, menu bộ thẻ, nút quay lại), `learn.css` (chuyển giao diện tối sang nền giấy, đáp án đúng/sai, thanh chọn dạng câu), `listening.css`, `creator.css` (đổi token), `flashcard.html` (nút ✕/✓ và ⌨️/🟦 đổi sang icon có aria-label, bỏ emoji trong bộ lọc), `flashcard.js` (thêm hiệu ứng thẻ kế tiếp), `creator.html` + `creator.js` (nhãn in hoa sang chữ thường), `Global/gloabal.css` (đổi token toàn bộ: dropdown, toast, tooltip…), `Global/nihongo.css` (khung trang dùng chung thành tờ giấy viền mực, bỏ ghi đè giao diện tối của Học thông minh).
- **Hiệu ứng đã thêm:** lật thẻ 3D quanh trục dọc (560 ms); bấm "Đã thuộc" thì con dấu son 覚えた đóng xuống thẻ (thu nhỏ từ 1.4, nảy nhẹ); "Đang học" có vệt bút dạ; thẻ bay ra theo hướng vuốt, thẻ kế tiếp trượt vào từ phải; số đếm nằm trong ô vuông; dòng bộ thẻ nhấc lên khi hover; tắt hết khi bật giảm chuyển động.
- **Ảnh:** trước `flashcard/before-*.png`, `flashcard-creator/before-*.png` (chưa đăng nhập); sau `flashcard/after-{375,768,1440}.png` (danh sách), `after-study-*.png`, `after-learn-*.png`, `flashcard-creator/after-*.png`, `after-manual-1440.png`.
- **Đã kiểm tra (dữ liệu giả lập):** mở bộ thẻ, lật thẻ, Đã thuộc (đếm 1, sang thẻ 2), Chưa thuộc (đếm 1, sang thẻ 3), chuyển tab Học thông minh/Luyện nghe, chọn đáp án sai thì hiện đúng/sai, mở chế độ nhập thủ công; không cuộn ngang ở 375/768/1440; không có lỗi JS.
- **Còn tồn tại:** ảnh "trước" chụp khi chưa đăng nhập nên chỉ so sánh được màn danh sách; chưa thử nhập tệp Excel, sửa/xóa bộ thẻ, thư mục (cần dữ liệu thật); màn tổng kết cuối vòng và màn chiến thắng của Học thông minh chỉ được đổi token, chưa chụp; một số nút tròn (50%) như nút hoàn tác vẫn giữ hình tròn.

### 3. JLPT — [x]
- **File đã sửa:** `JLPTUI/jlpt.css` (đặt lại biến `--study-*` theo Genkō, sửa trực tiếp các thành phần), `jlpt.html` (thêm thanh tiến độ vẽ bằng transform, `<progress>` gốc vẫn giữ cho trình đọc màn hình), `jlpt.js` (cập nhật `--study-progress`; chuyển câu bằng trượt ngang 240 ms).
- **Bố cục:** danh sách đề, câu hỏi và bảng lọc là tờ giấy viền mực; cấp độ (N3) thành con dấu son tròn chữ Mincho; số câu nằm trong ô vuông (câu hiện tại tô bút dạ, câu đã làm màu rêu); thời lượng từng phần tô bút dạ nhạt.
- **Hiệu ứng đã thêm:** các đề hiện lần lượt, con dấu cấp độ đóng xuống; chọn đáp án tô vàng; khi kiểm tra: đáp án đúng nền rêu và được khoanh bút son (vòng tròn xoay vào), lựa chọn sai nền son nhạt và rung ngang; thanh tiến độ chạy bằng `scaleX`; chuyển câu trượt ngang.
- **Ảnh:** trước `jlpt/before-*.png`; sau `jlpt/after-{375,768,1440}.png` (danh sách), `after-practice-*.png` (chọn sai, hiện đáp án), `after-test-setup-1440.png`.
- **Đã kiểm tra (đề thật trên server, chỉ đọc; chấm điểm không ghi dữ liệu):** mở đề ôn tập, chọn đáp án, kiểm tra (đúng/sai hiện đúng), câu sau, mở chế độ thi thử; không cuộn ngang; không lỗi JS.
- **Còn tồn tại:** chưa chạy trọn một lượt thi thử (đồng hồ 140 phút) và màn kết quả; phần nghe chưa thử phát âm thanh.

### 4. Đọc báo (danh sách + trang đọc) — [x]
- **File đã sửa:** `RssNews/news.css` (viết lại), `news.html` và `article.html` (nạp `motion.js`, gắn `data-reveal-stagger` cho 2 lưới bài).
- **Bố cục:** bỏ khối gradient xanh; tiêu đề lớn trên nền ô ly; 2 nút cấp độ là tờ giấy (đang chọn tô bút dạ); ô tìm và bộ lọc gộp thành một tờ giấy có bóng chồng; "Tìm bài" là nút son duy nhất; thẻ bài viền mực, tiêu đề tiếng Nhật dùng Noto Sans JP; trang đọc là tờ giấy rộng tối đa 70ch, furigana màu son.
- **Hiệu ứng đã thêm:** phần đầu xuất hiện theo chuỗi; thẻ bài hiện lần lượt khi cuộn (cả khi đổi cấp độ hay lọc, vì `motion.js` theo dõi phần tử mới); hover: thẻ nhấc lên, để lộ bóng chồng, ảnh phóng nhẹ 1.05 trong khung; nút cấp độ đang chọn phóng nhẹ; trang đọc trượt lên khi mở.
- **Ảnh:** trước `news/before-*.png`, `news-article/before-*.png` (trước đây trang đọc mở không có bài); sau `news/after-{375,768,1440}.png` và `-full.png`, `news-article/after-1440.png`.
- **Đã kiểm tra (dữ liệu thật, chỉ đọc):** 9 thẻ/trang, đổi cấp N3–N1, hover phóng ảnh, mở một bài; không cuộn ngang; không lỗi JS. Không bấm "Đồng bộ tin" vì sẽ ghi dữ liệu.
- **Còn tồn tại:** chưa thử "Theo dõi" và "Tìm thêm qua GNews" (cần đăng nhập/ghi dữ liệu); một số ảnh NHK có logo đè góc là ảnh gốc.

### 5. Hồ sơ — [x]
- **File đã sửa:** `ProfileUI/profile.css` (đổi token tự động rồi sửa tay: ô nhập viền mực, vùng xóa tài khoản viền son nét đứt, huy hiệu ngày tham gia tô bút dạ), `profile.html` (bỏ font Inter, nạp `motion.js`, `data-reveal` cho form và vùng xóa).
- **Hiệu ứng đã thêm:** ảnh đại diện "đóng dấu" xuống khi tải; tên, email, ngày tham gia hiện nối tiếp; form và vùng xóa hiện khi cuộn tới; nút nhấc/ấn; ô nhập khi focus có quầng bút dạ.
- **Ảnh:** trước `profile/before-*.png` (lúc đó chưa đăng nhập nên bị chuyển về trang chủ); sau `profile/after-{375,768,1440}.png` và `-full.png`.
- **Đã kiểm tra (đăng nhập giả lập, không ghi dữ liệu):** tải hồ sơ, bật/tắt hiện mật khẩu; không cuộn ngang; không lỗi JS. Không bấm Lưu và Xóa tài khoản.
- **Còn tồn tại:** trang Hồ sơ hiện **không có số liệu hay biểu đồ**, nên hai hiệu ứng gợi ý "số đếm tăng dần, biểu đồ vẽ dần" chưa làm được nếu không thêm nội dung/dữ liệu mới (cần quyết định của bạn, có thể phải đụng backend).

### 6. AI Sensei — [x]
- **File đã sửa:** `AIUI/aiChat.css` (viết lại, gộp luôn các luật `.ai-panel` trước nằm trong `Global/nihongo.css`), `aiChat.html` (bỏ font Inter), `aiChat.js` (khi chờ trả lời: bỏ emoji ⏳, khung chờ dùng `ds-skeleton`), `Global/nihongo.css` (xóa khối `.ai-panel` cũ có gradient và chấm nhấp nháy vô hạn).
- **Bố cục:** khung chat là tờ giấy viền mực có bóng chồng; lịch sử chat nằm trên nền ô ly; tin của Sensei là tờ giấy trắng viền mực, tin của người học nền mực; biểu tượng Sensei là con dấu son 先; nút gửi là nút son duy nhất; chữ đậm trong câu trả lời có vệt bút dạ.
- **Hiệu ứng đã thêm:** con dấu 先 đóng xuống khi tải; tin Sensei trượt vào từ trái, tin người học từ phải; khi chờ trả lời, khung tin có vệt sáng skeleton; thẻ hành động (tạo bộ thẻ…) trượt lên; nút gửi nhấc lên, máy bay giấy nhích về phía trước khi hover.
- **Ảnh:** trước `ai/before-*.png`; sau `ai/after-{375,768,1440}.png` (đã gửi một câu hỏi), `after-typing-1440.png` (đang chờ).
- **Đã kiểm tra:** gửi câu hỏi với câu trả lời AI giả lập trong trình duyệt (không gọi Gemini, không ghi dữ liệu): tin người học → skeleton chờ → câu trả lời markdown; không cuộn ngang; không lỗi JS.
- **Còn tồn tại:** chưa thử luồng xác nhận hành động (tạo/xóa bộ thẻ qua Sensei) vì cần ghi dữ liệu thật.

### 7. Ghép từ — [x]
- **File đã sửa:** `MatchGame/matchword.css` (đổi token tự động + viết lại phần thẻ, thêm màn ăn mừng), `matchword.js` (hàm `celebrate()` khi hoàn thành), `matchword.html` (bỏ font Inter, bỏ emoji trong bộ lọc), `Global/nihongo.css` (bỏ các luật cũ cho `.match-card` và hiệu ứng `nihongo-answer-in` đang đè lên hiệu ứng mới; icon tiêu đề đổi từ son sang mực).
- **Hiệu ứng đã thêm:** thẻ xuất hiện lần lượt khi bắt đầu; thẻ đang chọn tô bút dạ, nhấc lên có bóng chồng; ghép đúng: nền rêu và một vòng ○ (maru, dấu "đúng" của giáo viên Nhật) bằng bút son xoay vào, rồi cặp thẻ thu nhỏ biến mất; ghép sai: viền son và rung ngang; hoàn thành: con dấu son "よくできました" đóng xuống bàn chơi, kèm 18 mảnh giấy rơi (tắt khi bật giảm chuyển động); bỏ hiệu ứng nhấp nháy vô hạn của biểu tượng tạm dừng.
- **Ảnh:** trước `matchgame/before-*.png`; sau `matchgame/after-maru-{375,768,1440}.png` (đang ghép đúng), `after-confetti-*.png`, `after-finish-*.png`, `after-wrong-1440.png`, `after-selected-1440.png`.
- **Đã kiểm tra (bộ thẻ giả lập, điểm gửi lên bị chặn trong trình duyệt):** chọn bộ thẻ, bắt đầu, ghép sai, ghép đúng, hoàn thành ván (điểm ~960); không cuộn ngang; không lỗi JS.
- **Còn tồn tại:** bảng kỷ lục chỉ đổi token, chưa mở thử; nút điều khiển (quay lại, chơi lại, tạm dừng) vẫn hình tròn.

### 8. Dịch thuật — [x]
- **File đã sửa:** `TranslateUI/translate.css` (đổi token tự động, gán lại các biến `:root` riêng của trang (vẫn giữ tên `--radius-md`… nên không đụng `--ds-*`), viết lại phần chính), `translate.html` (bỏ font Inter; vòng xoay chờ thay bằng 3 dòng skeleton), `Global/nihongo.css` (bỏ các luật cũ ép nút Dịch và icon về màu chàm).
- **Bố cục:** biểu tượng trang là con dấu son 訳; ô chọn ngôn ngữ viền mực; khung nguồn và khung đích là tờ giấy viền mực, khung kết quả kẻ dòng như vở; "Dịch thuật" là nút son duy nhất.
- **Hiệu ứng đã thêm:** con dấu 訳 đóng xuống khi tải; khi đang dịch, khung đích hiện 3 dòng skeleton có vệt sáng; kết quả trượt lên khi có; nút đảo chiều xoay 180° (nảy nhẹ) khi hover; nút Dịch nhấc/ấn.
- **Ảnh:** trước `translate/before-*.png`; sau `translate/after-{375,768,1440}.png` (đã dịch), `after-loading-1440.png`.
- **Đã kiểm tra:** gửi bản dịch với kết quả giả lập trong trình duyệt (không gọi Gemini), đảo chiều ngôn ngữ (ja→vi đổi thành vi→ja); `--radius-md` của trang vẫn hoạt động; không cuộn ngang; không lỗi JS.
- **Còn tồn tại:** chưa thử nút sao chép và nghe phát âm (cần quyền clipboard/giọng đọc của máy).

### 10–12. Lịch sử, Báo cáo, Giới thiệu — [x]
- **File đã sửa:** `HistoryUI/history.css`, `history.html`; `ReportUI/report.css`, `report.html`; `AboutUI/about.css`, `about.html` (đổi token tự động, bỏ font Inter, rồi sửa tay như dưới). JS của 3 trang chỉ được đổi màu trong `style=""` nội tuyến.
- **Lịch sử:** trang có khung riêng (không dùng thanh điều hướng chung) nay nằm trên nền ô ly, viền mực hai bên, thanh tiêu đề trắng có gạch mực; mục lịch sử viền mực, nhấc lên khi hover; "Xoá tất cả" màu son. Hiệu ứng: nhóm ngày hiện lần lượt, từng mục phóng nhẹ vào.
- **Báo cáo:** sửa ô chọn loại báo cáo bị cắt chữ (chiều cao cố định + padding cũ); mọi ô nhập viền mực, focus có quầng bút dạ; "Gửi báo cáo" là nút son. Hiệu ứng: biểu tượng máy bay giấy bay vào, các trường form hiện lần lượt.
- **Giới thiệu:** emoji ⛩️ (và hiệu ứng nảy vô hạn) thay bằng con dấu vuông 日 Mincho màu son, đóng xuống khi tải; avatar "KI" từ nền son sang nền mực (son chỉ dành cho hành động/đánh dấu).
- **Ảnh:** trước `history|report|about/before-*.png`; sau `history|report|about/after-{375,768,1440}.png`.
- **Đã kiểm tra:** Lịch sử với dữ liệu giả lập (nhóm Hôm nay/Hôm qua/ngày cụ thể, nút xóa gọi API đã bị chặn rồi tải lại); Báo cáo và Giới thiệu tải đúng; không cuộn ngang ở 3 cỡ; không lỗi JS. Không gửi báo cáo thật.
- **Còn tồn tại:** trạng thái trống của Lịch sử vẫn dùng emoji 📭 (nội dung có sẵn); khối giới thiệu vẫn tô bút dạ nhạt cả khối.

### 13. Quản trị — [x]
- **File đã sửa:** `AdminUI/admin.css` (đổi token tự động, bỏ font Inter còn sót trong `font:` rút gọn, thẻ số liệu/bảng điều hướng/khung từ khóa viền mực, bỏ hiệu ứng nhấp nháy vô hạn khi tải), `jlpt-import.css` (đổi token, bỏ Inter), `admin.html` (bỏ link font Inter), `admin.js` (số liệu tổng quan đếm tăng dần).
- **Hiệu ứng đã thêm:** 3 thẻ số liệu hiện lần lượt, con số đếm từ 0 lên giá trị thật trong 0.9 s (giảm chuyển động thì hiện ngay); thanh "Từ khóa được tìm nhiều nhất" vẽ từ trái sang lần lượt, hạng 1 tô bút dạ; số hạng nằm trong ô vuông. Đây là chỗ thực hiện gợi ý "số liệu đếm tăng dần, biểu đồ vẽ dần" (trang Hồ sơ không có số liệu).
- **Ảnh:** trước `admin/before-*.png` (lúc đó chưa đăng nhập nên bị chuyển về trang chủ); sau `admin/after-{375,768,1440}.png`, `after-countup-1440.png`, `after-users-1440.png`, `after-jlpt-1440.png`.
- **Đã kiểm tra (tài khoản quản trị và số liệu giả lập trong trình duyệt, mọi lệnh ghi bị chặn):** tổng quan, tab Người dùng, tab Kho đề JLPT; không cuộn ngang; không lỗi JS.
- **Còn tồn tại:** các tab Bộ thẻ, Đề xuất nghĩa, Từ vựng, Cấu hình và luồng nhập đề JLPT chỉ được đổi token tự động, chưa xem từng màn; không thử sửa/xóa tài khoản.

## Tổng kết giai đoạn 3

**Xong (13/13 mục, không mục nào phải đánh [!]):** Trang chủ + Viết tay, FlashCard (danh sách, thẻ học, học thông minh, luyện nghe, tạo bộ thẻ), JLPT, Đọc báo (danh sách + trang đọc), Hồ sơ, AI Sensei, Ghép từ, Dịch thuật, Lịch sử, Báo cáo, Giới thiệu, Quản trị. Không đụng tới `controllers/`, `routes/`, `server.js`, và không ghi dữ liệu nào lên server (luồng cần đăng nhập được thử bằng giả lập trong trình duyệt).

**Kiểm tra chung cuối cùng:** 13 trang ở 320px và 1440px không cuộn ngang, không lỗi JS, không còn font Inter/Lora; giảm chuyển động không làm ẩn phần tử nào; trình quét impeccable (quét tĩnh 20 file CSS) không còn lỗi.

**Điểm chưa nhất quán giữa các trang**
1. **Mức độ làm lại khác nhau.** Trang chủ, Đọc báo, AI Sensei được viết lại CSS hoàn toàn; FlashCard, Ghép từ, Hồ sơ, Dịch thuật, Lịch sử, Báo cáo, Giới thiệu, Quản trị dùng script đổi token rồi sửa tay phần chính. Các màn phụ ít dùng (thư mục bộ thẻ, chế độ sửa bộ thẻ, màn tổng kết/chiến thắng của Học thông minh, tab Bộ thẻ/Đề xuất/Từ vựng/Cấu hình/Nhập đề của Quản trị) mới chỉ đổi token, chưa xem từng màn.
2. **Hai tầng biến.** Trang chủ, Đọc báo, AI, JLPT dùng `--ds-*` trực tiếp; các trang khác vẫn đi qua biến riêng của trang (`--study-*`, `--reading-*`, `--learn-*`, `--admin-*`, `--accent-color`…) nay đã trỏ về `--ds-*`. Biến `--nihongo-*` gốc vẫn còn giá trị cũ (kem, chàm) nhưng gần như không trang nào đọc nữa.
3. **Nút tròn còn sót:** nút hoàn tác FlashCard, nút điều khiển Ghép từ, nút trong luyện nghe vẫn bo tròn 50% (DESIGN.md cho phép hình tròn cho avatar/con dấu, còn nút nên vuông góc giấy).
4. **Trang Lịch sử** có khung riêng không dùng thanh điều hướng chung (như trước), nên trông khác các trang còn lại.
5. **Emoji còn trong nội dung:** 📭 ở trạng thái trống của Lịch sử, 🥇🥈🥉 trong bảng kỷ lục Ghép từ, 🎉 trong toast hoàn thành; chữ "HOẶC" in hoa trong hộp đăng nhập.
6. **Hồ sơ không có số liệu/biểu đồ** nên chưa có hiệu ứng "đếm tăng dần" như gợi ý; hiệu ứng này được làm ở trang Quản trị.
7. **Font tải bằng `@import`** trong `nihongo.css` (thêm một vòng tải); một số trang vẫn còn `preconnect` tới Google Fonts mà không có link font riêng.

**Chưa commit** — để bạn xem rồi tự commit.
