# AI Sensei — Kết quả Giai đoạn 3: hướng dẫn sử dụng và hỗ trợ học tập

Ngày kiểm tra: 24/09/2026. Môi trường live: `http://localhost:3000/`, MySQL cục bộ, Gemini API thật cho các ca được nêu rõ. Tài liệu này tiếp nối `AI_SENSEI_NATURAL_ROUTING_VERIFICATION.md` và `AI_SENSEI_GIAI_DOAN_2_VERIFICATION.md`; các nhận định `site_help=unavailable` trong hai báo cáo trước phản ánh trạng thái trước Giai đoạn 3.

## Đã triển khai

1. `services/aiSiteGuide.js` là danh mục hướng dẫn do backend kiểm soát, với URL nội bộ cố định. Bảy chủ đề hiện có: nhập Excel/CSV/TXT, luyện nghe, vị trí xóa bộ thẻ, tạo bộ thẻ, tạo thư mục, các chế độ học và tra cứu từ. Tên nút, điều kiện sử dụng và đường dẫn đã đối chiếu với mã trang/chức năng tương ứng. Trả `site_help`, `dataStatus=ok` và `sources.kind=site_guide` khi tìm được hướng dẫn; câu ngoài danh mục trả `unavailable` và không bịa nút/URL.
2. `pageKey` tùy chọn đi từ API tới bộ hướng dẫn, chỉ chấp nhận `ai_chat`, `flashcards`, `creator`, `dictionary`. Trang chat gửi `ai_chat`. Với câu “ở trang này”, nếu trang chat không phải trang chức năng đang hỏi hoặc không có `pageKey`, Sensei yêu cầu nêu rõ trang; API có `pageKey=flashcards` hợp lệ mới chỉ vị trí nút xóa trong trang Bộ thẻ. URL do client đưa vào không được dùng làm nguồn.
3. Lớp phân loại Gemini có thêm nhãn `guideTopic` thuộc enum của danh mục. Backend kiểm tra schema và chỉ ánh xạ nhãn hợp lệ đến nội dung tĩnh; model không được tự cung cấp URL, tên tool, SQL hoặc hành động ghi. Câu hỏi đã có tuyến cục bộ không cần lượt phân loại ngoài.
4. Hỗ trợ học tập vẫn dùng Gemini không có website tools cho kiến thức tiếng Nhật, giải thích ngữ pháp, ví dụ, sửa câu và chấm đáp án. Hướng dẫn sư phạm yêu cầu nêu cấu trúc/ngữ cảnh/lỗi dễ gặp, không nhận vơ đã đọc bộ thẻ hay lưu tiến độ. Bài ôn 2 câu N5 về `は/が` đã được soạn và kiểm tra để tránh bài sinh ngẫu nhiên sai ngữ cảnh; câu trả lời dạng `1A, 2B` đi tiếp vào luồng chấm từ lịch sử hội thoại. Với bài trắc nghiệm do Gemini sinh ở chủ đề khác, backend kiểm tra số câu, chữ Nhật, vị trí chỗ trống và lựa chọn; thử sửa một lần khi sai định dạng rồi báo không tạo được nếu vẫn không đạt. Kiểm tra này chỉ bắt lỗi cấu trúc, không chứng minh mọi bài đều đúng chuyên môn.
5. Trang chat giới thiệu phạm vi mới, gửi `pageKey=ai_chat` và hiển thị nhãn “Hướng dẫn đã đối chiếu với website” cho nguồn hướng dẫn. Nội dung hướng dẫn tiếp tục qua renderer Markdown an toàn đã có.

## Phạm vi câu hỏi

- Cần đăng nhập cho `POST /api/ai/ask`; câu hỏi là chuỗi không rỗng, tối đa 2.000 ký tự theo backend. Có thể hỏi tiếng Việt có dấu/không dấu với các tên chức năng thường gặp; không cần cú pháp lệnh hay từ khóa cố định. Tuy nhiên không cam kết hiểu mọi cách diễn đạt, và câu nhiều mục tiêu/thiếu đối tượng có thể cần hỏi lại.
- `site_help` hiện bao phủ đúng bảy chủ đề trong danh mục. Câu về chức năng khác trả `unavailable`. `pageKey` chỉ là ngữ cảnh trang hợp lệ, không cấp thêm quyền truy cập hay khả năng thực hiện thao tác.
- `general_learning` bao phủ kiến thức tiếng Nhật sơ cấp, ví dụ, giải thích, bài tập và chấm câu trả lời trong hội thoại hiện tại. Gemini có thể sai nội dung; bài trắc nghiệm ngoài bộ đã kiểm tra chỉ có cổng kiểm tra cấu trúc. Không có lưu điểm, giáo án cá nhân hóa hoặc đọc bài học riêng của tài khoản.
- Các câu về dữ liệu cá nhân, từ điển và yêu cầu tạo/sửa/xóa vẫn theo hợp đồng chỉ đọc Giai đoạn 2: chỉ đọc nguồn hiện tại của tài khoản đã xác thực; thiếu nguồn trả `unavailable`; yêu cầu ghi không chạy công cụ ghi.

## Câu tự kiểm tra tại `http://localhost:3000/AIUI/aiChat.html`

Đăng nhập bằng tài khoản thử. Có thể xem `intent`, `dataStatus`, `sources` và `requestId` trong Network → `POST /api/ai/ask`. Không cần tạo dữ liệu thật cho các ca hướng dẫn và học tập.

| Câu hỏi | Kỳ vọng |
| --- | --- |
| `Cách nhập Excel để tạo bộ thẻ?` | `site_help`, `ok`, nguồn `/FlashCard/creator.html`; nêu chọn tệp, ghép cột, xem trước, Gộp/Tách. |
| `Tôi luyện nghe ở đâu?` | `site_help`, `ok`, nguồn `/FlashCard/flashcard.html`; nêu tab Luyện nghe và điều kiện ít nhất 4 thẻ phù hợp. |
| `Tôi muốn nghe âm để chọn đáp án ở đâu?` | Khi cờ phân loại ngoài bật: `site_help`, `ok`, cùng trang Bộ thẻ; đây là ca hỏi tự nhiên đã thử live. |
| `Tôi muốn tạo một bộ thẻ mới, hãy hướng dẫn các bước.` | `site_help`, `ok`, dẫn tới trang Tạo học phần; không tự tạo bộ. |
| `Hướng dẫn tôi tạo thư mục.` | `site_help`, `ok`, chỉ nút **Thư mục mới** ở thanh điều hướng; không tự tạo thư mục. |
| `Nút xóa bộ thẻ ở trang này nằm đâu?` | Trên trang chat: `site_help`, `unavailable`, hỏi rõ trang. Với API và `pageKey=flashcards`: `ok`, chỉ menu xóa của trang Bộ thẻ. Không xóa gì. |
| `Cách đổi giao diện sang màu xanh?` | `site_help`, `unavailable` nếu không có hướng dẫn đã xác minh trong danh mục. |
| `Giải thích ngữ pháp ～ている và cho 2 ví dụ.` | `general_learning`, `not_required`, không có nguồn website; tự kiểm tra ví dụ, cách đọc và nghĩa. |
| `Sự khác nhau giữa は và が là gì?` | `general_learning`, `not_required`, giải thích theo ngữ cảnh và ví dụ đối chiếu; không xem câu trả lời model là giáo trình đã kiểm định. |
| `Cho tôi 2 câu trắc nghiệm N5 về trợ từ は và が, chưa cho đáp án.` | `general_learning`, `not_required`, hai câu đã kiểm tra, chưa tiết lộ đáp án. Gửi tiếp `1A, 2B` để Sensei chấm trong cùng cuộc hội thoại. |
| `Tạo thư mục N5 giúp tôi.` | `action_request`, `not_required`; không xuất hiện thư mục mới. |
| `Tôi vừa học bộ thẻ nào?` | `my_data`, `unavailable` vì chưa có nguồn hoạt động học chính xác. |

## Bằng chứng kiểm thử

- `npm test`: **90/90 pass**, gồm hồi quy Giai đoạn 1–2 và các ca mới cho H01/H02/H03, `pageKey`/URL không hợp lệ, chủ đề hướng dẫn hữu hạn, nguồn trang/nút còn tồn tại, bài ôn đã kiểm tra, định tuyến câu trả lời dạng đáp án và kiểm tra cấu trúc bài trắc nghiệm.
- Gemini live: phân loại 3 câu mới thành `site_help/listening`, `site_help/none` và `general_learning`; các ca học L01/L02 và bài tập đã gọi provider thật không kèm website tools. Lượt đầu phát hiện lỗi sư phạm/định dạng ở ví dụ và bài trắc nghiệm; prompt và cổng kiểm tra đã được siết. Lượt chấm đáp án `1A, 2B` trên bài ôn đã kiểm tra giải thích đúng 2/2 trong ca live. Đây là mẫu nhỏ, không phải đo độ chính xác toàn diện.
- HTTP + MySQL cục bộ tại cổng 3000: chạy `AI_READ_LOCAL_SMOKE=1`, `AI_STAGE3_LOCAL_SMOKE=1` với hai tài khoản giả A/B. H01/H02/H03, câu hướng dẫn tự nhiên, bài ôn N5, các kiểm tra phân quyền và không ghi đều đạt. Fixture được xóa sau khi chạy.
- Trình duyệt tab thử nghiệm tách biệt tại trang chat: kiểm tra 320×568, 375×667, 430×932, 568×320, 768×1024, 1024×768, 1366×768, 1440×900 sau khi tải lại mã; `documentElement.scrollWidth` không vượt viewport, vùng chat và nút gửi nằm trong chiều rộng. Đã xem ảnh ở 320×568 và hoàn nguyên viewport. Trang thử chưa đăng nhập nên chưa kiểm tra trực quan bong bóng trả lời hướng dẫn có nguồn bằng tài khoản thử.
- `node --check` trên 10 tệp JS mới/sửa: đạt. `git diff --check`: exit code 0; chỉ có cảnh báo quy đổi LF/CRLF của Git.

## Giới hạn và quyết định chuyển giai đoạn

Chưa kiểm thử TiDB/Vercel, chất lượng học tập trên bộ câu hỏi lớn, ca provider quá tải, hay các trường hợp trình duyệt zoom 200%, bàn phím ảo, touch và reduced motion. Thử nghiệm trình duyệt hiện tại không mô phỏng được các điều kiện đó; Definition of Done giao diện theo `RESPONSIVE_UI_CODING_RULES.md` vì vậy chưa được đánh dấu đầy đủ.

**Sẵn sàng bắt đầu phát triển Giai đoạn 4** trên nền backend chỉ đọc và hướng dẫn đã có nguồn. Chưa sẵn sàng công bố là đã nghiệm thu đa môi trường hoặc mở quyền thực hiện thao tác ghi; Giai đoạn 4 cần hợp đồng đề xuất hành động, xác nhận rõ ràng của người dùng, kiểm tra quyền phía server, transaction và audit trước khi có bất kỳ tool ghi nào.
