# Giai đoạn 4 — Kiểm tra tổng thể sau khi thiết kế lại

Phạm vi: toàn bộ `public/` (14 trang HTML). Công cụ: trình quét impeccable (`detect` trên 14 trang + 20 file CSS), Playwright (luồng chính ở 375 và 1440px, script trong `design-mockups/redesign/stage4-flows.js` + `audit-page.js`), đo CLS bằng `PerformanceObserver`, đo khung hình bằng `requestAnimationFrame`.
Dữ liệu: JLPT và Đọc báo dùng server thật (chỉ đọc; chấm điểm JLPT không ghi). Đăng nhập, bộ thẻ, AI được giả lập trong trình duyệt; mọi lệnh ghi khác bị chặn.

## Điểm sức khỏe (impeccable audit, sau khi sửa)

| # | Hạng mục | Điểm | Ghi chú chính |
|---|---|---|---|
| 1 | Khả năng truy cập | 3/4 | Hết lỗi tên nút / nhãn / tương phản trên các luồng chính; còn vài nút chỉ có `title`, tiêu đề nhảy cấp ở trang tạo bộ thẻ |
| 2 | Hiệu năng | 3/4 | Không giật (0 khung > 34 ms khi lật thẻ, đóng dấu, tải trang chủ); CLS mọi trang < 0.1; còn tải Font Awesome đầy đủ và CDN không ghim phiên bản |
| 3 | Theming | 3/4 | Gần như mọi màu đi qua `--ds-*`; còn bộ biến `--nihongo-*` cũ chưa dọn; không có chế độ tối (không nằm trong yêu cầu) |
| 4 | Responsive | 3/4 | Không cuộn ngang ở 320–1920px; ở 320px nút đăng nhập/đăng ký xuống 2 hàng; một số nút tròn; chưa thử vuốt thẻ bằng cảm ứng thật |
| 5 | Tính nhất quán triển khai | 3/4 | Hệ Genkō nhất quán ở các màn chính; các màn phụ (thư mục, sửa bộ thẻ, tab phụ của Quản trị) mới chỉ đổi token |
| **Tổng** | | **15/20** | **Tốt** |

## Kết quả chạy luồng (sau khi sửa)

| Luồng | 375px | 1440px |
|---|---|---|
| Trang chủ → FlashCard → học 3 thẻ → Đã thuộc | Đạt (đã biết = 3, sang thẻ 4, 3 lệnh lưu tiến độ bị chặn đúng) | Đạt |
| Trang chủ → JLPT → thi thử 3 phần, mỗi phần 2 câu → kết quả | Đạt (bảng kết quả: Đúng 1, Sai 5, Bỏ trống 83) | Đạt |
| Trang chủ → Đọc báo → mở bài | Đạt | Đạt |
| Hồ sơ (hiện/ẩn mật khẩu) | Đạt | Đạt |
| AI Sensei (gửi câu hỏi, nhận trả lời) | Đạt | Đạt |
| Ghép từ (chơi hết ván, con dấu よくできました) | Đạt | Đạt |

**Lỗi console còn lại:** chỉ `403 /api/dictionary/recommendations`, do token giả lập (server thật từ chối token giả, không phải lỗi giao diện). Lỗi Google Sign-In "origin not allowed" chỉ xuất hiện khi trang tải nút Google (cấu hình Google Cloud, ngoài code).
**Request mạng lỗi còn lại:** chỉ `ERR_ABORTED` khi rời trang lúc ảnh tin tức / âm thanh JLPT / refresh-token đang tải dở (trình duyệt tự hủy, bình thường).

**Hiệu ứng:** không giật (lật thẻ, đóng dấu + thẻ kế: 0 khung chậm; tải trang chủ: khung chậm nhất 25 ms; cuộn Đọc báo: 1 khung 42 ms do giải mã ảnh). Giảm chuyển động: thẻ vẫn lật, con dấu vẫn hiện, phần tử `data-reveal` không bị ẩn, mọi animation tắt.

**CLS (tải trang, sau khi sửa, 6 lần mỗi trang ở máy mới):** Ghép từ 375px 0–0.012, Trang chủ 375px 0–0.034, Đọc báo 1440px ~0.043, Lịch sử 375px ~0.032, các trang khác 0–0.01. Trước khi sửa: 0.045–0.08 ở mọi trang, Hồ sơ ~0.1, Ghép từ ~0.12.

## Báo cáo theo mức độ

### Phải sửa — đã sửa hết
| # | Vấn đề | Ảnh hưởng | Đã làm | Kiểm tra lại |
|---|---|---|---|---|
| P1-1 | Bố cục nhảy khi tải **mọi trang**: thanh điều hướng do `global-utils.js` chèn sau khi trang đã vẽ (CLS 0.045–0.08) | Nội dung tụt xuống 64px khi người dùng vừa định bấm | `Global/nihongo.css`: `.app-layout:not(:has(> .top-header))::before` giữ sẵn một hàng 4rem cùng viền mực cho tới khi header thật được chèn | CLS 1440px về 0–0.001 |
| P1-2 | Hồ sơ nhảy ~0.1: khối "Thay đổi mật khẩu" ẩn sẵn rồi mới hiện sau khi tải dữ liệu | Vùng xóa tài khoản trượt xuống | `ProfileUI/profile.html`: khối hiện sẵn, `profile.js` (không đổi) vẫn ẩn cho tài khoản Google | 0.001–0.008 |
| P1-3 | Nhảy do font: font Genkō nạp qua `@import` lồng trong CSS nên đến muộn; ô chọn dùng `line-height: normal` nên đổi chiều cao khi font đổi (Ghép từ 0.12) | Tiêu đề xuống dòng khác, bàn chơi nhích | Font chuyển sang `<link rel="preconnect">` + `<link rel="stylesheet">` trong `<head>` của cả 14 trang, bỏ `@import`; `.auth-input` có `line-height: 1.25`; dòng có icon ở Ghép từ có chiều cao cố định | Ghép từ 0–0.012 |
| P1-4 | Nút chỉ có icon **không có tên** (bánh răng cài đặt bộ thẻ, nút loa trên thẻ) và ô lọc thẻ **không có nhãn**; nút cài đặt chỉ 23×23px | Trình đọc màn hình đọc "button"; khó bấm trên điện thoại (WCAG 4.1.2, 2.5.8) | `FlashCard/flashcard.html`: `aria-label` cho 3 điều khiển; `flashcard.css`: nút cài đặt 44×44px | Kiểm tra a11y sạch ở cả 2 cỡ |
| P1-5 | Tương phản 2.3:1: số trên vòng "đã biết" (chữ mực trên nền rêu) ở Học thông minh | Khó đọc (WCAG 1.4.3) | `FlashCard/learn.css`: chữ trắng trên nền rêu (~6.3:1) | Không còn lỗi tương phản |
| P1-6 | Lỗi console **mỗi lần bấm link chuyển trang**: "Transition was aborted… ViewTransition opt-in disabled" | Chuyển cảnh giữa trang luôn bị hủy, chỉ để lại lỗi | Bỏ `@view-transition` và các luật `::view-transition` (nihongo.css), bỏ `@view-transition { navigation: none }` (news.css) | 0 lỗi pageerror trên mọi luồng |

### Nên sửa (chưa làm)
1. **Huy hiệu chuỗi ngày ở Học thông minh nhấp nháy vô hạn** (`learn.css` `.learn-streak-flame`, `firePulse infinite`) — trái DESIGN.md (chỉ skeleton được lặp vô hạn).
2. **Trang tạo bộ thẻ:** vạch màu 4px một bên (`creator.css` ~dòng 1259, mẫu bị cấm), tiêu đề nhảy cấp h2→h4 ("Các tệp đã nạp thành công"), `letter-spacing: 0.09em` trên chữ thường.
3. **Các màn phụ mới chỉ đổi token, chưa duyệt từng màn:** thư mục bộ thẻ, chế độ sửa bộ thẻ, màn tổng kết/chiến thắng Học thông minh, bảng kỷ lục Ghép từ, các tab Bộ thẻ/Đề xuất/Từ vựng/Cấu hình/Nhập đề của Quản trị.
4. **CDN không ghim phiên bản:** `sortablejs@latest`, `xlsx-latest` (FlashCard, tạo bộ thẻ) — bản mới có thể làm hỏng trang bất cứ lúc nào, và là rủi ro chuỗi cung ứng.
5. **Nút còn bo tròn 50%:** hoàn tác (FlashCard), điều khiển Ghép từ (quay lại, chơi lại, tạm dừng), nút trong luyện nghe — lệch với "góc giấy" của các nút khác.
6. **Ở 320px** nút Đăng nhập/Đăng ký xuống 2 hàng (không tràn ngang, nhưng thanh trên cao 110px).
7. **Vuốt thẻ bằng cảm ứng** chưa thử trên thiết bị thật (Playwright chỉ bấm chuột).

### Có thì tốt
1. `<img src="">` của ảnh đại diện (Hồ sơ) — nên bỏ `src` rỗng khi chưa có ảnh.
2. Dọn bộ biến `--nihongo-*` và các keyframe `nihongo-*` cũ còn trong `nihongo.css`.
3. Luật giảm chuyển động toàn cục `animation-duration: 0.01ms !important` (có từ trước) — có thể thay bằng tắt theo từng thành phần; hiện tại vẫn giữ đúng trạng thái cuối.
4. Font Awesome tải cả bộ (~100 KB CSS + font) từ CDN — có thể thay bằng bộ SVG nhỏ.
5. Emoji còn trong nội dung (📭, 🥇🥈🥉, 🎉), chữ "HOẶC" in hoa trong hộp đăng nhập.

## Báo nhầm của trình quét (đã kiểm chứng, không sửa)
- 25 cảnh báo "cramped-padding" (Quản trị, Báo cáo, Giới thiệu, Ghép từ, JLPT, Lịch sử, hộp thoại): đo trực tiếp các khung có padding 24–32px; hộp thoại đang đóng; khung Lịch sử không có padding nhưng phần con tự có.
- "Thick border on rounded card" ở ô tiêu đề sửa bộ thẻ: là gạch chân của ô nhập, đã đổi về 2px mực.
