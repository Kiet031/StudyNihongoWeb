# Nguồn dữ liệu âm Hán–Việt

`hanVietReadings.json` chứa 12.232 chữ. Mỗi dòng chỉ lưu chữ và các âm đọc, theo thứ tự nguồn. Mã tra cứu chọn âm thường dùng và có quy tắc riêng cho một số từ có nhiều cách đọc.

- Âm Hán–Việt lấy từ bản [Thiều Chửu và Trần Văn Chánh do Catus Felis chuyển đổi](https://github.com/catusf/tudien/blob/a214ee303eac33528b8be9aa54c5b10cd70270b3/dict/Tu-dien-ThienChuu-TranVanChanh.tab), phát hành theo [CC0 1.0](https://github.com/catusf/tudien/blob/a214ee303eac33528b8be9aa54c5b10cd70270b3/LICENSE). Chỉ trích các âm trong ngoặc vuông đầu mỗi mục một chữ, tách dấu phẩy, chuẩn hóa Unicode, viết hoa và bỏ âm trùng. Không trích định nghĩa hoặc ví dụ.
- 296 dạng chữ Nhật hiện đại được bổ sung âm từ dạng cũ tương ứng theo [bảng kJapaneseOldVariant của Unicode](https://github.com/unicode-org/unicodetools/blob/82a394d37082b510bd46b447d318f1b33305827b/unicodetools/data/ucd/dev/Unihan/kJapaneseOldVariant.txt). Giữ âm nguồn của dạng hiện đại nếu có, sau đó thêm âm của dạng cũ. Bảng này lấy từ phiên bản đang phát triển tại bản ghi đã dẫn. [Giấy phép Unicode](UNICODE-LICENSE.txt)
- Dạng số `〇` dùng âm của `零`. Các chữ được xếp theo mã Unicode.
