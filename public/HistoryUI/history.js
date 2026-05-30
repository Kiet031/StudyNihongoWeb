document.addEventListener('DOMContentLoaded', () => {

    // --- BIẾN TOÀN CỤC ---
    // Biến Container chính để đổ lịch sử vào
    const historyContainer = document.querySelector('.history-main-content');
    const LOCAL_HISTORY_KEY = 'local_search_history';

    //Biến phục vụ cho Modal Xóa toàn bộ lịch sử
    const btnClearAll = document.getElementById("btn-clear-all");
    const modalOverlay = document.getElementById("delete-modal-overlay");
    const btnCancel = document.getElementById("btn-cancel-delete");
    const btnConfirm = document.getElementById("btn-confirm-delete");
    const historyMainContent = document.querySelector('.history-main-content');

    // 1. HÀM TẢI DỮ LIỆU TỪ SERVER HOẶC LOCALSTORAGE
    async function loadHistory() {
        const token = localStorage.getItem('token');
        let historyData = [];

        if (token) {
            // Đã đăng nhập -> Kéo lịch sử từ API Server
            try {
                const response = await fetchWithAuth('http://localhost:3000/api/history/all', {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (response.ok) {
                    historyData = await response.json();
                }
            } catch (e) { console.error('Lỗi lấy lịch sử Server:', e); }
        } else {
            // Khách vãng lai -> Kéo từ LocalStorage
            historyData = JSON.parse(localStorage.getItem(LOCAL_HISTORY_KEY)) || [];
        }

        renderHistory(historyData);
    }

    // 2. HÀM HIỂN THỊ VÀ NHÓM THEO NGÀY
    function renderHistory(data) {
        // Nếu không có dữ liệu
        if (!data || data.length === 0) {
            historyContainer.innerHTML = `
                <div style="text-align: center; margin-top: 50px; color: #a4b0be;">
                    <p style="font-size: 45px; margin-bottom: 10px;">📭</p>
                    <p>Chưa có lịch sử tra cứu nào</p>
                </div>`;
            return;
        }

        const groupedData = {};
        
        // Mốc thời gian 0h00 của "Hôm nay" để làm chuẩn so sánh
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        // Thuật toán: Gom nhóm các từ vựng vào chung 1 ngày
        data.forEach(item => {
            // Lấy thời gian tra cứu. Nếu dữ liệu cũ bị lỗi (NaN), mặc định gán là hiện tại
            let dateObj = new Date(item.last_searched);
            if (isNaN(dateObj.getTime())) {
                dateObj = new Date(); 
            }
            
            // Đưa thời gian tra cứu về mốc 0h00 để so sánh số ngày cho chuẩn
            const targetDate = new Date(dateObj);
            targetDate.setHours(0, 0, 0, 0);

            // Tính số ngày chênh lệch
            const diffTime = today - targetDate;
            const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

            // Xác định tên Nhóm (Hôm nay, Hôm qua, Hôm kia, hoặc Ngày cụ thể)
            let dateString = '';
            if (diffDays === 0) {
                dateString = "Hôm nay";
            } else if (diffDays === 1) {
                dateString = "Hôm qua";
            } else if (diffDays === 2) {
                dateString = "Hôm kia";
            } else {
                dateString = `ngày ${dateObj.getDate()} tháng ${dateObj.getMonth() + 1}, ${dateObj.getFullYear()}`;
            }
            
            if (!groupedData[dateString]) {
                groupedData[dateString] = []; // Nếu ngày này chưa có, tạo 1 khay trống
            }
            groupedData[dateString].push(item); // Ném từ vựng vào khay của ngày đó
        });

        // Đổ dữ liệu ra HTML
        let html = '';
        // Duyệt qua từng khay ngày tháng
        for (const [date, items] of Object.entries(groupedData)) {
            html += `<div class="history-date-group">${date}</div>`;
            html += `<div class="history-list-full">`;
            
            // Duyệt qua từng từ vựng trong ngày đó
            items.forEach(item => {
                html += `
                    <div class="history-list-item" data-word="${item.search_key}">
                        <div class="history-item-left" style="flex: 1;">
                            <span class="icon-clock">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#747d8c" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                            </span>
                            <span class="history-word-text">${item.search_key}</span>
                        </div>
                        <button class="history-delete-btn" data-word="${item.search_key}">✕</button>
                    </div>
                `;
            });
            html += `</div>`;
        }

        historyContainer.innerHTML = html;
        attachEvents(); // Gắn sự kiện click sau khi tạo xong giao diện
    }

    // 3. GẮN SỰ KIỆN CLICK (TRA TỪ VÀ XOÁ)
    function attachEvents() {
        const token = localStorage.getItem('token');

        // Sự kiện 1: Bấm vào từ vựng -> Trở về trang chủ và tra luôn từ đó
        document.querySelectorAll('.history-item-left').forEach(item => {
            item.addEventListener('click', () => {
                const word = item.parentElement.getAttribute('data-word');
                // Gửi từ khóa "ké" vào sessionStorage rồi quay xe về index.html
                sessionStorage.setItem('pending_search', word);
                window.location.href = '../index.html';
            });
        });

        // Sự kiện 2: Bấm nút dấu X -> Xóa 1 từ
        document.querySelectorAll('.history-delete-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation(); // Chặn việc click nhầm vào sự kiện 1
                const word = btn.getAttribute('data-word');

                if (token) {
                    // Xóa trên MySQL (Gọi API bạn đã viết sẵn ở bài trước)
                    await fetchWithAuth(`http://localhost:3000/api/history/${encodeURIComponent(word)}`, {
                        method: 'DELETE',
                        headers: { 'Authorization': `Bearer ${token}` }
                    });
                } else {
                    // Xóa dưới LocalStorage
                    let history = JSON.parse(localStorage.getItem(LOCAL_HISTORY_KEY)) || [];
                    history = history.filter(item => item.search_key !== word);
                    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(history));
                }
                loadHistory(); // Gọi lại hàm load để giao diện tự cập nhật
            });
        });
    }

    // 4. SỰ KIỆN XOÁ TẤT CẢ (NÚT GÓC TRÊN CÙNG)
    // if (btnClearAll) {
    //     btnClearAll.addEventListener('click', async () => {
    //         if (!confirm('Bạn có chắc chắn muốn xoá toàn bộ lịch sử?')) return;

    //         const token = localStorage.getItem('token');
    //         if (token) {
    //             // (Tùy chọn: Nếu backend của bạn có API /api/history/all thì nó sẽ chạy cái này)
    //             await fetchWithAuth('http://localhost:3000/api/history/all', {
    //                 method: 'DELETE',
    //                 headers: { 'Authorization': `Bearer ${token}` }
    //             });
    //         } else {
    //             localStorage.removeItem(LOCAL_HISTORY_KEY);
    //         }
    //         loadHistory();
    //     });
    // }

    if (btnClearAll) {
        btnClearAll.addEventListener("click", () => {
            modalOverlay.classList.add("show");
        });
    }

    // 2. Đóng Modal
    const closeModal = () => modalOverlay.classList.remove("show");
    
    if (btnCancel) btnCancel.addEventListener("click", closeModal);
    modalOverlay.addEventListener("click", (e) => {
        if (e.target === modalOverlay) closeModal();
    });

    // Hàm tiện ích: Xóa sạch giao diện sau khi xóa dữ liệu thành công
    const clearHistoryUI = () => {
        closeModal();
        if (historyMainContent) {
            historyMainContent.innerHTML = `
                <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; color: #a4b0be; padding-top: 50px;">
                    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 10px;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                    <p style="font-size: 16px; margin: 0;">Không có lịch sử tìm kiếm</p>
                </div>
            `;
        }
    };

    // 3. Xử lý logic Xóa khi bấm "Xóa tất cả" trong Modal
    if (btnConfirm) {
        btnConfirm.addEventListener("click", async () => {
            try {
                // Đổi trạng thái UI báo hiệu đang xử lý
                btnConfirm.textContent = "Đang xóa...";
                btnConfirm.disabled = true;

                // Kiểm tra xem người dùng đã đăng nhập chưa (Kiểm tra token)
                const userToken = localStorage.getItem('token');

                if (userToken) {
                    // ==========================================
                    // TRƯỜNG HỢP 1: USER ĐÃ ĐĂNG NHẬP (Gọi API)
                    // ==========================================
                    const response = await fetchWithAuth('http://localhost:3000/api/history/all', {
                        method: 'DELETE',
                        headers: {
                            'Authorization': `Bearer ${userToken}`
                        }
                    });

                    if (response.ok) {
                        clearHistoryUI(); // Xóa UI
                    } else {
                        alert("Có lỗi xảy ra khi xóa dữ liệu trên máy chủ!");
                    }

                } else {
                    // ==========================================
                    // TRƯỜNG HỢP 2: KHÁCH - GUEST (Xóa LocalStorage)
                    // ==========================================
                    // Lưu ý: Đảm bảo 'search_history' là tên key bạn dùng để lưu lịch sử khách
                    localStorage.removeItem('search_history'); 
                    console.log("Đã xóa lịch sử LocalStorage cho khách.");
                    
                    // Giả lập độ trễ 0.3s cho giống với việc gọi API để UX mượt hơn
                    setTimeout(() => {
                        clearHistoryUI(); // Xóa UI
                    }, 300);
                }

            } catch (error) {
                console.error("Lỗi quá trình xóa:", error);
                alert("Đã xảy ra lỗi, vui lòng thử lại sau!");
            } finally {
                // Trả lại trạng thái cho nút (Phòng trường hợp bị lỗi không đóng được modal)
                btnConfirm.textContent = "Xóa tất cả";
                btnConfirm.disabled = false;
            }
        });
    }

    // Chạy lần đầu tiên khi vừa mở trang
    loadHistory();
});