/* =========================================================
   ADMIN.JS - XỬ LÝ LOGIC TRANG QUẢN TRỊ VIÊN (ADMIN DASHBOARD)
   ========================================================= */

document.addEventListener('DOMContentLoaded', () => {
    // ==========================================
    // HÀM HỖ TRỢ: LÀM SẠCH KÝ TỰ ĐẶC BIỆT CHỐNG VỠ HTML
    // ==========================================
    function escapeHtmlAttr(str) {
        if (!str) return '';
        return String(str)
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    // 1. KIỂM TRA BẢO MẬT BAN ĐẦU
    const token = localStorage.getItem('token');
    const role = localStorage.getItem('role');

    if (!token || role !== 'admin') {
        window.showToast("Quyền truy cập bị từ chối. Chỉ dành cho Quản trị viên!", "error");
        setTimeout(() => window.location.href = '../index.html', 1500);
        return;
    }

    // 2. CHUYỂN TAB QUẢN TRỊ
    const tabs = document.querySelectorAll('.admin-tab');
    const tabContents = document.querySelectorAll('.admin-tab-content');

    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => t.classList.remove('active'));
            tabContents.forEach(c => c.classList.remove('active'));

            tab.classList.add('active');
            const targetTabId = tab.getAttribute('data-tab');
            const targetPanel = document.getElementById(targetTabId);
            if (targetPanel) targetPanel.classList.add('active');

            if (targetTabId === 'tab-overview') loadAnalytics();
            if (targetTabId === 'tab-users') loadUsers();
            if (targetTabId === 'tab-sets') loadFlashcardSets();
            if (targetTabId === 'tab-suggestions') loadSuggestions();
            if (targetTabId === 'tab-vocabularies') {
                vocabCurrentPage = 1;
                loadVocabularies(vocabCurrentPage, vocabSearchQuery);
            }
            if (targetTabId === 'tab-settings') loadSettings();
        });
    });

    loadAnalytics();
    loadSuggestionsCount();

    async function loadSuggestionsCount() {
        try {
            const res = await window.fetchWithAuth('http://localhost:3000/api/admin/suggestions');
            const resAi = await window.fetchWithAuth('http://localhost:3000/api/admin/ai-pending');
            let count = 0;
            if (res.ok) {
                const data = await res.json();
                count += data.suggestions.length;
            }
            if (resAi.ok) {
                const dataAi = await resAi.json();
                count += dataAi.pendingVocabularies.length;
            }
            const badge = document.getElementById('suggestion-badge');
            if (badge) badge.innerText = count;
        } catch (err) { console.error(err); }
    }

    // ==========================================
    // TAB 1: THỐNG KÊ TỔNG QUAN
    // ==========================================
    async function loadAnalytics() {
        try {
            const res = await window.fetchWithAuth('http://localhost:3000/api/admin/analytics');
            if (!res.ok) throw new Error();
            const data = await res.json();
            const stats = data.analytics;

            const elUsers = document.getElementById('stat-users');
            const elSets = document.getElementById('stat-sets');
            const elLookups = document.getElementById('stat-lookups');

            if (elUsers) elUsers.innerText = stats.totalUsers;
            if (elSets) elSets.innerText = stats.totalSets;
            if (elLookups) elLookups.innerText = stats.totalLookups;

            const hotList = document.getElementById('hot-keywords-list');
            if (hotList) {
                if (stats.hotKeywords && stats.hotKeywords.length > 0) {
                    hotList.innerHTML = stats.hotKeywords.map((item, index) => `
                        <li><strong>#${index + 1}</strong> ${item.keyword} <span>${item.count} lượt</span></li>
                    `).join('');
                } else {
                    hotList.innerHTML = `<li style="color: gray; font-style: italic; border: none; background: none;">Chưa có từ khóa tìm kiếm nào.</li>`;
                }
            }
        } catch (err) { console.error(err); }
    }

    // ==========================================
    // TAB 2: QUẢN LÝ NGƯỜI DÙNG (Sử dụng Event Delegation)
    // ==========================================
    async function loadUsers() {
        const tbody = document.getElementById('users-table-body');
        if (!tbody) return;
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: gray;"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải dữ liệu...</td></tr>';

        try {
            const res = await window.fetchWithAuth('http://localhost:3000/api/admin/users');
            if (!res.ok) throw new Error();
            const data = await res.json();

            if (data.users.length === 0) {
                tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: gray;">Chưa có người dùng nào.</td></tr>';
                return;
            }

            tbody.innerHTML = data.users.map(u => {
                const safeName = escapeHtmlAttr(u.username);
                const safeEmail = escapeHtmlAttr(u.email || '');
                return `
                    <tr>
                        <td data-label="ID">${u.id}</td>
                        <td data-label="Tên đăng nhập"><strong>${u.username}</strong></td>
                        <td data-label="Email">${u.email || 'Chưa liên kết'}</td>
                        <td data-label="Vai trò"><span class="tag-badge ${u.role}">${u.role === 'admin' ? 'Quản trị viên' : 'Học viên'}</span></td>
                        <td data-label="Ngày tham gia">${new Date(u.created_at).toLocaleDateString('vi-VN')}</td>
                        <td data-label="Hành động">
                            <button class="btn-action-edit btn-edit-user" data-id="${u.id}" data-username="${safeName}" data-email="${safeEmail}" data-role="${u.role}"><i class="fa-solid fa-user-pen"></i></button>
                            <button class="btn-action-delete btn-delete-user" data-id="${u.id}"><i class="fa-solid fa-trash-can"></i></button>
                        </td>
                    </tr>
                `;
            }).join('');
        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: red;">Không thể tải danh sách người dùng.</td></tr>';
        }
    }

    // Gắn sự kiện cho bảng User một lần duy nhất
    const usersTbody = document.getElementById('users-table-body');
    if (usersTbody) {
        usersTbody.addEventListener('click', async (e) => {
            const btnEdit = e.target.closest('.btn-edit-user');
            if (btnEdit) {
                document.getElementById('edit-user-id').value = btnEdit.getAttribute('data-id');
                document.getElementById('edit-user-username').value = btnEdit.getAttribute('data-username');
                document.getElementById('edit-user-email').value = btnEdit.getAttribute('data-email');
                document.getElementById('edit-user-role').value = btnEdit.getAttribute('data-role');

                const userModal = document.getElementById('edit-user-modal');
                userModal.classList.add('show');
                userModal.style.display = 'flex';
            }

            const btnDelete = e.target.closest('.btn-delete-user');
            if (btnDelete) {
                const id = btnDelete.getAttribute('data-id');
                const confirm = await window.showConfirm("Xóa tài khoản", "Xóa vĩnh viễn tài khoản này? Thao tác không thể thu hồi!");
                if (!confirm) return;
                try {
                    const res = await window.fetchWithAuth(`http://localhost:3000/api/admin/users/${id}`, { method: 'DELETE' });
                    if (res.ok) {
                        window.showToast("Đã xóa thành công!");
                        loadUsers();
                    } else {
                        window.showToast("Xóa thất bại", "error");
                    }
                } catch (err) { window.showToast("Lỗi máy chủ", "error"); }
            }
        });
    }

    const editUserCancel = document.getElementById('edit-user-cancel');
    if (editUserCancel) {
        editUserCancel.onclick = () => {
            const userModal = document.getElementById('edit-user-modal');
            userModal.classList.remove('show');
            userModal.style.display = 'none'; // 🛠️ ÉP ẨN
        };
    }

    const editUserForm = document.getElementById('edit-user-form');
    if (editUserForm) {
        editUserForm.onsubmit = async (e) => {
            e.preventDefault();
            const id = document.getElementById('edit-user-id').value;
            const username = document.getElementById('edit-user-username').value.trim();
            const email = document.getElementById('edit-user-email').value.trim();
            const role = document.getElementById('edit-user-role').value;

            try {
                const res = await window.fetchWithAuth(`http://localhost:3000/api/admin/users/${id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username, email, role })
                });
                if (res.ok) {
                    window.showToast("Cập nhật thành công!");

                    // 🛠️ THÊM 2 DÒNG NÀY ĐỂ ÉP ĐÓNG POPUP
                    const userModal = document.getElementById('edit-user-modal');
                    userModal.classList.remove('show');
                    userModal.style.display = 'none';

                    loadUsers();
                } else {
                    window.showToast("Cập nhật thất bại", "error");
                }
            } catch (err) { window.showToast("Lỗi máy chủ", "error"); }
        };
    }

    // ==========================================
    // TAB 3: QUẢN LÝ BỘ THẺ (Sử dụng Event Delegation)
    // ==========================================
    async function loadFlashcardSets() {
        const tbody = document.getElementById('sets-table-body');
        if (!tbody) return;
        tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: gray;"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải dữ liệu...</td></tr>';
        // ... (Giữ nguyên logic load flashcard)
        try {
            const res = await window.fetchWithAuth('http://localhost:3000/api/admin/flashcard-sets');
            if (!res.ok) throw new Error();
            const data = await res.json();

            if (data.sets.length === 0) {
                tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: gray;">Chưa có bộ thẻ ghi nhớ nào.</td></tr>';
                return;
            }

            tbody.innerHTML = data.sets.map(s => `
                <tr>
                    <td data-label="ID">${s.id}</td>
                    <td data-label="Tiêu đề"><strong>${s.title}</strong></td>
                    <td data-label="Người sở hữu"><span style="color: #6c5ce7; font-weight: 500;">${s.owner_name}</span></td>
                    <td data-label="Ngày khởi tạo">${new Date(s.created_at).toLocaleDateString('vi-VN')}</td>
                    <td data-label="Hành động">
                        <button class="btn-action-delete btn-delete-set" data-id="${s.id}"><i class="fa-solid fa-trash-can"></i></button>
                    </td>
                </tr>
            `).join('');
        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: red;">Lỗi tải danh sách bộ thẻ.</td></tr>';
        }
    }

    const setsTbody = document.getElementById('sets-table-body');
    if (setsTbody) {
        setsTbody.addEventListener('click', async (e) => {
            const btnDelete = e.target.closest('.btn-delete-set');
            if (btnDelete) {
                const id = btnDelete.getAttribute('data-id');
                const confirm = await window.showConfirm("Xóa bộ thẻ", "Xóa vĩnh viễn bộ thẻ và toàn bộ flashcard bên trong?");
                if (!confirm) return;
                try {
                    const res = await window.fetchWithAuth(`http://localhost:3000/api/admin/flashcard-sets/${id}`, { method: 'DELETE' });
                    if (res.ok) {
                        window.showToast("Đã xóa bộ thẻ thành công!");
                        loadFlashcardSets();
                    }
                } catch (err) { window.showToast("Lỗi máy chủ", "error"); }
            }
        });
    }

    // ==========================================
    // TAB 4: PHÊ DUYỆT GÓP Ý (Sử dụng Event Delegation)
    // ==========================================
    async function loadSuggestions() {
        const tbody = document.getElementById('suggestions-table-body');
        if (!tbody) return;
        tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: gray;"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải dữ liệu...</td></tr>';

        try {
            const res = await window.fetchWithAuth('http://localhost:3000/api/admin/suggestions');
            if (!res.ok) throw new Error();
            const data = await res.json();

            loadSuggestionsCount();

            if (data.suggestions.length === 0) {
                tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: gray;">Chưa có đề xuất chờ duyệt.</td></tr>';
            } else {
                tbody.innerHTML = data.suggestions.map(s => `
                    <tr>
                        <td data-label="Từ vựng"><strong>${s.word}</strong></td>
                        <td data-label="Cách đọc">${s.reading}</td>
                        <td data-label="Nghĩa mới" style="color: #6c5ce7; font-weight: 500;">${s.suggested_meaning}</td>
                        <td data-label="Người đóng góp">${s.contributor_name}</td>
                        <td data-label="Hành động">
                            <button class="btn-action-approve btn-approve-sug" data-id="${s.id}"><i class="fa-solid fa-check"></i> Duyệt</button>
                            <button class="btn-action-delete btn-reject-sug" data-id="${s.id}"><i class="fa-solid fa-xmark"></i> Từ chối</button>
                        </td>
                    </tr>
                `).join('');
            }

            // Tải danh sách từ vựng AI Chờ duyệt
            loadAiPending();
        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: red;">Lỗi tải đề xuất.</td></tr>';
        }
    }

    async function loadAiPending() {
        const tbody = document.getElementById('ai-pending-table-body');
        if (!tbody) return;
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: gray;"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải dữ liệu...</td></tr>';

        try {
            const res = await window.fetchWithAuth('http://localhost:3000/api/admin/ai-pending');
            if (!res.ok) throw new Error();
            const data = await res.json();

            if (data.pendingVocabularies.length === 0) {
                tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: gray;">Chưa có từ vựng AI chờ duyệt.</td></tr>';
                return;
            }

            tbody.innerHTML = data.pendingVocabularies.map(v => {
                const safeWord = escapeHtmlAttr(v.word);
                const safeReading = escapeHtmlAttr(v.reading);
                const safeVi = escapeHtmlAttr(v.meaning_vi || '');
                const safeEn = escapeHtmlAttr(v.meaning_en || '');
                const safeRoles = escapeHtmlAttr(v.roles || '');

                return `
                    <tr>
                        <td data-label="Từ vựng"><strong>${v.word}</strong></td>
                        <td data-label="Cách đọc">${v.reading}</td>
                        <td data-label="Nghĩa Việt" style="color: #10b981; font-weight: 500;">${v.meaning_vi || '-'}</td>
                        <td data-label="Nghĩa Anh">${v.meaning_en || '-'}</td>
                        <td data-label="Từ loại"><span class="tag-badge user">${v.roles || '-'}</span></td>
                        <td data-label="Hành động">
                            <button class="btn-action-edit btn-edit-ai-vocab" 
                                    data-id="${v.id}" 
                                    data-word="${safeWord}" 
                                    data-reading="${safeReading}" 
                                    data-vi="${safeVi}" 
                                    data-en="${safeEn}" 
                                    data-roles="${safeRoles}">
                                <i class="fa-regular fa-circle-check"></i>
                            </button>
                            <button class="btn-action-delete btn-reject-ai-vocab" data-id="${v.id}">
                                <i class="fa-regular fa-circle-xmark"></i>
                            </button>
                        </td>
                    </tr>
                `;
            }).join('');
        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: red;">Lỗi tải từ vựng AI.</td></tr>';
        }
    }

    const sugTbody = document.getElementById('suggestions-table-body');
    if (sugTbody) {
        sugTbody.addEventListener('click', async (e) => {
            const btnApprove = e.target.closest('.btn-approve-sug');
            if (btnApprove) {
                const id = btnApprove.getAttribute('data-id');
                try {
                    const res = await window.fetchWithAuth(`http://localhost:3000/api/admin/suggestions/${id}/approve`, { method: 'POST' });
                    if (res.ok) {
                        window.showToast("Đã duyệt góp ý thành công!");
                        loadSuggestions();
                    }
                } catch (err) { }
            }

            const btnReject = e.target.closest('.btn-reject-sug');
            if (btnReject) {
                const id = btnReject.getAttribute('data-id');
                try {
                    const res = await window.fetchWithAuth(`http://localhost:3000/api/admin/suggestions/${id}/reject`, { method: 'POST' });
                    if (res.ok) {
                        window.showToast("Đã từ chối góp ý.");
                        loadSuggestions();
                    }
                } catch (err) { }
            }
        });
    }

    const aiTbody = document.getElementById('ai-pending-table-body');
    if (aiTbody) {
        aiTbody.addEventListener('click', async (e) => {
            const btnEdit = e.target.closest('.btn-edit-ai-vocab');
            if (btnEdit) {
                document.getElementById('edit-ai-vocab-id').value = btnEdit.getAttribute('data-id');
                document.getElementById('edit-ai-vocab-word').value = btnEdit.getAttribute('data-word');
                document.getElementById('edit-ai-vocab-reading').value = btnEdit.getAttribute('data-reading');
                document.getElementById('edit-ai-vocab-meaning-vi').value = btnEdit.getAttribute('data-vi');
                document.getElementById('edit-ai-vocab-meaning-en').value = btnEdit.getAttribute('data-en');
                document.getElementById('edit-ai-vocab-roles').value = btnEdit.getAttribute('data-roles');

                const modal = document.getElementById('edit-ai-vocab-modal');
                if (modal) {
                    modal.classList.add('show');
                    modal.style.display = 'flex';
                }
            }

            const btnReject = e.target.closest('.btn-reject-ai-vocab');
            if (btnReject) {
                const id = btnReject.getAttribute('data-id');
                const confirm = await window.showConfirm("Từ chối từ vựng AI", "Bạn có chắc muốn từ chối đề xuất dịch thuật của AI này?");
                if (!confirm) return;
                try {
                    const res = await window.fetchWithAuth(`http://localhost:3000/api/admin/ai-pending/${id}`, { method: 'DELETE' });
                    if (res.ok) {
                        window.showToast("Đã từ chối từ vựng AI dịch.");
                        loadSuggestions();
                    } else {
                        window.showToast("Từ chối thất bại", "error");
                    }
                } catch (err) { window.showToast("Lỗi máy chủ", "error"); }
            }
        });
    }

    const editAiVocabCancel = document.getElementById('edit-ai-vocab-cancel');
    if (editAiVocabCancel) {
        editAiVocabCancel.onclick = () => {
            const modal = document.getElementById('edit-ai-vocab-modal');
            if (modal) {
                modal.classList.remove('show');
                modal.style.display = 'none';
            }
        };
    }

    const editAiVocabForm = document.getElementById('edit-ai-vocab-form');
    if (editAiVocabForm) {
        editAiVocabForm.onsubmit = async (e) => {
            e.preventDefault();
            const id = document.getElementById('edit-ai-vocab-id').value;
            const word = document.getElementById('edit-ai-vocab-word').value.trim();
            const reading = document.getElementById('edit-ai-vocab-reading').value.trim();
            const meaning_vi = document.getElementById('edit-ai-vocab-meaning-vi').value.trim();
            const meaning_en = document.getElementById('edit-ai-vocab-meaning-en').value.trim();
            const roles = document.getElementById('edit-ai-vocab-roles').value.trim();

            const btnSubmit = editAiVocabForm.querySelector('button[type="submit"]');
            const origText = btnSubmit.innerText;
            btnSubmit.innerText = 'Đang xử lý...';
            btnSubmit.disabled = true;

            try {
                const res = await window.fetchWithAuth(`http://localhost:3000/api/admin/ai-pending/${id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ word, reading, meaning_vi, meaning_en, roles })
                });

                if (res.ok) {
                    window.showToast("Đã duyệt từ vựng AI thành công!");
                    const modal = document.getElementById('edit-ai-vocab-modal');
                    if (modal) {
                        modal.classList.remove('show');
                        modal.style.display = 'none';
                    }
                    loadSuggestions();
                } else {
                    const data = await res.json();
                    window.showToast(data.error || "Phê duyệt thất bại", "error");
                }
            } catch (err) { window.showToast("Lỗi máy chủ", "error"); }
            finally {
                btnSubmit.innerText = origText;
                btnSubmit.disabled = false;
            }
        };
    }

    // ==========================================
    // TAB 5: QUẢN LÝ TỪ VỰNG (CRUD + BẢO VỆ HTML)
    // ==========================================
    let vocabCurrentPage = 1;
    let vocabSearchQuery = "";
    let vocabTotalPages = 1;

    async function loadVocabularies(page = 1, search = "") {
        const tbody = document.getElementById('vocabularies-table-body');
        if (!tbody) return;
        tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: gray;"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải dữ liệu...</td></tr>';

        try {
            const url = `http://localhost:3000/api/admin/vocabularies?page=${page}&search=${encodeURIComponent(search)}`;
            const res = await window.fetchWithAuth(url);
            if (!res.ok) throw new Error();
            const data = await res.json();

            if (!data.vocabularies || data.vocabularies.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: gray;">Không tìm thấy từ vựng nào.</td></tr>';
                document.getElementById('vocab-page-info').innerText = `Trang ${page} / 1`;
                vocabTotalPages = 1;
                return;
            }

            vocabTotalPages = data.pagination.totalPages;
            vocabCurrentPage = data.pagination.currentPage;
            const pageInfo = document.getElementById('vocab-page-info');
            if (pageInfo) pageInfo.innerText = `Trang ${vocabCurrentPage} / ${vocabTotalPages}`;

            // Render table rows (ÁP DỤNG ESCAPE HTML BẢO VỆ NÚT BẤM)
            tbody.innerHTML = data.vocabularies.map(v => {
                const meaningEn = v.meaning_en || '-';
                const meaningVi = v.meaning_vi || '-';
                const roles = v.roles || '-';

                // Tránh lỗi khi chuỗi chứa dấu nháy kép
                const safeWord = escapeHtmlAttr(v.word);
                const safeReading = escapeHtmlAttr(v.reading);
                const safeEn = escapeHtmlAttr(meaningEn);
                const safeVi = escapeHtmlAttr(meaningVi);
                const safeRoles = escapeHtmlAttr(roles);

                return `
                    <tr>
                        <td data-label="ID" style="font-family: monospace; font-size: 0.85em;">${v.id}</td>
                        <td data-label="Từ vựng"><strong>${v.word}</strong></td>
                        <td data-label="Cách đọc">${v.reading}</td>
                        <td data-label="Nghĩa Anh" style="max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${meaningEn}</td>
                        <td data-label="Nghĩa Việt" style="max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #10b981; font-weight: 500;">${meaningVi}</td>
                        <td data-label="Từ loại"><span class="tag-badge user">${roles}</span></td>
                        <td data-label="Hành động" style="text-align: center; white-space: nowrap;">
                            <div class="tooltip-wrapper" data-tooltip="Xem chi tiết">
                                <button class="btn-action-approve btn-view-vocab" data-id="${v.id}" data-word="${safeWord}" data-reading="${safeReading}" data-en="${safeEn}" data-vi="${safeVi}" data-roles="${safeRoles}" style="min-height: 40px; min-width: 40px; border-radius: 50%;"><i class="fa-solid fa-eye"></i></button>
                            </div>
                            <div class="tooltip-wrapper" data-tooltip="Sửa từ vựng">
                                <button class="btn-action-edit btn-edit-vocab" data-id="${v.id}" data-word="${safeWord}" data-reading="${safeReading}" data-en="${safeEn}" data-vi="${safeVi}" data-roles="${safeRoles}" style="min-height: 40px; min-width: 40px; border-radius: 50%;"><i class="fa-solid fa-pen-to-square"></i></button>
                            </div>
                            <div class="tooltip-wrapper" data-tooltip="Xóa từ vựng">
                                <button class="btn-action-delete btn-delete-vocab" data-id="${v.id}" style="min-height: 40px; min-width: 40px; border-radius: 50%;"><i class="fa-solid fa-trash-can"></i></button>
                            </div>
                        </td>
                    </tr>
                `;
            }).join('');
        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: red;">Lỗi tải danh sách từ vựng.</td></tr>';
        }
    }

    // Lắng nghe sự kiện cho TẤT CẢ các nút trong bảng từ vựng
    const vocabTbody = document.getElementById('vocabularies-table-body');
    if (vocabTbody) {
        vocabTbody.addEventListener('click', async (e) => {
            // Nút Xem
            const btnView = e.target.closest('.btn-view-vocab');
            if (btnView) {
                document.getElementById('detail-vocab-id').innerText = btnView.getAttribute('data-id');
                document.getElementById('detail-vocab-word').innerText = btnView.getAttribute('data-word');
                document.getElementById('detail-vocab-reading').innerText = btnView.getAttribute('data-reading');
                document.getElementById('detail-vocab-meaning-en').innerText = btnView.getAttribute('data-en');
                document.getElementById('detail-vocab-meaning-vi').innerText = btnView.getAttribute('data-vi');
                document.getElementById('detail-vocab-roles').innerText = btnView.getAttribute('data-roles');
                document.getElementById('vocab-detail-modal').classList.add('show');
            }

            // Nút Sửa
            const btnEdit = e.target.closest('.btn-edit-vocab');
            if (btnEdit) {
                document.getElementById('vocab-modal-title').innerHTML = '<i class="fa-solid fa-pen-to-square" style="color: #6c5ce7;"></i> Chỉnh sửa từ vựng';
                document.getElementById('vocab-id').value = btnEdit.getAttribute('data-id');
                document.getElementById('vocab-id').disabled = true;

                document.getElementById('vocab-word').value = btnEdit.getAttribute('data-word');
                document.getElementById('vocab-reading').value = btnEdit.getAttribute('data-reading');

                const enVal = btnEdit.getAttribute('data-en');
                document.getElementById('vocab-meaning-en').value = enVal === '-' ? '' : enVal;

                const viVal = btnEdit.getAttribute('data-vi');
                document.getElementById('vocab-meaning-vi').value = viVal === '-' ? '' : viVal;

                const roleVal = btnEdit.getAttribute('data-roles');
                document.getElementById('vocab-roles').value = roleVal === '-' ? '' : roleVal;

                document.getElementById('vocab-modal').classList.add('show');
            }

            // Nút Xóa
            const btnDelete = e.target.closest('.btn-delete-vocab');
            if (btnDelete) {
                const id = btnDelete.getAttribute('data-id');
                const confirm = await window.showConfirm("Xóa từ vựng", "Xóa vĩnh viễn từ vựng này? Hành động này không thể hoàn tác!");
                if (!confirm) return;
                try {
                    const res = await window.fetchWithAuth(`http://localhost:3000/api/admin/vocabularies/${id}`, { method: 'DELETE' });
                    if (res.ok) {
                        window.showToast("Đã xóa từ vựng thành công!");
                        loadVocabularies(vocabCurrentPage, vocabSearchQuery);
                    } else {
                        window.showToast("Xóa thất bại", "error");
                    }
                } catch (err) { window.showToast("Lỗi máy chủ", "error"); }
            }
        });
    }

    // Các sự kiện Form Từ Vựng khác
    const btnAddVocab = document.getElementById('btn-add-vocab');
    if (btnAddVocab) {
        btnAddVocab.onclick = () => {
            document.getElementById('vocab-modal-title').innerHTML = '<i class="fa-solid fa-plus" style="color: #6c5ce7;"></i> Thêm từ vựng mới';
            document.getElementById('vocab-id').value = '';
            document.getElementById('vocab-id').disabled = false;
            document.getElementById('vocab-word').value = '';
            document.getElementById('vocab-reading').value = '';
            document.getElementById('vocab-meaning-en').value = '';
            document.getElementById('vocab-meaning-vi').value = '';
            document.getElementById('vocab-roles').value = '';
            document.getElementById('vocab-modal').classList.add('show');
        };
    }

    const vocabCancel = document.getElementById('vocab-cancel');
    if (vocabCancel) vocabCancel.onclick = () => document.getElementById('vocab-modal').classList.remove('show');

    const vocabDetailClose = document.getElementById('vocab-detail-close');
    if (vocabDetailClose) vocabDetailClose.onclick = () => document.getElementById('vocab-detail-modal').classList.remove('show');

    const vocabForm = document.getElementById('vocab-form');
    if (vocabForm) {
        vocabForm.onsubmit = async (e) => {
            e.preventDefault();
            const id = document.getElementById('vocab-id').value.trim();
            const word = document.getElementById('vocab-word').value.trim();
            const reading = document.getElementById('vocab-reading').value.trim();
            const meaning_en = document.getElementById('vocab-meaning-en').value.trim();
            const meaning_vi = document.getElementById('vocab-meaning-vi').value.trim();
            const roles = document.getElementById('vocab-roles').value.trim();

            const isEdit = document.getElementById('vocab-id').disabled;
            const bodyData = { word, reading, meaning_en, meaning_vi, roles };
            if (!isEdit && id) bodyData.id = id;

            const url = isEdit ? `http://localhost:3000/api/admin/vocabularies/${id}` : `http://localhost:3000/api/admin/vocabularies`;
            const method = isEdit ? 'PUT' : 'POST';

            const btnSubmit = document.getElementById('btn-vocab-submit');
            const origText = btnSubmit.innerText;
            btnSubmit.innerText = 'Đang lưu...';
            btnSubmit.disabled = true;

            try {
                const res = await window.fetchWithAuth(url, {
                    method: method,
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(bodyData)
                });
                if (res.ok) {
                    window.showToast(isEdit ? "Cập nhật thành công!" : "Đã thêm thành công!");
                    const vocabModal = document.getElementById('vocab-modal');
                    vocabModal.classList.remove('show');
                    vocabModal.style.display = 'none';
                    loadVocabularies(vocabCurrentPage, vocabSearchQuery);
                } else {
                    window.showToast("Thao tác thất bại", "error");
                }
            } catch (err) { window.showToast("Lỗi máy chủ", "error"); }
            finally {
                btnSubmit.innerText = origText;
                btnSubmit.disabled = false;
            }
        };
    }

    // Tìm kiếm và Phân trang Từ vựng
    let searchTimeout = null;
    const vocabSearchInput = document.getElementById('vocab-search-input');
    if (vocabSearchInput) {
        vocabSearchInput.oninput = (e) => {
            clearTimeout(searchTimeout);
            vocabSearchQuery = e.target.value.trim();
            searchTimeout = setTimeout(() => {
                vocabCurrentPage = 1;
                loadVocabularies(vocabCurrentPage, vocabSearchQuery);
            }, 300);
        };
    }

    const btnVocabPrev = document.getElementById('btn-vocab-prev');
    if (btnVocabPrev) {
        btnVocabPrev.onclick = () => {
            if (vocabCurrentPage > 1) {
                vocabCurrentPage--;
                loadVocabularies(vocabCurrentPage, vocabSearchQuery);
            }
        };
    }

    const btnVocabNext = document.getElementById('btn-vocab-next');
    if (btnVocabNext) {
        btnVocabNext.onclick = () => {
            if (vocabCurrentPage < vocabTotalPages) {
                vocabCurrentPage++;
                loadVocabularies(vocabCurrentPage, vocabSearchQuery);
            }
        };
    }

    // ==========================================
    // TAB 6: CẤU HÌNH HỆ THỐNG
    // ==========================================
    async function loadSettings() {
        try {
            const res = await fetch('/api/auth/settings');
            if (res.ok) {
                const data = await res.json();
                const githubInput = document.getElementById('setting-github');
                const facebookInput = document.getElementById('setting-facebook');
                const websiteInput = document.getElementById('setting-website');
                const gmailInput = document.getElementById('setting-gmail');

                if (githubInput) githubInput.value = data.settings.github_url || '';
                if (facebookInput) facebookInput.value = data.settings.facebook_url || '';
                if (websiteInput) websiteInput.value = data.settings.website_url || '';
                if (gmailInput) gmailInput.value = data.settings.contact_gmail || '';
            }
        } catch (err) {
            console.error("Lỗi tải cấu hình:", err);
        }
    }

    const adminSettingsForm = document.getElementById('admin-settings-form');
    if (adminSettingsForm) {
        adminSettingsForm.onsubmit = async (e) => {
            e.preventDefault();
            const github_url = document.getElementById('setting-github').value.trim();
            const facebook_url = document.getElementById('setting-facebook').value.trim();
            const website_url = document.getElementById('setting-website').value.trim();
            const contact_gmail = document.getElementById('setting-gmail').value.trim();

            const btnSubmit = adminSettingsForm.querySelector('button[type="submit"]');
            const originalText = btnSubmit ? btnSubmit.innerText : 'Lưu cấu hình';
            if (btnSubmit) {
                btnSubmit.innerText = 'Đang lưu...';
                btnSubmit.disabled = true;
            }

            try {
                const res = await window.fetchWithAuth('http://localhost:3000/api/admin/settings', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ github_url, facebook_url, website_url, contact_gmail })
                });
                if (res.ok) {
                    window.showToast("Cập nhật cấu hình hệ thống thành công!");
                } else {
                    const data = await res.json();
                    window.showToast(data.error || "Cập nhật thất bại!", "error");
                }
            } catch (err) {
                window.showToast("Lỗi máy chủ", "error");
            } finally {
                if (btnSubmit) {
                    btnSubmit.innerText = originalText;
                    btnSubmit.disabled = false;
                }
            }
        };
    }
});