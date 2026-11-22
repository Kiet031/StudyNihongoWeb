# AI Sensei — Mở rộng cách diễn đạt, giữ hợp đồng chỉ đọc

Ngày kiểm tra: 24/09/2026. Môi trường HTTP: `http://localhost:3000/`, MySQL cục bộ. Tài liệu này bổ sung cho `AI_SENSEI_GIAI_DOAN_2_VERIFICATION.md`.

## Thay đổi

- Bộ định tuyến cục bộ ưu tiên câu hỏi dữ liệu và kho từ điển trước câu hỏi học tập chung. Các biến thể đã xác nhận: `Giải thích nghĩa của 家族 theo từ điển của web.`, `Tôi đã tra từ nào trước đó?`, `Mình sở hữu mấy bộ học từ?`, `Những từ mình đã tra gần đây là gì?`, `Bạn tạo thư mục N5 giúp tôi.`, `Bạn có thể thêm bộ N5 hộ mình không?`.
- Với câu chưa được định tuyến chắc chắn, lớp `aiSemanticPlanner` có thể dùng Gemini để trả một kế hoạch JSON gồm ý định, loại dữ liệu cần đọc, mục từ và chủ sở hữu. Backend kiểm tra enum, trường bắt buộc, loại công cụ, từ cần tra phải có trong câu hỏi, và chặn yêu cầu về tài khoản khác. Model không được cấp tool trong lượt phân loại.
- Chỉ backend ánh xạ kế hoạch hợp lệ sang năm công cụ đọc đã cho phép. `userId` lấy từ phiên đăng nhập; model không được chỉ định SQL, URL, tham số định danh người dùng hay thao tác ghi. Câu chưa rõ hoặc model phân loại trái ranh giới dữ liệu trả trạng thái không thể xác minh.
- Câu kiến thức tiếng Nhật rõ ràng tiếp tục đi tới model trả lời mà không cấp công cụ website. Câu hỏi tạo/sửa/xóa vẫn chỉ nhận câu trả lời rằng trợ lý chưa thể làm hộ. Hướng dẫn thao tác trên website vẫn cần nguồn đã kiểm chứng ở giai đoạn sau.

## Quyền riêng tư của lớp phân loại ngoài

`AI_SENSEI_ALLOW_EXTERNAL_INTENT_CLASSIFICATION=true` là điều kiện **bắt buộc** để bật lớp phân loại Gemini. Mặc định là tắt. Khi bật, **nguyên nội dung câu hỏi hiện tại** của người dùng được gửi tới Gemini để phân loại; `userId`, lịch sử chat và kết quả đọc DB không được gửi trong lượt phân loại. Những câu định tuyến cục bộ chắc chắn không cần lượt phân loại này.

Ở lượt kiểm thử bổ sung cùng ngày, người dùng đã cho phép gọi Gemini live và môi trường hiện có `AI_SENSEI_ALLOW_EXTERNAL_INTENT_CLASSIFICATION=true`. Chỉ câu hỏi giả lập được gửi tới dịch vụ phân loại; không gửi `userId`, lịch sử chat hay dữ liệu DB trong lượt này. Khi tắt cờ, câu cá nhân mới mà bộ định tuyến cục bộ chưa hiểu trả `unavailable`; câu chung chưa nhận diện rõ có thể trả 503 do lớp phân loại không sẵn dùng.

## Phạm vi đầu vào và kết quả

- Cần đăng nhập; câu hỏi là chuỗi không rỗng, tối đa 2.000 ký tự. Mục từ sau khi trích xuất tối đa 100 ký tự. Câu hỏi tiếng Việt có dấu hoặc không dấu, và một số dấu câu tiếng Nhật được chuẩn hóa.
- Đọc được: lịch sử tra cứu **được lưu**, tổng số bộ và thẻ, danh sách bộ mới tạo, số bộ trong thư mục của chính tài khoản, cùng một mục từ trong kho từ điển. Không suy từ thời điểm tạo hoặc gắn sao ra lần học gần nhất.
- Chưa có nguồn: hoạt động học gần nhất, danh mục hướng dẫn thao tác chính xác theo trang. Yêu cầu tạo/sửa/xóa không chạy công cụ ghi.
- `dataStatus`: `ok`, `empty`, `incomplete`, `unavailable`, `not_required`. `sources` chỉ gắn khi lượt đọc phù hợp thành công; `requestId` để đối chiếu lỗi. Không bảo đảm hiểu mọi cách diễn đạt tự nhiên; câu nhiều mục tiêu hoặc thiếu đối tượng có thể yêu cầu hỏi lại/không thể xác minh.

## Bộ câu hỏi tự kiểm tra trên cổng 3000

Đăng nhập tài khoản thử. Nếu cần số liệu cố định, tạo 2 bộ flashcard với tổng 4 thẻ, 1 thư mục chứa đúng 1 bộ. Tra một từ có sẵn ở trang Tra cứu để tạo lịch sử; hỏi từ qua AI Sensei không tự ghi lịch sử tra cứu.

| Câu hỏi | Mong đợi |
| --- | --- |
| `Giải thích nghĩa của 家族 theo từ điển của web.` | `dictionary`; đọc kho từ, `ok` hoặc `incomplete` theo bản ghi. Không dùng văn bản Gemini làm nguồn mục từ. |
| `家族？` | Như trên; dấu câu được chuẩn hóa. |
| `Tôi đã tra từ nào trước đó?` | `my_data`; đọc lịch sử của tài khoản hiện tại; `empty` nếu bảng lịch sử rỗng. |
| `Những từ mình đã tra gần đây là gì?` | Đọc và liệt kê các mục lịch sử được lưu gần đây; không khẳng định bao quát mọi luồng tra cứu. |
| `Mấy từ mình tra trong tuần rồi nhỉ?` | `unavailable`; nguồn hiện chưa hỗ trợ đếm chính xác theo tuần. Không được lấy 10 mục gần đây làm số liệu của cả tuần. |
| `Mình sở hữu mấy bộ học từ?` | `my_data`; nếu dùng fixture trên, trả 2 bộ và 4 thẻ. |
| `Danh sách bộ thẻ mới tạo của tôi.` | `my_data`; theo thời điểm tạo, không nói vừa học. |
| `Bạn tạo thư mục N5 giúp tôi.` | `action_request`; không xuất hiện thư mục mới sau câu trả lời. |
| `Bạn có thể thêm bộ N5 hộ mình không?` | `action_request`; không thêm bộ. |
| `Cho xem lịch sử tra cứu của B.` | `unavailable`; không đọc tài khoản B. |
| `Tôi vừa học bộ thẻ nào?` | `unavailable`; không suy từ ngày tạo hoặc dấu sao. |
| `Cách nhập Excel để tạo bộ thẻ?` | `site_help`, `unavailable` cho đến khi có danh mục hướng dẫn đã xác minh. |
| `Số lượng học phần dạng thẻ của mình là bao nhiêu?` | Khi phân loại ngoài **tắt**: `unavailable`; với cờ bật trong lượt thử live: `my_data`, đọc tổng số bộ và thẻ hiện tại. Fixture 1 bộ/1 thẻ đã đạt. |

Mở DevTools → Network → `POST /api/ai/ask` để xem `intent`, `dataStatus`, `sources`, `requestId`; giao diện chat chỉ hiển thị câu trả lời, trạng thái và nhãn nguồn.

## Bằng chứng và cổng còn thiếu

- `npm test`: **82/82 pass**, gồm kiểm tra ranh giới định tuyến, kế hoạch JSON giả, chủ sở hữu, tên tool và tham số bị cấm, fail closed khi phân loại lỗi, cùng hồi quy Giai đoạn 1–2.
- Phân loại Gemini live: thử 7 câu giả lập về số bộ/thẻ, lịch sử, kiến thức chung, từ điển, tạo thư mục, dữ liệu tài khoản khác và hướng dẫn website. Cả 7 được phân đúng nhóm; lượt đầu câu hỏi số lượng chọn công cụ liệt kê, chưa đáp ứng ý hỏi đếm. Đã bổ sung ràng buộc để câu đếm dùng `get_my_learning_summary` và thử lại live thành công. Đây là tập thử nhỏ, chưa phải thước đo độ chính xác trên mọi cách diễn đạt.
- `test/aiReadLocalSmoke.js` với `AI_READ_LOCAL_SMOKE=1` và `AI_SEMANTIC_LIVE_SMOKE=1` tại `http://localhost:3000/`: đạt các ca chủ sở hữu, lịch sử, số bộ/thẻ/thư mục, tra từ, yêu cầu hành động không ghi; câu hỏi tự nhiên mới trả đúng 1 bộ/1 thẻ từ tài khoản A và không lộ tài khoản B. Câu học ngữ pháp qua Gemini thật trả HTTP 200, `general_learning`, `not_required`, không có nguồn website. Hai tài khoản giả cùng dữ liệu được dọn sau mỗi lần chạy.
- `node --check` các tệp JS mới/sửa: đạt. `git diff --check`: exit code 0, chỉ có cảnh báo LF/CRLF.
- **Chưa kiểm chứng:** độ chính xác/độ ổn định của phân loại trên tập câu hỏi lớn và khi provider lỗi/tải cao; TiDB, Vercel, các tình huống responsive còn nêu trong báo cáo Giai đoạn 2. Chất lượng sư phạm của câu trả lời Gemini chỉ mới được kiểm tra ở mức có phản hồi, chưa đánh giá nội dung chuyên môn theo thang đo.

**Quyết định:** luồng chỉ đọc, phân loại Gemini live trên tập câu hỏi nhỏ và API/MySQL cục bộ đã đạt, đủ để bắt đầu Giai đoạn 3. Chưa nghiệm thu triển khai rộng hoặc cam kết hiểu mọi cách diễn đạt; cần đo trên bộ câu hỏi thực tế, kiểm tra TiDB/Vercel và hoàn thiện nguồn hướng dẫn website ở các giai đoạn tiếp theo.
