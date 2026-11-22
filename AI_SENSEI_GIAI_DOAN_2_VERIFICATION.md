# AI Sensei — Kết quả Giai đoạn 2: hoàn thiện trợ lý chỉ đọc

Ngày kiểm tra: 24/09/2026. Môi trường: Windows, ứng dụng đang chạy tại `http://localhost:3000/`, MySQL cục bộ. Đối chiếu hợp đồng và ca nghiệm thu trong `AI_SENSEI_GIAI_DOAN_0_BASELINE.md`, cùng kết quả chuyển giao trong `AI_SENSEI_GIAI_DOAN_1_VERIFICATION.md`.

## Phần đã triển khai

1. `services/aiIntentRouter.js` phân loại câu hỏi trên backend sau khi chuẩn hóa Unicode, dấu câu và cách diễn đạt tiếng Việt. Câu hỏi về dữ liệu cá nhân hoặc kho từ điển được định tuyến đến nguồn đọc bắt buộc; câu mơ hồ về dữ liệu cá nhân không được gửi sang Gemini để đoán.
2. `services/aiOrchestrator.js` điều phối lần đọc trong chính lượt hỏi, lấy định danh từ `req.user.id`. Dữ liệu số liệu và từ điển được trình bày bằng `services/aiGroundedAnswer.js`, không nhận văn bản tự do của model làm bằng chứng cho dữ liệu web. Câu hỏi kiến thức chung mới gọi model và không cấp website tools cho lượt đó.
3. API `/api/ai/ask` trả `answer`, `intent`, `dataStatus`, `sources`, `requestId`. Năm trạng thái theo hợp đồng là `not_required`, `ok`, `empty`, `incomplete`, `unavailable`. Khi lần đọc bắt buộc lỗi, API trả nội dung an toàn với `unavailable`; lỗi provider trả 503 và request ID, không lộ chi tiết nội bộ.
4. Truy vấn đọc giữ danh sách tool cho phép, chỉ lấy dữ liệu của tài khoản đang đăng nhập. Lịch sử tra cứu nói rõ giới hạn của bảng `search_history`; bộ thẻ mới tạo dùng thời điểm tạo, không bị mô tả thành vừa học. Câu hỏi về hoạt động học gần đây chưa có nguồn phù hợp trả `unavailable`.
5. Tra từ tiếng Nhật chuẩn hóa dấu câu như `家族？`; mục từ thiếu trường trả `incomplete`, mục từ không thấy trả `empty`. Giao diện chat hiển thị trạng thái và nhãn nguồn bằng `textContent`, cập nhật quyền nhập ngay sau đăng nhập, và có vùng `role="log"` để thông báo câu trả lời.
6. Yêu cầu tạo/sửa/xóa được nhận diện là `action_request` và được trả lời trong phạm vi chỉ đọc. Không có tool ghi hoặc đề xuất hành động tự thực thi trong giai đoạn này.

## Bằng chứng kiểm tra

| Kiểm tra | Kết quả |
| --- | --- |
| `npm test` | 74/74 pass, 0 fail. Bao gồm định tuyến, grounding, dữ liệu rỗng/lỗi/thiếu, ràng buộc user ID, từ điển, không thực hiện hành động, lỗi provider và các test hồi quy Giai đoạn 1. |
| `node --check` các tệp JS thay đổi chính | Pass. |
| `git diff --check` | Exit code 0; Git chỉ cảnh báo quy đổi LF/CRLF. |
| HTTP tại `http://localhost:3000/api/ai/ask` + MySQL cục bộ | Script `test/aiReadLocalSmoke.js` đạt P01/P09, P02/P03/P05, D02/D04, P04/P06/P08 và A01. Tạo hai tài khoản giả A/B, kiểm tra phân quyền, nguồn và trạng thái, rồi xóa toàn bộ fixture. |
| Trình duyệt tại `http://localhost:3000/AIUI/aiChat.html` | Đăng nhập mở ô nhập ngay không cần tải lại; gửi `家族？` hiển thị dữ liệu từ điển, `incomplete` và nhãn nguồn. Đăng xuất và xóa tài khoản thử. |
| Responsive trên trang chat thật | Kiểm tra 320×568, 375×667, 390×844, 568×320, 768×1024, 1024×768, 1440×900. Ở cả 7 kích thước, chiều rộng tài liệu không vượt viewport; nhãn nguồn, ô nhập và nút gửi nằm trong chiều rộng viewport. Viewport được đặt lại sau kiểm tra. |

Script kiểm tra HTTP yêu cầu `AI_READ_LOCAL_SMOKE=1`, chỉ cho phép MySQL và HTTP localhost; mặc định dùng cổng 3000. Nó không dùng hoặc lưu thông tin tài khoản thật. Cổng 3001 chỉ từng được dùng tạm để cô lập bản thử và đã dừng; kết quả HTTP/trình duyệt nêu trên đều chạy lại tại cổng 3000.

## Đối chiếu ca nghiệm thu Giai đoạn 0

- **Có bằng chứng unit và/hoặc HTTP:** D01–D05, P01–P03, P05–P09, A01–A02, S01–S03. P04 trả `unavailable` theo hợp đồng vì chưa có dấu vết hoạt động học riêng. `get_my_search_history` không được coi là toàn bộ lịch sử tra cứu của mọi luồng.
- **Kiến thức chung L01/L02:** Đường gọi Gemini không mang tool website và có kiểm tra bằng mock. Chưa gọi Gemini thật để chấm chất lượng câu trả lời và ví dụ tiếng Nhật.
- **Hướng dẫn website H01/H02/H03:** `site_help` hiện trả `unavailable` thay vì đoán vị trí hoặc URL. Danh mục hướng dẫn có nguồn kiểm chứng và `pageKey` được ghi trong baseline là công việc Giai đoạn 3–6; chưa đánh dấu những ca này đạt.

## Giới hạn và quyết định chuyển giai đoạn

Giai đoạn 2 đã hoàn thành phần **grounding và hợp đồng trạng thái của trợ lý chỉ đọc** trên MySQL cục bộ, đủ để bắt đầu phát triển Giai đoạn 3. Chưa coi là nghiệm thu sản phẩm đa môi trường hoặc sẵn sàng triển khai: chưa thử TiDB, Vercel và Gemini API thật; chưa xác minh zoom 200%, bàn phím trên màn hình, touch và reduced motion trong trình duyệt hiện có. Riêng hướng dẫn thao tác chính xác trên website cần danh mục nguồn và ngữ cảnh trang ở giai đoạn tiếp theo.

## Bổ sung ngày 24/09/2026 về cách hỏi tự nhiên

Sau báo cáo gốc, hai biến thể câu hỏi bị định tuyến sai đã được xác nhận và sửa. Bộ định tuyến cục bộ được mở rộng; một lớp phân loại Gemini có kiểm tra kế hoạch JSON được chuẩn bị nhưng **tắt mặc định** vì việc gửi nội dung câu hỏi cá nhân ra dịch vụ bên ngoài cần chấp thuận riêng. Bằng chứng, phạm vi câu hỏi, bộ câu tự kiểm tra và điều kiện nghiệm thu mới nằm trong `AI_SENSEI_NATURAL_ROUTING_VERIFICATION.md`. Kết luận sẵn sàng ở trên chỉ áp dụng cho phần chỉ đọc cục bộ; khả năng hiểu linh hoạt qua Gemini chưa được nghiệm thu live.

## Cập nhật kiểm thử live ngày 24/09/2026

Sau khi người dùng cho phép kiểm thử, môi trường hiện đã bật cờ phân loại ngoài. Bảy câu giả lập được phân loại bằng Gemini thật; câu hỏi số lượng ban đầu chọn công cụ liệt kê thay vì công cụ tổng hợp, đã được sửa và thử lại thành công. Script HTTP/MySQL tại cổng 3000 xác nhận câu tự nhiên mới trả tổng số đúng của tài khoản thử, không lẫn tài khoản khác; câu hỏi học tiếng Nhật cũng nhận phản hồi Gemini thật. `npm test` sau sửa đạt 82/82. Chi tiết và giới hạn nằm trong `AI_SENSEI_NATURAL_ROUTING_VERIFICATION.md`. Các mục TiDB, Vercel và kiểm thử responsive còn thiếu trong báo cáo gốc vẫn chưa được nghiệm thu ở lượt này.
