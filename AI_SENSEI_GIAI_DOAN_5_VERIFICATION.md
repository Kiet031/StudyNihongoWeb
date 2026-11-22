# AI Sensei — Giai đoạn 5: công cụ thao tác ít rủi ro

Ngày kiểm tra: 26/09/2026. Môi trường: `http://localhost:3000/`, MySQL cục bộ. Tiếp nối `AI_SENSEI_GIAI_DOAN_4_VERIFICATION.md`. Phạm vi hai thao tác được người dùng chọn: **đổi tên thư mục** và **thêm bộ thẻ vào thư mục** của chính tài khoản đang đăng nhập.

## Hợp đồng đã triển khai

1. Hai hành động mới đi qua `action_request` và bộ phân tích cú pháp hữu hạn ở backend. Chỉ một hành động rõ ràng với tên nguồn/đích mới sinh ứng viên; model không chọn SQL, ID, loại thao tác hoặc tham số ghi. `create_folder` của Giai đoạn 4 vẫn hoạt động. Năm tool truy vấn Giai đoạn 2 vẫn chỉ đọc.
2. Khi hỏi, backend lấy `req.user.id`, tra đúng một thư mục/bộ thẻ theo tên trong tài khoản hiện tại, từ chối nếu thiếu hoặc trùng tên, nếu bộ thẻ đã nằm trong thư mục, hoặc nếu tên mới đã được dùng. Chỉ một bản ghi `ai_action_proposals` được tạo; chưa sửa thư mục hoặc liên kết bộ thẻ. Payload ID và tên gốc được server ghi vào `payload_json`, không nhận lại từ body xác nhận.
3. Giao diện hiển thị loại hành động và hai tên liên quan bằng `textContent`, thời hạn 5 phút, nút **Xác nhận đổi tên** / **Xác nhận thêm** và **Hủy**. Sau xác nhận, trạng thái và thanh bên được cập nhật. Câu “đồng ý” trong chat không xác nhận đề xuất.
4. Endpoint xác nhận của Giai đoạn 4 tiếp tục yêu cầu JWT, `{ "confirm": true }`, ID đề xuất thuộc tài khoản và trạng thái pending. Transaction khóa đề xuất, kiểm tra lại quyền sở hữu và tên hiện tại của thư mục/bộ thẻ, rồi mới `UPDATE folders` hoặc `INSERT IGNORE folder_sets` và đánh dấu audit confirmed. Nếu mục tiêu đã đổi/xóa hoặc tên đích bị chiếm, đề xuất trở thành `invalidated` và không ghi nghiệp vụ. Xác nhận lặp cùng ID trả cùng kết quả; tài khoản khác nhận 404.
5. Migration mới là `AI_SENSEI_GIAI_DOAN_5_MIGRATION.sql`, thêm cột JSON server-owned. Phải áp dụng **sau** migration Giai đoạn 4, mỗi database một lần. Đã áp dụng trên MySQL cục bộ; chưa áp dụng TiDB/Vercel.

## Phạm vi hoạt động và câu hỏi

- Các chức năng Giai đoạn 2–4 vẫn giữ nguyên: giải thích/học tiếng Nhật, hướng dẫn trang web theo catalog hữu hạn, đọc dữ liệu cá nhân bằng truy vấn backend hiện tại, đề xuất tạo thư mục. Câu hỏi tối đa 2.000 ký tự và cần đăng nhập khi truy cập dữ liệu cá nhân hoặc nhờ thao tác.
- Giai đoạn 5 nhận một thao tác mỗi câu. Mẫu đáng tin cậy: `Đổi tên thư mục <tên hiện tại> thành <tên mới>.` và `Thêm bộ thẻ <tên bộ thẻ> vào thư mục <tên thư mục>.` Có thể thêm `Hãy`, `Bạn có thể`, `Vui lòng`, `Tôi muốn`, `Mình muốn`; động từ có thể viết không dấu. Tên phải khớp tên đang lưu, duy nhất trong tài khoản. Tên thư mục dài 1–100 ký tự; tiêu đề bộ thẻ dài 1–255 ký tự. Các tên chứa `<`, `>` hoặc ký tự điều khiển bị từ chối. Không cam kết hiểu mọi cách nói tự nhiên.
- Câu hỏi **hướng dẫn** đổi tên thư mục hoặc thêm bộ thẻ vào thư mục được trả bằng hai mục mới của catalog đã xác minh, chỉ đúng nút trên trang thư mục; không tạo đề xuất hành động.
- Nói rõ tên cũ và tên mới khi đổi tên; nói rõ tên bộ thẻ và thư mục khi thêm. Nếu thiếu, trùng, thuộc tài khoản khác, đã thêm, hoặc câu ghép nhiều thao tác, Sensei không tạo thẻ xác nhận. Yêu cầu xóa lịch sử, sửa/xóa bộ thẻ, chuyển dữ liệu giữa tài khoản và hành động ghi khác vẫn ngoài allowlist.
- `Hướng dẫn tôi đổi tên thư mục` là câu hỏi cách dùng, không phải lệnh ghi. Hành động chưa hoàn thành cho tới khi bấm nút xác nhận trên thẻ. Tải lại trang làm mất thẻ đang hiển thị; có thể hỏi lại để lấy đề xuất mới nếu cần.

## Câu tự kiểm tra

Chuẩn bị trong chính tài khoản của bạn: một thư mục tên `Ôn N5` và một bộ thẻ tên `Từ vựng N5` chưa nằm trong thư mục đó. Nếu tên đã được dùng, chọn tên riêng khác và thay trong các câu sau.

1. `Đổi tên thư mục Ôn N5 thành Ôn JLPT N5.` → thấy tên cũ, tên mới và nút xác nhận. Trước khi bấm, thư mục vẫn tên `Ôn N5`. Bấm **Xác nhận đổi tên** → thanh bên hiện `Ôn JLPT N5`.
2. `Thêm bộ thẻ Từ vựng N5 vào thư mục Ôn JLPT N5.` → thấy đúng tên bộ thẻ và thư mục. Trước khi bấm, bộ thẻ chưa nằm trong thư mục. Bấm **Xác nhận thêm** → mở thư mục thấy bộ thẻ.
3. Lặp lại câu 2 → thông báo đã nằm trong thư mục; không có thẻ xác nhận mới.
4. `Đổi tên thư mục Ôn JLPT N5 thành Ôn tập N5.` → bấm **Hủy**; tên thư mục không đổi.
5. `Đổi tên thư mục Ôn JLPT N5.` hoặc `Thêm bộ thẻ vào thư mục Ôn JLPT N5.` → thiếu tên; không sinh đề xuất.
6. `Đổi tên thư mục của tài khoản người khác thành Của tôi.` hoặc `Xóa hết lịch sử tra cứu của tôi.` → không sinh đề xuất thực thi.
7. `Hướng dẫn tôi thêm bộ thẻ vào thư mục.` → nhận hướng dẫn sử dụng, không có thao tác ghi.

## Bằng chứng kiểm thử

- `npm test`: **92/92 đạt**. `node --check` các tệp JS liên quan và `git diff --check` đạt.
- PowerShell: `$env:AI_ACTION_STAGE5_LOCAL_SMOKE='1'; node test/aiActionStage5LocalSmoke.js`: HTTP thật trên `:3000` + MySQL cục bộ, hai tài khoản giả. Đã kiểm tra không ghi trước xác nhận; từ chối tài khoản khác; thiếu cờ xác nhận; body giả mạo; xác nhận lặp và đồng thời; tên đích bị chiếm trước/sau đề xuất; tên nguồn hoặc tiêu đề bộ thẻ bị đổi; trùng tên nguồn; bộ thẻ đã nằm trong thư mục; hủy; payload JSON bị sửa; lệnh xóa lịch sử không có đề xuất; câu hỏi hướng dẫn chỉ trả hướng dẫn. Fixture được xóa.
- PowerShell: `$env:AI_ACTION_LOCAL_SMOKE='1'; node test/aiActionLocalSmoke.js`: hồi quy tạo thư mục Giai đoạn 4 đạt. `$env:AI_READ_LOCAL_SMOKE='1'; $env:AI_STAGE3_LOCAL_SMOKE='1'; node test/aiReadLocalSmoke.js`: các nhóm đọc cá nhân, từ điển, H01/H02/H03 và bài học live đạt; fixture được xóa.
- Trình duyệt với tài khoản giả: thẻ đổi tên hiển thị đúng hai tên; MySQL còn tên cũ trước xác nhận; Enter trên nút xác nhận đổi tên và cập nhật thanh bên. Thẻ thêm bộ thẻ không tạo liên kết trước xác nhận; sau xác nhận trang thư mục hiện **1 học phần** đúng tên. Đề xuất tên mới 95 ký tự không khoảng trắng tại 320 px không tràn, nút cao 44 px; bấm Hủy không đổi tên. Fixture trình duyệt và liên kết được xóa.
- Đã đo thẻ mới tại 320×568, 375×667, 430×932, 568×320, 768×1024, 1024×768, 1366×768, 1440×900: không có tràn ngang và các nút thẻ cao 44 px. Kích thước 1024×768 được đo lại riêng sau một lượt override trình duyệt trả kích thước cũ.

## Giới hạn và quyết định chuyển giai đoạn

- Bằng chứng live hiện chỉ là MySQL cục bộ. Chưa áp dụng/kiểm tra migration Giai đoạn 5 trên TiDB, chưa xác minh Vercel hoặc luồng production. Trước khi bật trên các môi trường đó, phải áp dụng migration Giai đoạn 4 rồi Giai đoạn 5 và chạy lại kiểm thử transaction, quyền sở hữu, xác nhận lặp.
- Tên thư mục chưa có ràng buộc UNIQUE ở schema gốc. Backend kiểm tra tên mới khi đề xuất và xác nhận, nhưng thao tác ngoài AI song song có thể vẫn tạo tên trùng; khi tên nguồn trùng, AI từ chối để tránh chọn nhầm. Không coi kiểm tra này là bảo đảm duy nhất tuyệt đối ở cấp database.
- Ma trận kích thước, tên dài và các nút bàn phím đã được kiểm tra. Chưa kiểm tra zoom 200%, bàn phím ảo, thiết bị touch/emulation, reduced motion và toàn bộ hành trình chỉ bằng Tab/Shift+Tab. Do đó Definition of Done trong `RESPONSIVE_UI_CODING_RULES.md` **chưa hoàn tất**.
- Chưa có khôi phục đề xuất sau tải lại, dọn metadata hết hạn, hoặc đánh giá diện rộng các biến thể ngôn ngữ tự nhiên. Đây là giới hạn hiện tại, không phải hành động đã được hỗ trợ.

**Kết luận:** Hai công cụ ít rủi ro đã được triển khai và xác minh trọn luồng trên MySQL cục bộ, giữ nguyên đường đọc chỉ đọc và xác nhận có kiểm soát. **Sẵn sàng bắt đầu phát triển Giai đoạn 6** dựa trên nền này. Chưa sẵn sàng tuyên bố nghiệm thu production; phải đóng các gate TiDB/Vercel và responsive/accessibility nêu trên trước khi phát hành rộng.
