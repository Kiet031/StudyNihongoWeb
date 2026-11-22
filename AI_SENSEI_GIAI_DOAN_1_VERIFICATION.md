# AI Sensei — xác minh Giai đoạn 1 tại localhost

Ngày kiểm tra: 2026-09-24. Tài liệu này bổ sung cho `AI_SENSEI_GIAI_DOAN_0_BASELINE.md`; chỉ phản ánh checkout và dịch vụ cục bộ tại thời điểm kiểm tra.

## 1. Môi trường và phạm vi

- Website: `http://localhost:3000/` và `/AIUI/aiChat.html`.
- Cơ sở dữ liệu được cấu hình trong `.env`: **MySQL trên localhost**, `VERSION() = 8.0.44`, không bật SSL. Đây **không phải TiDB**. Người dùng đã chọn kiểm tra MySQL cục bộ trước; chưa có bằng chứng chạy cùng TiDB.
- Kiểm thử HTTP dùng hai tài khoản và các bộ thẻ giả có tên duy nhất do `test/flashcardLocalSmoke.js` tạo. Script chỉ cho chạy khi đặt `FLASHCARD_LOCAL_SMOKE=1` và `MYSQL_HOST` là localhost/loopback. Script xóa bộ thẻ trước khi xóa tài khoản trong `finally`.
- Không dùng tài khoản, mật khẩu hay dữ liệu học tập thật để kiểm thử. Không gọi Gemini thật.

## 2. Kết quả backend và cơ sở dữ liệu

Chạy trong PowerShell tại gốc repo: `$env:FLASHCARD_LOCAL_SMOKE='1'; node test/flashcardLocalSmoke.js`. Script gửi request tới `http://localhost:3000/api/flashcards`:

| Kiểm tra | Kết quả quan sát |
| --- | --- |
| Thiếu JWT / JWT không hợp lệ | HTTP 401 / 403. |
| Body gửi `userId` của tài khoản B khi A tạo bộ | Bộ mới vẫn thuộc A theo truy vấn DB. |
| Danh sách bộ của A | Chứa bộ A, không chứa bộ B. |
| A đọc, cập nhật tiến độ, gắn sao, reset hoặc xóa dữ liệu của B | HTTP 403 ở từng endpoint. |
| A sửa bộ của mình bằng ID thẻ thuộc B | HTTP 403; tiêu đề và số thẻ của A giữ nguyên. |
| Tạo, sửa, lọc thẻ đã thuộc, lưu tiến độ, gắn sao, reset của A | Thành công; sau reset `is_known = NULL`, dấu sao giữ nguyên. |
| A xóa bộ của mình | Thành công; thẻ con được xóa theo khóa ngoại thực tế. |
| Dọn fixture | 2 tài khoản giả được xóa; kiểm tra sau cùng còn 0 tài khoản và 0 bộ thử nghiệm. |

`npm test`: **63/63 pass**. `node --check test/flashcardLocalSmoke.js` và `git diff --check`: đạt.

**Khác biệt schema phát hiện:** MySQL cục bộ không có khóa ngoại `flashcard_sets.user_id -> users.id`, dù `cloud_schema.sql` khai báo khóa ngoại đó. Vì vậy lần dọn fixture đầu tiên bằng cách xóa riêng user để lại một bộ B mồ côi. Bộ này đã được xác định bằng tên, nội dung thẻ và chủ sở hữu không còn tồn tại, rồi xóa trong transaction; kiểm tra cuối xác nhận 0 dữ liệu thử nghiệm còn sót. Script hiện xóa bộ theo đúng `user_id` giả trước khi xóa user. Các khóa ngoại `flashcards.set_id -> flashcard_sets.id` và `user_progress.card_id -> flashcards.id` có `ON DELETE CASCADE` trong MySQL cục bộ. Schema TiDB thực tế vẫn cần được đối chiếu riêng.

## 3. Kết quả trình duyệt responsive

Kiểm tra trang AI Sensei thật bằng Codex in-app browser. Sau đó dùng một trang QA tạm sao chép cấu trúc chat và nạp đúng `aiChat.css`, `safeMarkdown.js`, `marked` để đưa vào một trả lời dài 3.143 ký tự, chuỗi không có khoảng trắng và một dòng mã 220 ký tự. Trang QA tạm đã được xóa sau kiểm tra.

| Viewport | Cuộn ngang toàn trang | Ô nhập / nút gửi | Nội dung dài |
| --- | --- | --- | --- |
| 320 × 568 | Không | Trong khung nhìn; nút 52 × 53 px | Cuộn trong lịch sử chat. |
| 375 × 667 | Không | Trong khung nhìn | Cuộn trong lịch sử chat. |
| 430 × 932 | Không | Trong khung nhìn | Cuộn trong lịch sử chat. |
| 768 × 1024 | Không | Trong khung nhìn | Cuộn trong lịch sử chat. |
| 1024 × 768 | Không | Trong khung nhìn | Cuộn trong lịch sử chat. |
| 1366 × 768 | Không | Trong khung nhìn | Cuộn trong lịch sử chat. |
| 1440 × 900 | Không | Trong khung nhìn | Cuộn trong lịch sử chat. |

Ở 568 × 320 (điện thoại ngang), vùng lịch sử ban đầu cao 56 px. Đã bổ sung quy tắc cho màn hình thấp trong `public/AIUI/aiChat.css`; sau tải lại vùng lịch sử cao 99 px, nút gửi đạt 44 × 44 px và toàn trang không cuộn ngang.

Trong trình duyệt, Markdown thật tạo được heading và khối mã. Chuỗi `<img src=x onerror=alert(1)>` hiển thị như văn bản, không tạo phần tử ảnh; liên kết `javascript:` không thành liên kết có thể nhấp. Console của trang QA không có lỗi JavaScript. Nội dung dài cuộn được trong vùng chat; phím Tab từ ô nhập chuyển focus sang nút gửi, có viền focus hiển thị.

**Chưa xác minh đầy đủ Definition of Done:** trình duyệt đang dùng không đổi mức zoom khi gửi tổ hợp phím zoom, nên chưa đo được zoom 200%; chưa mô phỏng bàn phím trên màn hình, thiết bị touch hoặc chế độ reduced motion. Trang chat thật chưa đăng nhập nên luồng gửi câu hỏi và nhận trả lời AI trên browser chưa chạy. Những mục này không được suy ra là đạt từ ma trận kích thước hoặc trang QA.

## 4. Trạng thái chuyển giai đoạn

Phần bảo mật flashcard, transaction và render an toàn của Giai đoạn 1 đã có bằng chứng test tự động, HTTP với MySQL cục bộ và kiểm tra trực tiếp trên trình duyệt. Có thể bắt đầu **phát triển** Giai đoạn 2 trên checkout này. Chưa nên coi Giai đoạn 1 là đạt nghiệm thu đa môi trường hoặc sẵn sàng triển khai: còn cần đối chiếu schema và chạy luồng trên TiDB thử nghiệm, cùng các mục responsive chưa mô phỏng được nêu ở trên.
