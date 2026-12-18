/* =========================================================
   PROFILE.JS - LOGIC XỬ LÝ TRANG QUẢN LÝ THÔNG TIN TÀI KHOẢN
========================================================= */

document.addEventListener('DOMContentLoaded', async () => {
    await window.authSession.ready;
    // 1. Kiểm tra trạng thái đăng nhập
    const signedIn = window.authSession.isSignedIn();
    if (!signedIn) {
        if (typeof window.showAuthRedirectModal === 'function') {
            window.showAuthRedirectModal("Vui lòng đăng nhập để xem thông tin tài khoản!");
        } else {
            alert("Vui lòng đăng nhập để xem thông tin tài khoản!");
            window.location.href = '../index.html?action=login';
        }
        return;
    }

    // Load dữ liệu người dùng ban đầu
    loadUserData();

    // 2. Xử lý ảnh đại diện (Kéo thả, Chọn file, Xem trước và mã hóa Base64)
    const avatarContainer = document.getElementById('avatar-container');
    const avatarFileInput = document.getElementById('avatar-file-input');
    const profileAvatarDisplay = document.getElementById('profile-avatar-display');
    const profileAvatarPlaceholder = document.getElementById('profile-avatar-placeholder');
    let base64Avatar = null;

    if (avatarContainer && avatarFileInput) {
        avatarContainer.addEventListener('click', () => {
            avatarFileInput.click();
        });

        avatarFileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            handleAvatarFile(file);
        });

        avatarContainer.addEventListener('dragover', (e) => {
            e.preventDefault();
            avatarContainer.classList.add('dragover');
        });

        avatarContainer.addEventListener('dragleave', () => {
            avatarContainer.classList.remove('dragover');
        });

        avatarContainer.addEventListener('drop', (e) => {
            e.preventDefault();
            avatarContainer.classList.remove('dragover');
            const file = e.dataTransfer.files[0];
            handleAvatarFile(file);
        });
    }

    function handleAvatarFile(file) {
        if (!file) return;

        // Ràng buộc định dạng ảnh
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
            if (typeof window.showToast === 'function') {
                window.showToast("Chỉ chấp nhận các tệp định dạng hình ảnh!", "error");
            } else {
                alert("Chỉ chấp nhận các tệp định dạng hình ảnh!");
            }
            return;
        }

        if (file.size > 3 * 1024 * 1024) {
            if (typeof window.showToast === 'function') {
                window.showToast("Kích thước hình ảnh tối đa là 3 MB!", "error");
            } else {
                alert("Kích thước hình ảnh tối đa là 3 MB!");
            }
            return;
        }

        const reader = new FileReader();
        reader.onload = (e) => {
            base64Avatar = e.target.result;
            // Xem trước ảnh
            if (profileAvatarDisplay) {
                profileAvatarDisplay.src = base64Avatar;
                profileAvatarDisplay.style.display = 'block';
            }
            if (profileAvatarPlaceholder) {
                profileAvatarPlaceholder.style.display = 'none';
            }
        };
        reader.readAsDataURL(file);
    }

    // 3. Logic bật/tắt hiển thị mật khẩu bằng biểu tượng Mắt
    document.querySelectorAll('.password-toggle-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const targetId = btn.getAttribute('data-target');
            const input = document.getElementById(targetId);
            const eyeOpen = btn.querySelector('.eye-open');
            const eyeClosed = btn.querySelector('.eye-closed');

            if (input && eyeOpen && eyeClosed) {
                if (input.type === 'password') {
                    input.type = 'text';
                    eyeOpen.style.display = 'none';
                    eyeClosed.style.display = 'block';
                } else {
                    input.type = 'password';
                    eyeOpen.style.display = 'block';
                    eyeClosed.style.display = 'none';
                }
            }
        });
    });

    // 4. Gọi API lấy thông tin người dùng từ máy chủ
    async function loadUserData() {
        try {
            const response = await window.fetchWithAuth('/api/auth/me');
            if (!response.ok) {
                throw new Error("Không thể tải hồ sơ người dùng.");
            }
            const user = await response.json();

            // Đổ dữ liệu vào các trường
            const inputUsername = document.getElementById('profile-username');
            const inputEmail = document.getElementById('profile-email');
            const summaryUsername = document.getElementById('summary-username');
            const summaryEmail = document.getElementById('summary-email');
            const summaryCreatedAt = document.getElementById('summary-created-at');

            if (inputUsername) inputUsername.value = user.username || '';
            if (inputEmail) {
                inputEmail.value = user.email || '';
                // Đảm bảo khóa cứng ở Frontend bằng cả 2 thuộc tính bảo vệ
                inputEmail.readOnly = true;
                inputEmail.disabled = true;
            }
            if (summaryUsername) summaryUsername.innerText = user.username || 'User';
            if (summaryEmail) summaryEmail.innerText = user.email || '';

            if (summaryCreatedAt && user.created_at) {
                const date = new Date(user.created_at);
                // Định dạng ngày tham gia (DD/MM/YYYY)
                summaryCreatedAt.innerText = date.toLocaleDateString('vi-VN');
            }

            // Fallback Avatar Initials
            if (profileAvatarPlaceholder) {
                profileAvatarPlaceholder.innerText = (user.username || 'U').charAt(0).toUpperCase();
            }

            const avatarUrl = window.safeMediaUrl(user.avatar);
            if (avatarUrl && profileAvatarDisplay && profileAvatarPlaceholder) {
                profileAvatarDisplay.src = avatarUrl;
                profileAvatarDisplay.style.display = 'block';
                profileAvatarPlaceholder.style.display = 'none';
            } else if (profileAvatarDisplay && profileAvatarPlaceholder) {
                profileAvatarDisplay.style.display = 'none';
                profileAvatarPlaceholder.style.display = 'flex';
            }

            // Kiểm tra google_id để hiển thị/ẩn form mật khẩu
            const passwordSection = document.getElementById('password-change-section');
            const googleMessage = document.getElementById('google-linked-message');

            if (user.google_id) {
                // Tài khoản liên kết Google: Ẩn đổi mật khẩu, hiện dòng thông báo
                if (passwordSection) passwordSection.style.display = 'none';
                if (googleMessage) googleMessage.style.display = 'flex';
                window.isGoogleLinked = true;
            } else {
                // Tài khoản đăng ký thường: Hiện đổi mật khẩu, ẩn thông báo Google
                if (passwordSection) passwordSection.style.display = 'flex';
                if (googleMessage) googleMessage.style.display = 'none';
                window.isGoogleLinked = false;
            }

        } catch (error) {
            console.error("Lỗi loadUserData:", error);
            if (typeof window.showToast === 'function') {
                window.showToast("Không thể tải thông tin hồ sơ của bạn!", "error");
            }
        }
    }

    // 5. Gửi Form lưu thông tin cập nhật lên Server
    const profileForm = document.getElementById('profile-edit-form');
    const btnSaveProfile = document.getElementById('btn-save-profile');

    if (profileForm) {
        profileForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const usernameInput = document.getElementById('profile-username');
            const username = usernameInput ? usernameInput.value.trim() : '';
            const currentPasswordInput = document.getElementById('current-password');
            const newPasswordInput = document.getElementById('new-password');
            const confirmNewPasswordInput = document.getElementById('confirm-new-password');

            const currentPassword = currentPasswordInput ? currentPasswordInput.value : '';
            const newPassword = newPasswordInput ? newPasswordInput.value : '';
            const confirmNewPassword = confirmNewPasswordInput ? confirmNewPasswordInput.value : '';

            // Ràng buộc Frontend
            if (username.length < 3) {
                if (typeof window.showToast === 'function') {
                    window.showToast("Tên hiển thị tối thiểu phải từ 3 ký tự trở lên!", "error");
                }
                return;
            }

            // Kiểm tra mật khẩu (đối với tài khoản đăng ký thường)
            if (!window.isGoogleLinked && newPassword.trim() !== '') {
                if (!currentPassword) {
                    if (typeof window.showToast === 'function') {
                        window.showToast("Vui lòng điền mật khẩu hiện tại để xác minh đổi mật khẩu!", "error");
                    }
                    return;
                }
                if (newPassword.length < 6) {
                    if (typeof window.showToast === 'function') {
                        window.showToast("Mật khẩu mới phải từ 6 ký tự trở lên!", "error");
                    }
                    return;
                }
                if (newPassword !== confirmNewPassword) {
                    if (typeof window.showToast === 'function') {
                        window.showToast("Mật khẩu xác nhận không khớp nhau!", "error");
                    }
                    return;
                }
            }

            const requestBody = { username };
            if (base64Avatar) requestBody.avatar = base64Avatar;

            if (!window.isGoogleLinked && newPassword.trim() !== '') {
                requestBody.currentPassword = currentPassword;
                requestBody.newPassword = newPassword;
            }

            const originalBtnText = btnSaveProfile ? btnSaveProfile.innerHTML : 'Lưu thay đổi';
            if (btnSaveProfile) {
                btnSaveProfile.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang lưu...';
                btnSaveProfile.disabled = true;
            }

            try {
                const response = await window.fetchWithAuth('/api/auth/profile', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(requestBody)
                });
                const data = await response.json();

                if (response.ok) {
                    if (data.reauthenticationRequired) {
                        profileForm.reset();
                        window.authSession.clear({ notifyTabs: true });
                        window.location.replace('../index.html?action=login&reason=password-changed');
                        return;
                    }
                    if (typeof window.showToast === 'function') {
                        window.showToast("Lưu thông tin tài khoản thành công!");
                    }

                    window.authSession.updateProfile(data.user);

                    // Reset các ô nhập mật khẩu
                    if (currentPasswordInput) currentPasswordInput.value = '';
                    if (newPasswordInput) newPasswordInput.value = '';
                    if (confirmNewPasswordInput) confirmNewPasswordInput.value = '';
                    base64Avatar = null;

                    // Load lại dữ liệu hồ sơ mới nhất
                    loadUserData();
                } else {
                    if (typeof window.showToast === 'function') {
                        window.showToast(data.error || "Cập nhật hồ sơ thất bại!", "error");
                    }
                }
            } catch (err) {
                console.error(err);
                if (typeof window.showToast === 'function') {
                    window.showToast("Mất kết nối tới máy chủ!", "error");
                }
            } finally {
                if (btnSaveProfile) {
                    btnSaveProfile.innerHTML = originalBtnText;
                    btnSaveProfile.disabled = false;
                }
            }
        });
    }

    // 6. Xử lý xóa tài khoản cá nhân
    const btnDeleteAccount = document.getElementById('btn-delete-account');
    if (btnDeleteAccount) {
        btnDeleteAccount.addEventListener('click', async () => {
            const proof = await window.requestAccountDeletion(
                "Hành động này không thể hoàn tác. Bạn có chắc chắn muốn xóa vĩnh viễn tài khoản và toàn bộ tiến độ học tập?"
            );

            if (!proof) return;

            const originalBtnText = btnDeleteAccount.innerHTML;
            btnDeleteAccount.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang xóa tài khoản...';
            btnDeleteAccount.disabled = true;

            try {
                const response = await window.fetchWithAuth('/api/auth/account', {
                    method: 'DELETE',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(proof)
                });

                if (response.ok) {
                    if (typeof window.showToast === 'function') {
                        window.showToast("Tài khoản của bạn đã được xóa vĩnh viễn thành công. Hẹn gặp lại bạn!", "success");
                    }

                    window.authSession.clear({ notifyTabs: true });

                    // Đợi 2 giây cho người dùng đọc thông báo rồi điều hướng ra trang chủ
                    setTimeout(() => {
                        window.location.href = '../index.html';
                    }, 2000);
                } else {
                    const errData = await response.json();
                    if (typeof window.showToast === 'function') {
                        window.showToast(errData.error || "Lỗi xóa tài khoản!", "error");
                    }
                    btnDeleteAccount.innerHTML = originalBtnText;
                    btnDeleteAccount.disabled = false;
                }
            } catch (err) {
                console.error(err);
                if (typeof window.showToast === 'function') {
                    window.showToast("Mất kết nối tới máy chủ khi xóa tài khoản!", "error");
                }
                btnDeleteAccount.innerHTML = originalBtnText;
                btnDeleteAccount.disabled = false;
            }
        });
    }
});
