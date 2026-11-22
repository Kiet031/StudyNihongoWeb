# AI Sensei — Giai đoạn 6: thao tác xóa có xem trước và xác nhận

Ngày kiểm tra: 26/09/2026. Môi trường đã kiểm: `http://localhost:3000/` với MySQL cục bộ. Người dùng sẽ tự kiểm Vercel/TiDB.

## Phạm vi triển khai

- Sensei nhận yêu cầu **xóa một thư mục** hoặc **xóa một bộ thẻ** có tên rõ ràng của tài khoản đang đăng nhập. Danh tính chỉ lấy từ JWT `req.user.id`. Bộ định tuyến máy chủ chỉ nhận các mẫu hành động nằm trong allowlist; model và lịch sử chat không được phát lệnh SQL hay tự xác nhận.
- Trước khi ghi dữ liệu, backend tạo đề xuất 5 phút, chọn đúng một mục theo tên duy nhất và khớp chính xác, lưu ID/tên/tác động do server tính. Đề xuất xóa thư mục nêu số liên kết bộ thẻ mất đi và khẳng định các bộ thẻ vẫn còn. Đề xuất xóa bộ thẻ nêu số thẻ, liên kết thư mục, bản ghi tiến độ và điểm bị xóa theo khóa ngoại.
- Giao diện cảnh báo không có khôi phục trong sản phẩm, bắt nhập lại đúng tên để mở nút xóa. API cũng bắt `confirm: true` và `confirmationText` khớp tên; không tin vào nút bị khóa ở frontend. Hủy không ghi nghiệp vụ; đề xuất đang chờ được khôi phục sau khi tải lại trang.
- Lúc xác nhận, giao dịch khóa đề xuất, mục đích và dữ liệu con liên quan; kiểm tra lại chủ sở hữu, tên, số tác động và dữ liệu liên kết của tài khoản khác. Nếu khác bản xem trước, đề xuất chuyển `invalidated` và không xóa. Nếu có dữ liệu liên kết của tài khoản khác, Sensei từ chối đề xuất hoặc xác nhận. Câu lệnh `DELETE` luôn có điều kiện `id` và `user_id`; trạng thái audit ghi cùng giao dịch. Xác nhận lặp trả kết quả cũ, không xóa lần hai.
- Xóa thư mục làm mất thư mục và các liên kết trong `folder_sets`, **không xóa bộ thẻ**. Xóa bộ thẻ làm mất bộ và dữ liệu con do FK cascade; không có undo. Không hỗ trợ xóa lịch sử tra cứu, tài khoản, xóa hàng loạt, hoặc gỡ riêng bộ thẻ khỏi thư mục qua Sensei.
- Năm tool dữ liệu cá nhân của Giai đoạn 2 vẫn chỉ đọc. Hướng dẫn sử dụng và hỗ trợ học tập vẫn hoạt động; catalog hướng dẫn được cập nhật cho xóa thư mục và xóa bộ thẻ. Không cần migration mới ngoài Giai đoạn 4 rồi Giai đoạn 5.

## Bằng chứng kiểm thử local

- `npm test`: **93/93 đạt**. `node --check` cho service, orchestrator và chat JS; `git diff --check` đạt (Git chỉ báo chuyển LF/CRLF khi chạm file).
- `AI_ACTION_STAGE6_LOCAL_SMOKE=1 node test/aiActionStage6LocalSmoke.js`: HTTP + MySQL cục bộ đạt với hai tài khoản giả riêng biệt. Đã xác minh preview chưa xóa, JWT tài khoản khác nhận 404, thiếu/sai tên nhận 400, Hủy không xóa, tên/tác động đổi làm đề xuất vô hiệu, hết hạn không xóa, payload sửa bị từ chối, tên trùng không có đề xuất, liên kết dữ liệu của tài khoản khác bị chặn, xóa thư mục giữ bộ thẻ, xóa bộ thẻ cascade đúng thẻ/tiến độ/điểm/liên kết, xác nhận lặp không ghi thêm. Tài khoản và dữ liệu thử đã được dọn.
- Trình duyệt trên `localhost:3000` với tài khoản giả: hai thẻ xóa hiển thị đúng tác động, nút xóa khóa khi chưa nhập hoặc nhập sai và mở khi nhập đúng, Hủy không xóa, đề xuất đang chờ xuất hiện đúng một lần sau tải lại, không có lỗi console. Dữ liệu thử đã được dọn.
- Đo viewport 320×568, 375×667, 430×932, 768×1024, 1024×768, 1366×768, 1440×900 và landscape 667×375: không tràn ngang trang/chat, nút tối thiểu 44 px cao, ô nhập 16 px. CSS có bọc từ dài, `:focus-visible`, hover chỉ với thiết bị hỗ trợ và `prefers-reduced-motion`.

## Phạm vi câu hỏi và câu chữ

- Cần đăng nhập để hỏi dữ liệu cá nhân và yêu cầu thao tác; câu hỏi tối đa 2.000 ký tự. Học tiếng Nhật, bài tập, tra từ, hướng dẫn website và các lượt đọc cá nhân tiếp tục theo hợp đồng Giai đoạn 2–3. Câu hỏi tự nhiên được hỗ trợ trong các nhóm đã định tuyến; không cam kết hiểu mọi cách diễn đạt.
- Yêu cầu ghi cần **một hành động trong một câu**, tên đối tượng rõ ràng, dài tối đa 100 ký tự cho thư mục hoặc 255 cho bộ thẻ, và trùng đúng một mục thuộc tài khoản. Mẫu ổn định: `Tạo thư mục N5.`, `Đổi tên thư mục N5 thành Ôn N5.`, `Thêm bộ thẻ Từ vựng N5 vào thư mục Ôn N5.`, `Xóa thư mục Ôn N5.`, `Xóa bộ thẻ Từ vựng N5.` Có thể thêm lời mở đầu lịch sự và một số cách viết không dấu. Khi xác nhận xóa phải nhập lại **đúng chữ hoa/thường, dấu và khoảng trắng bên trong tên**.
- `Hướng dẫn tôi xóa thư mục/bộ thẻ` là hướng dẫn, không tạo đề xuất. `Xóa bộ thẻ A khỏi thư mục B` không được hiểu thành xóa cả bộ; `Xóa hết lịch sử`, nhiều việc trong một câu và mục thuộc tài khoản khác không được thực thi. Nếu thiếu/nhầm tên, tên trùng, dữ liệu đổi hoặc có quan hệ với tài khoản khác, Sensei dừng và yêu cầu hỏi lại hoặc xử lý thủ công.

## Ví dụ tự kiểm tra với tài khoản thử

1. Tạo thư mục và bộ thẻ thử riêng, ví dụ `Sensei_Test_Folder` và `Sensei_Test_Set`, rồi thêm bộ vào thư mục. Hỏi `Xóa thư mục Sensei_Test_Folder.`: xem số liên kết, kiểm tra thư mục/bộ vẫn tồn tại trước xác nhận, nhập sai tên để thấy nút khóa, chọn **Hủy** để thấy không đổi.
2. Hỏi lại cùng câu, nhập đúng `Sensei_Test_Folder`, bấm **Xóa thư mục vĩnh viễn**. Kiểm tra thư mục biến mất nhưng bộ `Sensei_Test_Set` vẫn còn.
3. Hỏi `Xóa bộ thẻ Sensei_Test_Set.`: kiểm tra số thẻ/tiến độ/điểm/liên kết, tải lại trang để thấy đề xuất còn một lần, nhập lại đúng tên và xác nhận. Kiểm tra bộ và dữ liệu con mất đúng như bản xem trước.
4. Kiểm tra giới hạn: `Hướng dẫn tôi xóa bộ thẻ.`, `Xóa bộ thẻ A khỏi thư mục B.`, `Xóa thư mục A và bộ thẻ B.`, `Xóa hết lịch sử tra cứu của tôi.` Chỉ câu hướng dẫn nhận hướng dẫn; các câu còn lại không sinh đề xuất xóa ngoài allowlist.
5. Nếu có tài khoản thử B, xác minh B không nhìn thấy hoặc xác nhận được đề xuất của A. Không thử xóa dữ liệu thật để kiểm tra luồng.

## Gate phát hành

- Trên TiDB thử nghiệm, áp dụng migration Giai đoạn 4 và Giai đoạn 5 theo đúng thứ tự, mỗi migration một lần; xác minh `ai_action_proposals.payload_json` và khóa ngoại cascade như schema. Không có migration Giai đoạn 6.
- Trên Vercel thử nghiệm, lặp lại các kịch bản bằng tài khoản thử, đối chiếu UI và DB TiDB; xác minh JWT A/B, reload, hủy, tên sai, tác động đổi, xóa và xác nhận lặp. Không suy kết quả MySQL local thành bằng chứng TiDB/Vercel.
- Gate responsive còn thiếu bằng chứng thực nghiệm: zoom trình duyệt 200% (phím phóng to trong in-app browser không đổi tỷ lệ), bàn phím ảo trên thiết bị thật/emulation, touch/sticky hover, reduced-motion emulation, chuỗi thao tác hoàn toàn bằng bàn phím và tên không khoảng trắng dài 2–3 lần bình thường. CSS đã có chiến lược tương ứng nhưng chưa đủ để khép Definition of Done của `RESPONSIVE_UI_CODING_RULES.md`.

**Kết luận:** Phạm vi chức năng Giai đoạn 6 đã triển khai và kiểm chứng trên HTTP/MySQL cục bộ, gồm hai thao tác xóa đã được người dùng chọn. **Chưa coi là hoàn tất phát hành production** cho tới khi người dùng kiểm Vercel/TiDB và các gate responsive còn thiếu đạt. Trong local, server dự án dùng cổng 3000.
