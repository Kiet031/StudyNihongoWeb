/* =========================================================
   REPORT.JS - LOGIC XỬ LÝ PHÂN HỆ GỬI BÁO CÁO / GÓP Ý
========================================================= */

document.addEventListener('DOMContentLoaded', async () => {
    await window.authSession.ready;
    // 1. Kiểm tra trạng thái đăng nhập
    const signedIn = window.authSession.isSignedIn();
    if (!signedIn) {
        if (typeof window.showAuthRedirectModal === 'function') {
            window.showAuthRedirectModal("Vui lòng đăng nhập để gửi báo cáo hoặc góp ý!");
        } else {
            alert("Vui lòng đăng nhập để gửi báo cáo hoặc góp ý!");
            window.location.href = '../index.html?action=login';
        }
        return;
    }

    const reportForm = document.getElementById('report-form');
    const btnSendReport = document.getElementById('btn-send-report');

    if (reportForm) {
        reportForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const categorySelect = document.getElementById('report-category');
            const titleInput = document.getElementById('report-title');
            const descriptionInput = document.getElementById('report-description');

            const category = categorySelect ? categorySelect.value : '';
            const title = titleInput ? titleInput.value.trim() : '';
            const description = descriptionInput ? descriptionInput.value.trim() : '';

            // Ràng buộc chiều dài dữ liệu
            if (title.length < 5) {
                if (typeof window.showToast === 'function') {
                    window.showToast("Tiêu đề báo cáo tối thiểu phải từ 5 ký tự trở lên!", "error");
                }
                return;
            }

            if (description.length < 15) {
                if (typeof window.showToast === 'function') {
                    window.showToast("Nội dung mô tả chi tiết tối thiểu phải từ 15 ký tự trở lên!", "error");
                }
                return;
            }

            const originalBtnText = btnSendReport ? btnSendReport.innerHTML : 'Gửi báo cáo';
            if (btnSendReport) {
                btnSendReport.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang gửi báo cáo...';
                btnSendReport.disabled = true;
            }

            try {
                const response = await window.fetchWithAuth('/api/auth/report', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ category, title, description })
                });

                const data = await response.json();

                if (response.ok) {
                    if (typeof window.showToast === 'function') {
                        window.showToast("Đã gửi báo cáo thành công! Cảm ơn bạn.");
                    }

                    // Reset form
                    if (titleInput) titleInput.value = '';
                    if (descriptionInput) descriptionInput.value = '';
                } else {
                    if (typeof window.showToast === 'function') {
                        window.showToast(data.error || "Gửi báo cáo thất bại!", "error");
                    }
                }
            } catch (err) {
                console.error(err);
                if (typeof window.showToast === 'function') {
                    window.showToast("Mất kết nối tới máy chủ!", "error");
                }
            } finally {
                if (btnSendReport) {
                    btnSendReport.innerHTML = originalBtnText;
                    btnSendReport.disabled = false;
                }
            }
        });
    }
});
