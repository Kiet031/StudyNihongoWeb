/* =========================================================
   ADMIN.JS - XỬ LÝ LOGIC TRANG QUẢN TRỊ VIÊN (ADMIN DASHBOARD)
   ========================================================= */

document.addEventListener('DOMContentLoaded', async () => {
    await window.authSession.ready;
    // ==========================================
    // HÀM HỖ TRỢ: LÀM SẠCH KÝ TỰ ĐẶC BIỆT CHỐNG VỠ HTML
    // ==========================================
    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    // 1. KIỂM TRA BẢO MẬT BAN ĐẦU
    const signedIn = window.authSession.isSignedIn();
    const role = window.authSession.getProfile()?.role;

    if (!signedIn || role !== 'admin') {
        window.showToast("Quyền truy cập bị từ chối. Chỉ dành cho Quản trị viên!", "error");
        setTimeout(() => window.location.href = '../index.html', 1500);
        return;
    }

    const tabs = document.querySelectorAll('.admin-rail .admin-tab');
    const tabContents = document.querySelectorAll('.admin-tab-content');
    const heading = document.getElementById('admin-title');
    const description = document.getElementById('admin-description');
    const railToggle = document.querySelector('.admin-rail-toggle');
    const descriptions = {
        'tab-overview': 'Theo dõi hoạt động học tập và tra cứu trên Hanano.',
        'tab-users': 'Xem tài khoản và quản lý quyền truy cập.',
        'tab-sets': 'Xem các bộ thẻ và tài khoản sở hữu.',
        'tab-public-sets': 'Xử lý báo cáo và gỡ bộ thẻ khỏi trang Khám phá.',
        'tab-suggestions': 'Duyệt đóng góp từ học viên và bản dịch từ AI.',
        'tab-vocabularies': 'Tìm kiếm và chỉnh sửa mục từ trong từ điển.',
        'tab-jlpt': 'Nhập, duyệt và công khai bộ đề cho học viên.',
        'tab-videos': 'Chọn video YouTube cho học viên ngồi xem và nghe.',
        'tab-settings': 'Quản lý các liên kết hiển thị trên Hanano.'
    };

    function selectTab(id, focus = false) {
        const tab = Array.from(tabs).find(button => button.dataset.tab === id);
        if (!tab) return;
        tabs.forEach(button => {
            button.classList.toggle('active', button === tab);
            button.setAttribute('aria-pressed', String(button === tab));
        });
        tabContents.forEach(panel => panel.classList.toggle('active', panel.id === id));
        heading.textContent = tab.querySelector('span').textContent;
        description.textContent = descriptions[id];
        railToggle.setAttribute('aria-expanded', 'false');
        if (focus) heading.focus();

        if (id === 'tab-overview') loadAnalytics();
        if (id === 'tab-users') loadUsers();
        if (id === 'tab-sets') loadFlashcardSets();
        if (id === 'tab-public-sets') loadPublicSets();
        if (id === 'tab-suggestions') loadSuggestions();
        if (id === 'tab-vocabularies') {
            vocabCurrentPage = 1;
            loadVocabularies(vocabCurrentPage, vocabSearchQuery);
        }
        if (id === 'tab-settings') loadSettings();
        if (id === 'tab-jlpt') window.initJlptImport();
        if (id === 'tab-videos') window.loadAdminVideos();
    }

    function selectFromLocation(focus) {
        const hash = location.hash.slice(1).split('/')[0];   // #tab-public-sets/<id> opens one set inside that tab
        const initial = new URLSearchParams(location.search).has('jlpt') ? 'tab-jlpt' : 'tab-overview';
        selectTab(Object.hasOwn(descriptions, hash) ? hash : initial, focus);
    }
    railToggle.addEventListener('click', () => {
        railToggle.setAttribute('aria-expanded', String(railToggle.getAttribute('aria-expanded') === 'false'));
    });
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            const hash = `#${tab.dataset.tab}`;
            if (location.hash === hash) selectTab(tab.dataset.tab, true);
            else location.hash = hash;
        });
    });
    window.addEventListener('hashchange', () => selectFromLocation(true));

    async function loadSuggestionsCount() {
        try {
            const res = await window.fetchWithAuth('/api/admin/suggestions');
            const resAi = await window.fetchWithAuth('/api/admin/ai-pending');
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
        const metrics = document.getElementById('admin-metrics');
        const status = document.getElementById('metrics-status');
        metrics.setAttribute('aria-busy', 'true');
        status.textContent = 'Đang tải số liệu…';
        try {
            const res = await window.fetchWithAuth('/api/admin/analytics');
            if (!res.ok) throw new Error();
            const data = await res.json();
            const stats = data.analytics;

            const elUsers = document.getElementById('stat-users');
            const elSets = document.getElementById('stat-sets');
            const elLookups = document.getElementById('stat-lookups');

            const number = new Intl.NumberFormat('vi-VN');
            // Tallies count up from zero (ease-out, 0.9 s); reduced motion shows the final value at once.
            const countUp = (el, value) => {
                const target = Number(value) || 0;
                if (!el) return;
                if (target <= 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = number.format(target); return; }
                const start = performance.now();
                const step = (now) => {
                    const t = Math.min(1, (now - start) / 900);
                    el.textContent = number.format(Math.round(target * (1 - Math.pow(1 - t, 3))));
                    if (t < 1) requestAnimationFrame(step);
                };
                requestAnimationFrame(step);
            };
            countUp(elUsers, stats.totalUsers);
            countUp(elSets, stats.totalSets);
            countUp(elLookups, stats.totalLookups);

            const hotList = document.getElementById('hot-keywords-list');
            if (hotList) {
                if (stats.hotKeywords && stats.hotKeywords.length > 0) {
                    const max = Math.max(1, ...stats.hotKeywords.map(item => Number(item.count) || 0));
                    hotList.innerHTML = stats.hotKeywords.map((item, index) => `
                        <li><span class="admin-rank">${index + 1}</span><strong lang="ja">${escapeHtml(item.keyword)}</strong>
                            <meter min="0" max="${max}" value="${Number(item.count) || 0}" aria-hidden="true"></meter>
                            <span class="admin-rank-count">${number.format(item.count)} lượt</span></li>
                    `).join('');
                } else {
                    hotList.innerHTML = '<li class="admin-list-empty">Chưa có từ khóa tìm kiếm nào.</li>';
                }
            }
            status.textContent = '';
        } catch (err) {
            status.textContent = 'Không tải được số liệu tổng quan.';
            console.error(err);
        } finally {
            metrics.setAttribute('aria-busy', 'false');
        }
    }

    // ==========================================
    // TAB 2: QUẢN LÝ NGƯỜI DÙNG (Sử dụng Event Delegation)
    // ==========================================
    async function loadUsers() {
        const tbody = document.getElementById('users-table-body');
        if (!tbody) return;
        tbody.innerHTML = '<tr><td colspan="6" class="admin-table-status"><span role="status" class="admin-table-loading">Đang tải dữ liệu…</span></td></tr>';

        try {
            const res = await window.fetchWithAuth('/api/admin/users');
            if (!res.ok) throw new Error();
            const data = await res.json();

            if (data.users.length === 0) {
                tbody.innerHTML = '<tr><td colspan="6" class="admin-table-status">Chưa có người dùng nào.</td></tr>';
                return;
            }

            tbody.innerHTML = data.users.map(u => {
                const safeName = escapeHtml(u.username);
                const safeEmail = escapeHtml(u.email || '');
                return `
                    <tr>
                        <td data-label="ID">${escapeHtml(u.id)}</td>
                        <td data-label="Tên đăng nhập"><strong data-user-name></strong></td>
                        <td data-label="Email">${escapeHtml(u.email || 'Chưa liên kết')}</td>
                        <td data-label="Vai trò"><span class="tag-badge ${u.role === 'admin' ? 'admin' : 'user'}">${u.role === 'admin' ? 'Quản trị viên' : 'Học viên'}</span></td>
                        <td data-label="Ngày tham gia">${new Date(u.created_at).toLocaleDateString('vi-VN')}</td>
                        <td data-label="Hành động">
                            <button class="btn-action-edit btn-edit-user" aria-label="Sửa tài khoản" title="Sửa tài khoản" data-id="${escapeHtml(u.id)}" data-username="${safeName}" data-email="${safeEmail}" data-role="${escapeHtml(u.role)}"><i class="fa-solid fa-user-pen"></i></button>
                            <button class="btn-action-delete btn-delete-user" aria-label="Xóa tài khoản" title="Xóa tài khoản" data-id="${escapeHtml(u.id)}"><i class="fa-solid fa-trash-can"></i></button>
                        </td>
                    </tr>
                `;
            }).join('');
            Array.from(tbody.rows).forEach((row, index) => {
                row.querySelector('[data-user-name]').textContent = data.users[index].username;
            });
        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="6" class="admin-table-status admin-table-error">Không thể tải danh sách người dùng.</td></tr>';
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
                userModal.showModal();
            }

            const btnDelete = e.target.closest('.btn-delete-user');
            if (btnDelete) {
                const id = Number(btnDelete.dataset.id);
                const proof = await window.requestAccountDeletion('Xóa vĩnh viễn tài khoản này? Thao tác không thể hoàn tác.', id);
                if (!proof) return;
                try {
                    const res = await window.fetchWithAuth(`/api/admin/users/${id}`, {
                        method: 'DELETE',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(proof)
                    });
                    if (res.ok) {
                        window.showToast("Đã xóa thành công!");
                        loadUsers();
                    } else {
                        const data = await res.json();
                        window.showToast(data.error || 'Xóa thất bại', 'error');
                    }
                } catch (err) { window.showToast("Lỗi máy chủ", "error"); }
            }
        });
    }

    const editUserCancel = document.getElementById('edit-user-cancel');
    if (editUserCancel) {
        editUserCancel.onclick = () => {
            const userModal = document.getElementById('edit-user-modal');
            userModal.close();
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
                const res = await window.fetchWithAuth(`/api/admin/users/${id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username, email, role })
                });
                if (res.ok) {
                    window.showToast("Cập nhật thành công!");

                    const userModal = document.getElementById('edit-user-modal');
                    userModal.close();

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
        tbody.innerHTML = '<tr><td colspan="5" class="admin-table-status"><span role="status" class="admin-table-loading">Đang tải dữ liệu…</span></td></tr>';
        // ... (Giữ nguyên logic load flashcard)
        try {
            const res = await window.fetchWithAuth('/api/admin/flashcard-sets');
            if (!res.ok) throw new Error();
            const data = await res.json();

            if (data.sets.length === 0) {
                tbody.innerHTML = '<tr><td colspan="5" class="admin-table-status">Chưa có bộ thẻ ghi nhớ nào.</td></tr>';
                return;
            }

            tbody.innerHTML = data.sets.map(s => `
                <tr>
                    <td data-label="ID">${escapeHtml(s.id)}</td>
                    <td data-label="Tiêu đề">
                        <div class="fade-text-container" title="${escapeHtml(s.title)}">
                            <strong>${escapeHtml(s.title)}</strong>
                        </div>
                    </td>
                    <td data-label="Người sở hữu"><span>${escapeHtml(s.owner_name)}</span></td>
                    <td data-label="Ngày khởi tạo">${new Date(s.created_at).toLocaleDateString('vi-VN')}</td>
                    <td data-label="Hành động">
                        <button class="btn-action-delete btn-delete-set" aria-label="Xóa bộ thẻ" title="Xóa bộ thẻ" data-id="${escapeHtml(s.id)}"><i class="fa-solid fa-trash-can"></i></button>
                    </td>
                </tr>
            `).join('');
        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="5" class="admin-table-status admin-table-error">Lỗi tải danh sách bộ thẻ.</td></tr>';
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
                    const res = await window.fetchWithAuth(`/api/admin/flashcard-sets/${id}`, { method: 'DELETE' });
                    if (res.ok) {
                        window.showToast("Đã xóa bộ thẻ thành công!");
                        loadFlashcardSets();
                    }
                } catch (err) { window.showToast("Lỗi máy chủ", "error"); }
            }
        });
    }

    // ==========================================
    // TAB 3b: KIỂM DUYỆT BỘ THẺ CÔNG KHAI
    // A one-line list (filter chips, search) and, at #tab-public-sets/<id>, one set on its own page.
    // ==========================================
    const REPORT_REASONS = { spam: 'Spam hoặc quảng cáo', inappropriate: 'Nội dung không phù hợp', copyright: 'Vi phạm bản quyền', other: 'Lý do khác' };
    const REASON_ICONS = { spam: 'fa-bullhorn', inappropriate: 'fa-triangle-exclamation', copyright: 'fa-copyright', other: 'fa-circle-question' };
    const PUBLIC_FILTERS = {
        open: { test: s => s.openReports > 0, empty: 'Không có báo cáo nào cần xử lý 🎉', noun: ' cần xử lý' },
        live: { test: s => s.isPublic, empty: 'Chưa có bộ thẻ nào đang công khai.', noun: ' đang công khai' },
        off: { test: s => !!s.moderatedAt, empty: 'Chưa gỡ bộ thẻ nào.', noun: ' đã gỡ' },
        all: { test: () => true, empty: 'Chưa có bộ thẻ nào được công khai hoặc bị báo cáo.', noun: '' }
    };
    const publicTab = document.getElementById('tab-public-sets');
    const publicList = document.getElementById('public-sets-table-body');
    const publicListView = document.getElementById('public-sets-list-view');
    const publicDetail = document.getElementById('public-set-detail');
    const publicSearch = document.getElementById('public-sets-search');
    const publicStatus = document.getElementById('public-sets-status');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let publicSets = null;       // null until the first answer, so only the first load shows the skeleton
    let publicFilter = null;     // picked on the first load: "Cần xử lý" when something waits, otherwise "Tất cả"
    let publicFocus = null;      // where focus goes after the next render: 'detail' or a set id

    const kindOf = s => (s.moderatedAt ? 'off' : s.openReports > 0 ? 'open' : s.isPublic ? 'live' : 'private');
    const stateOf = s => (s.moderatedAt ? ['fa-ban ic-off', 'Đã gỡ'] : s.isPublic ? ['fa-globe ic-live', 'Công khai'] : ['fa-lock ic-private', 'Riêng tư']);
    const rank = s => (s.openReports > 0 ? 0 : s.isPublic ? 1 : 2);   // open reports first (most first), then public, then the rest
    const shortDate = d => new Date(d).toLocaleDateString('vi-VN');
    const findPublicSet = id => publicSets?.find(s => String(s.id) === String(id));

    function setPublicBadge(n) {
        const badge = document.getElementById('public-sets-badge');
        badge.textContent = n;
        badge.hidden = !n;
    }

    async function loadPublicSetsCount() {
        try {
            const res = await window.fetchWithAuth('/api/admin/public-sets/open-count');
            if (!res.ok) return;
            const { sets } = await res.json();
            setPublicBadge(sets);
        } catch (err) { console.error(err); }
    }

    function publicActions(s, short) {
        const id = escapeHtml(s.id);
        const label = (full, brief) => (short ? `<span class="pub-txt">${brief}</span>` : full);
        return [
            s.isPublic ? `<button class="admin-button btn-public-unpublish" type="button" data-id="${id}" data-title="${escapeHtml(s.title)}" title="Gỡ công khai"><i class="fa-solid fa-eye-slash ic-open" aria-hidden="true"></i>${label('Gỡ công khai', 'Gỡ công khai')}</button>` : '',
            s.openReports ? `<button class="admin-button btn-public-dismiss" type="button" data-id="${id}" title="Bỏ qua báo cáo"><i class="fa-solid fa-check" aria-hidden="true"></i>${label('Bỏ qua báo cáo', 'Bỏ qua')}</button>` : '',
            s.moderatedAt ? `<button class="admin-button btn-public-allow" type="button" data-id="${id}" title="Cho phép lại"><i class="fa-solid fa-rotate-left ic-live" aria-hidden="true"></i>${label('Cho phép lại', 'Cho phép lại')}</button>` : ''
        ].join('');
    }

    function publicRow(s) {
        const id = escapeHtml(s.id);
        const [icon, state] = stateOf(s);
        return `
            <li class="pub-row is-${kindOf(s)}" data-id="${id}">
                <button type="button" class="pub-head" data-id="${id}" title="Xem chi tiết"><i class="fa-solid fa-chevron-right" aria-hidden="true"></i><span class="pub-title">${escapeHtml(s.title)}</span></button>
                <span class="pub-state" title="${state}"><i class="fa-solid ${icon}" aria-hidden="true"></i><span class="pub-txt">${state}</span></span>
                ${s.openReports ? `<span class="pub-flag" title="${escapeHtml(s.openReports)} báo cáo"><i class="fa-solid fa-flag ic-open" aria-hidden="true"></i>${escapeHtml(s.openReports)}<span class="ds-visually-hidden"> báo cáo</span></span>` : ''}
                <div class="pub-actions">${publicActions(s, true)}</div>
            </li>`;
    }

    // A title that does not fit fades out at its end.
    const markCutTitles = () => publicList.querySelectorAll('.pub-title').forEach(t => t.classList.toggle('is-cut', t.scrollWidth > t.clientWidth + 1));
    new ResizeObserver(markCutTitles).observe(publicList);

    function updatePublicCounts() {
        publicTab.querySelectorAll('.pub-chip').forEach(chip => {
            chip.setAttribute('aria-pressed', String(chip.dataset.filter === publicFilter));
            chip.querySelector('.pub-chip-n').textContent = publicSets ? publicSets.filter(PUBLIC_FILTERS[chip.dataset.filter].test).length : '';
        });
        if (publicSets) setPublicBadge(publicSets.filter(PUBLIC_FILTERS.open.test).length);
    }

    function shownPublicSets() {
        const q = publicSearch.value.trim().toLocaleLowerCase('vi');
        return publicSets.filter(PUBLIC_FILTERS[publicFilter].test)
            .filter(s => !q || `${s.title} ${s.owner}`.toLocaleLowerCase('vi').includes(q))
            .sort((a, b) => rank(a) - rank(b) || b.openReports - a.openReports);
    }

    function renderPublicList() {
        updatePublicCounts();
        const query = publicSearch.value.trim();
        const shown = shownPublicSets();
        publicStatus.textContent = `${shown.length} bộ${PUBLIC_FILTERS[publicFilter].noun}${query ? ` khớp “${query}”` : ''}`;
        publicList.innerHTML = shown.length ? shown.map(publicRow).join('')
            : `<li class="pub-empty"><i class="fa-regular ${query ? 'fa-face-meh' : 'fa-circle-check'}" aria-hidden="true"></i>${query ? `Không có bộ nào khớp “${escapeHtml(query)}”.` : PUBLIC_FILTERS[publicFilter].empty}</li>`;
        markCutTitles();
    }

    function renderPublicDetail(id) {
        const s = findPublicSet(id);
        const back = '<button type="button" class="pub-back"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i>Danh sách bộ thẻ</button>';
        if (!s) {
            publicDetail.innerHTML = `<article class="pub-detail">${back}<p class="pub-empty"><i class="fa-regular fa-folder-open" aria-hidden="true"></i>Không tìm thấy bộ thẻ này trong danh sách kiểm duyệt.</p></article>`;
            return;
        }
        const [icon, state] = stateOf(s);
        const tally = Object.entries(s.reports.reduce((m, r) => ({ ...m, [r.reason]: (m[r.reason] || 0) + 1 }), {}))
            .sort((a, b) => b[1] - a[1])
            .map(([reason, n]) => `<li>${escapeHtml(REPORT_REASONS[reason] || reason)} <b>${n}</b></li>`).join('');
        const reports = s.reports.map(r => `
            <li><details class="nihongo-disclosure pub-report"><summary><i class="fa-solid ${REASON_ICONS[r.reason] || 'fa-circle-question'} ic-open" aria-hidden="true"></i><strong>${escapeHtml(REPORT_REASONS[r.reason] || r.reason)}</strong><time datetime="${escapeHtml(r.createdAt)}">${shortDate(r.createdAt)}</time></summary>
                <div class="pub-report-body"><p class="pub-report-by"><i class="fa-regular fa-user" aria-hidden="true"></i><span class="ds-visually-hidden">Người báo cáo:</span>${escapeHtml(r.reporter)}</p>${r.note ? `<p>${escapeHtml(r.note)}</p>` : '<p class="is-none">Không kèm ghi chú.</p>'}</div></details></li>`).join('');
        publicDetail.innerHTML = `<article class="pub-detail" aria-labelledby="pub-detail-title">
            ${back}
            <header class="pub-detail-head is-${kindOf(s)}">
                <h2 class="pub-detail-title" id="pub-detail-title" tabindex="-1">${escapeHtml(s.title)}</h2>
                <div class="pub-detail-tags">
                    <span class="pub-state"><i class="fa-solid ${icon}" aria-hidden="true"></i>${state}</span>
                    ${s.openReports ? `<span class="pub-flag"><i class="fa-solid fa-flag ic-open" aria-hidden="true"></i>${escapeHtml(s.openReports)} báo cáo chờ xử lý</span>` : ''}
                </div>
                <div class="pub-detail-actions">
                    ${publicActions(s, false)}
                    ${s.isPublic ? `<a class="admin-button pub-open" href="../FlashCard/explore.html?id=${encodeURIComponent(s.id)}" target="_blank" rel="noopener"><i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i>Mở trên trang Khám phá<span class="ds-visually-hidden"> (mở tab mới)</span></a>` : ''}
                </div>
            </header>
            <dl class="pub-facts-grid">
                <div class="is-wide"><dt><i class="fa-regular fa-user" aria-hidden="true"></i>Người đăng</dt><dd>${escapeHtml(s.owner)}</dd></div>
                <div><dt><i class="fa-regular fa-clone" aria-hidden="true"></i>Số thẻ</dt><dd>${escapeHtml(s.cards)}</dd></div>
                <div><dt><i class="fa-regular fa-bookmark" aria-hidden="true"></i>Lượt lưu</dt><dd>${escapeHtml(s.copies)}</dd></div>
                <div class="is-wide"><dt><i class="fa-regular fa-calendar" aria-hidden="true"></i>${s.moderatedAt ? 'Gỡ ngày' : 'Công khai ngày'}</dt><dd>${(s.moderatedAt || s.publishedAt) ? shortDate(s.moderatedAt || s.publishedAt) : '—'}</dd></div>
            </dl>
            <section class="pub-reports-section" aria-labelledby="pub-reports-title">
                <h3 class="pub-section-title" id="pub-reports-title"><i class="fa-solid fa-flag ic-open" aria-hidden="true"></i>Báo cáo chờ xử lý (${s.reports.length})</h3>
                ${reports ? `<ul class="pub-tally" aria-label="Theo lý do">${tally}</ul><ol class="pub-report-list">${reports}</ol>`
                    : '<p class="pub-empty"><i class="fa-regular fa-circle-check" aria-hidden="true"></i>Không có báo cáo nào chờ xử lý.</p>'}
            </section>
        </article>`;
    }

    // Shows the list or the one set the address asks for, then puts focus where the last click asked.
    function renderPublicView() {
        const detailId = location.hash.startsWith('#tab-public-sets/') ? decodeURIComponent(location.hash.slice('#tab-public-sets/'.length)) : null;
        const active = document.activeElement;
        publicListView.hidden = !!detailId;
        publicDetail.hidden = !detailId;
        if (detailId) { updatePublicCounts(); renderPublicDetail(detailId); } else renderPublicList();
        // a redraw must not drop focus to the page: go where the click asked, or back to the same set
        const focus = publicFocus || (active && !active.isConnected && (detailId ? 'detail' : active.closest('[data-id]')?.dataset.id));
        publicFocus = null;
        if (focus === 'detail') document.getElementById('pub-detail-title')?.focus();
        else if (focus) publicList.querySelector(`.pub-head[data-id="${CSS.escape(focus)}"]`)?.focus();
    }

    async function loadPublicSets({ quiet = false } = {}) {
        if (publicSets) { if (!quiet) renderPublicView(); }   // show what we have at once; the answer below only redraws if something changed
        else {
            publicListView.hidden = false;
            publicDetail.hidden = true;
            publicStatus.textContent = 'Đang tải danh sách…';
            publicList.innerHTML = Array.from({ length: 4 }, () => '<li class="pub-row pub-skeleton" aria-hidden="true"><span></span></li>').join('');
        }
        try {
            const res = await window.fetchWithAuth('/api/admin/public-sets');
            if (!res.ok) throw new Error();
            const { sets } = await res.json();
            const changed = JSON.stringify(sets) !== JSON.stringify(publicSets);
            publicSets = sets;
            publicFilter ??= sets.some(PUBLIC_FILTERS.open.test) ? 'open' : 'all';
            if (changed) renderPublicView(); else updatePublicCounts();
        } catch (err) {
            if (publicSets) { window.showToast('Không tải lại được danh sách bộ thẻ công khai.', 'error'); return; }
            publicStatus.textContent = '';
            publicList.innerHTML = '<li class="pub-error" role="alert"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>Không tải được danh sách bộ thẻ. Kiểm tra kết nối rồi thử lại.<button type="button" class="admin-button pub-retry"><i class="fa-solid fa-rotate-right" aria-hidden="true"></i>Thử lại</button></li>';
        }
    }

    // After an action: change the set here at once (as the server just did), then let a quiet reload confirm it.
    async function applyPublicAction(id, action) {
        const s = findPublicSet(id);
        if (!s) return;
        if (action === 'unpublish') Object.assign(s, { isPublic: false, moderatedAt: new Date().toISOString(), openReports: 0, reports: [] });
        if (action === 'dismiss') Object.assign(s, { openReports: 0, reports: [] });
        if (action === 'allow') s.moderatedAt = null;
        updatePublicCounts();
        if (!publicDetail.hidden) {
            publicFocus = 'detail';
            renderPublicView();
            return;
        }
        const row = publicList.querySelector(`.pub-row[data-id="${CSS.escape(String(id))}"]`);
        if (!row) return renderPublicList();
        row.outerHTML = publicRow(s);
        const updated = publicList.querySelector(`.pub-row[data-id="${CSS.escape(String(id))}"]`);
        markCutTitles();
        if (PUBLIC_FILTERS[publicFilter].test(s)) { updated.querySelector('.pub-head').focus(); return; }
        // The set no longer belongs to this filter: let it slide out, then close the gap.
        const next = updated.nextElementSibling?.dataset.id || updated.previousElementSibling?.dataset.id;
        if (!reduceMotion.matches) {
            await updated.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(1.5rem)' }],
                { duration: 260, delay: 220, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
        }
        publicFocus = next || null;
        renderPublicView();
        if (!next) publicSearch.focus();
    }

    publicSearch.addEventListener('input', () => { if (publicSets) renderPublicList(); });
    publicTab.addEventListener('click', async (e) => {
        const chip = e.target.closest('.pub-chip');
        if (chip) {
            if (!publicSets) return;
            publicFilter = chip.dataset.filter;
            renderPublicList();
            return;
        }
        const head = e.target.closest('.pub-head');
        if (head) {
            publicFocus = 'detail';
            location.hash = `#tab-public-sets/${encodeURIComponent(head.dataset.id)}`;
            return;
        }
        if (e.target.closest('.pub-back')) {
            publicFocus = location.hash.slice('#tab-public-sets/'.length);
            location.hash = '#tab-public-sets';
            return;
        }
        if (e.target.closest('.pub-retry')) { loadPublicSets(); return; }

        const button = e.target.closest('.btn-public-unpublish, .btn-public-dismiss, .btn-public-allow');
        if (!button) return;
        const id = button.dataset.id;
        const action = button.classList.contains('btn-public-unpublish') ? 'unpublish'
            : button.classList.contains('btn-public-dismiss') ? 'dismiss' : 'allow';
        if (action === 'unpublish' && !await window.showConfirm('Gỡ công khai bộ thẻ?',
            `"${button.dataset.title}" sẽ về chế độ riêng tư và biến khỏi trang Khám phá. Dữ liệu của người dùng không bị xóa; chủ bộ không tự công khai lại được cho tới khi bạn cho phép.`,
            { okLabel: 'Gỡ công khai' })) return;
        button.disabled = true;
        try {
            const res = await window.fetchWithAuth(`/api/admin/public-sets/${encodeURIComponent(id)}/${action}`, { method: 'POST' });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || 'Không xử lý được bộ thẻ này.');
            window.showToast({ unpublish: 'Đã gỡ bộ thẻ khỏi trang Khám phá.', dismiss: 'Đã bỏ qua các báo cáo.', allow: 'Chủ bộ có thể công khai lại bộ thẻ này.' }[action]);
            await applyPublicAction(id, action);
            loadPublicSetsCount();
            loadPublicSets({ quiet: true });
        } catch (err) {
            window.showToast(err.message, 'error');
            button.disabled = false;
        }
    });

    // ==========================================
    // TAB 4: PHÊ DUYỆT GÓP Ý (Sử dụng Event Delegation)
    // ==========================================
    async function loadSuggestions() {
        const tbody = document.getElementById('suggestions-table-body');
        if (!tbody) return;
        tbody.innerHTML = '<tr><td colspan="5" class="admin-table-status"><span role="status" class="admin-table-loading">Đang tải dữ liệu…</span></td></tr>';

        try {
            const res = await window.fetchWithAuth('/api/admin/suggestions');
            if (!res.ok) throw new Error();
            const data = await res.json();

            loadSuggestionsCount();

            if (data.suggestions.length === 0) {
                tbody.innerHTML = '<tr><td colspan="5" class="admin-table-status">Chưa có đề xuất chờ duyệt.</td></tr>';
            } else {
                tbody.innerHTML = data.suggestions.map(s => `
                    <tr>
                        <td data-label="Từ vựng"><strong>${escapeHtml(s.word)}</strong></td>
                        <td data-label="Cách đọc">${escapeHtml(s.reading)}</td>
                        <td data-label="Nghĩa mới" data-suggested-meaning></td>
                        <td data-label="Người đóng góp" data-contributor></td>
                        <td data-label="Hành động">
                            <button class="btn-action-approve btn-approve-sug" data-id="${escapeHtml(s.id)}"><i class="fa-solid fa-check"></i> Duyệt</button>
                            <button class="btn-action-delete btn-reject-sug" data-id="${escapeHtml(s.id)}"><i class="fa-solid fa-xmark"></i> Từ chối</button>
                        </td>
                    </tr>
                `).join('');
                Array.from(tbody.rows).forEach((row, index) => {
                    const suggestion = data.suggestions[index];
                    row.querySelector('[data-suggested-meaning]').textContent = suggestion.suggested_meaning;
                    row.querySelector('[data-contributor]').textContent = suggestion.contributor_name;
                });
            }

            // Tải danh sách từ vựng AI Chờ duyệt
            loadAiPending();
        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="5" class="admin-table-status admin-table-error">Lỗi tải đề xuất.</td></tr>';
        }
    }

    async function loadAiPending() {
        const tbody = document.getElementById('ai-pending-table-body');
        if (!tbody) return;
        tbody.innerHTML = '<tr><td colspan="6" class="admin-table-status"><span role="status" class="admin-table-loading">Đang tải dữ liệu…</span></td></tr>';

        try {
            const res = await window.fetchWithAuth('/api/admin/ai-pending');
            if (!res.ok) throw new Error();
            const data = await res.json();

            if (data.pendingVocabularies.length === 0) {
                tbody.innerHTML = '<tr><td colspan="6" class="admin-table-status">Chưa có từ vựng AI chờ duyệt.</td></tr>';
                return;
            }

            tbody.innerHTML = data.pendingVocabularies.map(v => {
                const safeWord = escapeHtml(v.word);
                const safeReading = escapeHtml(v.reading);
                const safeVi = escapeHtml(v.meaning_vi || '');
                const safeEn = escapeHtml(v.meaning_en || '');
                const safeRoles = escapeHtml(v.roles || '');

                return `
                    <tr>
                        <td data-label="Từ vựng"><strong>${escapeHtml(v.word)}</strong></td>
                        <td data-label="Cách đọc">${escapeHtml(v.reading)}</td>
                        <td data-label="Nghĩa Việt">${escapeHtml(v.meaning_vi || '-')}</td>
                        <td data-label="Nghĩa Anh">${escapeHtml(v.meaning_en || '-')}</td>
                        <td data-label="Từ loại"><span class="tag-badge user">${escapeHtml(v.roles || '-')}</span></td>
                        <td data-label="Hành động">
                            <button class="btn-action-edit btn-edit-ai-vocab" aria-label="Sửa từ vựng AI" title="Sửa từ vựng AI"
                                    data-id="${escapeHtml(v.id)}"
                                    data-word="${safeWord}" 
                                    data-reading="${safeReading}" 
                                    data-vi="${safeVi}" 
                                    data-en="${safeEn}" 
                                    data-roles="${safeRoles}">
                                <i class="fa-regular fa-circle-check"></i>
                            </button>
                            <button class="btn-action-delete btn-reject-ai-vocab" aria-label="Từ chối từ vựng AI" title="Từ chối từ vựng AI" data-id="${escapeHtml(v.id)}">
                                <i class="fa-regular fa-circle-xmark"></i>
                            </button>
                        </td>
                    </tr>
                `;
            }).join('');
        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="6" class="admin-table-status admin-table-error">Lỗi tải từ vựng AI.</td></tr>';
        }
    }

    const sugTbody = document.getElementById('suggestions-table-body');
    if (sugTbody) {
        sugTbody.addEventListener('click', async (e) => {
            const btnApprove = e.target.closest('.btn-approve-sug');
            if (btnApprove) {
                const id = btnApprove.getAttribute('data-id');
                try {
                    const res = await window.fetchWithAuth(`/api/admin/suggestions/${id}/approve`, { method: 'POST' });
                    if (res.ok) {
                        window.showToast("Đã duyệt góp ý thành công!");
                        loadSuggestions();
                    }
                } catch (err) {}
            }

            const btnReject = e.target.closest('.btn-reject-sug');
            if (btnReject) {
                const id = btnReject.getAttribute('data-id');
                try {
                    const res = await window.fetchWithAuth(`/api/admin/suggestions/${id}/reject`, { method: 'POST' });
                    if (res.ok) {
                        window.showToast("Đã từ chối góp ý.");
                        loadSuggestions();
                    }
                } catch (err) {}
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
                    modal.showModal();
                }
            }

            const btnReject = e.target.closest('.btn-reject-ai-vocab');
            if (btnReject) {
                const id = btnReject.getAttribute('data-id');
                const confirm = await window.showConfirm("Từ chối từ vựng AI", "Bạn có chắc muốn từ chối đề xuất dịch thuật của AI này?");
                if (!confirm) return;
                try {
                    const res = await window.fetchWithAuth(`/api/admin/ai-pending/${id}`, { method: 'DELETE' });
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
                modal.close();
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
                const res = await window.fetchWithAuth(`/api/admin/ai-pending/${id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ word, reading, meaning_vi, meaning_en, roles })
                });

                if (res.ok) {
                    window.showToast("Đã duyệt từ vựng AI thành công!");
                    const modal = document.getElementById('edit-ai-vocab-modal');
                    if (modal) {
                        modal.close();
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
    const previewObserver = new ResizeObserver(entries => {
        for (const { target } of entries) {
            target.classList.toggle('has-more', target.scrollHeight > target.clientHeight + 1);
        }
    });

    async function loadVocabularies(page = 1, search = "") {
        const tbody = document.getElementById('vocabularies-table-body');
        if (!tbody) return;
        previewObserver.disconnect();
        tbody.innerHTML = '<tr><td colspan="7" class="admin-table-status"><span role="status" class="admin-table-loading">Đang tải dữ liệu…</span></td></tr>';

        try {
            const url = `/api/admin/vocabularies?page=${page}&search=${encodeURIComponent(search)}`;
            const res = await window.fetchWithAuth(url);
            if (!res.ok) throw new Error();
            const data = await res.json();

            if (!data.vocabularies || data.vocabularies.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7" class="admin-table-status">Không tìm thấy từ vựng nào.</td></tr>';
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
                const safeWord = escapeHtml(v.word);
                const safeReading = escapeHtml(v.reading);
                const safeEn = escapeHtml(meaningEn);
                const safeVi = escapeHtml(meaningVi);
                const safeRoles = escapeHtml(roles);

                return `
                    <tr>
                        <td data-label="ID">${escapeHtml(v.id)}</td>
                        <td data-label="Từ vựng"><strong>${escapeHtml(v.word)}</strong></td>
                        <td data-label="Cách đọc">${escapeHtml(v.reading)}</td>
                        <td data-label="Nghĩa Anh"><span class="vocab-meaning-preview">${safeEn}</span></td>
                        <td data-label="Nghĩa Việt"><span class="vocab-meaning-preview">${safeVi}</span></td>
                        <td data-label="Từ loại"><span class="tag-badge user">${escapeHtml(roles)}</span></td>
                        <td data-label="Hành động">
                            <div class="vocab-row-actions">
                                <button class="btn-action-approve btn-view-vocab" aria-label="Xem chi tiết" title="Xem chi tiết" data-id="${escapeHtml(v.id)}" data-word="${safeWord}" data-reading="${safeReading}" data-en="${safeEn}" data-vi="${safeVi}" data-roles="${safeRoles}"><i class="fa-solid fa-eye"></i></button>
                                <button class="btn-action-edit btn-edit-vocab" aria-label="Sửa từ vựng" title="Sửa từ vựng" data-id="${escapeHtml(v.id)}" data-word="${safeWord}" data-reading="${safeReading}" data-en="${safeEn}" data-vi="${safeVi}" data-roles="${safeRoles}"><i class="fa-solid fa-pen-to-square"></i></button>
                                <button class="btn-action-delete btn-delete-vocab" aria-label="Xóa từ vựng" title="Xóa từ vựng" data-id="${escapeHtml(v.id)}"><i class="fa-solid fa-trash-can"></i></button>
                            </div>
                        </td>
                    </tr>
                `;
            }).join('');
            tbody.querySelectorAll('.vocab-meaning-preview').forEach(preview => previewObserver.observe(preview));
        } catch (err) {
            tbody.innerHTML = '<tr><td colspan="7" class="admin-table-status admin-table-error">Lỗi tải danh sách từ vựng.</td></tr>';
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
                document.getElementById('vocab-detail-modal').showModal();
            }

            // Nút Sửa
            const btnEdit = e.target.closest('.btn-edit-vocab');
            if (btnEdit) {
                document.getElementById('vocab-modal-title').innerHTML = '<i class="fa-solid fa-pen-to-square"></i> Chỉnh sửa từ vựng';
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

                document.getElementById('vocab-modal').showModal();
            }

            // Nút Xóa
            const btnDelete = e.target.closest('.btn-delete-vocab');
            if (btnDelete) {
                const id = btnDelete.getAttribute('data-id');
                const confirm = await window.showConfirm("Xóa từ vựng", "Xóa vĩnh viễn từ vựng này? Hành động này không thể hoàn tác!");
                if (!confirm) return;
                try {
                    const res = await window.fetchWithAuth(`/api/admin/vocabularies/${id}`, { method: 'DELETE' });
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
            document.getElementById('vocab-modal-title').innerHTML = '<i class="fa-solid fa-plus"></i> Thêm từ vựng mới';
            document.getElementById('vocab-id').value = '';
            document.getElementById('vocab-id').disabled = false;
            document.getElementById('vocab-word').value = '';
            document.getElementById('vocab-reading').value = '';
            document.getElementById('vocab-meaning-en').value = '';
            document.getElementById('vocab-meaning-vi').value = '';
            document.getElementById('vocab-roles').value = '';
            document.getElementById('vocab-modal').showModal();
        };
    }

    const vocabCancel = document.getElementById('vocab-cancel');
    if (vocabCancel) vocabCancel.onclick = () => document.getElementById('vocab-modal').close();

    const vocabDetailClose = document.getElementById('vocab-detail-close');
    if (vocabDetailClose) vocabDetailClose.onclick = () => document.getElementById('vocab-detail-modal').close();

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

            const url = isEdit ? `/api/admin/vocabularies/${id}` : `/api/admin/vocabularies`;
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
                    vocabModal.close();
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
                const res = await window.fetchWithAuth('/api/admin/settings', {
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
    selectFromLocation(false);
    loadSuggestionsCount();
    loadPublicSetsCount();
});
