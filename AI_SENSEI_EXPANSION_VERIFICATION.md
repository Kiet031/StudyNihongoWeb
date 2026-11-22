# AI Sensei — mở rộng tạo bộ, thao tác và thống kê

Ngày kiểm tra: 05/11/2026. Môi trường đã kiểm: `http://localhost:3000/` với MySQL 8.0.44 cục bộ. Tài liệu này ghi nhận phần tiếp nối các giai đoạn 0–6; không thay thế các báo cáo giai đoạn trước.

## Hợp đồng chức năng

1. **Tạo bộ theo chủ đề:** “Tạo bộ thẻ chủ đề du lịch” hiện ô chọn **10–30 từ**; “Tạo bộ thẻ chủ đề du lịch 15 từ” tạo trực tiếp bản xem trước. Backend chỉ gọi Gemini một lần cho một đề xuất, yêu cầu JSON đúng số lượng, kiểm tra từng mặt và từ trùng. Người dùng xem danh sách từ/nghĩa rồi chọn **tạo bộ thẻ trong tài khoản** hoặc **chỉ tải tệp**. Nhánh chỉ tải không ghi bộ/thẻ. Có các định dạng **CSV**, **TXT**, **Excel `.xls` (SpreadsheetML)**. Tệp `.xlsx` chưa được xuất từ Sensei; trang tạo học phần hiện vẫn nhập được `.xlsx`.
2. **Tạo bộ từ lịch sử:** “Tạo bộ thẻ từ các từ đã tra hôm qua/hôm kia/7 ngày qua/30 ngày qua” hoặc “từ ngày YYYY-MM-DD đến ngày YYYY-MM-DD”. Chọn tối đa 30 từ có `last_searched` nằm trong khoảng, xếp theo lần tra gần nhất. Mặt sau lấy nghĩa Việt từ kho từ điển nếu có; mục thiếu nghĩa hiển thị **Cần bổ sung nghĩa** để người dùng kiểm tra. Không gọi AI để bịa nghĩa. Khi xác nhận, backend đối chiếu lại danh sách từ; lịch sử đổi thì từ chối đề xuất cũ.
3. **Sửa bộ và thẻ:** đổi tên bộ, thêm từng thẻ, sửa mặt trước và/hoặc mặt sau của đúng một thẻ theo tên mặt trước khớp chính xác. Nếu bộ/thẻ đổi giữa lúc xem trước và xác nhận, transaction bị hủy. Không có lệnh xóa riêng từng thẻ qua Sensei.
4. **Thao tác khác:** gỡ bộ khỏi thư mục nhưng vẫn giữ bộ, xóa toàn bộ hoặc xóa các dòng lịch sử có `last_searched` trong một khoảng, xóa tài khoản sau bản xem trước đầy đủ. Xóa lịch sử cần nhập `XÓA LỊCH SỬ`; xóa tài khoản cần nhập đúng tên tài khoản và xác thực lại bằng mật khẩu hoặc Google ID token mới. Ba lần xác thực lại sai làm mất hiệu lực đề xuất. Xóa tài khoản và các dữ liệu con diễn ra trong một transaction. Middleware xác thực kiểm tra tài khoản còn tồn tại để JWT cũ không dùng được sau khi xóa.
5. **Nhiều bước:** một câu có `rồi`, `sau đó`, `đồng thời`, `và` trước động từ khác, hoặc dấu `;`, chứa 2–5 bước được hỗ trợ, chạy trong một transaction sau một bản xem trước. Có lô gỡ 2–5 bộ khỏi một thư mục và lô thêm 2–5 thẻ theo cặp `từ: nghĩa`. Không ghép xóa lịch sử hoặc xóa tài khoản vào chuỗi. Các thao tác ghi vẫn là allowlist do server phân tích, không để model tạo SQL, chọn ID hay vượt quyền.
6. **“Vừa học bộ nào”:** bảng `ai_study_events` mới ghi khi lưu tiến độ thẻ hoặc lưu điểm ghép thẻ thành công. Sensei nêu bộ theo sự kiện mới nhất và loại sự kiện. Chỉ chính xác trong hai luồng có ghi này từ khi áp dụng migration; lượt học cũ và lượt chỉ xem thẻ không có nhật ký riêng.
7. **Thống kê tra cứu:** đếm toàn bộ số từ khác nhau đang lưu; tổng `search_count` của toàn bộ lịch sử; từ vừa tra; tần suất tổng cộng từng từ; từ nhiều nhất/ít nhất (nếu đồng hạng nêu một từ theo thứ tự tên); liệt kê, đếm theo `last_searched` trong khoảng. `search_count` là tổng tích lũy của mỗi từ, **không phải số lần tra trong khoảng ngày**. Sensei luôn giải thích giới hạn này. Dữ liệu khách lưu ở localStorage và các luồng không ghi `search_history` không nằm trong thống kê.

## Phạm vi câu hỏi và ví dụ tự kiểm tra

- Hỏi tự nhiên bằng tiếng Việt; tên bộ/thư mục/thẻ cần khớp chính xác và duy nhất trong tài khoản. Hỗ trợ ngày tương đối nêu trên hoặc `YYYY-MM-DD`; khoảng ngày tùy chọn tối đa 366 ngày. Câu hỏi tối đa 2.000 ký tự như hợp đồng AI hiện có. Nếu yêu cầu nằm ngoài cú pháp/allowlist, Sensei dừng và yêu cầu nói rõ hơn.
- `Tạo bộ thẻ chủ đề đồ ăn` → chọn 10–30 từ, xem từng từ/nghĩa, xác nhận rồi tải tệp.
- `Tạo bộ thẻ chủ đề du lịch 15 từ` → bản xem trước 15 từ; hủy không tạo bộ.
- `Tạo bộ thẻ từ các từ đã tra hôm qua` → tối đa 30 mục có lần tra cuối hôm qua; kiểm tra các mục **Cần bổ sung nghĩa** trước khi xác nhận.
- `Đổi tên bộ thẻ N5 thành Ôn N5`; `Thêm thẻ 猫 nghĩa con mèo vào bộ thẻ Ôn N5`; `Sửa thẻ 猫 trong bộ thẻ Ôn N5 thành 猫（ねこ）: con mèo`.
- `Gỡ bộ thẻ Ôn N5 khỏi thư mục Nhật ngữ` → liên kết mất sau xác nhận, bộ vẫn còn.
- `Thêm các thẻ 犬: chó, 鳥: chim vào bộ thẻ Ôn N5`; `Tạo thư mục Luyện N5 rồi thêm bộ thẻ Ôn N5 vào thư mục Luyện N5` → một bản xem trước cho cả lô/chuỗi.
- `Tôi vừa học bộ thẻ nào?` → dựa trên lần lưu tiến độ hoặc điểm ghép thẻ **mới**.
- `Tôi vừa tra từ nào?`; `Tôi đã tra bao nhiêu từ hôm qua?`; `Tần suất tra từ của tôi`; `Từ tra nhiều nhất, ít nhất là gì?`; `Liệt kê từ đã tra từ ngày 2026-11-01 đến ngày 2026-11-05`.
- `Xóa lịch sử tra cứu hôm qua` → xem đúng số dòng sẽ mất, nhập `XÓA LỊCH SỬ`, xác nhận. `Xóa tài khoản của tôi` → chỉ thử bằng tài khoản thử riêng nếu muốn tự kiểm, vì không thể khôi phục.

## Bằng chứng kiểm thử

- `npm test`: **98/98 đạt** sau bổ sung ca về cú pháp hành động, chọn 10–30 từ mà không gọi provider, ngày `last_searched`, sự kiện học và che thông tin lỗi nhà cung cấp. Test không gọi API AI.
- `AI_EXPANSION_LOCAL_SMOKE=1 node test/aiExpansionLocalSmoke.js`: đạt trên MySQL cục bộ bằng tài khoản giả tự dọn. Kiểm tra thống kê lịch sử, ghi nhận tiến độ và điểm ghép thẻ, tạo bộ 10 thẻ bằng model giả, thêm lô thẻ, sửa thẻ, đổi tên bộ, chuỗi tạo thư mục rồi thêm bộ, gỡ liên kết, xóa lịch sử, xóa tài khoản. Có kiểm tra chưa ghi trước xác nhận, tài khoản khác không xác nhận được, thẻ đổi làm đề xuất cũ thất bại, mật khẩu sai giảm số lần thử.
- HTTP thật trên `:3000` với Gemini: **3 lượt tạo bộ theo chủ đề, có khoảng nghỉ ít nhất 20 giây giữa các lượt**. Một lượt tạo đủ 10 thẻ, xác nhận và kiểm tra bộ trong DB thành công. Một lượt không sinh được đề xuất nhưng script ban đầu chưa ghi lý do. Lượt còn lại trả **503 do mô hình đang quá tải**. Đã dừng ở ba lượt, không thử thêm. Mã mới che chi tiết lỗi provider; unit test kiểm trường hợp này, chưa gọi live lại.
- Chrome trên `localhost:3000`: đăng nhập tài khoản giả, hỏi tạo bộ từ 30 mục lịch sử và thấy bản xem trước gồm từng từ/nghĩa. Đo 320×568, 375×667, 430×932, 568×320, 768×1024, 1024×768, 1366×768, 1440×900: không tràn ngang; nút xác nhận/hủy cao tối thiểu 44 px. Fixture browser và HTTP đã dọn; không bấm xác nhận xóa qua UI.
- Đã áp dụng migration mở rộng lên MySQL cục bộ. Chưa áp dụng/kiểm chứng trên TiDB/Vercel. Luồng xác thực lại Google khi xóa tài khoản chưa có test end-to-end bằng tài khoản Google thử.

## Phát hành và giới hạn còn lại

Áp dụng `AI_SENSEI_GIAI_DOAN_4_MIGRATION.sql`, `AI_SENSEI_GIAI_DOAN_5_MIGRATION.sql`, rồi `AI_SENSEI_EXPANSION_MIGRATION.sql` trên mỗi database trước khi chạy mã mới. File mở rộng có hai câu lệnh: thêm `auth_attempts` và tạo `ai_study_events`; chạy từng câu lệnh nếu công cụ SQL không hỗ trợ nhiều statement. MySQL cục bộ đã áp dụng cả hai. Khi triển khai TiDB, cần xác minh transaction, timezone của `last_searched`, khóa ngoại và đăng nhập lại bằng Google trước khi công bố hoàn tất production.

Ma trận kích thước và từ dài đã đo; Definition of Done responsive của repository vẫn còn các cổng chưa đo: zoom 200%, bàn phím ảo/touch, reduced motion và hành trình hoàn toàn bằng Tab/Shift+Tab. Trợ lý dùng cú pháp hành động hữu hạn nên chưa hiểu mọi biến thể câu tự nhiên; lô tối đa 5 bước và bộ lấy từ lịch sử tối đa 30 mục. Số lượt tra trong một khoảng ở quá khứ và bộ đã học trước lúc ghi nhật ký vẫn không thể khôi phục chính xác từ schema cũ.

**Kết luận:** Chức năng trong phạm vi mô tả đã triển khai và có bằng chứng MySQL cục bộ; chưa đủ bằng chứng để tuyên bố hoàn thiện production do cổng TiDB/Vercel, xác thực lại Google, các ca responsive còn lại và độ ổn định provider.

## Bổ sung 07/11/2026: lựa chọn lưu bộ hoặc chỉ tải tệp

- Bản xem trước 30 thẻ mặc định thu gọn, mở bằng mục **Xem đầy đủ 30 từ và nghĩa**. Đã bỏ giới hạn chiều cao và thanh cuộn lồng gây cảm giác mất các dòng đầu. Tiêu đề bản xem trước chỉ nêu tên/số thẻ, tránh lặp toàn bộ từ trong một đoạn dài.
- Nút **Tạo bộ thẻ trong tài khoản** dùng xác nhận cũ để ghi bộ/thẻ. Nút **Chỉ tải tệp** mở ba định dạng; khi đã chọn nhánh này, nút tạo bộ bị khóa cho đến khi bấm **Quay lại lựa chọn**. Lần chọn định dạng đầu tiên chuyển đề xuất của chính tài khoản sang `downloaded` trong transaction và trả đúng danh sách thẻ đã xem. Không ghi bộ/thẻ; sau đó không thể xác nhận tạo bộ từ đề xuất đó. Có thể bấm lại định dạng khác trong cùng phiên chat mà không gọi AI. Sau khi yêu cầu trình duyệt tải, Sensei kết thúc luồng nội dung đó bằng lời hướng dẫn và liên kết tới trang nhập tệp; bộ nhớ hội thoại cho yêu cầu này được xóa.
- Bảo mật: API tải chỉ nhận đề xuất `create_deck` còn hiệu lực của tài khoản đăng nhập, kiểm tra dữ liệu đã lưu trên server; tài khoản khác không tải được. Từ lấy từ lịch sử cũng được kiểm tra độ dài và ký tự nguy hiểm trước khi đưa vào tệp/bộ thẻ.
- `npm test`: **99/99 đạt**, gồm ca quyền sở hữu, tải lại cùng đề xuất, không phát sinh lệnh ghi bộ/thẻ và không thể xác nhận sau khi tải. Không gọi AI thật. Chrome với nội dung thử 30 thẻ: 320×568, 375×667, 430×932, 768×1024, 1024×768, 1366×768, 1440×900 và 667×375 đều không tràn ngang; các nút cao ít nhất 44 px. Chuỗi không có khoảng trắng dài hơn dữ liệu thật cũng xuống dòng được.
- Lượt kiểm tra này **chưa chạy MySQL live** vì cổng 3306 của máy không hoạt động; bài smoke trước đây vẫn là bằng chứng cũ, chưa chứng minh riêng nhánh tải mới trên DB thật. Chrome dùng dữ liệu giả lập đã hiển thị thông báo và hướng dẫn sau bấm tải CSV, nhưng cơ chế bắt sự kiện download của trình kiểm thử không nhận được tệp nên **chưa xác nhận được tệp thực sự xuất hiện trên máy**. Sau phép thử này, liên kết tải được gắn vào trang và URL tạm được giữ lâu hơn để tăng khả năng tải ở các trình duyệt; thay đổi đó chưa được kiểm lại bằng lượt tải thật. Trình duyệt chỉ cho web biết đã yêu cầu tải, không đảm bảo hệ điều hành đã lưu xong; giao diện diễn đạt là “đã yêu cầu trình duyệt tải” và cho phép tải lại. Zoom 200%, bàn phím ảo, touch, reduced motion và hành trình đầy đủ bằng bàn phím vẫn là cổng responsive chưa kiểm. Không gọi thêm Gemini trong lượt này để giữ hạn mức API.
