# Nihongo Web — Nền tảng học tiếng Nhật tích hợp AI

Nihongo Web là ứng dụng web học tiếng Nhật toàn diện dành cho người học Việt Nam. Dự án kết hợp từ điển Nhật–Việt, trợ lý AI, dịch thuật, flashcard (thẻ 3D, học thông minh, luyện nghe), luyện tập, trò chơi ghép thẻ và đọc báo tiếng Nhật trong cùng một giao diện. Hệ thống cũng cung cấp trang quản trị để quản lý người dùng, học phần, kho từ vựng và các nội dung do cộng đồng hoặc AI đề xuất.

> Dự án được xây dựng theo mô hình full-stack JavaScript: giao diện HTML/CSS/JavaScript thuần, máy chủ Node.js/Express và cơ sở dữ liệu MySQL/TiDB.

## Trải nghiệm trực tuyến

Website đã được triển khai trên Vercel và có thể trải nghiệm tại:

### [Mở Nihongo Web](https://study-nihongo-web.vercel.app/)

## Nội dung

- [Tính năng chính](#tính-năng-chính)
- [Giao diện dùng chung](#giao-diện-dùng-chung)
- [Công nghệ sử dụng](#công-nghệ-sử-dụng)
- [Kiến trúc hệ thống](#kiến-trúc-hệ-thống)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)
- [Cài đặt và chạy cục bộ](#cài-đặt-và-chạy-cục-bộ)
- [Cấu hình môi trường](#cấu-hình-môi-trường)
- [Cơ sở dữ liệu](#cơ-sở-dữ-liệu)
- [Tài khoản và phân quyền](#tài-khoản-và-phân-quyền)
- [Tổng quan API](#tổng-quan-api)
- [Triển khai](#triển-khai)
- [Bảo mật và lưu ý vận hành](#bảo-mật-và-lưu-ý-vận-hành)
- [Tình trạng kiểm thử](#tình-trạng-kiểm-thử)

## Tính năng chính

### Tra cứu và học từ vựng

- Tìm từ theo chữ Nhật, cách đọc, mã từ vựng hoặc nội dung gần đúng.
- Gợi ý từ khóa theo thời gian thực từ kho dữ liệu SQL.
- Viết từng chữ kanji, hiragana hoặc katakana bằng chuột, bút hoặc cảm ứng. Chọn chữ gợi ý để ghép trong ô tra cứu, rồi bấm **Xong** và tra như bình thường. Bộ nhận diện chạy trong Web Worker và tải mẫu khi mở bảng viết tay. Nét vẽ được xử lý trong trình duyệt.
- Hiển thị chữ Nhật, cách đọc (furigana), loại từ và nghĩa tiếng Việt.
- Tự động bổ sung nghĩa tiếng Việt khi bản ghi mới chỉ có nghĩa tiếng Anh.
- Khi bản ghi thiếu dữ liệu từ điển, Gemini tra trực tiếp từ tiếng Nhật và bổ sung Hán–Việt, JLPT, loại từ, ví dụ, từ đồng nghĩa và từ trái nghĩa theo từng nghĩa.
- Các từ đồng nghĩa và trái nghĩa trên kết quả tra cứu là nút tương tác; nhấn vào sẽ tra cứu ngay từ đó bằng cùng luồng từ điển.
- Nếu từ chưa có trong cơ sở dữ liệu, hệ thống dùng Gemini để dịch Nhật–Việt hoặc Việt–Nhật.
- Lưu lịch sử và số lần tra cứu đối với người dùng đã đăng nhập; khách vẫn có lịch sử cục bộ trên trình duyệt. Trang lịch sử hỗ trợ xem đầy đủ, xóa từng mục và xóa tất cả.
- Cho phép bình luận về từ vựng và gửi đề xuất nghĩa mới để quản trị viên xét duyệt.
- Phát âm tiếng Nhật và tiếng Việt bằng Web Speech API; nút nghe ẩn tự động nếu trình duyệt không có giọng tương ứng.

Bộ đối sánh và mẫu viết tay được chuyển đổi từ [KanjiCanvas](https://github.com/asdfjkl/kanjicanvas/tree/a9214105f156def3b96930e5fcf10b7652b7a1f7) theo [giấy phép MIT](public/handwriting/LICENSE-kanjicanvas.txt). Để tái tạo các tệp đóng gói, giải nén mã nguồn tại commit trên và chạy `node scripts/build-handwriting-assets.mjs <thư-mục-đã-giải-nén>`.

### AI Sensei và dịch thuật

- Trò chuyện với trợ lý AI chuyên hỗ trợ học tiếng Nhật; giao diện yêu cầu đăng nhập; câu trả lời được render Markdown (tiêu đề, danh sách, đoạn mã).
- Dịch hai chiều giữa tiếng Nhật, tiếng Việt và tiếng Anh; đảo chiều ngôn ngữ một nút; giới hạn khoảng 2000 ký tự mỗi lần dịch.
- Nghe phát âm khung nguồn và khung đích khi giọng TTS tương ứng khả dụng.
- Ưu tiên trả kết quả từ cơ sở dữ liệu khi dịch một từ đơn để giảm số lần gọi AI.
- Dùng Gemini cho câu, đoạn văn hoặc từ chưa có trong kho dữ liệu.
- Luân phiên tối đa 5 API key dịch thuật và tự động dùng key chính khi key phụ chưa được cấu hình.
- Từ vựng mới do AI tạo có thể được đưa vào hàng chờ để quản trị viên kiểm duyệt trước khi nhập kho chính.

### Flashcard và quản lý học phần

- Tạo, xem, sửa, sao chép và xóa bộ thẻ cá nhân.
- Tìm kiếm bộ thẻ theo tiêu đề; sắp xếp theo mới nhất, cũ nhất hoặc tên A–Z / Z–A.
- Tạo thẻ thủ công, dán nhanh văn bản phân tách bằng Tab/dấu phẩy, hoặc nhập hàng loạt từ `.txt`, `.csv`, `.xls`, `.xlsx`.
- Kéo-thả nhiều tệp, nhận diện tiêu đề cột, gộp thành một học phần hoặc tách thành nhiều học phần; xem trước mặt trước/sau trước khi lưu.
- Sắp xếp lại thứ tự thẻ (SortableJS), đổi mặt thuật ngữ/định nghĩa và chỉnh sửa nội dung HTML của thẻ; có thể nhập thêm Excel khi đang sửa.
- Trên điện thoại, thao tác bộ thẻ (xem, sửa, xóa) mở bằng bottom sheet.
- Tổ chức các bộ thẻ vào thư mục cá nhân; tạo thư mục từ sidebar; thêm/gỡ học phần khỏi thư mục.
- Gửi báo cáo lỗi kèm ảnh chụp màn hình (html2canvas) qua email.

#### Chế độ Thẻ ghi nhớ (flashcard 3D)

- Lật thẻ bằng chuột, chạm hoặc phím cách; vuốt/phím mũi tên để đánh dấu chưa thuộc hoặc đã thuộc.
- Phát âm mặt tiếng Nhật, gắn sao, hoàn tác thẻ trước (Backspace).
- Lọc thẻ theo tất cả / đang học / đã biết / đã gắn sao.
- Theo dõi tiến độ với bộ đếm đang học / đã biết; lưu vị trí thẻ và cho phép đặt lại tiến độ cả bộ.

#### Chế độ Học thông minh

- Ôn theo lô nhỏ (mặc định 7 thẻ), có chuỗi đúng liên tiếp và thanh tiến trình phân đoạn.
- Chọn dạng câu hỏi: trắc nghiệm, tự luận hoặc trộn lẫn; ghi nhớ lựa chọn trên trình duyệt.
- Đổi thứ tự học tuần tự hoặc xáo trộn trong phiên.
- Câu tự luận tiếng Nhật dùng **sắp xếp ký tự**: kéo-thả grapheme vào ô đáp án, có ký tự nhiễu lấy từ các thẻ khác, gợi ý và thông báo hỗ trợ trình đọc màn hình.
- Lặp lại thẻ sai theo khoảng cách (spaced repetition) trong phiên; đồng bộ trạng thái đã thuộc với máy chủ.

#### Chế độ Luyện nghe

- Chỉ dùng TTS lúc chạy, không lưu file âm thanh hay trường audio trên database.
- Hai dạng câu: nghe tiếng Nhật chọn nghĩa, hoặc đọc nghĩa chọn đáp án âm thanh.
- Cần ít nhất bốn thẻ có cả tiếng Nhật và nghĩa để tạo đáp án nhiễu.
- Nghe lại câu hỏi/đáp án, phản hồi đúng/sai, tự chuyển câu khi trả lời đúng, luyện lại câu sai, học lại từ đầu hoặc thoát về danh sách bộ thẻ.

### Minigame ghép thẻ

- Chọn bộ thẻ và nhóm thẻ muốn luyện: tất cả, đang học, đã biết hoặc đã gắn sao.
- Chọn quy mô bàn (6, 8, 10, 12 hoặc 15 cặp), tạm dừng, đặt lại và quay lại phần cài đặt.
- Lưu điểm cùng thời gian hoàn thành; có hiệu ứng âm thanh phản hồi khi cấu hình `/sounds`.
- Hiển thị bảng xếp hạng (top 5) theo từng bộ thẻ.

### Luyện đọc tin tức Nhật Bản

- Nội dung N5–N4 từ NHK Easier/NHK Easy, có cơ chế nguồn dự phòng.
- Nội dung N3–N1 từ GNews theo các chủ đề giải trí, kinh doanh, xã hội và công nghệ.
- Lưới bài viết, phân trang (5 bài mỗi trang) và modal chi tiết.
- Giữ furigana (`ruby`/`rt`) khi nguồn cung cấp; làm sạch HTML không an toàn trước khi hiển thị.
- Hiển thị hình ảnh, ngày đăng, liên kết bài gốc và audio khi nguồn tin cung cấp.

### Tài khoản người dùng

- Đăng ký bằng email với OTP có thời hạn 5 phút.
- Đăng nhập bằng tên người dùng/mật khẩu hoặc Google Identity.
- Access token ở bộ nhớ của tab trong 15 phút. Refresh token ở cookie bảo mật, được xoay vòng trong phiên tối đa 7 ngày.
- Xem và cập nhật hồ sơ, tên hiển thị, mật khẩu (tài khoản thường) và ảnh đại diện (chọn file hoặc kéo-thả).
- Email chỉ đọc; hiển thị ngày tham gia.
- Đăng xuất, gửi báo cáo/góp ý theo phân loại và xác thực lại trước khi xóa tài khoản. Đổi mật khẩu thu hồi mọi phiên của tài khoản.

### Trang quản trị

- Thống kê số người dùng, số bộ thẻ, lượt tìm kiếm và từ khóa phổ biến.
- Xem, sửa vai trò hoặc xóa người dùng.
- Xem và xóa các bộ flashcard trong hệ thống.
- Duyệt hoặc từ chối đề xuất nghĩa của cộng đồng (có badge số lượng chờ duyệt).
- Duyệt, chỉnh sửa hoặc từ chối từ vựng do AI tạo.
- Thêm, tìm kiếm, phân trang, sửa và xóa kho từ vựng.
- Cập nhật các liên kết GitHub, Facebook, website (và Gmail nếu được cấu hình) hiển thị ở trang giới thiệu.

## Giao diện dùng chung

- Header, sidebar, modal đăng nhập/đăng ký, Google Identity, toast và hộp xác nhận được gắn từ `public/Global/global-utils.js` trên mọi trang.
- Sidebar nhóm **Góc Ôn Luyện** (thẻ ghi nhớ, ghép thẻ, đọc báo), danh sách thư mục, liên kết quản trị (chỉ hiện với `admin`), báo cáo và giới thiệu.
- Giao diện theo hướng mobile-first; quy tắc bắt buộc nằm trong `RESPONSIVE_UI_CODING_RULES.md`.

## Công nghệ sử dụng

| Thành phần | Công nghệ |
| --- | --- |
| Frontend | HTML5, CSS3, JavaScript thuần |
| Backend | Node.js, Express 5 |
| Cơ sở dữ liệu | MySQL/TiDB qua `mysql2` connection pool |
| AI | Google Gemini qua `@google/generative-ai` |
| Xác thực | JWT, refresh token, `bcrypt`, Google OAuth 2.0 (`google-auth-library`) |
| Email | Nodemailer và Gmail SMTP |
| Tin tức | RSS của NHK Easier, NHK ONE, Digital Agency Japan và Bộ Giáo dục Nhật Bản (文部科学省). GNews tùy cấu hình |
| Nhập dữ liệu | SheetJS (CDN) cho Excel/CSV/TXT |
| Giao diện | Google Fonts (Inter, Noto Sans JP), Font Awesome 6 |
| Thư viện trình duyệt | SortableJS, html2canvas, marked (Markdown cho AI Sensei) |
| Phát âm | Web Speech API (`speechSynthesis`), ẩn nút khi thiếu giọng `ja`/`vi` |
| Triển khai | Vercel (`@vercel/node`, static `public/` và `sounds/`) |

Frontend không dùng framework hay bước build. Toàn bộ tài nguyên trong `public/` được Express phục vụ trực tiếp.

## Kiến trúc hệ thống

```mermaid
flowchart LR
    U[Trình duyệt người dùng] -->|HTML/CSS/JavaScript| P[Express static server]
    U -->|REST /api/*| R[Express routes]
    R --> M[Validation / JWT / Admin middleware]
    M --> C[Controllers]
    C --> DB[(MySQL hoặc TiDB)]
    C --> AI[Google Gemini]
    C --> MAIL[Gmail SMTP]
    C --> NEWS[NHK / GNews]
    U --> OAUTH[Google Identity Services]
    U --> TTS[Web Speech API]
```

Luồng xử lý backend được tách theo trách nhiệm:

1. `server.js` cấu hình Express, middleware dùng chung, static files và gắn các nhóm route.
2. `routes/` khai báo endpoint và quyền truy cập.
3. `middleware/` làm sạch dữ liệu đầu vào, xác minh JWT và kiểm tra vai trò admin.
4. `controllers/` xử lý nghiệp vụ, truy vấn database và kết nối dịch vụ bên ngoài.
5. `public/` chứa toàn bộ giao diện và logic phía trình duyệt.

## Cấu trúc thư mục

```text
TestStudyWeb/
├── config/
│   └── db.js                       # Pool kết nối MySQL/TiDB
├── controllers/                    # Nghiệp vụ cho từng module
│   ├── adminController.js
│   ├── aiController.js
│   ├── authController.js
│   ├── dictionaryController.js
│   ├── flashcardController.js
│   ├── folderController.js
│   ├── historyController.js
│   ├── minigameController.js
│   └── rssController.js
├── middleware/
│   ├── adminMiddleware.js          # Kiểm tra vai trò quản trị
│   ├── authMiddleware.js           # Xác minh Bearer JWT
│   └── validationMiddleware.js     # Trim, lọc XSS, giới hạn đầu vào
├── routes/                         # REST API routes
├── public/
│   ├── index.html                  # Trang tra cứu chính
│   ├── Global/                     # CSS và tiện ích dùng chung
│   ├── AboutUI/                    # Trang giới thiệu
│   ├── AdminUI/                    # Trang quản trị
│   ├── AIUI/                       # AI Sensei
│   ├── FlashCard/                  # Tạo, quản lý, thẻ 3D, học thông minh, luyện nghe
│   │   ├── flashcard.html/.js/.css
│   │   ├── creator.html/.js/.css
│   │   ├── learn.js/.css           # Học thông minh (trắc nghiệm / tự luận / trộn)
│   │   ├── arrangement.js          # Sắp xếp ký tự tiếng Nhật
│   │   └── listening.js/.css       # Luyện nghe bằng TTS
│   ├── HistoryUI/                  # Lịch sử tìm kiếm
│   ├── MatchGame/                  # Minigame ghép thẻ
│   ├── ProfileUI/                  # Hồ sơ cá nhân
│   ├── ReportUI/                   # Báo cáo và góp ý
│   ├── RssNews/                    # Luyện đọc báo Nhật
│   ├── TranslateUI/                # Dịch thuật AI
│   └── uploads/avatars/            # Ảnh đại diện được phục vụ công khai
├── sounds/                         # Âm thanh phản hồi của trò chơi (phục vụ tại /sounds)
├── RESPONSIVE_UI_CODING_RULES.md   # Quy tắc giao diện mobile-first
├── server.js                       # Điểm khởi chạy ứng dụng
├── vercel.json                     # Cấu hình triển khai Vercel
├── package.json
└── README.md
```

## Cài đặt và chạy cục bộ

### Yêu cầu

- Node.js 20.9 trở lên để hỗ trợ Sharp, thư viện xử lý ảnh đại diện.
- npm.
- MySQL 8+ hoặc một cụm TiDB tương thích MySQL.
- Các khóa dịch vụ cần thiết cho những tính năng muốn sử dụng.

### Các bước thực hiện

```bash
# 1. Cài thư viện
npm install

# 2. Tạo file cấu hình rồi điền các biến ở mục bên dưới
# Windows PowerShell
New-Item .env -ItemType File

# 3. Áp dụng migrations/2026-11-22_auth_sessions.sql vào database đã có bảng users.
# 4. Sau khi cấu hình database và biến môi trường, chạy server
node server.js
```

Sau đó mở `http://localhost:3000`.

> Repository hiện chưa có file `.env.example`. Hãy tự tạo `.env` theo mẫu trong mục tiếp theo. File `.env` đã được khai báo trong `.gitignore` và không được đưa lên Git.

## Cấu hình môi trường

Tạo file `.env` tại thư mục gốc:

```dotenv
# Server (không bắt buộc, mặc định 3000)
PORT=3000

# MySQL / TiDB
MYSQL_HOST=localhost
MYSQL_PORT=3306
MYSQL_USERNAME=root
MYSQL_PASSWORD=your_database_password
MYSQL_DBNAME=nihongo_web
MYSQL_REQUIRE_SSL=false

# JWT
TOKEN_SECRET=replace_with_a_long_random_secret

# Google Identity
GOOGLE_CLIENT_ID=your_google_oauth_client_id

# Gmail SMTP: dùng App Password, không dùng mật khẩu Gmail thông thường
MY_EMAIL=your_account@gmail.com
MY_EMAIL_PASSWORD=your_gmail_app_password

# AI Sensei (xoay vòng tối đa 5 key)
GEMINIAPIKEY_AISENSEI_1=optional_aisensei_key_1
GEMINIAPIKEY_AISENSEI_2=optional_aisensei_key_2
GEMINIAPIKEY_AISENSEI_3=optional_aisensei_key_3
GEMINIAPIKEY_AISENSEI_4=optional_aisensei_key_4
GEMINIAPIKEY_AISENSEI_5=optional_aisensei_key_5

# AI tra cứu từ điển (xoay vòng tối đa 5 key)
GEMINIAPIKEY_SEARCH_1=optional_search_key_1
GEMINIAPIKEY_SEARCH_2=optional_search_key_2
GEMINIAPIKEY_SEARCH_3=optional_search_key_3
GEMINIAPIKEY_SEARCH_4=optional_search_key_4
GEMINIAPIKEY_SEARCH_5=optional_search_key_5

# AI dịch thuật (xoay vòng tối đa 5 key)
GEMINIAPIKEY_TRANSLATE_1=optional_translate_key_1
GEMINIAPIKEY_TRANSLATE_2=optional_translate_key_2
GEMINIAPIKEY_TRANSLATE_3=optional_translate_key_3
GEMINIAPIKEY_TRANSLATE_4=optional_translate_key_4
GEMINIAPIKEY_TRANSLATE_5=optional_translate_key_5

# Tìm thêm và đồng bộ tiêu đề qua GNews (tùy chọn)
GNEWS_API_KEY=your_gnews_api_key

# Xác thực lịch đồng bộ với Vercel Cron (tùy chọn trên máy cục bộ)
CRON_SECRET=your_random_cron_secret

# Phát âm tiếng Nhật bằng Azure Speech gói F0 (tùy chọn, thiếu thì dùng Web Speech)
AZURE_SPEECH_KEY=your_azure_speech_key
AZURE_SPEECH_REGION=japaneast
```

| Biến | Bắt buộc | Mục đích |
| --- | --- | --- |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USERNAME`, `MYSQL_PASSWORD`, `MYSQL_DBNAME` | Có | Kết nối cơ sở dữ liệu |
| `MYSQL_REQUIRE_SSL` | Có khi dùng cloud | Đặt `true` để bật TLS 1.2 cho TiDB/cloud database |
| `TOKEN_SECRET` | Có | Ký và kiểm tra access token JWT |
| `AUTH_PUBLIC_ORIGIN` | Khi chạy qua reverse proxy riêng kết thúc TLS | Origin HTTPS công khai chính xác, ví dụ `https://study.example.com`, không có dấu gạch chéo cuối |
| `GOOGLE_CLIENT_ID` | Khi dùng Google Login | Xác minh Google ID token và cung cấp Client ID cho frontend |
| `MY_EMAIL`, `MY_EMAIL_PASSWORD` | Khi dùng OTP/báo cáo | Gửi OTP, góp ý và báo cáo lỗi qua Gmail |
| `GEMINIAPIKEY_AISENSEI_1..5` | Khi dùng AI Sensei | Các key Gemini được luân phiên cho hội thoại AI Sensei |
| `GEMINIAPIKEY_SEARCH_1..5` | Khi tra cứu từ | Các key Gemini được luân phiên cho tra cứu và bổ sung dữ liệu từ vựng |
| `GEMINIAPIKEY_TRANSLATE_1..5` | Khi dùng dịch thuật | Các key Gemini được luân phiên cho dịch Nhật/Việt/Anh |
| `GNEWS_API_KEY` | Khi dùng GNews | Đồng bộ tiêu đề và tìm thêm bài tiếng Nhật theo từ khóa |
| `CRON_SECRET` | Khi chạy Vercel Cron | Kiểm tra Bearer token của `/api/rss-news/cron` |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | Khi lưu kho đề JLPT trên R2 (bắt buộc trên Vercel) | Tài khoản, khóa Object Read & Write và tên bucket Cloudflare R2 |
| `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION` | Khi dùng giọng Azure | Key và vùng (ví dụ `japaneast`) của tài nguyên Speech gói F0 cho `/api/tts` |

### Phát âm tiếng Nhật

Chủ bộ thẻ có thể **công khai** một bộ từ menu Thao tác trong danh sách bộ thẻ. Trang [Khám phá bộ thẻ](public/FlashCard/explore.html) liệt kê các bộ công khai (tìm theo tên, sắp theo mới đăng hoặc lượt lưu); ai cũng xem và học thử được, còn người đã đăng nhập có thể lưu một bản sao về thư viện của mình để theo dõi tiến độ và ôn theo lịch. Bản sao là bản chụp lúc lưu, không đổi theo bộ gốc. Áp dụng [migration bộ thẻ công khai](migrations/2026-12-04_public_flashcard_sets.sql) trước khi triển khai; mọi bộ hiện có vẫn ở chế độ riêng tư. Người học có thể **báo cáo** một bộ công khai (mỗi người một lần); quản trị viên xử lý ở tab **Bộ thẻ công khai** trong trang Admin: gỡ công khai (bộ về riêng tư, không xóa dữ liệu, chủ bộ không tự công khai lại được), bỏ qua báo cáo hoặc cho phép công khai lại. Áp dụng thêm [migration báo cáo](migrations/2026-12-05_flashcard_set_reports.sql).

Trang [Ôn tập hôm nay](public/FlashCard/review.html) hẹn lịch ôn lại từng thẻ theo thuật toán SM-2: chọn Quên, Khó, Nhớ hoặc Dễ thì thẻ được hẹn lại sau 10 phút đến vài năm. Thẻ vào lịch ôn từ lần đầu được quẹt trong bộ thẻ, và trang Thẻ ghi nhớ hiện số thẻ đến hạn mỗi ngày. Áp dụng [migration ôn tập](migrations/2026-12-02_flashcard_review.sql) trước khi triển khai; migration này cũng xếp lịch cho các thẻ đã học trước đó.

Phần Nghe hiểu của đề JLPT dùng được **một tệp nghe cho mỗi câu**: ở bước Hoàn tất, chọn các tệp hoặc cả thư mục có tên dạng `Mondai_01_Cau_02.mp3`; tệp được gắn vào đúng câu. Các Mondai không in câu hỏi trên đề (ví dụ N3: Mondai 3 có 3 câu, Mondai 5 có 9 câu) được tự tạo khi quét tới phần Nghe, theo bảng cấu trúc phần Nghe của N1–N5 trong `public/AdminUI/jlpt-compose.js`; nút "Thêm câu chỉ có trong bản nghe" bổ sung cho đề đã lưu. Khi ôn, mỗi câu phát tệp của chính nó; khi thi thử, tệp của câu tự phát một lần rồi sau 12 giây chuyển sang câu tiếp. Đề cũ dùng một tệp nghe chung vẫn chạy như trước. Mỗi câu còn có ô **Giải thích đáp án** do người soạn tự nhập; người học chỉ thấy sau khi câu được chấm. Hai phần này lưu trong dữ liệu đề, không cần migration.

Mọi nút phát âm tiếng Nhật (flashcard, luyện nghe, tra từ, trang Dịch) gọi `GET /api/tts?text=…`, dùng giọng Azure `ja-JP-NanamiNeural`. Áp dụng [migration phát âm](migrations/2026-11-27_tts_cache.sql) trước khi bật key.

- Mỗi đoạn tối đa 500 ký tự chỉ được tổng hợp một lần. Bản MP3 lưu trong bảng `tts_audio` và được trình duyệt/CDN cache lâu dài.
- Bảng `tts_usage` đếm ký tự theo tháng UTC (kanji tính 2 như cách Azure tính phí). Máy chủ dừng gọi Azure ở 490.000 ký tự để không vượt 0,5 triệu ký tự miễn phí của gói F0.
- Khi hết hạn mức, chưa cấu hình key, Azure từ chối hoặc mạng lỗi, trang tự phát bằng Web Speech của trình duyệt và thử lại Azure sau một phút. Sang tháng mới, bộ đếm bắt đầu từ 0 nên Azure tự được ưu tiên lại.
- Văn bản dài hơn 500 ký tự và tiếng Việt luôn dùng Web Speech.
- Người học chọn tốc độ đọc (0,7× / 0,9× / 1×) trong **Menu tài khoản → Cài đặt**. Lựa chọn lưu trên trình duyệt, áp dụng cho cả giọng Azure và Web Speech, và không tốn thêm ký tự vì vẫn dùng chung bản MP3 đã cache.

Một số biến khác như `SPREADSHEET_ID`, `ACC_ADMIN`, `PASS_ADMIN`, `ACC_GUEST` và `PASS_GUEST` có thể tồn tại trong môi trường phát triển cũ nhưng hiện không được mã nguồn runtime sử dụng.

## Cơ sở dữ liệu

Ứng dụng mong đợi các bảng sau:

| Bảng | Vai trò |
| --- | --- |
| `users` | Tài khoản, vai trò, Google ID và đường dẫn avatar |
| `auth_sessions` | Phiên theo thiết bị/trình duyệt, bản băm refresh token, hạn phiên và xác thực Google khi xóa |
| `user_avatars` | Ảnh đại diện đã được mã hóa lại thành WebP |
| `vocabularies` | Kho từ vựng Nhật–Anh–Việt |
| `search_history` | Lịch sử và số lần tra cứu theo người dùng |
| `vocab_comments` | Bình luận tại từng mục từ |
| `vocab_suggestions` | Đề xuất nghĩa chờ quản trị viên duyệt |
| `pending_vocabularies` | Từ vựng do AI tạo và trạng thái kiểm duyệt |
| `flashcard_sets` | Thông tin bộ thẻ của người dùng |
| `flashcards` | Nội dung mặt trước, mặt sau và thứ tự thẻ |
| `user_progress` | Trạng thái đã thuộc/gắn sao của từng thẻ |
| `folders` | Thư mục học phần của người dùng |
| `folder_sets` | Quan hệ nhiều-nhiều giữa thư mục và bộ thẻ |
| `match_scores` | Điểm và thời gian chơi minigame |
| `system_settings` | Liên kết và cấu hình công khai của website |
| `jlpt_exams` | Tên đề, trạng thái duyệt, đoạn đọc, bố cục trang và danh sách tệp đính kèm |
| `jlpt_exam_questions` | Câu hỏi theo thứ tự, phần thi, nhóm, lựa chọn, đáp án và vị trí đối chiếu |
| `reading_news_articles` | Kho bài đọc, nguồn, ngày đăng, chủ đề và phần văn bản được phép hiển thị |
| `reading_news_sync` | Trạng thái và thời điểm đồng bộ riêng của từng nguồn |
| `reading_news_search_cache`, `reading_news_search_limit` | Cache GNews dùng chung và hạn mức gọi API |

Các quan hệ quan trọng:

- Một `user` có nhiều `flashcard_sets`; một bộ thẻ có nhiều `flashcards`.
- `user_progress` liên kết người dùng với từng thẻ và nên có khóa duy nhất `(user_id, card_id)` để hỗ trợ câu lệnh upsert.
- `folder_sets` liên kết `folders` và `flashcard_sets`, nên có khóa duy nhất `(folder_id, set_id)`.
- `search_history` nên có khóa duy nhất `(user_id, search_key)` để cộng dồn lượt tìm kiếm.
- Bình luận, đề xuất, tiến độ và điểm số tham chiếu người dùng hoặc nội dung tương ứng.

Để bật đầy đủ dữ liệu tra cứu mới, chạy lần lượt `migrations/2026-08-26_dictionary_search_metadata.sql` và `migrations/2026-08-26_dictionary_relations.sql`. Hai cột `vocabularies.synonyms` và `vocabularies.antonyms` lưu JSON theo thứ tự nhóm nghĩa; mỗi phần tử quan hệ có `word`, `reading` và `meaning`. Gemini sẽ ghi `[]` cho nhóm không có quan hệ đáng tin cậy để tránh gọi lại không cần thiết.

Dự án chưa kèm một schema SQL hoàn chỉnh để tạo mới toàn bộ database; khi cài mới, cần chuẩn bị các bảng trên trước khi chạy ứng dụng.

### Luyện đọc báo

1. Áp dụng [migration Luyện đọc](migrations/2026-11-24_reading_news.sql) vào MySQL/TiDB của môi trường đích và cài gói Node bằng `npm ci`.
2. Chạy `node server.js` trên máy chủ luôn bật. Tiến trình đồng bộ khi khởi động, rồi kiểm tra nguồn RSS theo chu kỳ 15 phút. Kho bài giữ kết quả lần trước khi nguồn gián đoạn. Đồng bộ tiêu đề GNews chạy tối đa mỗi giờ nếu có API key.
3. Trên Vercel, đặt `CRON_SECRET` trong môi trường Production trước khi deploy. Lịch trong `vercel.json` gọi `GET /api/rss-news/cron` mỗi ngày. Nếu hạ tầng có lịch chạy thường xuyên hơn, gửi `Authorization: Bearer <CRON_SECRET>` tới cùng endpoint. Nút **Đồng bộ tin** dùng chung giới hạn đồng bộ của máy chủ.

Trong trang Luyện đọc, người học có thể tìm bằng từ khóa tiếng Nhật hoặc tên chủ đề tiếng Việt đã hỗ trợ, lọc theo cấp độ gợi ý, chủ đề, nguồn và ngày đăng. Nút **Theo dõi** lưu bộ lọc trên trình duyệt hiện tại. Nếu có `GNEWS_API_KEY`, nút **Tìm thêm qua GNews** truy vấn thêm tin tiếng Nhật theo bộ lọc phù hợp. Máy chủ lưu kết quả tìm 30 phút và giới hạn 40 truy vấn tìm thêm mỗi ngày theo UTC.

Trang có hai mục N5–N4 và N3–N1 với bộ lọc nguồn riêng. Mọi thẻ mở trang đọc của Nihongo. Bài Digital Agency Japan có thể hiển thị toàn văn và ảnh từ trang chính thức theo PDL 1.0. Bài 文部科学省 (thông cáo báo chí và biên bản họp báo bộ trưởng) được trích toàn văn và ảnh bằng `@mozilla/readability` + `linkedom` khi mở lần đầu, theo điều khoản sử dụng của MEXT (tương thích PDL 1.0 và CC BY 4.0), có ghi nguồn và ghi chú đã chỉnh định dạng. Biên bản họp báo chưa đăng sẽ hiển thị như bài chưa có toàn văn và được thử lại sau một giờ. Bài NHK Easier hiển thị toàn văn từng đoạn kèm furigana (bật/tắt được), ảnh và bản nghe khi có, cùng dòng ghi nguồn NHK News Web Easy (© NHK) qua NHK Easier. Toàn văn lấy từ RSS lúc đồng bộ. Bài đồng bộ trước đó chỉ có một đoạn sẽ được tải trang story của NHK Easier ở lần mở đầu (timeout 4 giây) và lưu vào DB cho các lần sau. Nếu tải lỗi, trang hiển thị đoạn trích và thử lại sau một giờ. NHK ONE và GNews hiển thị nội dung xem trước mà nguồn cung cấp. Nút **Mở báo gốc** trong trang đọc dẫn tới bài đầy đủ của nhà xuất bản. Kết quả tìm thêm qua GNews có liên kết đọc riêng, kể cả sau khi cache truy vấn hết hạn.

Ảnh thay thế được ghi **Ảnh minh họa** trên giao diện. Ba ảnh WebP cục bộ dùng ảnh CC0 từ Wikimedia Commons. [Ảnh ga Tokyo của Procrastinator acc](https://commons.wikimedia.org/wiki/File:Tokyo_station_night.jpg), [Ảnh phố Tokyo của Levi Clancy](https://commons.wikimedia.org/wiki/File:Street_views_in_Tokyo.jpg), [Ảnh đường chân trời Tokyo của ╬ಠ益ಠ)](https://commons.wikimedia.org/wiki/File:2015-01-17_Skyline_in_Tokyo.jpg).

### Migration AI Sensei

Trước khi triển khai bản web có thao tác AI Sensei và nhật ký học, áp dụng các migration còn thiếu trên database đích theo thứ tự sau:

1. [Giai đoạn 4](AI_SENSEI_GIAI_DOAN_4_MIGRATION.sql) tạo bảng `ai_action_proposals`.
2. [Giai đoạn 5](AI_SENSEI_GIAI_DOAN_5_MIGRATION.sql) thêm cột `payload_json`.
3. [Bản mở rộng](AI_SENSEI_EXPANSION_MIGRATION.sql) thêm cột `auth_attempts` và tạo bảng `ai_study_events`.

Kiểm tra hai bảng và hai cột bổ sung trước khi deploy. Mỗi lệnh `ADD COLUMN` chỉ cần chạy một lần trên database đích.

### Kho đề JLPT

1. Áp dụng [migration kho đề](migrations/2026-11-23_jlpt_exams.sql) và [migration công khai đề](migrations/2026-11-24_jlpt_publication.sql) vào MySQL của dự án.
2. Cài các gói Node bằng `npm ci`. Phần xử lý PDF dùng cấu hình Python và PyMuPDF của OCR hiện có. Đặt `JLPT_FFMPEG` thành đường dẫn đến tệp thực thi FFmpeg nếu lệnh `ffmpeg` chưa có trong PATH.
3. Mở **Quản trị → Kho đề JLPT → Thêm bộ đề**, quét tài liệu và chọn **Lưu bộ đề**. Danh sách kho đề có liên kết đến chi tiết để xem, chỉnh sửa hoặc xóa.
4. Chọn cấp độ N1–N5, kỳ đề và **Công khai** trong chi tiết, rồi lưu. Các đề hiện có sau migration ở chế độ riêng tư. Trang [Ôn và thi JLPT](public/JLPTUI/jlpt.html) hiển thị đề công khai theo bộ lọc cấp độ, năm và tháng. Chế độ ôn kiểm tra từng câu, còn thi thử chấm khi nộp cả bài. Điểm hiển thị là số câu đúng trên số câu có đáp án.

Mặc định PDF, ảnh và bản nghe lưu trong `data/jlpt/`. Có thể đặt `JLPT_STORAGE_DIR` thành một thư mục trên ổ đĩa lưu lâu dài bên ngoài `public/`. Quản trị viên có quyền tải tài liệu nguồn. Người học truy cập được hình minh họa và bản nghe của đề công khai, và máy chủ trả đáp án khi chấm bài. PDF được tối ưu ảnh bên trong và giữ cấu trúc trang. Ảnh dùng WebP và MP3 được mã hóa lại sang AAC mono trong tệp M4A. Hệ thống giữ bản đầu vào khi bản đã nén lớn hơn, tránh lưu lặp ảnh giống nhau trong một đề và tạo ảnh xem trang khi cần.

Giới hạn tải lên đặt trong `.env`: `JLPT_MAX_SOURCE_MB` cho tài liệu quét (mặc định 50), `JLPT_MAX_AUDIO_MB` cho tệp MP3 (mặc định 300) và `JLPT_MAX_AUDIO_MINUTES` cho thời lượng bản nghe (mặc định 180). Dung lượng lưu của bản nghe theo thời lượng, khoảng 12 MB mỗi giờ, không theo kích thước tệp gốc. Tài liệu nguồn chỉ được gửi lên một lần: máy chủ giữ nó trong `JLPT_STORAGE_DIR/.staging/uploads`, các lượt quét lại, quét vùng và lần lưu đề chỉ gửi mã tệp, còn đề đã lưu được quét vùng thẳng từ kho. Tệp tạm bị xóa sau 24 giờ không dùng, khi lưu đề xong hoặc khi máy chủ khởi động lại (giao diện tự gửi lại tệp khi cần); mỗi admin giữ tối đa 3 tệp và tổng thư mục tạm không vượt `JLPT_UPLOAD_STAGING_MB` (mặc định 2048). Nếu máy chủ chạy sau proxy như nginx, giới hạn kích thước yêu cầu của proxy (`client_max_body_size`) cũng phải lớn hơn các giới hạn này.

Khi sao lưu hoặc chuyển máy, sao lưu cả hai bảng JLPT trong MySQL và thư mục media. Khi không có cấu hình R2, kho đề dùng ổ đĩa của máy chạy Node.

Khi có đủ bốn biến `R2_*`, tệp của đề được đọc và ghi trên Cloudflare R2 thay cho `data/jlpt/`, và kho đề chạy được trên Vercel. Tệp nằm ở `<MYSQL_DBNAME>/<mã đề>/<sha256>`, nên xóa đề ở database này không ảnh hưởng tệp của database khác. Máy chủ kiểm tra quyền rồi chuyển hướng trình duyệt sang liên kết có chữ ký, hết hạn sau 6 giờ; bucket không cần mở công khai. CORS của bucket phải cho phép `GET` từ địa chỉ website để trang Quản trị mở được tệp. Đưa tệp đang có trong `data/jlpt/` lên R2 bằng `node scripts/jlpt/upload-r2.js` (thêm `--db <tên database>` cho database khác). Quét OCR, xử lý PDF và nén MP3 cần Python và FFmpeg nên chạy trên máy cục bộ; Vercel còn giới hạn mỗi yêu cầu gửi lên 4,5 MB.

## Tài khoản và phân quyền

Hệ thống có hai vai trò:

- `user`: tra cứu, dùng AI/dịch thuật, quản lý hồ sơ, flashcard, thư mục, tiến độ, chơi game, bình luận và đóng góp nội dung.
- `admin`: có toàn bộ quyền của người dùng và quyền truy cập `/AdminUI/admin.html` cùng nhóm API `/api/admin/*`.

Để cấp quyền admin cho một tài khoản đã có:

```sql
UPDATE users SET role = 'admin' WHERE id = 1;
```

Các API riêng tư nhận token theo chuẩn:

```http
Authorization: Bearer <access_token>
```

## Tổng quan API

### Xác thực và hồ sơ — `/api/auth`

| Phương thức | Endpoint | Xác thực | Chức năng |
| --- | --- | --- | --- |
| `POST` | `/send-otp` | Không | Gửi OTP đăng ký qua email |
| `POST` | `/register` | Không | Đăng ký bằng email và OTP |
| `POST` | `/login` | Không | Đăng nhập bằng tên người dùng/mật khẩu |
| `POST` | `/google` | Không | Đăng nhập hoặc liên kết tài khoản Google |
| `POST` | `/refresh-token` | Refresh cookie | Xoay refresh cookie và trả access token |
| `POST` | `/logout` | Phiên hiện tại | Thu hồi phiên, xóa refresh cookie |
| `GET` | `/me` | User | Lấy hồ sơ tài khoản |
| `PUT` | `/profile` | User | Cập nhật hồ sơ. Đổi mật khẩu thu hồi mọi phiên của tài khoản |
| `GET` | `/avatars/:id` | Không | Lấy ảnh đại diện WebP |
| `POST` | `/account/delete-challenge` | User | Tạo mã xác thực Google có thời hạn 5 phút, gắn với phiên và tài khoản sẽ xóa |
| `DELETE` | `/account` | User và xác thực lại | Xóa tài khoản và dữ liệu liên quan |
| `POST` | `/report` | User | Gửi báo cáo/góp ý qua email |
| `GET` | `/settings` | Không | Lấy cấu hình công khai của website |

### Từ điển — `/api/dictionary`

| Phương thức | Endpoint | Xác thực | Chức năng |
| --- | --- | --- | --- |
| `GET` | `/search?q=...` | Không bắt buộc | Tra cứu hoặc dịch từ chưa có; có token thì lưu lịch sử |
| `GET` | `/suggest?q=...` | Không | Gợi ý tối đa 8 kết quả |
| `GET` | `/vocab/:vocabId/comments` | Không | Xem bình luận của một từ |
| `POST` | `/vocab/:vocabId/comments` | User | Thêm bình luận |
| `POST` | `/vocab/:vocabId/suggestions` | User | Gửi đề xuất nghĩa |

### AI — `/api/ai`

| Phương thức | Endpoint | Xác thực | Chức năng |
| --- | --- | --- | --- |
| `POST` | `/ask` | Không | Hỏi AI Sensei |
| `POST` | `/translate` | User | Dịch Nhật/Việt/Anh |

### Flashcard — `/api/flashcards`

| Phương thức | Endpoint | Chức năng |
| --- | --- | --- |
| `POST` | `/create-set` | Tạo bộ thẻ |
| `GET` | `/my-sets` | Lấy các bộ thẻ của người dùng |
| `GET` | `/set/:id/study?filter=...` | Lấy thẻ để học, hỗ trợ `all`, `learning`, `known`, `starred` |
| `GET` | `/set/:id/manage` | Lấy toàn bộ thẻ theo thứ tự để chỉnh sửa |
| `PUT` | `/set/:id/edit` | Sửa tiêu đề, nội dung và thứ tự thẻ |
| `DELETE` | `/set/:id` | Xóa bộ thẻ thuộc sở hữu người dùng |
| `POST` | `/update-progress` | Cập nhật trạng thái đã thuộc |
| `POST` | `/star` | Bật/tắt gắn sao |
| `POST` | `/set/:id/reset-progress` | Đặt lại tiến độ bộ thẻ |
| `POST` | `/report-bug` | Gửi báo lỗi kèm screenshot |

Tất cả endpoint flashcard đều yêu cầu đăng nhập.

### Thư mục — `/api/folders`

| Phương thức | Endpoint | Chức năng |
| --- | --- | --- |
| `POST` / `GET` | `/` | Tạo hoặc lấy danh sách thư mục |
| `GET` / `PUT` / `DELETE` | `/:id` | Xem chi tiết, đổi tên hoặc xóa thư mục |
| `POST` | `/:id/sets` | Thêm bộ thẻ vào thư mục |
| `DELETE` | `/:id/sets/:setId` | Gỡ bộ thẻ khỏi thư mục |

Tất cả endpoint thư mục đều yêu cầu đăng nhập và kiểm tra quyền sở hữu.

### Lịch sử và minigame

| Nhóm | Phương thức | Endpoint | Chức năng |
| --- | --- | --- | --- |
| History | `GET` | `/api/history/` | Lấy 30 mục gần nhất |
| History | `GET` | `/api/history/all` | Lấy đầy đủ lịch sử |
| History | `DELETE` | `/api/history/:word` | Xóa một mục |
| History | `DELETE` | `/api/history/all` | Xóa toàn bộ lịch sử |
| Minigame | `POST` | `/api/minigames/match/score` | Lưu kết quả ghép thẻ |
| Minigame | `GET` | `/api/minigames/match/leaderboard/:setId` | Lấy bảng xếp hạng của bộ thẻ |

Các endpoint trên đều yêu cầu đăng nhập.

### Tin tức — `/api/rss-news`

```http
GET /api/rss-news?level=N5-N4
GET /api/rss-news?level=N3-N1&category=technology
```

Endpoint công khai. `category` hỗ trợ `entertainment`, `business`, `nation` và `technology` khi dùng nhóm N3–N1.

### Quản trị — `/api/admin`

Nhóm API này yêu cầu đồng thời JWT hợp lệ và `role = 'admin'`:

- `GET /analytics`: thống kê tổng quan.
- `GET|PUT|DELETE /users[/:id]`: quản lý người dùng.
- `GET /flashcard-sets`, `DELETE /flashcard-sets/:id`: quản lý bộ thẻ.
- `GET /suggestions`, `POST /suggestions/:id/approve|reject`: duyệt góp ý nghĩa.
- `GET /ai-pending`, `PUT|DELETE /ai-pending/:id`: duyệt từ vựng AI.
- `GET|POST /vocabularies`, `PUT|DELETE /vocabularies/:id`: CRUD từ vựng.
- `PUT /settings`: cập nhật cấu hình công khai.

## Triển khai

### Vercel

Dự án đã có `vercel.json`:

- `/api/*` được chuyển đến `server.js` qua `@vercel/node`.
- Các đường dẫn còn lại được phục vụ từ `public/`.

Quy trình cơ bản:

1. Đưa mã nguồn lên Git repository và import dự án vào Vercel.
2. Khai báo toàn bộ biến môi trường cần dùng trong **Project Settings → Environment Variables**.
3. Bảo đảm database cloud chấp nhận kết nối từ môi trường Vercel và bật `MYSQL_REQUIRE_SSL=true` nếu nhà cung cấp yêu cầu.
4. Áp dụng [migration phiên đăng nhập](migrations/2026-11-22_auth_sessions.sql) trước hoặc cùng lần triển khai mã mới. Migration tạo bảng phiên, bảng avatar và xóa giá trị refresh token cũ. Khi chuyển phiên bản, người dùng đang đăng nhập cần đăng nhập lại.
5. Áp dụng [migration OTP và giới hạn tần suất](migrations/2026-12-17_email_otps_rate_limits.sql) trước khi triển khai. Mã OTP đăng ký được lưu (dạng băm) trong bảng `email_otps`: hết hạn sau 5 phút, khóa sau 5 lần nhập sai, gửi lại sau 60 giây và tối đa 5 lần mỗi giờ. Bảng `rate_limits` giới hạn đăng nhập, gửi OTP, báo cáo, AI Sensei, dịch AI, tra từ bằng Gemini và phát âm; khi bảng chưa có, máy chủ ghi cảnh báo và tạm bỏ qua giới hạn.
6. Deploy qua HTTPS và kiểm tra đăng nhập, tải lại trang, đổi mật khẩu ở hai thiết bị và xác thực lại trước khi xóa tài khoản thử nghiệm.

### Máy chủ Node.js thông thường

```bash
npm install --omit=dev
node server.js
```

Có thể đặt reverse proxy như Nginx phía trước và truyền biến `PORT` phù hợp với môi trường chạy.

## Bảo mật và lưu ý vận hành

- Không commit `.env`, `credentials.json`, API key, mật khẩu database hoặc Gmail App Password. Hai file nhạy cảm trên đã có trong `.gitignore`.
- Tạo `TOKEN_SECRET` dài, ngẫu nhiên và khác nhau giữa các môi trường.
- Khi dùng Gmail, bật xác minh hai bước và tạo App Password riêng cho ứng dụng.
- Dữ liệu văn bản trên trang quản trị được render dưới dạng văn bản. HTML giàu định dạng của flashcard được xử lý bằng DOMPurify trước khi render.
- API giới hạn JSON/form body ở `4.5mb`, phù hợp với báo lỗi kèm ảnh Base64 nhưng cần theo dõi dung lượng thực tế.
- Avatar PNG, JPEG hoặc WebP tối đa 3 MB được giải mã, thu nhỏ và mã hóa lại thành WebP. Ảnh mới được lưu trong database và phục vụ công khai dưới dạng ảnh.
- OTP hiện được lưu trong bộ nhớ tiến trình. OTP sẽ mất khi server khởi động lại và không được chia sẻ giữa nhiều instance/serverless invocation; môi trường production nên chuyển sang Redis hoặc database có TTL.
- Các API phiên dùng cookie yêu cầu header `X-Nihongo-Session: 1` và kiểm tra origin của trình duyệt. Refresh cookie chỉ được gửi cho đường dẫn `/api/auth`. Backend lưu SHA-256 của refresh token và kiểm tra phiên DB mỗi khi xác thực access token.
- `cors()` hiện cho phép mọi origin. Production nên giới hạn danh sách origin tin cậy.
- Các nguồn NHK, GNews, Google Translate, Gemini, Google Identity và Gmail đều cần kết nối internet và có thể chịu quota hoặc thay đổi từ bên cung cấp.
- Connection pool database đang giới hạn 5 kết nối và sử dụng múi giờ `+07:00`.

## Tình trạng kiểm thử

`npm test` chạy các file `test/*.test.js` bằng Node.js. Các script smoke test trong `test/` được chạy riêng khi cần kiểm tra API và database thử nghiệm. Sau khi cấu hình môi trường, nên kiểm tra thủ công các luồng sau.

1. Kết nối database và tải trang chính trên desktop và điện thoại.
2. Đăng ký OTP, đăng nhập thường, Google Login và refresh token.
3. Tra từ có sẵn, tra từ chưa có, phát âm (nếu trình duyệt có giọng) và lưu lịch sử.
4. Tạo/import/sửa/xóa flashcard, học thẻ 3D, học thông minh (kể cả sắp xếp ký tự), luyện nghe, lưu tiến độ và quản lý thư mục.
5. Chơi minigame (tạm dừng, đặt lại, bảng xếp hạng).
6. Dùng AI Sensei (Markdown), dịch thuật (đảo chiều, TTS) và tải tin theo cả hai nhóm trình độ, gồm phân trang và furigana.
7. Truy cập trang admin bằng tài khoản `admin` và kiểm tra các thao tác duyệt nội dung.

## Định hướng phát triển

- Bổ sung file schema/migration hoàn chỉnh và dữ liệu từ vựng mẫu.
- Thêm `.env.example` và script `npm start`, `npm run dev`.
- Viết test unit/integration cho controller, middleware, API và logic học (sắp xếp ký tự, luyện nghe).
- Chuyển OTP, rate limit và phiên đăng nhập sang cơ chế phù hợp môi trường nhiều instance.
- Bổ sung logging có cấu trúc, giám sát lỗi và CI/CD.
- Hoàn thiện PWA/offline mode; tiếp tục siết accessibility và trải nghiệm trên thiết bị nhỏ.

---

Nihongo Web hướng tới một không gian học tiếng Nhật thống nhất: **tra cứu — hiểu — ghi nhớ — luyện tập — áp dụng**, với AI đóng vai trò hỗ trợ và nội dung quan trọng vẫn được kiểm duyệt bởi con người.
