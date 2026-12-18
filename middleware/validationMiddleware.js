// Dữ liệu được lưu nguyên văn; chống XSS bằng cách escape hoặc DOMPurify ở nơi hiển thị.
// (Bộ lọc regex cũ cắt mất nội dung hợp lệ như "one = 1" hay "javascript:" mà vẫn không chặn được XSS.)
const trimStrings = (obj) => {
    if (typeof obj !== 'object' || obj === null) return obj;
    for (const key in obj) {
        if (typeof obj[key] === 'string') {
            obj[key] = obj[key].trim();
        } else if (typeof obj[key] === 'object') {
            trimStrings(obj[key]);
        }
    }
    return obj;
};

const isValidUrl = (url) => {
    if (!url || url.trim() === '') return true;
    const regex = /^(https?:\/\/)?(www\.)?([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(\/[a-zA-Z0-9-._~:/?#[\]@!$&'()*+,;=]*)?$/i;
    return regex.test(url);
};

module.exports = (req, res, next) => {
    try {
        // 1. Tự động trim khoảng trắng hai đầu.
        // req.query không gán lại được trong Express 5 (getter), nên controller tự trim tham số query.
        req.body = trimStrings(req.body);
        req.params = trimStrings(req.params);

        // 2. Ràng buộc định dạng URL bằng Regex cho cấu hình hệ thống
        if (req.body && req.body.github_url && !isValidUrl(req.body.github_url)) {
            return res.status(400).json({ status: "error", message: "Dữ liệu nhập vào không hợp lệ. Vui lòng kiểm tra lại." });
        }
        if (req.body && req.body.facebook_url && !isValidUrl(req.body.facebook_url)) {
            return res.status(400).json({ status: "error", message: "Dữ liệu nhập vào không hợp lệ. Vui lòng kiểm tra lại." });
        }
        if (req.body && req.body.website_url && !isValidUrl(req.body.website_url)) {
            return res.status(400).json({ status: "error", message: "Dữ liệu nhập vào không hợp lệ. Vui lòng kiểm tra lại." });
        }

        // 3. Giới hạn độ dài ký tự tối đa (maxLength)
        const lengthLimits = [
            { field: 'username', max: 100 },
            { field: 'email', max: 100 },
            { field: 'password', max: 100 },
            { field: 'newPassword', max: 100 },
            { field: 'word', max: 100 },
            { field: 'reading', max: 100 },
            { field: 'roles', max: 50 },
            { field: 'content', max: 1000 },
            { field: 'suggested_meaning', max: 1000 },
            { field: 'title', max: 100 }
        ];

        const validateLengths = (obj) => {
            if (!obj || typeof obj !== 'object') return;
            for (const { field, max } of lengthLimits) {
                if (obj[field] && typeof obj[field] === 'string' && obj[field].length > max) {
                    throw new Error(`Độ dài trường dữ liệu '${field}' vượt quá giới hạn tối đa cho phép.`);
                }
            }
        };

        validateLengths(req.body);
        validateLengths(req.query);
        validateLengths(req.params);

        next();
    } catch (err) {
        console.error("❌ Lỗi xác thực dữ liệu đầu vào Middleware:", err.message);
        return res.status(400).json({
            status: "error",
            message: "Dữ liệu nhập vào không hợp lệ. Vui lòng kiểm tra lại."
        });
    }
};
