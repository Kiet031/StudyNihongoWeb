-- Giữ mã refresh trước đó để một lần gia hạn bị mất phản hồi (tải lại trang, mất mạng) không đăng xuất người dùng.
ALTER TABLE auth_sessions ADD COLUMN prev_refresh_hash BINARY(32) DEFAULT NULL AFTER refresh_hash;
ALTER TABLE auth_sessions ADD INDEX auth_sessions_prev_refresh_hash (prev_refresh_hash);
