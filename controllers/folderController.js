const db = require('../config/db');

// 1. Tạo thư mục mới
exports.createFolder = async (req, res) => {
    const { name } = req.body;
    const userId = req.user.id;

    if (!name || name.trim() === '') {
        return res.status(400).json({ error: "Tên thư mục không được để trống!" });
    }

    try {
        const [result] = await db.query(
            "INSERT INTO folders (user_id, name) VALUES (?, ?)",
            [userId, name.trim()]
        );
        res.json({ success: true, folderId: result.insertId, message: "Tạo thư mục thành công!" });
    } catch (error) {
        console.error("Lỗi tạo thư mục:", error);
        res.status(500).json({ error: "Lỗi máy chủ khi tạo thư mục." });
    }
};

// 2. Lấy danh sách thư mục của user hiện tại
exports.getFolders = async (req, res) => {
    const userId = req.user.id;

    try {
        // TiDB không suy luận phụ thuộc hàm từ khóa chính như một số cấu hình MySQL.
        // Liệt kê đầy đủ các cột không tổng hợp để truy vấn tương thích SQL chặt.
        const [folders] = await db.query(`
            SELECT f.id, f.name, f.created_at, COUNT(fs.set_id) as total_sets
            FROM folders f
            LEFT JOIN folder_sets fs ON f.id = fs.folder_id
            WHERE f.user_id = ?
            GROUP BY f.id, f.name, f.created_at
            ORDER BY f.created_at DESC
        `, [userId]);
        res.json({ success: true, folders });
    } catch (error) {
        console.error("Lỗi lấy danh sách thư mục:", error);
        res.status(500).json({ error: "Lỗi máy chủ khi lấy danh sách thư mục." });
    }
};

// 3. Lấy chi tiết thư mục (kèm theo các bộ thẻ nằm trong đó)
exports.getFolderDetails = async (req, res) => {
    const folderId = req.params.id;
    const userId = req.user.id;

    try {
        // Kiểm tra quyền sở hữu
        const [folders] = await db.query("SELECT * FROM folders WHERE id = ? AND user_id = ?", [folderId, userId]);
        if (folders.length === 0) {
            return res.status(403).json({ error: "Bạn không có quyền truy cập thư mục này!" });
        }
        const folder = folders[0];

        // Lấy danh sách bộ thẻ kèm tổng số cards của mỗi bộ
        // Bao gồm cả các cột SELECT/ORDER BY không tổng hợp để tương thích TiDB.
        const [sets] = await db.query(`
            SELECT s.id, s.title, COUNT(f.id) as total_cards, u.username
            FROM folder_sets fs
            JOIN flashcard_sets s ON fs.set_id = s.id
            LEFT JOIN flashcards f ON s.id = f.set_id
            LEFT JOIN users u ON s.user_id = u.id
            WHERE fs.folder_id = ?
            GROUP BY s.id, s.title, s.created_at, u.username
            ORDER BY s.created_at DESC
        `, [folderId]);

        res.json({ success: true, folder, sets });
    } catch (error) {
        console.error("Lỗi lấy chi tiết thư mục:", error);
        res.status(500).json({ error: "Lỗi máy chủ khi lấy thông tin thư mục." });
    }
};

// 4. Cập nhật tên thư mục
exports.updateFolder = async (req, res) => {
    const folderId = req.params.id;
    const { name } = req.body;
    const userId = req.user.id;

    if (!name || name.trim() === '') {
        return res.status(400).json({ error: "Tên thư mục không được để trống!" });
    }

    try {
        const [folders] = await db.query("SELECT * FROM folders WHERE id = ? AND user_id = ?", [folderId, userId]);
        if (folders.length === 0) {
            return res.status(403).json({ error: "Bạn không có quyền sửa thư mục này!" });
        }

        await db.query("UPDATE folders SET name = ? WHERE id = ?", [name.trim(), folderId]);
        res.json({ success: true, message: "Cập nhật thư mục thành công!" });
    } catch (error) {
        console.error("Lỗi cập nhật thư mục:", error);
        res.status(500).json({ error: "Lỗi máy chủ khi sửa thư mục." });
    }
};

// 5. Xóa thư mục
exports.deleteFolder = async (req, res) => {
    const folderId = req.params.id;
    const userId = req.user.id;

    try {
        const [folders] = await db.query("SELECT * FROM folders WHERE id = ? AND user_id = ?", [folderId, userId]);
        if (folders.length === 0) {
            return res.status(403).json({ error: "Bạn không có quyền xóa thư mục này!" });
        }

        // cascade delete will clean up folder_sets automatically
        await db.query("DELETE FROM folders WHERE id = ?", [folderId]);
        res.json({ success: true, message: "Xóa thư mục thành công!" });
    } catch (error) {
        console.error("Lỗi xóa thư mục:", error);
        res.status(500).json({ error: "Lỗi máy chủ khi xóa thư mục." });
    }
};

// 6. Thêm học phần vào thư mục
exports.addSetToFolder = async (req, res) => {
    const folderId = req.params.id;
    const { setId } = req.body;
    const userId = req.user.id;

    if (!setId) {
        return res.status(400).json({ error: "Thiếu thông tin bộ thẻ!" });
    }

    try {
        // Kiểm tra quyền sở hữu thư mục
        const [folderCheck] = await db.query("SELECT * FROM folders WHERE id = ? AND user_id = ?", [folderId, userId]);
        if (folderCheck.length === 0) {
            return res.status(403).json({ error: "Bạn không có quyền truy cập thư mục này!" });
        }

        // Kiểm tra quyền sở hữu học phần
        const [setCheck] = await db.query("SELECT * FROM flashcard_sets WHERE id = ? AND user_id = ?", [setId, userId]);
        if (setCheck.length === 0) {
            return res.status(403).json({ error: "Bạn không có quyền truy cập bộ thẻ này!" });
        }

        // Thêm liên kết (bỏ qua nếu đã tồn tại)
        await db.query("INSERT IGNORE INTO folder_sets (folder_id, set_id) VALUES (?, ?)", [folderId, setId]);
        res.json({ success: true, message: "Đã thêm bộ thẻ vào thư mục!" });
    } catch (error) {
        console.error("Lỗi thêm bộ thẻ vào thư mục:", error);
        res.status(500).json({ error: "Lỗi máy chủ khi thêm bộ thẻ vào thư mục." });
    }
};

// 7. Xóa học phần khỏi thư mục
exports.removeSetFromFolder = async (req, res) => {
    const folderId = req.params.id;
    const setId = req.params.setId;
    const userId = req.user.id;

    try {
        // Kiểm tra quyền sở hữu thư mục
        const [folderCheck] = await db.query("SELECT * FROM folders WHERE id = ? AND user_id = ?", [folderId, userId]);
        if (folderCheck.length === 0) {
            return res.status(403).json({ error: "Bạn không có quyền truy cập thư mục này!" });
        }

        // Xóa liên kết
        await db.query("DELETE FROM folder_sets WHERE folder_id = ? AND set_id = ?", [folderId, setId]);
        res.json({ success: true, message: "Đã xóa bộ thẻ khỏi thư mục!" });
    } catch (error) {
        console.error("Lỗi xóa bộ thẻ khỏi thư mục:", error);
        res.status(500).json({ error: "Lỗi máy chủ khi xóa bộ thẻ khỏi thư mục." });
    }
};
