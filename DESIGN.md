---
name: Hanano
description: Từ điển và công cụ học tiếng Nhật cho người Việt, trong thế giới "Genkō": vở ô ly, mực son sửa bài và tranh đầu trang.
colors:
  paper: "#FBFCFD"
  paper-grid: "#E3E9F0"
  surface: "#FFFFFF"
  ink: "#1F2A44"
  ink-soft: "#56607A"
  ink-faint: "#8A93A8"
  line-soft: "#D5DCE5"
  shu: "#C8361F"
  shu-deep: "#A42A17"
  shu-wash: "#FBE9E5"
  marker: "#FFE27A"
  marker-wash: "#FFF5CC"
  moss: "#2F6B4F"
  moss-wash: "#E4F0E9"
typography:
  display:
    fontFamily: "Be Vietnam Pro, Noto Sans JP, system-ui, sans-serif"
    fontSize: "clamp(2.25rem, 1.5rem + 3.2vw, 3.5rem)"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Be Vietnam Pro, Noto Sans JP, system-ui, sans-serif"
    fontSize: "clamp(1.75rem, 1.4rem + 1.6vw, 2.5rem)"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Be Vietnam Pro, Noto Sans JP, system-ui, sans-serif"
    fontSize: "clamp(1.125rem, 1.05rem + 0.35vw, 1.25rem)"
    fontWeight: 600
    lineHeight: 1.35
  body:
    fontFamily: "Be Vietnam Pro, Noto Sans JP, system-ui, sans-serif"
    fontSize: "clamp(1rem, 0.96rem + 0.2vw, 1.0625rem)"
    fontWeight: 400
    lineHeight: 1.65
  label:
    fontFamily: "Be Vietnam Pro, Noto Sans JP, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.35
  kanji-display:
    fontFamily: "Shippori Mincho, Noto Serif JP, Yu Mincho, serif"
    fontSize: "clamp(4rem, 2.8rem + 6vw, 7.5rem)"
    fontWeight: 800
    lineHeight: 1
  japanese:
    fontFamily: "Noto Sans JP, Hiragino Kaku Gothic ProN, Meiryo, sans-serif"
    fontSize: "clamp(1rem, 0.96rem + 0.2vw, 1.0625rem)"
    fontWeight: 400
    lineHeight: 1.8
rounded:
  sm: "0.25rem"
  md: "0.5rem"
  round: "50%"
spacing:
  "1": "0.25rem"
  "2": "0.5rem"
  "3": "0.75rem"
  "4": "1rem"
  "5": "1.5rem"
  "6": "2rem"
  "7": "3rem"
  "8": "4rem"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
    rounded: "{rounded.sm}"
    padding: "0.625rem 1.125rem"
    height: "2.75rem"
  button-accent:
    backgroundColor: "{colors.shu}"
    textColor: "{colors.surface}"
    rounded: "{rounded.sm}"
    padding: "0.625rem 1.125rem"
    height: "2.75rem"
  button-accent-hover:
    backgroundColor: "{colors.shu-deep}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0.625rem 1.125rem"
    height: "2.75rem"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "1.25rem"
  card-featured:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
    rounded: "{rounded.sm}"
    padding: "1.5rem"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0.625rem 0.875rem"
    height: "2.75rem"
  chip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0.375rem 0.75rem"
---

# Design System: Hanano

## Overview

**Creative North Star: "Genkō (原稿): vở ô ly và mực son sửa bài"**

Hanano trông như góc bàn học của người đang luyện tiếng Nhật: giấy kẻ ô genkō yōshi, mực chàm để viết, bút son của thầy để chữa bài, và một cây bút dạ vàng để đánh dấu chữ đã thuộc. Mọi chi tiết thị giác đều lấy từ những vật đó. Chữ có nét như trên giấy. Đường viền là nét bút. Màu đỏ son chỉ xuất hiện ở những chỗ cần chú ý hoặc khi chấm điểm.

Mật độ vừa phải, ưu tiên đọc và thao tác. Bề mặt phẳng, không dùng gradient hay kính mờ. Độ sâu đến từ nét viền mực và "bóng chồng giấy" lệch cứng, không dùng bóng mờ mềm. Chuyển động mô phỏng hành động viết và chấm bài (nét kanji tự viết, khoanh son, đóng dấu), luôn để trả lời thao tác của người học chứ không để trang trí.

Màu rực chỉ nằm ở một chỗ: bức tranh ở đầu trang, như bìa của cuốn vở. Dưới bìa là giấy ô ly yên tĩnh để đọc và làm bài (xem Dải đầu trang).

Hướng này thay thế giao diện cũ (nền be `#F6F3EC`, tiêu đề Lora có chân). Giao diện cũ chỉ còn là tư liệu tham khảo.

**Key Characteristics:**
- Nền giấy trắng ngả lạnh với lưới ô ly mờ, không dùng nền be hay kem.
- Đầu mỗi trang chính là một bức tranh phẳng viền mực, vẽ một nơi ở Nhật. Giao diện tối thì chính nơi đó lên đèn.
- Mực chàm cho chữ và viền. Son đỏ cho hành động chính và phản hồi đúng/sai. Bút dạ vàng chỉ để đánh dấu.
- Viền 2px màu mực, góc gần vuông (0.25rem), bóng chồng giấy lệch cứng.
- Kanji trưng bày dùng Mincho cỡ lớn. Giao diện tiếng Việt dùng Be Vietnam Pro.
- Hiệu ứng chuyển động lấy từ hành động viết và chấm bài.

## Colors

Bảng màu hạn chế như một bộ văn phòng phẩm: giấy, mực, son, bút dạ, và một màu xanh rêu cho tiến độ. Tranh đầu trang có bảng màu riêng (`INKS` trong `scripts/city-art/kit.mjs`, thêm màu `own` của từng cảnh) và chỉ dùng bên trong tranh (xem Dải đầu trang).

### Primary
- **Mực chàm Ai** (#1F2A44): màu chữ chính, viền thẻ, nút chính, thẻ nổi bật. Đây là "mực viết", nên chiếm phần lớn nét trên trang.

### Secondary
- **Son đỏ Shu** (#C8361F): hành động quan trọng nhất trên màn (Tra cứu, Bắt đầu ôn), dấu đúng/sai, con dấu cấp độ, con trỏ trong ô chữ. Độ tương phản trên nền trắng khoảng 5:1, nên được phép làm màu chữ.
- **Son đậm** (#A42A17): trạng thái hover và nhấn của nút son.
- **Son nhạt** (#FBE9E5): nền cho thông báo lỗi và câu trả lời sai.

### Tertiary
- **Bút dạ vàng** (#FFE27A): chỉ dùng làm nền hoặc gạch chân dày phía dưới chữ (mục đang chọn, từ khóa, từ đã thuộc, thanh tiến độ). Không bao giờ dùng làm màu chữ.
- **Dạ vàng nhạt** (#FFF5CC): nền gợi ý, mẹo.
- **Xanh rêu** (#2F6B4F): trả lời đúng, đã hoàn thành, trạng thái thành công.
- **Rêu nhạt** (#E4F0E9): nền cho thông báo thành công.

### Neutral
- **Giấy** (#FBFCFD): nền trang, mang lưới ô ly.
- **Lưới ô ly** (#E3E9F0): đường lưới nền 1px và vạch kẻ ô trong ô chữ.
- **Mặt giấy trắng** (#FFFFFF): nền thẻ, ô nhập, hộp thoại.
- **Mực nhạt** (#56607A): chữ phụ, mô tả, nhãn (tương phản khoảng 6.3:1).
- **Mực mờ** (#8A93A8): chỉ dùng cho chi tiết không phải chữ (biểu tượng phụ, trạng thái vô hiệu). Không dùng làm chữ nội dung.
- **Đường kẻ nhạt** (#D5DCE5): viền phụ, đường phân cách trong danh sách.

### Named Rules
**The Red Pen Rule.** Son đỏ là bút của thầy. Mỗi màn hình chỉ có một hành động chính màu son. Mọi chỗ khác dùng son thì phải là phản hồi chấm bài (đúng/sai, con dấu).

**The Highlighter Rule.** Bút dạ vàng nằm dưới chữ, không bao giờ là chữ. Nó đánh dấu thứ người học đã chọn hoặc đã thuộc.

## Typography

**Display/UI Font:** Be Vietnam Pro (dự phòng Noto Sans JP, system-ui)
**Japanese Font:** Noto Sans JP (dự phòng Hiragino Kaku Gothic ProN, Meiryo)
**Kanji Display Font:** Shippori Mincho (dự phòng Noto Serif JP, Yu Mincho)

**Character:** Be Vietnam Pro được thiết kế cho dấu tiếng Việt, nên chữ rõ và gọn. Noto Sans JP giữ kana và kanji trong câu đều nét với chữ Việt. Shippori Mincho chỉ dùng cho kanji trưng bày cỡ lớn, để chữ Nhật mang dáng nét bút lông.

### Hierarchy
- **Display** (700, clamp 2.25–3.5rem, 1.15): tiêu đề trang, mỗi trang tối đa một.
- **Headline** (700, clamp 1.75–2.5rem, 1.2): tiêu đề khu vực lớn.
- **Title** (600, clamp 1.125–1.25rem, 1.35): tiêu đề thẻ, tên công cụ, tên bộ thẻ.
- **Body** (400, clamp 1–1.0625rem, 1.65): nội dung. Dòng dài tối đa khoảng 70ch. Line-height cao hơn bình thường vì dấu tiếng Việt chồng nhiều tầng.
- **Label** (600, 0.875rem, 1.35): nhãn ô nhập, siêu dữ liệu. Viết thường theo câu, không viết hoa toàn bộ.
- **Kanji Display** (Mincho 800, clamp 4–7.5rem, 1): từ của ngày, mặt trước thẻ ghi nhớ.
- **Japanese** (Noto Sans JP 400, cỡ theo Body, 1.8): câu ví dụ, bài đọc.

### Named Rules
**The Two Scripts Rule.** Chữ Việt luôn dùng Be Vietnam Pro, chữ Nhật trong câu luôn dùng Noto Sans JP. Mincho chỉ dùng cho kanji trưng bày, không dùng cho đoạn văn.

**The Sentence Case Rule.** Không viết hoa toàn bộ, không giãn chữ cho nhãn. Nhãn viết như câu bình thường.

## Layout

Trang dựng mobile-first theo [RESPONSIVE_UI_CODING_RULES.md](RESPONSIVE_UI_CODING_RULES.md). Mọi khoảng cách bám theo một nhịp 0.25rem, và lưới nền ô ly có cạnh 2rem (bằng bước `spacing.6`), nên các khối lớn nên căn theo bội số 2rem khi có thể.

- **Khung trang:** `width: min(100% - 2 * gutter, 76rem)` và căn giữa. Gutter là `clamp(1rem, 3vw, 2.5rem)`.
- **Mốc màn hình:** 30rem, 48rem, 64rem, 80rem (theo bộ luật). Mỗi thành phần dùng không quá 2–3 mốc.
- **Lưới:** `repeat(auto-fit, minmax(min(100%, 17rem), 1fr))` cho danh sách thẻ. Khu "Học hôm nay" có thứ bậc: một thẻ nổi bật chiếm hai hàng, các công cụ phụ nhỏ hơn.
- **Căn lề:** căn trái cho nội dung. Chỉ căn giữa kanji trưng bày và trạng thái rỗng.
- **Nhịp dọc:** 2rem giữa các khu (bước 6), 1rem giữa thẻ (bước 4), 0.5rem giữa nhãn và ô nhập (bước 2).

**The Grid Paper Rule.** Lưới ô ly chỉ nằm ở nền trang (`body`) và bên trong ô chữ. Không đặt lưới lên trên thẻ có chữ dày đặc. Người học có thể đổi lưới nền lấy một hoa văn mua bằng GEM (`data-paper`); hoa văn mới phải mờ như lưới, chữ `ink-soft` nằm ngay trên nét vẫn đạt 4,5:1.

## Elevation & Depth

Bề mặt phẳng theo mặc định. Độ sâu đến từ nét viền mực 2px và "bóng chồng giấy" (bóng lệch cứng, không mờ, cùng màu mực), như một tờ giấy đặt lên xấp giấy khác. Bóng mờ mềm chỉ dành cho lớp nổi tạm thời (menu thả, hộp thoại, toast).

### Shadow Vocabulary
- **Chồng giấy nhỏ** (`box-shadow: 0.25rem 0.25rem 0 #1F2A44`): thẻ có thể tương tác khi được hover hoặc focus.
- **Chồng giấy** (`box-shadow: 0.375rem 0.375rem 0 #1F2A44`): khối hành động chính của trang (hộp tra cứu, thẻ đang học).
- **Nhấc lên** (`box-shadow: 0.5rem 0.5rem 0 #1F2A44`): trạng thái hover của khối chồng giấy. Đi kèm `translate(-0.125rem, -0.125rem)`.
- **Lớp nổi** (`box-shadow: 0 1rem 2.5rem rgb(31 42 68 / 14%)`): menu thả xuống, hộp thoại, toast.

**The Flat-By-Default Rule.** Thẻ thường không có bóng. Bóng chồng giấy chỉ dành cho khối chính của trang hoặc xuất hiện như phản hồi khi hover hay focus.

## Shapes

Góc gần vuông như mép giấy cắt (0.25rem) cho nút, thẻ, ô nhập và chip. Hộp thoại dùng 0.5rem. Hình tròn duy nhất là con dấu son (cấp độ, "覚えた") và ảnh đại diện. Viền 2px màu mực là đường nét chính. Viền 1px nhạt chỉ để phân cách trong danh sách.

**The Paper Edge Rule.** Không bo góc kiểu viên thuốc cho nút hay chip. Tròn hoàn toàn chỉ dành cho con dấu và ảnh đại diện.

## Components

### Buttons
- **Shape:** góc giấy (0.25rem), viền 2px, cao tối thiểu 2.75rem.
- **Primary (mực):** nền mực chàm, chữ trắng. Dùng cho hành động chính thông thường.
- **Accent (son):** nền son, chữ trắng. Mỗi màn chỉ một nút (theo The Red Pen Rule). Hover chuyển sang son đậm.
- **Secondary:** nền trắng, viền mực, chữ mực.
- **Hover / Focus / Active:** hover nhấc lên `translateY(-0.125rem)` (chỉ trên thiết bị có hover). Nhấn thì `scale(0.97)`. Focus có viền 2px màu mực và quầng bút dạ.

### Chips
- **Style:** chữ mực trên nền trắng, gạch chân bút dạ dày 0.35em dưới chữ. Không có khung viền.
- **State:** khi chọn, nền chuyển sang bút dạ vàng nhạt và có viền mực.

### Cards / Containers
- **Corner Style:** góc giấy (0.25rem).
- **Background:** mặt giấy trắng. Thẻ nổi bật dùng nền mực chàm, chữ trắng, và kanji minh họa màu bút dạ.
- **Shadow Strategy:** phẳng. Hover hoặc focus thì thêm bóng chồng giấy nhỏ (xem Elevation).
- **Border:** 2px mực.
- **Internal Padding:** 1.25rem (thẻ thường), 1.5rem (thẻ nổi bật).

### Inputs / Fields
- **Style:** nền trắng, viền 2px mực, góc giấy, chữ 1rem (tránh trình duyệt di động tự phóng to).
- **Focus:** viền giữ nguyên, thêm quầng 3px bút dạ vàng bên ngoài.
- **Error:** viền son, nền son nhạt, thông báo lỗi đặt ngay dưới ô kèm biểu tượng (không chỉ dựa vào màu).

### Navigation
- **Style:** chữ mực nhạt, đậm 500.
- **Active:** chữ mực và gạch chân bút dạ dày dưới chữ (`box-shadow: inset 0 -0.5em 0 #FFE27A`).
- **Mobile:** menu ngăn kéo bên trái, giữ cấu trúc hiện tại.

### Ô chữ genkō (Signature)
Hàng ô vuông như vở luyện chữ, cạnh 3.2rem, đường kẻ màu lưới. Ký tự gõ vào rơi vào từng ô. Ô hiện tại có viền son và con trỏ nhấp nháy. Dùng cho ô tra cứu và luyện viết.

### Logo
Hanamaru son (bông hoa thầy cô vẽ khi bài làm tốt) bao quanh chữ の màu mực. Trên header, chữ "Hana" được viết tay cùng nét bút, cùng chiều cao với の (`.hanano-wordmark`), đứng trước logo và đọc liền thành Hanano. Không thay chữ này bằng font thường. Trong web dùng `.hanano-mark` nền trong suốt, nét theo màu giao diện sáng hoặc tối. Icon có nền chỉ dùng cho app đã cài.

### Con dấu son (Signature)
Hình tròn viền son 2px, chữ Mincho, xoay nhẹ 8–12°. Dùng cho cấp độ JLPT và phản hồi "覚えた" khi thuộc thẻ. Dấu 完 khi ôn xong trong ngày dùng hình hoa hanamaru (`.ds-hanamaru`). Khi xuất hiện có hiệu ứng "đóng dấu" (thu nhỏ từ 1.4 về 1, có nảy nhẹ).

### Dải đầu trang (Signature)
Đầu mỗi trang chính là một bức tranh phẳng chạy hết bề ngang: mảng màu phẳng, viền mực 2px, mép dưới là một nét mực. Mỗi trang là một nơi ở Nhật. Giao diện sáng là ban ngày, giao diện tối là chính nơi đó lúc lên đèn: cửa sổ, biển hiệu, đèn lồng, tháp và tán cây cùng sáng.

| Trang | Tranh | Ai ở đó | Trời ngày | Trời đêm |
| --- | --- | --- | --- | --- |
| Trang chủ | Công viên ngắm hoa anh đào: cây anh đào rủ, hồ thuyền thiên nga, cầu đỏ, bạt ngắm hoa | Không có ai | `#C4E5F7` | `#2C1850` |
| Thẻ ghi nhớ | Rừng lá phong đỏ: suối, cầu đỏ, lối đi thắp đèn giấy | Một chú hươu | `#D3EBF7` | `#131C42` |
| Luyện đọc | Tokyo: Skytree, Tokyo Tower, tàu điện | Hana đọc báo, mèo tam thể | `#BFE0F5` | `#16224C` |
| Luyện nghe | Osaka: thành Osaka, tháp Tsutenkaku, phố kênh đào | Hana và lửng tanuki đeo tai nghe, bạch tuộc bán takoyaki | `#FFE28F` | `#2B1C4A` |
| Ôn/thi JLPT | Núi Phú Sĩ, đường lên đỉnh cắm cờ từ N5 tới N1 | Hana và chó shiba buộc băng 合格, búp bê daruma | `#CDEEE4` | `#14294F` |
| Khám phá bộ thẻ | Cổng nước đảo Miyajima | Hana đi du lịch, hươu | `#FFDCC6` | `#231F52` |
| AI Sensei | Kyoto: chùa năm tầng, nghìn cổng torii, rừng tre | Hana mặc kimono, thầy cáo đeo kính | `#DFE0FB` | `#1C2150` |
| Dịch thuật | Cảng Yokohama bên này, phố cổ Hội An bên kia | Hana chào "こんにちは", mèo đội nón lá chào "Xin chào" | `#E9DBF7` | `#241F54` |
| Ghép thẻ | Phố lễ hội mùa hè | Hana mặc yukata, thỏ, chó shiba, cáo | `#BFE9EE` | `#1A1D4E` |
| Tạo bộ thẻ | Làng tuyết Shirakawa | Hana phơi thẻ kanji mới viết, lửng tanuki, người tuyết | `#D3E9F7` | `#182449` |

Bài tập mỗi ngày và Cửa hàng GEM không có dải vì căn phòng đã là tranh; sàn phòng là giấy ô ly như mọi trang, và đổi theo hoa văn người học mua.

- **Bật dải:** thêm `data-band` vào `.main-content` và nạp `Global/flowers.css` ngay sau `nihongo.css`. Dải là `::before` của `.main-content`, nằm dưới nội dung và trong phần được cuộn, nên không chắn cú bấm và đi liền một khối với chữ. Màu trời, chiều cao và tranh cho từng cỡ màn hình đều nằm trong tệp đó.
- **Không vẽ tranh bằng nền `background-attachment: local`:** Safari (và mọi trình duyệt trên iPhone) phải vẽ lại nền này sau mỗi nhịp cuộn, nên tranh giật và trôi lệch khỏi chữ. Giấy ô ly mờ thì vẫn cuộn bằng `local`, qua biến `--ds-paper-attachment` trong `nihongo.css`; trên máy Apple biến này là `scroll`: giấy đứng yên, nội dung lướt bên trên.
- **Khung đè lên tranh:** ô đầu tiên của trang che chân phố. Trang chỉ có một khung lớn (AI Sensei, Dịch thuật, Ghép thẻ, Tạo bộ thẻ) thì khung lùi xuống và nhân vật đứng ngay trên mép khung.
- **Chữ trên dải:** tiêu đề và lời dẫn nằm trên trời trống, dùng màu mực `--ds-ink`. Không có nhà, mây hay sao sau chữ ở bất kỳ bề rộng nào.
- **Mọi bề rộng dùng chung một tệp:** tranh neo theo giữa, mép phải và đáy dải, tự thêm nhà khi dải rộng ra. Từ 64rem dùng bản `lg`, nhỏ hơn dùng bản `sm`: tiêu đề ở trên trời, phố ở dưới. Màn hình thấp thì trang có một khung lớn bỏ dải để nhường chỗ.
- **Dải thu gọn:** khi Trang chủ đang có kết quả tra từ, hoặc màn hình thấp, dải của Trang chủ và Thẻ ghi nhớ chỉ cao vừa tiêu đề để nội dung lên sát trên. Tranh tự biết dải thấp và lặn xuống (`sink` trong `kit.mjs`), nên chữ vẫn nằm trên trời trống.
- **Lên đèn:** bản đêm vẽ cùng một cảnh bằng bảng màu chàm rồi bật đèn. Quầng sáng là vòng màu phẳng trong suốt, không làm mờ. Tán cây được đèn rọi từ gốc nên phần thấp sáng nhất. Ở mọi trang có dải, lúc mở trang hoặc vừa đổi sang giao diện tối, đèn sáng dần từ mặt đất lên ngọn cây, ngọn tháp trong 1,5 giây, một lần rồi thôi: một màn màu trời trượt lên bằng `transform`. Mép mềm của màn này là chỗ duy nhất của tranh dùng gradient. Chỗ nào bỏ dải thì đặt `--band-box: none`: mất cả tranh lẫn màn này.
- **Cây hoa, cây lá đỏ:** vẽ như cây thật chứ không phải khối tròn úp lên thân. Thân thon dần từ rễ, cành lớn vươn ra, cành nhỏ tỏa tới hết tán, rồi từng bông năm cánh hay từng chiếc lá bảy thùy bám dọc cành, nên tán có khoảng hở nhìn thấy cành và trời. Nét mực chỉ viền thân và cành; hoa lá tách nhau bằng bốn, năm tông đậm nhạt. Trời ban ngày của hai cảnh này là xanh nhạt để hoa hồng và lá đỏ nổi lên.
- **Nhân vật:** Hana, bé tóc chàm cài bông hoa của logo, là nhân vật riêng của Hanano. Không vẽ nhân vật có sẵn của phim, truyện, trò chơi; không vẽ logo hay biển hiệu có thật.
- **Sửa tranh:** mọi cảnh nằm trong `scripts/city-art/` (`scenes.mjs` là bố cục, `places.mjs` là nhà cửa, `trees.mjs` là cây anh đào và cây phong, `garden.mjs` là đồ trong vườn, `people.mjs` là nhân vật, `kit.mjs` là màu ngày và đêm), ghi tệp bằng `node scripts/build-city-art.mjs`. Không sửa tay các tệp SVG.
- **Lá bài nhỏ** (`Global/flowers/card-*.svg`): biểu tượng của các công cụ trên trang chủ, và năm lá xòe ở thẻ Bài tập mỗi ngày. Vẽ bằng `node scripts/build-flower-art.mjs`.

**The Book Cover Rule.** Mỗi trang một bức tranh, một dải, chỉ ở đầu trang. Màu của tranh không dùng cho nút, thẻ, viền hay chữ.

**The Quiet Desk Rule.** Khi người học đang học thẻ, làm đề, xem video, đọc bài hay soạn thẻ thì không có dải, chỉ có giấy ô ly. Các trang phụ (Lịch sử, Hồ sơ, Cài đặt, Giới thiệu, Báo lỗi, Quản trị) cũng để giấy trơn.

### Skeleton
Khối màu lưới ô ly với vệt sáng chạy ngang (chỉ dùng transform). Hình dạng khớp với nội dung thật để tránh nhảy bố cục.

## Do's and Don'ts

### Do:
- **Do** dùng token `--ds-*` trong `public/Global/nihongo.css` thay vì mã màu viết tay.
- **Do** để chuyển động trả lời thao tác (lật thẻ, đóng dấu, khoanh son), và mỗi trang chỉ có một chuỗi xuất hiện khi tải.
- **Do** chỉ dùng `transform` và `opacity` cho hiệu ứng (riêng hiệu ứng bay vẽ trên canvas). Với `prefers-reduced-motion`, hiển thị trạng thái cuối ngay lập tức.
- **Do** đặt mọi `:hover` trong `@media (hover: hover)`.
- **Do** dùng Mincho cho kanji trưng bày, và Noto Sans JP cho chữ Nhật trong câu.
- **Do** cho mỗi trang chính mới một nơi ở Nhật, đủ bản ngày và bản lên đèn, và bật bằng `data-band`.

### Don't:
- **Don't** dùng nền be hoặc kem (`#F6F3EC` và tương tự), Inter, hay Lora: đó là giao diện cũ bị thay thế.
- **Don't** dùng gradient, kính mờ, hay bóng phát sáng.
- **Don't** dùng son đỏ cho trang trí, hoặc dùng bút dạ vàng làm màu chữ.
- **Don't** bo góc kiểu viên thuốc cho nút hay chip.
- **Don't** dùng hoa văn mặt trời mọc (tia đỏ) làm trang trí. Hãy dùng ô ly, con dấu, nét bút và tranh của trang. Mặt trời hay trăng trong tranh chỉ là một hình tròn phẳng, không có tia.
- **Don't** rải thêm hoa hay hình trang trí giữa trang, hay đặt dải tranh ở màn hình đang học.
- **Don't** viết hoa toàn bộ cho nhãn.
- **Don't** dùng chấm nhấp nháy hay hiệu ứng lặp vô hạn, ngoại trừ skeleton khi đang tải và hiệu ứng bay người học mua bằng GEM (`public/Global/air.js`). Hiệu ứng bay là chuyển động trang trí duy nhất: chỉ chạy khi người học đang dùng và để bật ở Cài đặt, dừng khi máy giảm chuyển động, không nhận cú bấm, không vẽ lên trình phát video. Mảnh vẫn vẽ phẳng, viền mực; quầng sáng đom đóm là vòng màu phẳng, không làm mờ.
