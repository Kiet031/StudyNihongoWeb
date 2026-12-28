# Hanano — Nền tảng học tiếng Nhật cho người Việt

Hanano là ứng dụng web học tiếng Nhật dành cho người học Việt Nam. Trong cùng một giao diện có từ điển Nhật–Việt, viết tay kanji, dịch thuật và trợ lý AI Sensei (Google Gemini), flashcard với lịch ôn tập SM-2, kho bộ thẻ công khai, trò chơi ghép thẻ, luyện đọc báo Nhật, nghe qua video YouTube và kho đề JLPT để ôn và thi thử. Trang quản trị dùng để quản lý người dùng, kho từ vựng, nội dung cộng đồng và soạn đề JLPT từ bản quét PDF.

Dự án là full-stack JavaScript: giao diện HTML/CSS/JavaScript thuần (không framework, không bước build), máy chủ Node.js/Express 5, cơ sở dữ liệu MySQL/TiDB, triển khai trên Vercel.

**Bản đang chạy:** [study-nihongo-web.vercel.app](https://study-nihongo-web.vercel.app/)

## Mục lục

- [Tính năng](#tính-năng)
- [Công nghệ](#công-nghệ)
- [Kiến trúc](#kiến-trúc)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)
- [Cài đặt và chạy cục bộ](#cài-đặt-và-chạy-cục-bộ)
- [Biến môi trường](#biến-môi-trường)
- [Cơ sở dữ liệu và migration](#cơ-sở-dữ-liệu-và-migration)
- [Kho đề JLPT](#kho-đề-jlpt)
- [Kiểm thử](#kiểm-thử)
- [Triển khai lên Vercel](#triển-khai-lên-vercel)
- [Tổng quan API](#tổng-quan-api)
- [Bảo mật](#bảo-mật)
- [Ghi công](#ghi-công)

## Tính năng

### Từ điển và tra cứu

- Tra theo chữ Nhật, cách đọc, Hán–Việt hoặc nghĩa; gợi ý từ khóa theo thời gian thực từ kho SQL.
- **Viết tay**: vẽ kanji, hiragana, katakana bằng chuột, bút hoặc cảm ứng. Bộ nhận diện chạy trong Web Worker ngay trên trình duyệt.
- Kết quả gồm furigana, loại từ, nghĩa tiếng Việt, Hán–Việt, cấp JLPT, ví dụ, từ đồng nghĩa và trái nghĩa (bấm để tra tiếp).
- Khi kho thiếu dữ liệu, Gemini tra bổ sung và lưu lại; từ chưa có trong kho được dịch bằng AI. Khách chưa đăng nhập có 10 lượt dịch AI mỗi ngày (theo IP), sau đó cần đăng nhập.
- Lịch sử tra cứu lưu theo tài khoản (khách lưu trên trình duyệt), kèm gợi ý luyện tập từ lịch sử.
- Bình luận theo từng từ và gửi đề xuất nghĩa để quản trị viên duyệt.

### AI Sensei và dịch thuật

- **AI Sensei** (cần đăng nhập): trợ lý hỏi đáp tiếng Nhật, trả lời bằng Markdown đã được làm sạch. Sensei đọc được dữ liệu học của chính người dùng (lịch sử tra cứu, bộ thẻ, thư mục, tiến độ) qua function calling, tra từ điển trong kho để trả lời có căn cứ, và hướng dẫn cách dùng website.
- Sensei có thể **đề xuất thao tác** (tạo bộ thẻ, thêm thẻ, đổi tên, tạo/đổi tên/xóa thư mục, thêm bộ vào thư mục, tải bộ thẻ). Mọi thao tác chỉ chạy sau khi người dùng xác nhận; thao tác nguy hiểm cần xác thực lại.
- **Dịch thuật** Nhật ⇄ Việt ⇄ Anh (cần đăng nhập), tối đa khoảng 2.000 ký tự mỗi lần; từ đơn có trong kho được trả từ database để tiết kiệm lượt gọi AI.
- Mỗi nhóm tính năng AI (Sensei, tra từ, dịch) xoay vòng tối đa 5 API key Gemini riêng.

### Flashcard

- Tạo, sửa, sao chép, xóa bộ thẻ; nhập nhanh từ văn bản hoặc tệp `.txt`, `.csv`, `.xls`, `.xlsx`; sắp xếp thẻ bằng kéo thả; tổ chức bộ thẻ trong thư mục.
- **Thẻ ghi nhớ**: thẻ lật 3D, vuốt hoặc phím mũi tên để đánh dấu đã thuộc/chưa thuộc, gắn sao, hoàn tác, lọc theo trạng thái.
- **Học thông minh**: lô nhỏ, trắc nghiệm / tự luận / trộn; câu tiếng Nhật dạng sắp xếp ký tự; lặp lại thẻ sai trong phiên.
- **Luyện nghe**: nghe tiếng Nhật chọn nghĩa hoặc ngược lại, dùng TTS lúc chạy.
- **Ôn tập hôm nay** (SM-2): mỗi thẻ được hẹn lịch ôn theo đánh giá Quên / Khó / Nhớ / Dễ, từ 10 phút đến vài năm; trang thẻ hiện số thẻ đến hạn. Có thể chấm lại câu vừa trả lời.
- **Bài tập mỗi ngày**: mỗi ván 10 câu trắc nghiệm đúng cấp JLPT người học chọn ở lần mở đầu tiên (đổi được trên trang), một ngày chơi bao nhiêu ván cũng được. Câu hỏi lấy từ các câu từ vựng và ngữ pháp đã duyệt trong kho đề, kể cả đề Riêng tư; câu đã gặp nghỉ 14 ngày hoặc 50 ván. Kho của cấp đó thiếu câu thì bù bằng thẻ của người học, rồi bằng từ N5. Thêm câu hỏi bằng cách lưu đề đúng cấp và duyệt câu ở trang Admin, không cần sửa code. Câu sai được làm lại một lần ở cuối ván, sai nữa thì thôi. Câu ★ là câu xếp bốn cụm thành câu đúng (bấm lá để đặt hoặc bỏ, giữ lá để kéo sang ô khác) khi lời giải có ghi thứ tự (ví dụ "Thứ tự 1–4–3–2") và khớp với đáp án ở ô ★; thiếu thì là câu chọn cụm ở ô ★. Xong một ván là ngày đó được tính; trang chủ hiện chuỗi ngày liên tiếp và tuần này. Ngày tính theo giờ Việt Nam.
- **GEM, cửa hàng và kho đồ**: câu đúng ngay được 2 GEM, đúng khi làm lại được 1, xong ván đầu trong ngày thêm 10, chuỗi tròn 7, 14, 21... ngày thêm 30; mỗi ngày chỉ ba ván đầu có GEM. Mỗi món ghi rõ giúp việc học (bùa giữ chuỗi khi lỡ một ngày, câu tục ngữ quản trò đọc) hay trang trí. Đồ trang trí dùng được ở mọi trang (hoa văn làm nền giấy, món bày trên thanh đầu trang, hiệu ứng bay) và trong căn phòng của trang Bài tập mỗi ngày (quản trò ôm lá bài, lưng bài, ngoài hiên, trên sàn), mỗi chỗ đổi riêng. Mỗi quản trò có giọng nói và hiệu ứng riêng khi người học làm đúng, làm sai, đúng liền từ ba câu và xong ván. Hiệu ứng bay (hoa anh đào, lá phong, tuyết, bong bóng xà phòng, đom đóm) giữ được bằng chuột hoặc ngón tay, rê nhanh thì thành gió cuốn; tắt, bật riêng từng máy ở Cài đặt, máy chạy không kịp thì tự bớt mảnh. Món mua rồi nằm trong kho đồ, chạm để dùng, đổi hoặc trả về như ban đầu. Từ tiếng Nhật của món vào bộ thẻ "Đồ trong phòng". Giá, công dụng và chỗ bày khai báo ở `public/DailyUI/shop-items.js`, hình vẽ ở `public/DailyUI/daily-items.js` và `public/Global/ornaments.js`, tranh, lời nói và hiệu ứng của quản trò ở `public/DailyUI/daily-hosts.js`, hoa văn nền giấy ở `public/Global/nihongo.css`, cách bay của hiệu ứng ở `public/Global/air.js`.
- **Khám phá bộ thẻ**: chủ bộ có thể công khai bộ thẻ; ai cũng xem và học thử được, người đã đăng nhập có thể lưu bản sao về thư viện. Người học báo cáo bộ không phù hợp, quản trị viên gỡ công khai, bỏ qua hoặc cho phép lại.
- Gửi báo lỗi kèm ảnh chụp màn hình qua email.

### Minigame ghép thẻ

Chọn bộ thẻ, nhóm thẻ và kích thước bàn (6–15 cặp); lưu điểm, thời gian và bảng xếp hạng top 5 theo từng bộ.

### Luyện đọc báo

- Hai khu vực N5–N4 và N3–N1. Nguồn: NHK News Web Easy (qua NHK Easier), NHK ONE, Digital Agency Japan, 文部科学省 (MEXT) và GNews (tùy chọn).
- Bài được đồng bộ vào database; trang đọc riêng giữ furigana (bật/tắt), ảnh, bản nghe khi nguồn có, ghi rõ nguồn và liên kết bài gốc. Nội dung HTML được làm sạch trước khi hiển thị.
- Bôi đen một đoạn trong bài để tra hoặc dịch theo ngữ cảnh câu.
- Tìm theo từ khóa, lọc theo cấp độ, chủ đề, nguồn, ngày; nút **Tìm thêm qua GNews** khi có API key (cache 30 phút, tối đa 40 truy vấn/ngày).
- Đồng bộ: máy chủ Node thường tự đồng bộ mỗi 15 phút; trên Vercel dùng Vercel Cron gọi `/api/rss-news/cron` mỗi ngày.

### Nghe qua video

- Các video YouTube do quản trị viên chọn (vlog, nấu ăn, du lịch…), lọc theo cấp độ và chủ đề. Trang chỉ để ngồi xem và nghe, không có câu hỏi hay điểm, và không cần đăng nhập.
- Quản trị viên dán link ở **Quản trị → Nghe qua video**, chọn một hoặc nhiều cấp độ, chủ đề và có thể viết thêm lời giới thiệu tiếng Việt. Máy chủ hỏi YouTube Data API và từ chối video đã xóa, không cho nhúng, giới hạn độ tuổi, bị chặn ở Việt Nam, dành cho trẻ em hoặc đang phát trực tiếp.
- Mỗi ngày các video được kiểm tra lại cùng lúc với việc đồng bộ tin tức: video không còn xem được thì tự ẩn, xem lại được thì tự hiện.
- Khi sửa trang này, cần giữ [quy định của YouTube](https://developers.google.com/youtube/terms/developer-policies): không đặt gì đè lên trình phát, trình phát rộng và cao ít nhất 200px, có link về video gốc, link điều khoản YouTube và chính sách quyền riêng tư (`public/AboutUI/privacy.html`), không thưởng cho việc xem, và không giữ tên video quá 30 ngày mà không kiểm tra lại.

### Kho đề JLPT

- Trang **Ôn và thi JLPT** liệt kê đề công khai theo cấp độ N1–N5, năm và tháng. Chế độ ôn chấm từng câu; chế độ thi thử chấm khi nộp bài, có phần Nghe hiểu tự phát bản nghe theo từng câu.
- Quản trị viên soạn đề từ bản quét PDF/ảnh bằng **OCR chạy trên máy** (xem [Kho đề JLPT](#kho-đề-jlpt)), nhập đáp án, gắn bản nghe, viết giải thích đáp án rồi công khai.

### Phát âm

Mọi nút phát âm tiếng Nhật gọi `GET /api/tts`, dùng giọng Azure `ja-JP-NanamiNeural`. Mỗi đoạn (tối đa 500 ký tự) chỉ được tổng hợp một lần và lưu MP3 trong database. Máy chủ đếm ký tự theo tháng và dừng gọi Azure trước hạn mức miễn phí của gói F0. Khi hết hạn mức, thiếu key hoặc lỗi mạng, trình duyệt tự dùng Web Speech API. Người học chọn tốc độ đọc trong **Cài đặt**.

### Cài như ứng dụng và cập nhật

- Cài Hanano ra màn hình chính từ trình duyệt hoặc từ **Cài đặt → Ứng dụng**. Khi mất mạng, trang báo cho người học biết.
- Khi web có bản mới, Hanano đang mở sẵn hiện thanh **Hanano có bản mới** với nút **Cập nhật**. Trang so mã của `GET /api/version` khi người học quay lại app, khi có mạng lại và mỗi 30 phút. Thanh này chờ tới khi người học làm xong đề, bài tập, lượt ôn thẻ hoặc đoạn đang gõ.
- Kiểm tra bằng tay ở **Cài đặt → Ứng dụng → Phiên bản**.
- Trang mới có việc mà tải lại sẽ mất thì thêm vào danh sách `WORK` trong `public/Global/pwa.js`.

### Tài khoản và quản trị

- Đăng ký bằng email kèm OTP; đăng nhập bằng tên người dùng/mật khẩu hoặc Google.
- Access token sống 15 phút trong bộ nhớ tab; refresh token nằm trong cookie bảo mật, được xoay vòng, phiên tối đa 7 ngày. Đổi mật khẩu thu hồi mọi phiên.
- Hồ sơ, ảnh đại diện (thu nhỏ và mã hóa lại thành WebP), cài đặt, góp ý, xóa tài khoản có xác thực lại.
- Vai trò `user` và `admin`. Trang quản trị: thống kê, người dùng, bộ thẻ, bộ thẻ công khai bị báo cáo, đề xuất nghĩa, từ vựng do AI tạo, kho từ vựng, kho đề JLPT, video YouTube và liên kết hiển thị ở trang giới thiệu.

Cấp quyền admin cho một tài khoản có sẵn:

```sql
UPDATE users SET role = 'admin' WHERE id = <id>;
```

## Công nghệ

| Thành phần | Công nghệ |
| --- | --- |
| Frontend | HTML, CSS, JavaScript thuần; three.js (lật trang ở trang ôn tập), DOMPurify, marked, SortableJS, SheetJS, html2canvas |
| Backend | Node.js, Express 5 (CommonJS) |
| Cơ sở dữ liệu | MySQL 8 / TiDB qua `mysql2` |
| AI | Google Gemini qua `@google/generative-ai` |
| Phát âm | Azure AI Speech (gói F0), dự phòng Web Speech API |
| Xác thực | JWT, refresh token xoay vòng, `bcrypt`, Google Identity (`google-auth-library`) |
| Email | Nodemailer qua Gmail SMTP |
| Tin tức | RSS/HTML các nguồn ở trên, `cheerio`, `@mozilla/readability`, `linkedom`, GNews API |
| Lưu trữ tệp JLPT | Cloudflare R2 (`@aws-sdk/client-s3`) hoặc ổ đĩa cục bộ |
| Xử lý ảnh, tệp | `sharp`, `busboy`, `word-extractor` |
| OCR đề JLPT (chỉ cục bộ) | Python, PyMuPDF, OpenCV, Pillow, mô hình ONNX của NDLOCR; FFmpeg cho bản nghe |
| Triển khai | Vercel (`@vercel/node` cho API, static cho `public/` và `sounds/`), Vercel Cron |

## Kiến trúc

```mermaid
flowchart LR
    U[Trình duyệt] -->|HTML/CSS/JS tĩnh| S[public/]
    U -->|REST /api/*| R[routes/]
    R --> M[middleware: validation, JWT, admin, origin]
    M --> C[controllers/ + services/]
    C --> DB[(MySQL / TiDB)]
    C --> AI[Google Gemini]
    C --> TTS[Azure Speech]
    C --> MAIL[Gmail SMTP]
    C --> NEWS[NHK / MEXT / Digital Agency / GNews]
    C --> YT[YouTube Data API]
    C --> R2[(Cloudflare R2)]
    C -.chỉ cục bộ.-> OCR[Python OCR + FFmpeg]
```

- `server.js` khởi tạo Express, phục vụ `public/` và `sounds/`, gắn các nhóm route dưới `/api`.
- `routes/` khai báo endpoint, quyền truy cập và giới hạn tần suất.
- `controllers/` xử lý request; `services/` chứa nghiệp vụ dùng chung (AI, flashcard, ôn tập, tin tức, JLPT, TTS, OTP, rate limit, phiên đăng nhập).
- Giới hạn tần suất và OTP lưu trong database (bảng `rate_limits`, `email_otps`) nên dùng được trên nhiều instance serverless.

## Cấu trúc thư mục

```text
.
├── server.js                 # Điểm khởi chạy Express
├── vercel.json               # Cấu hình build, route và cron cho Vercel
├── config/
│   ├── db.js                 # Pool kết nối MySQL/TiDB
│   └── jlptStorage.js        # Chọn nơi lưu tệp đề JLPT (R2 hoặc ổ đĩa)
├── routes/                   # Khai báo API theo nhóm
├── controllers/              # Xử lý request
├── services/                 # Nghiệp vụ: AI, flashcard, ôn tập, tin tức, JLPT, TTS, OTP...
├── middleware/               # Validation, JWT, admin, kiểm tra origin
├── migrations/               # Các file SQL thay đổi schema
├── scripts/
│   ├── build-city-art.mjs             # Vẽ tranh đầu trang vào public/Global/cities/, bản ngày và bản lên đèn
│   ├── build-flower-art.mjs           # Vẽ các lá bài hoa của trang chủ vào public/Global/flowers/
│   ├── build-handwriting-assets.mjs   # Đóng gói dữ liệu nhận diện viết tay
│   ├── city-art/             # Màu, nhà cửa, cây cối, nhân vật và bố cục của tranh đầu trang
│   └── jlpt/                 # OCR đề JLPT (Python), xem trước, tính lại, đẩy tệp lên R2
├── public/                   # Toàn bộ giao diện (phục vụ tĩnh)
│   ├── index.html, script.js, style.css   # Trang tra cứu
│   ├── Global/               # Header, sidebar, tiện ích, theme, font, tranh đầu trang dùng chung
│   ├── handwriting/          # Bộ nhận diện viết tay
│   ├── FlashCard/            # Bộ thẻ, tạo thẻ, học, luyện nghe, ôn tập, khám phá
│   ├── JLPTUI/               # Ôn và thi JLPT
│   ├── AIUI/                 # AI Sensei
│   ├── TranslateUI/          # Dịch thuật
│   ├── RssNews/              # Luyện đọc báo
│   ├── VideoUI/              # Nghe qua video YouTube
│   ├── MatchGame/            # Minigame ghép thẻ
│   ├── DailyUI/              # Bài tập mỗi ngày, cửa hàng GEM và kho đồ
│   ├── HistoryUI/, ProfileUI/, SettingsUI/, ReportUI/, AboutUI/
│   ├── AdminUI/              # Trang quản trị và công cụ soạn đề JLPT
│   └── vendor/               # Thư viện hiệu ứng đi kèm
├── sounds/                   # Âm thanh phản hồi (phục vụ tại /sounds)
├── test/                     # Test Node (*.test.js), test Python (test_*.py), smoke test
├── DESIGN.md                 # Hệ thống thiết kế
└── RESPONSIVE_UI_CODING_RULES.md  # Quy tắc giao diện bắt buộc
```

Không có trong repo (đã nằm trong `.gitignore`): `.env`, `node_modules/`, `data/jlpt/` (tệp đề lưu cục bộ), `public/uploads/`, tài liệu đề thi gốc và các file schema/xuất dữ liệu cục bộ.

## Cài đặt và chạy cục bộ

### Yêu cầu

- Node.js 20.9 trở lên (do `sharp`) và npm.
- MySQL 8+ hoặc TiDB.
- Khóa dịch vụ cho các tính năng muốn bật (Gemini, Azure Speech, Google OAuth, Gmail App Password...). Thiếu khóa nào thì chỉ tính năng đó không chạy.
- Chỉ khi muốn soạn đề JLPT bằng OCR: Python 3, FFmpeg và bộ OCR (xem [Kho đề JLPT](#kho-đề-jlpt)).

### Các bước

```bash
npm install
# Tạo file .env ở thư mục gốc theo mục "Biến môi trường"
# Chuẩn bị database và chạy các migration (mục "Cơ sở dữ liệu và migration")
node server.js
```

Mở `http://localhost:3000`. Khi chạy bằng `node server.js`, máy chủ tự đồng bộ tin tức theo chu kỳ.

## Biến môi trường

Đặt trong file `.env` ở thư mục gốc (khi chạy cục bộ) hoặc **Vercel → Project Settings → Environment Variables**. Không commit file `.env`.

### Bắt buộc

| Biến | Mô tả |
| --- | --- |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USERNAME`, `MYSQL_PASSWORD`, `MYSQL_DBNAME` | Kết nối MySQL/TiDB. `MYSQL_DBNAME` cũng là thư mục gốc của tệp đề trên R2 |
| `MYSQL_REQUIRE_SSL` | `true` để bật TLS 1.2 (bắt buộc với TiDB Cloud) |
| `TOKEN_SECRET` | Khóa ký JWT, chuỗi dài và ngẫu nhiên, khác nhau giữa các môi trường |

### Tùy chọn theo tính năng

| Biến | Mô tả |
| --- | --- |
| `PORT` | Cổng máy chủ cục bộ, mặc định 3000 |
| `AUTH_PUBLIC_ORIGIN` | Origin HTTPS công khai (không có `/` cuối) khi chạy sau reverse proxy tự kết thúc TLS |
| `GOOGLE_CLIENT_ID` | Client ID Google OAuth cho đăng nhập Google |
| `MY_EMAIL`, `MY_EMAIL_PASSWORD` | Tài khoản Gmail và App Password để gửi OTP, góp ý, báo lỗi |
| `GEMINIAPIKEY_AISENSEI_1` … `_5` | Key Gemini cho AI Sensei (xoay vòng) |
| `GEMINIAPIKEY_SEARCH_1` … `_5` | Key Gemini cho tra cứu và bổ sung từ điển |
| `GEMINIAPIKEY_TRANSLATE_1` … `_5` | Key Gemini cho dịch thuật |
| `AI_SENSEI_ALLOW_EXTERNAL_INTENT_CLASSIFICATION` | `true` để AI Sensei gửi câu hỏi tới Gemini để phân loại ý định khi bộ phân loại cục bộ không chắc. Nên bật trên production |
| `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION` | Key và vùng (ví dụ `japaneast`) của Azure Speech. Thiếu thì dùng Web Speech |
| `GNEWS_API_KEY` | Tìm thêm và đồng bộ tin qua GNews |
| `YOUTUBE_API_KEY` | Khóa YouTube Data API v3 (tạo trong Google Cloud, nên giới hạn chỉ cho API này) để thêm và kiểm tra lại video của trang Nghe qua video. Thiếu khóa thì không thêm được video, và video đã thêm tự ẩn sau gần 30 ngày |
| `CRON_SECRET` | Bearer token bảo vệ `/api/rss-news/cron`. Cần trên Vercel |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | Cloudflare R2 cho tệp đề JLPT. Cần đủ cả bốn; bắt buộc nếu muốn có kho đề trên Vercel |
| `JLPT_STORAGE_DIR` | Thư mục lưu tệp đề khi không dùng R2, mặc định `data/jlpt/`. Phải nằm ngoài `public/` |
| `JLPT_MAX_SOURCE_MB`, `JLPT_MAX_AUDIO_MB`, `JLPT_MAX_AUDIO_MINUTES`, `JLPT_UPLOAD_STAGING_MB` | Giới hạn tải lên khi soạn đề (mặc định 50 MB, 300 MB, 180 phút, 2048 MB) |

### Chỉ dùng trên máy cục bộ (không đặt trên Vercel)

Các biến này phục vụ công cụ soạn đề JLPT, cần Python và FFmpeg nên chỉ chạy được trên máy của quản trị viên.

| Biến | Mô tả |
| --- | --- |
| `JLPT_OCR_PYTHON` | Đường dẫn trình thông dịch Python có các thư viện OCR |
| `JLPT_OCR_HOME` | Thư mục bộ OCR (chứa `src/`, `model/`, `config/`) |
| `JLPT_OCR_PYTHONPATH` | `PYTHONPATH` bổ sung khi chạy script OCR |
| `JLPT_OCR_GEMINI_KEY`, `JLPT_OCR_GEMINI_MODEL` | Key và model Gemini riêng cho chức năng "đọc vùng bằng AI". Không đặt thì dùng các key AI Sensei |
| `JLPT_FFMPEG` | Đường dẫn FFmpeg nếu `ffmpeg` chưa có trong PATH |
| `JLPT_OCR_SAMPLE`, `JLPT_OCR_LISTENING_AUDIO`, `JLPT_OCR_LISTENING_PDF_SHA256` | Tệp mẫu để thử công cụ quét (không bắt buộc) |

## Cơ sở dữ liệu và migration

Các bảng chính: `users`, `auth_sessions`, `user_avatars`, `vocabularies`, `search_history`, `vocab_comments`, `vocab_suggestions`, `pending_vocabularies`, `flashcard_sets`, `flashcards`, `user_progress`, `folders`, `folder_sets`, `match_scores`, `system_settings`, `flashcard_set_reports`, `ai_action_proposals`, `ai_study_events`, `daily_exercises`, `gem_entries`, `jlpt_exams`, `jlpt_exam_questions`, `listening_videos`, `reading_news_*`, `tts_audio`, `tts_usage`, `email_otps`, `rate_limits`.

Repo chưa kèm schema đầy đủ để tạo database từ đầu: các bảng gốc (người dùng, từ vựng, flashcard, thư mục...) cần có sẵn, sau đó chạy các migration trong `migrations/` theo thứ tự:

1. `2026-08-26_dictionary_search_metadata.sql`, `2026-08-26_dictionary_relations.sql`: dữ liệu tra cứu mở rộng, đồng nghĩa/trái nghĩa.
2. `AI_SENSEI_GIAI_DOAN_4_MIGRATION.sql` → `AI_SENSEI_GIAI_DOAN_5_MIGRATION.sql` → `AI_SENSEI_EXPANSION_MIGRATION.sql`: đề xuất thao tác và nhật ký học của AI Sensei.
3. `2026-11-22_auth_sessions.sql`: phiên đăng nhập, ảnh đại diện; xóa refresh token kiểu cũ (người dùng phải đăng nhập lại).
4. `2026-11-23_jlpt_exams.sql`, `2026-11-24_jlpt_publication.sql`: kho đề JLPT.
5. `2026-11-24_reading_news.sql`: luyện đọc báo.
6. `2026-11-27_tts_cache.sql`: cache và hạn mức phát âm.
7. `2026-12-02_flashcard_review.sql`, `2026-12-03_flashcard_regrade.sql`: lịch ôn SM-2 (xếp lịch cho thẻ đã học trước đó).
8. `2026-12-04_public_flashcard_sets.sql`, `2026-12-05_flashcard_set_reports.sql`: bộ thẻ công khai và báo cáo.
9. `2026-12-17_email_otps_rate_limits.sql`: OTP và giới hạn tần suất lưu trong database.
10. `2026-12-19_auth_sessions_prev_refresh.sql`: giữ mã refresh trước đó để mất phản hồi khi gia hạn không làm đăng xuất; chạy trước khi triển khai code mới.
11. `2026-12-23_daily_exercises.sql`: bài tập mỗi ngày và chuỗi ngày học.
12. `2026-12-23_user_jlpt_level.sql`: cấp JLPT của người học và của từng bài tập mỗi ngày; chạy trước khi triển khai code mới.
13. `2026-12-24_gem.sql`: sổ GEM và đồ đã mua ở cửa hàng; chạy trước khi triển khai code mới.
14. `2026-12-24_listening_videos.sql`: video của trang Nghe qua video.
15. `2026-12-24_listening_videos_levels.sql`: một video có thể hợp với nhiều cấp JLPT; chạy trước khi triển khai code mới.

Mỗi lệnh `ALTER TABLE ... ADD COLUMN` chỉ chạy một lần; hãy sao lưu database trước khi chạy migration trên production. Kết nối dùng múi giờ `+07:00`.

## Kho đề JLPT

**Nơi lưu tệp.** Có đủ bốn biến `R2_*` thì PDF, ảnh và bản nghe được lưu trên Cloudflare R2 tại `<MYSQL_DBNAME>/<mã đề>/<sha256>`; máy chủ kiểm tra quyền rồi chuyển hướng sang liên kết có chữ ký (hết hạn sau 6 giờ), nên bucket không cần công khai. CORS của bucket cần cho phép `GET` từ địa chỉ website. Không có R2 thì tệp lưu trên ổ đĩa (`JLPT_STORAGE_DIR`); trên Vercel kho đề sẽ tắt nếu thiếu R2, phần còn lại của web vẫn chạy.

**Soạn đề (chỉ trên máy cục bộ).** Công cụ trong **Quản trị → Kho đề JLPT** gọi `scripts/jlpt/scan.py` để nhận dạng chữ trên PDF, nén ảnh sang WebP và mã hóa bản nghe MP3 sang M4A bằng FFmpeg. Cần:

- Python 3 với `pymupdf`, `opencv-python`, `numpy`, `pillow`, `pyyaml` và bộ OCR dựa trên NDLOCR (mô hình ONNX DEIM + PARSeq) đặt tại `JLPT_OCR_HOME`.
- FFmpeg.
- Các biến `JLPT_OCR_*` ở trên.

Quy trình đề xuất: chạy web cục bộ trỏ tới cùng database và R2 với production, soạn và công khai đề ở máy, người học dùng đề trên bản Vercel. Vercel còn giới hạn mỗi request gửi lên 4,5 MB nên không phù hợp để tải tài liệu nguồn.

**Script hỗ trợ:**

```bash
node scripts/jlpt/upload-r2.js [--db <tên database>]   # Đẩy tệp từ data/jlpt lên R2, chạy lại an toàn
node scripts/jlpt/recompute.js [--write] [--exam <id>] # Tính lại gạch chân bằng bộ quét hiện tại (mặc định chạy thử)
```

## Kiểm thử

```bash
npm test     # node --test test/*.test.js
```

Test Node cần `TOKEN_SECRET` trong môi trường (lấy từ `.env`). Một số test kiểm tra trực tiếp nội dung mã nguồn và CSS, nên khi đổi giao diện có thể phải cập nhật test tương ứng.

Test Python của bộ quét JLPT (cần các thư viện Python ở trên):

```bash
python -m unittest discover -s test -p "test_*.py"
```

Các file `test/*LocalSmoke.js` và `test/aiExpansionHttpLive.js` là smoke test gọi database hoặc API thật, chạy riêng bằng `node test/<tên file>` khi cần.

## Triển khai lên Vercel

`vercel.json` build `server.js` bằng `@vercel/node` cho mọi `/api/*`, phục vụ `public/` và `sounds/` dạng tĩnh, và đặt Vercel Cron gọi `/api/rss-news/cron` lúc 02:15 UTC mỗi ngày để đồng bộ tin tức và kiểm tra lại video. `.vercelignore` loại tài liệu, test, dữ liệu đề và công cụ phát triển khỏi bản deploy.

1. Import repository vào Vercel.
2. Khai báo biến môi trường: nhóm bắt buộc, các key tính năng cần dùng, `CRON_SECRET`, `AI_SENSEI_ALLOW_EXTERNAL_INTENT_CLASSIFICATION=true` và bốn biến `R2_*` nếu dùng kho đề. Không cần các biến `JLPT_OCR_*`, `JLPT_FFMPEG`, `JLPT_STORAGE_DIR`.
3. Bảo đảm database cho phép kết nối từ Vercel và đặt `MYSQL_REQUIRE_SSL=true` với TiDB Cloud. Bật **Automatically expose System Environment Variables** để `/api/version` có mã commit; nếu API này trả `local` thì nút Cập nhật không bao giờ hiện.
4. Chạy các migration còn thiếu trên database production trước khi deploy mã mới.
5. Deploy, rồi kiểm tra: đăng nhập thường và Google, tải lại trang (refresh token), OTP đăng ký, tra từ, phát âm, AI Sensei, ôn tập và một đề JLPT công khai.

Chạy trên máy chủ Node thông thường: `npm ci --omit=dev && node server.js`, có thể đặt Nginx phía trước; khi đó tin tức tự đồng bộ mỗi 15 phút, không cần cron.

## Tổng quan API

Mọi API riêng tư nhận `Authorization: Bearer <access_token>`. Các API dùng cookie phiên yêu cầu header `X-Nihongo-Session: 1` và kiểm tra origin.

| Nhóm | Tiền tố | Ghi chú |
| --- | --- | --- |
| Xác thực, hồ sơ | `/api/auth` | `send-otp`, `register`, `login`, `google`, `refresh-token`, `logout`, `me`, `profile`, `avatars/:id`, `account`, `report`, `settings` |
| Từ điển | `/api/dictionary` | `search` (đăng nhập không bắt buộc), `suggest`, `recommendations`, bình luận và đề xuất nghĩa |
| AI | `/api/ai` | `ask`, `translate`, `actions/pending`, `actions/:id/confirm|cancel|download` (cần đăng nhập) |
| Bộ thẻ | `/api/flashcard-sets` | CRUD bộ thẻ, `:id/cards` (`?order=study&filter=`), `:id/visibility`, `:id/progress` |
| Thẻ | `/api/flashcards` | `due` (thẻ đến hạn), `:cardId/reviews` (SM-2), `:cardId/reviews/latest` (chấm lại), `:cardId/progress`, `:cardId/star` |
| Bộ thẻ công khai | `/api/public-flashcard-sets` | Khám phá, `:id/copies`, `:id/reports` |
| Báo lỗi | `/api/bug-reports` | Báo lỗi kèm ảnh chụp màn hình |
| Thư mục | `/api/folders` | CRUD thư mục và gắn bộ thẻ |
| Lịch sử, minigame | `/api/search-history`, `/api/minigames` | Lịch sử tra cứu, điểm và bảng xếp hạng ghép thẻ |
| Tin tức | `/api/rss-news` | Danh sách, bài đọc, `refresh`, `discover`, `cron` |
| Đề JLPT công khai | `/api/jlpt-exams` | Danh sách, chi tiết, chấm bài, tệp media |
| Phát âm | `/api/tts` | `GET ?text=` trả MP3 |
| Phiên bản | `/api/version` | Mã commit của bản đang chạy, để app đang mở biết có bản mới |
| Nghe qua video | `/api/videos` | Danh sách video đang xem được |
| Quản trị | `/api/admin` | Cần `role = 'admin'`: thống kê, người dùng, bộ thẻ, bộ công khai, đề xuất, từ vựng AI, từ vựng, cài đặt, `videos`, `jlpt-exams`, `jlpt-import` |

Đường dẫn cũ của bộ thẻ, thẻ và lịch sử (`/api/history`, `/api/flashcards/create-set`, `/api/flashcards/set/:id/...`, `/api/flashcards/public`...) vẫn chạy cho app đang mở sẵn. Mỗi lượt gọi ghi một dòng `[api-cu]` vào log; khi không còn dòng nào thì xóa được.

Các endpoint đăng nhập, OTP, báo cáo, AI, tra từ bằng Gemini và phát âm có giới hạn tần suất.

## Bảo mật

- Không commit `.env`, `credentials.json` hay bất kỳ key nào; `.gitignore` đã chặn các mẫu phổ biến. Nếu lỡ đưa key lên Git, hãy thu hồi và tạo key mới.
- Gmail cần bật xác minh hai bước và dùng App Password riêng.
- Backend chỉ lưu SHA-256 của refresh token; cookie refresh chỉ gửi cho `/api/auth`. OTP lưu dạng băm, hết hạn sau 5 phút, khóa sau 5 lần sai.
- HTML do người dùng nhập (thẻ, Markdown của AI, bài báo) được làm sạch bằng DOMPurify trước khi hiển thị.
- Ảnh đại diện được giải mã và mã hóa lại thành WebP; tệp đề JLPT chỉ phục vụ qua kiểm tra quyền.
- Body JSON giới hạn 4,5 MB. `cors()` hiện mở cho mọi origin.

## Ghi công

- Bộ nhận diện viết tay chuyển đổi từ [KanjiCanvas](https://github.com/asdfjkl/kanjicanvas/tree/a9214105f156def3b96930e5fcf10b7652b7a1f7) theo [giấy phép MIT](public/handwriting/LICENSE-kanjicanvas.txt). Tái tạo tệp đóng gói: `node scripts/build-handwriting-assets.mjs <thư mục mã nguồn KanjiCanvas>`.
- Font Lora theo giấy phép SIL OFL (`public/Global/fonts/OFL-Lora.txt`).
- Nét chữ trên biển hiệu trong tranh phố lấy từ font RocknRoll One và Kaisei Tokumin, giấy phép SIL OFL (`scripts/city-art/OFL-glyphs.txt`).
- Bài NHK News Web Easy © NHK (qua NHK Easier). Nội dung Digital Agency Japan theo PDL 1.0; nội dung MEXT theo điều khoản sử dụng của MEXT (tương thích PDL 1.0 và CC BY 4.0).
- Ảnh minh họa trang đọc báo (CC0, Wikimedia Commons): [ga Tokyo – Procrastinator acc](https://commons.wikimedia.org/wiki/File:Tokyo_station_night.jpg), [phố Tokyo – Levi Clancy](https://commons.wikimedia.org/wiki/File:Street_views_in_Tokyo.jpg), [đường chân trời Tokyo – ╬ಠ益ಠ)](https://commons.wikimedia.org/wiki/File:2015-01-17_Skyline_in_Tokyo.jpg).
