const sanitizeXSS = (str) => {
    if (typeof str !== 'string') return str;
    // 1. Loại bỏ các khối thẻ <script>...</script> hoàn toàn
    let clean = str.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
    // 2. Loại bỏ các thẻ script đơn lẻ
    clean = clean.replace(/<\/?script>/gi, '');
    // 3. Loại bỏ mã thực thi javascript:
    clean = clean.replace(/javascript\s*:/gi, 'blocked:');
    // 4. Loại bỏ các thuộc tính bắt sự kiện (onload, onerror, onclick, etc.)
    clean = clean.replace(/\bon[a-zA-Z]+\s*=\s*["']?[^"'>]*["']?/gi, '');
    return clean;
};

const sanitizeObjXSS = (obj) => {
    if (typeof obj !== 'object' || obj === null) return obj;
    for (const key in obj) {
        if (typeof obj[key] === 'string') {
            obj[key] = sanitizeXSS(obj[key]);
        } else if (typeof obj[key] === 'object') {
            sanitizeObjXSS(obj[key]);
        }
    }
    return obj;
};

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
        // 1. Tự động trim khoảng trắng hai đầu
        req.body = trimStrings(req.body);
        req.query = trimStrings(req.query);
        req.params = trimStrings(req.params);

        // 2. Khử độc XSS đối với các trường văn bản
        req.body = sanitizeObjXSS(req.body);
        req.query = sanitizeObjXSS(req.query);
        req.params = sanitizeObjXSS(req.params);

        // 3. Ràng buộc định dạng URL bằng Regex cho cấu hình hệ thống
        if (req.body && req.body.github_url && !isValidUrl(req.body.github_url)) {
            return res.status(400).json({ status: "error", message: "Dữ liệu nhập vào không hợp lệ. Vui lòng kiểm tra lại." });
        }
        if (req.body && req.body.facebook_url && !isValidUrl(req.body.facebook_url)) {
            return res.status(400).json({ status: "error", message: "Dữ liệu nhập vào không hợp lệ. Vui lòng kiểm tra lại." });
        }
        if (req.body && req.body.website_url && !isValidUrl(req.body.website_url)) {
            return res.status(400).json({ status: "error", message: "Dữ liệu nhập vào không hợp lệ. Vui lòng kiểm tra lại." });
        }

        // 4. Giới hạn độ dài ký tự tối đa (maxLength)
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
