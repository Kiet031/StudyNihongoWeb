# Tài liệu Cập nhật Cơ sở dữ liệu (Database Migration Guide)

Tài liệu này hướng dẫn chi tiết các bước cập nhật và cấu trúc các bảng mới trong cơ sở dữ liệu để hỗ trợ các tính năng phân quyền Quản trị viên (Admin), Bình luận (Word Commentary) và Góp ý ngữ nghĩa (Meaning Contributions).

---

## 1. Cập nhật bảng người dùng (`users`)
Thêm cột phân chia vai trò `role` vào bảng `users` để xác định quyền hạn của người dùng. Mặc định tất cả người dùng đăng ký mới sẽ có vai trò là `'user'`. Người dùng có quyền quản lý sẽ được cập nhật thủ công hoặc thông qua cơ sở dữ liệu thành `'admin'`.

```sql
-- Thêm cột 'role' vào bảng users
ALTER TABLE users ADD COLUMN role VARCHAR(20) DEFAULT 'user';

-- Thiết lập tài khoản admin ban đầu (Ví dụ)
UPDATE users SET role = 'admin' WHERE id = 1;
```

---

## 2. Tạo bảng Bình luận từ vựng (`vocab_comments`)
Bảng `vocab_comments` lưu trữ các bình luận, thảo luận của học viên về từng từ vựng cụ thể theo dòng thời gian. Bảng có liên kết khóa ngoại với bảng `vocabularies` (từ vựng) và bảng `users` (người dùng).

```sql
CREATE TABLE vocab_comments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    vocab_id VARCHAR(50) NOT NULL,
    user_id INT NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (vocab_id) REFERENCES vocabularies(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

---

## 3. Tạo bảng Góp ý ngữ nghĩa (`vocab_suggestions`)
Bảng `vocab_suggestions` lưu trữ các đóng góp từ nghĩa mới, ngữ cảnh sử dụng thực tế của học viên. Trạng thái mặc định khi gửi góp ý là `'Pending'` (Chờ duyệt). Quản trị viên có thể xem xét để chuyển trạng thái thành `'Approved'` hoặc `'Rejected'`.

```sql
CREATE TABLE vocab_suggestions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    vocab_id VARCHAR(50) NOT NULL,
    user_id INT NOT NULL,
    suggested_meaning TEXT NOT NULL,
    status VARCHAR(20) DEFAULT 'Pending', -- 'Pending', 'Approved', 'Rejected'
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (vocab_id) REFERENCES vocabularies(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

---

## 4. Kiểm tra cấu trúc bảng sau cập nhật
Học viên hoặc Quản trị viên hệ thống có thể kiểm tra cấu trúc các bảng mới bằng lệnh:

```sql
DESCRIBE users;
DESCRIBE vocab_comments;
DESCRIBE vocab_suggestions;
```

---

## 5. Tạo bảng Cấu hình hệ thống (`system_settings`)
Bảng `system_settings` lưu trữ các thiết lập cấu hình chung của hệ thống, bao gồm các đường dẫn mạng xã hội động điều khiển bởi Admin.

```sql
CREATE TABLE system_settings (
    setting_key VARCHAR(50) PRIMARY KEY,
    setting_value TEXT,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Mẫu chèn dữ liệu ban đầu
INSERT INTO system_settings (setting_key, setting_value) VALUES 
('github_url', 'https://github.com'),
('facebook_url', 'https://facebook.com'),
('website_url', 'https://example.com');
```

---

## 6. Tạo bảng Từ vựng AI Chờ duyệt (`pending_vocabularies`)
Bảng `pending_vocabularies` lưu trữ các từ vựng do hệ thống AI tự động dịch dịch khi học viên tra cứu từ mới bằng module Dịch thuật.

```sql
CREATE TABLE pending_vocabularies (
    id INT AUTO_INCREMENT PRIMARY KEY,
    word VARCHAR(100) NOT NULL,
    reading VARCHAR(100) NOT NULL,
    meaning_vi TEXT,
    meaning_en TEXT,
    roles VARCHAR(50) DEFAULT '',
    status VARCHAR(20) DEFAULT 'Pending', -- 'Pending', 'Approved', 'Rejected'
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```
