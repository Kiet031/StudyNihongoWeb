# AI Sensei — Giai đoạn 4: nền tảng hành động và giao diện xác nhận

Ngày kiểm tra: 25/09/2026. Môi trường: `http://localhost:3000/`, MySQL cục bộ, tài khoản/dữ liệu giả được dọn sau kiểm thử. Báo cáo tiếp nối `AI_SENSEI_GIAI_DOAN_3_VERIFICATION.md`.

## Hợp đồng đã triển khai

1. Hành động ghi đầu tiên và duy nhất là **tạo thư mục cho chính tài khoản đang đăng nhập**. Câu hỏi được phân tuyến thành `action_request`, rồi backend tách tên theo quy tắc hữu hạn. Model không được chọn SQL, user ID, endpoint, hay loại hành động ghi. Yêu cầu xóa lịch sử, sửa/xóa dữ liệu, hành động ghép nhiều mục tiêu, thiếu tên hoặc tên không hợp lệ không sinh đề xuất thực thi.
2. `POST /api/ai/ask` tạo một bản ghi đề xuất và trả `pendingAction` gồm ID ngẫu nhiên, loại `create_folder`, tên thư mục, tiêu đề và hạn 5 phút. Bản ghi này là **metadata/audit**; chưa có thư mục nào được tạo. Nếu bảng migration chưa tồn tại, API từ chối an toàn và không tạo thư mục.
3. Trang chat hiển thị đúng tên trong thẻ đề xuất bằng `textContent`, nút **Xác nhận tạo** và **Hủy**. Không có xác nhận ngầm từ câu “đồng ý” trong chat. Sau xác nhận, trạng thái và ID thư mục hiện trong thẻ; danh sách thư mục ở thanh bên được làm mới. Tên thư mục cũng được escape khi thanh bên xây HTML. Sau hủy, thẻ báo không tạo. Khi lỗi mạng, nút được mở lại để thử lại cùng ID.
4. `POST /api/ai/actions/:proposalId/confirm` đòi JWT và `{ "confirm": true }`; `/cancel` đòi JWT. Server chỉ lấy danh tính từ `req.user.id`, tra đề xuất thuộc đúng tài khoản, khóa hàng `FOR UPDATE`, kiểm tra trạng thái/hạn/allowlist/tên thêm lần nữa, rồi tạo thư mục và cập nhật audit trong **một transaction**. Xác nhận lặp cùng ID trả cùng ID thư mục, không ghi lần hai. Tài khoản khác nhận 404. Đề xuất đã hủy/hết hạn không tạo dữ liệu.
5. Năm tool đọc của Giai đoạn 2 vẫn là allowlist chỉ đọc. `services/aiActionService.js` là đường thực thi riêng do server kiểm soát. Bảng `ai_action_proposals` giữ request ID, user ID, loại hành động, tham số đã kiểm tra, trạng thái, thời điểm và kết quả; migration nằm ở `AI_SENSEI_GIAI_DOAN_4_MIGRATION.sql`.

## Phạm vi hỏi và diễn đạt

- Cần đăng nhập. Câu hỏi `/api/ai/ask` tối đa 2.000 ký tự như trước. Phần học tiếng Nhật, hướng dẫn website, từ điển và dữ liệu cá nhân tiếp tục theo hợp đồng Giai đoạn 2–3; dữ liệu cá nhân chỉ từ lượt đọc backend hiện tại.
- Để **nhờ thực hiện tạo thư mục**, câu cần nói rõ hành động tạo, đối tượng thư mục và tên. Các mẫu đã kiểm tra: `Tạo thư mục N5 giúp tôi.`, `Bạn tạo thư mục N5 giúp tôi.`, `Tôi muốn tạo một thư mục tên N5.`, `Làm hộ mình một thư mục N5.`, `Tao thu muc N5 giup toi.` Tên dài 1–100 ký tự, không chứa dấu `< >` hoặc ký tự điều khiển. Không cam kết mọi cách diễn đạt tự nhiên đều được hiểu.
- `Hướng dẫn tôi tạo thư mục.` là **hỏi cách dùng**, chỉ nhận hướng dẫn; `Tạo thư mục cho tôi.` thiếu tên thì được hỏi lại. `Xóa hết lịch sử tra cứu của tôi.` vẫn chưa được hỗ trợ, không có đề xuất xóa. Đề xuất tạo thư mục cũng chưa phải hành động đã hoàn thành cho đến khi bấm xác nhận.
- Chỉ thao tác trong phiên đang mở: tải lại trang làm mất thẻ đề xuất trên UI; bản ghi pending hết hạn sau 5 phút. Có thể hỏi lại để nhận đề xuất mới. Mỗi đề xuất có idempotency riêng; xác nhận hai đề xuất khác nhau vẫn là hai hành động riêng.

## Kiểm thử và bằng chứng

- `npm test`: **91/91 đạt** sau khi cập nhật hồi quy Phase 2–3 và thêm kiểm thử parser/định tuyến hành động.
- Local HTTP + MySQL với hai tài khoản giả: không có folder trước xác nhận; thiếu JWT 401; tài khoản B xác nhận đề xuất A nhận 404; thiếu cờ xác nhận nhận 400; xác nhận hợp lệ tạo đúng một folder của A; xác nhận tuần tự và đồng thời cùng ID trả cùng folder ID; hủy và hết hạn không tạo; loại hành động bị sửa thành ngoài allowlist nhận 409; lệnh xóa lịch sử/thiếu tên không sinh `pendingAction`. Script: `AI_ACTION_LOCAL_SMOKE=1 node test/aiActionLocalSmoke.js`.
- Hồi quy read-only/Phase 3 trên `:3000`: P01/P09, P02/P03/P05, D02/D04/P04/P06/P08, H01/H02/H03 và bài học đều đạt bằng dữ liệu giả. Ca hướng dẫn ngôn ngữ tự nhiên đi qua Gemini thật khi server được chạy với kết nối mạng; lần thử trong sandbox mạng hạn chế trả 503, sau đó chạy lại trên server có kết nối thì đạt. Script: `AI_READ_LOCAL_SMOKE=1`, `AI_STAGE3_LOCAL_SMOKE=1`, `node test/aiReadLocalSmoke.js`.
- Trình duyệt với tài khoản thử: thẻ đề xuất hiển thị tên và hai nút, bấm xác nhận tạo folder và cập nhật thanh bên, bấm hủy trên đề xuất khác hiện “Đã hủy. Không tạo thư mục.” Fixture được xóa sau kiểm thử.
- Ma trận kích thước đã đo ở 320×568, 375×667, 430×932, 568×320, 768×1024, 1024×768, 1366×768 và 1440×900. Không có tràn ngang; nút xác nhận/hủy cao 44px. Ở 320×568, tên 95 ký tự không có khoảng trắng vẫn xuống dòng trong thẻ và không tràn. Đã xem ảnh thẻ và vùng cuộn trên điện thoại nhỏ.
- `node --check` các tệp JS sửa/thêm và `git diff --check` đạt.

## Giới hạn và quyết định chuyển giai đoạn

- Migration đã áp dụng **chỉ trên MySQL cục bộ**. Chưa áp dụng/kiểm thử TiDB hoặc Vercel. Trước khi chạy Phase 4 trên môi trường khác, phải áp dụng `AI_SENSEI_GIAI_DOAN_4_MIGRATION.sql` tại database tương ứng và kiểm tra quyền/transaction/TiDB live; không coi kết quả MySQL là bằng chứng TiDB.
- Chưa mô phỏng được zoom trình duyệt 200%, bàn phím ảo, thao tác touch và chế độ reduced motion trong trình duyệt hiện tại. Kiểm thử chỉ bằng bàn phím cũng chưa hoàn tất. Đây là các mục còn thiếu của Definition of Done trong `RESPONSIVE_UI_CODING_RULES.md`; nghiệm thu UI đa thiết bị chưa trọn vẹn.
- Chưa có lưu/khôi phục thẻ đề xuất sau khi tải lại trang, chính sách dọn metadata cũ, hay catalog hành động ghi ngoài tạo thư mục. Không có đánh giá quy mô lớn về khả năng hiểu câu tự nhiên. Những hạng mục này cần được lập kế hoạch riêng, không suy diễn từ 91 unit tests.

**Kết luận:** Nền tảng đề xuất → xác nhận/hủy → ghi trong transaction → audit đã chạy đúng trên MySQL cục bộ và sẵn sàng làm nền để **bắt đầu phát triển Giai đoạn 5**. Chưa đủ bằng chứng để nghiệm thu production hoặc tuyên bố Definition of Done giao diện đã hoàn tất; cần đóng các gate TiDB/Vercel và thiết bị/khả năng truy cập trước khi mở rộng hoặc phát hành hành động ghi.
