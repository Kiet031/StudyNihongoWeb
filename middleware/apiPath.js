// Dùng khi đổi tên API: đường dẫn cũ vẫn chạy cho app đang mở sẵn, đường dẫn mới theo chuẩn REST gọi cùng một hàm xử lý.

// Đường dẫn cũ. Ghi log theo mẫu route (không ghi giá trị thật như từ đã tra) để biết khi nào xóa được.
const oldPath = (req, res, next) => {
    res.set('Deprecation', 'true');
    console.warn(`[api-cu] ${req.method} ${req.baseUrl}${req.route.path}`);
    next();
};

// Tạo mới thành công thì trả 201; khi có lỗi, hàm xử lý tự đặt mã khác.
const created = (_req, res, next) => {
    res.status(201);
    next();
};

// Đường dẫn mới mang ID thẻ trên URL, còn hàm xử lý đọc cardId trong body.
const cardFromPath = (req, _res, next) => {
    req.body = { ...req.body, cardId: req.params.cardId };
    next();
};

module.exports = { oldPath, created, cardFromPath };
