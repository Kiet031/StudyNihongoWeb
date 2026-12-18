/* =========================================================
   TRANSLATE.JS - XỬ LÝ TRANG DỊCH THUẬT THÔNG MINH AI
   ========================================================= */

document.addEventListener('DOMContentLoaded', async () => {
    await window.authSession.ready;
    // 1. KIỂM TRA ĐĂNG NHẬP BAN ĐẦU
    const signedIn = window.authSession.isSignedIn();
    if (!signedIn) {
        window.showAuthRedirectModal("Bạn cần đăng nhập để sử dụng tính năng Dịch thuật thông minh AI.");
        return;
    }

    // 2. KHAI BÁO CÁC PHẦN TỬ DOM
    const srcSelect = document.getElementById('src-lang-select');
    const destSelect = document.getElementById('dest-lang-select');
    const btnSwap = document.getElementById('btn-swap-lang');

    const srcPanelTitle = document.getElementById('src-panel-title');
    const destPanelTitle = document.getElementById('dest-panel-title');

    const srcTextarea = document.getElementById('src-textarea');
    const charCounter = document.getElementById('char-counter');
    const btnClearText = document.getElementById('btn-clear-text');

    const btnCopyResult = document.getElementById('btn-copy-result');
    const btnTtsSource = document.getElementById('btn-tts-source');
    const btnTtsDest = document.getElementById('btn-tts-dest');
    const resultPlaceholder = document.getElementById('result-placeholder');
    const resultContentBox = document.getElementById('result-content-box');
    const translationLoader = document.getElementById('translation-loader');
    const translationMeta = document.getElementById('translation-meta');

    const btnTriggerTranslate = document.getElementById('btn-trigger-translate');

    let currentTranslation = "";

    const langNames = {
        'ja': 'Tiếng Nhật',
        'vi': 'Tiếng Việt',
        'en': 'Tiếng Anh'
    };

    // 3. HÀM CẬP NHẬT TIÊU ĐỀ KHUNG DỊCH VÀ ẨN/HIỆN NÚT LOA THEO NGÔN NGỮ KHẢ DỤNG
    function updatePanelTitles() {
        if (srcPanelTitle) srcPanelTitle.innerText = langNames[srcSelect.value];
        if (destPanelTitle) destPanelTitle.innerText = langNames[destSelect.value];
        updateTtsButtonsVisibility();
    }

    function updateTtsButtonsVisibility() {
        if (!srcSelect || !destSelect) return;
        
        const srcLang = srcSelect.value === 'ja' ? 'ja-JP' : (srcSelect.value === 'vi' ? 'vi-VN' : 'en-US');
        const destLang = destSelect.value === 'ja' ? 'ja-JP' : (destSelect.value === 'vi' ? 'vi-VN' : 'en-US');

        // Cập nhật class để nhận diện
        if (btnTtsSource) {
            btnTtsSource.className = `icon-btn-action tts-${srcSelect.value === 'ja' ? 'ja' : (srcSelect.value === 'vi' ? 'vi' : 'en')}`;
            const supported = typeof window.isLangSupported === 'function' ? window.isLangSupported(srcLang) : true;
            btnTtsSource.style.setProperty('display', supported ? '' : 'none', 'important');
        }

        if (btnTtsDest) {
            btnTtsDest.className = `icon-btn-action tts-${destSelect.value === 'ja' ? 'ja' : (destSelect.value === 'vi' ? 'vi' : 'en')}`;
            const supported = typeof window.isLangSupported === 'function' ? window.isLangSupported(destLang) : true;
            btnTtsDest.style.setProperty('display', supported ? '' : 'none', 'important');
        }
    }

    // Đăng ký sự kiện thay đổi giọng nói bất đồng bộ
    document.addEventListener('ttsVoicesUpdated', updateTtsButtonsVisibility);

    // 4. KIỂM SOÁT TÍNH HỢP LỆ CỦA CẶP NGÔN NGỮ (Anh <-> Nhật, Việt <-> Nhật)
    srcSelect.addEventListener('change', () => {
        const src = srcSelect.value;
        const dest = destSelect.value;

        if (src === 'vi' || src === 'en') {
            destSelect.value = 'ja';
        } else if (src === 'ja') {
            if (dest === 'ja') {
                destSelect.value = 'vi'; // Default fallback
            }
        }
        updatePanelTitles();
    });

    destSelect.addEventListener('change', () => {
        const src = srcSelect.value;
        const dest = destSelect.value;

        if (dest === 'vi' || dest === 'en') {
            srcSelect.value = 'ja';
        } else if (dest === 'ja') {
            if (src === 'ja') {
                srcSelect.value = 'vi'; // Default fallback
            }
        }
        updatePanelTitles();
    });

    // Nút đảo chiều ngôn ngữ
    btnSwap.addEventListener('click', () => {
        const temp = srcSelect.value;
        srcSelect.value = destSelect.value;
        destSelect.value = temp;

        // Tạo hiệu ứng xoay nhẹ nút swap trên mobile/desktop
        const icon = btnSwap.querySelector('i');
        icon.style.transform = icon.style.transform === 'rotate(180deg)' ? 'rotate(0deg)' : 'rotate(180deg)';

        updatePanelTitles();
    });

    // 5. CÁC HÀM XỬ LÝ VĂN BẢN ĐẦU VÀO
    srcTextarea.addEventListener('input', () => {
        const len = srcTextarea.value.length;
        charCounter.innerText = `${len} / 2000`;
    });

    btnClearText.addEventListener('click', () => {
        srcTextarea.value = '';
        charCounter.innerText = '0 / 2000';

        currentTranslation = "";
        if (resultContentBox) {
            resultContentBox.innerText = '';
            resultContentBox.style.display = 'none';
        }
        if (resultPlaceholder) resultPlaceholder.style.display = 'block';
        if (btnCopyResult) btnCopyResult.disabled = true;
        if (btnTtsDest) btnTtsDest.disabled = true;
        if (translationMeta) translationMeta.innerHTML = '';
        srcTextarea.focus();
    });

    // Nút sao chép kết quả
    btnCopyResult.addEventListener('click', async () => {
        if (!currentTranslation) return;
        try {
            await navigator.clipboard.writeText(currentTranslation);
            window.showToast("Đã sao chép kết quả dịch vào clipboard!", "success");
        } catch (err) {
            window.showToast("Không thể sao chép văn bản.", "error");
        }
    });

    // Sự kiện phát âm cho khung nguồn và đích
    if (btnTtsSource) {
        btnTtsSource.addEventListener('click', () => {
            const text = srcTextarea.value.trim();
            if (!text) {
                window.showToast("Vui lòng nhập nội dung cần phát âm!", "warning");
                return;
            }
            const lang = srcSelect.value === 'ja' ? 'ja-JP' : (srcSelect.value === 'vi' ? 'vi-VN' : 'en-US');
            window.speakText(text, lang);
        });
    }

    if (btnTtsDest) {
        btnTtsDest.addEventListener('click', () => {
            if (!currentTranslation) return;
            const lang = destSelect.value === 'ja' ? 'ja-JP' : (destSelect.value === 'vi' ? 'vi-VN' : 'en-US');
            window.speakText(currentTranslation, lang);
        });
    }

    // 6. GỌI API DỊCH THUẬT
    btnTriggerTranslate.addEventListener('click', async () => {
        const text = srcTextarea.value.trim();
        if (!text) {
            window.showToast("Vui lòng nhập nội dung cần dịch!", "warning");
            return;
        }

        const direction = `${srcSelect.value}-${destSelect.value}`;

        // Hiển thị trạng thái Loading
        if (resultPlaceholder) resultPlaceholder.style.display = 'none';
        if (resultContentBox) resultContentBox.style.display = 'none';
        if (translationLoader) translationLoader.style.display = 'flex';
        if (translationMeta) translationMeta.innerHTML = '';
        btnTriggerTranslate.disabled = true;
        btnTriggerTranslate.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang dịch...';

        try {
            const response = await window.fetchWithAuth('/api/ai/translate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text, direction })
            });

            if (!response.ok) {
                throw new Error("Lỗi kết nối API dịch thuật");
            }

            const data = await response.json();

            if (data.success) {
                currentTranslation = data.translatedText;

                if (translationLoader) translationLoader.style.display = 'none';
                if (resultContentBox) {
                    resultContentBox.innerText = currentTranslation;
                    resultContentBox.style.display = 'block';
                }
                if (btnCopyResult) btnCopyResult.disabled = false;
                if (btnTtsDest) btnTtsDest.disabled = false;

                // Hiển thị nguồn dịch
                if (translationMeta) {
                    if (data.fromDb) {
                        translationMeta.innerHTML = '<i class="fa-solid fa-database"></i> Lấy từ từ điển hệ thống';
                        translationMeta.style.color = 'var(--ds-moss)';
                    } else {
                        translationMeta.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Dịch bởi Gemini AI';
                        translationMeta.style.color = 'var(--ds-ink-soft)';
                    }
                }
            } else {
                throw new Error(data.error || "Dịch thất bại");
            }
        } catch (error) {
            console.error("Translation error:", error);
            window.showToast(error.message || "Lỗi khi gọi API dịch thuật.", "error");

            if (translationLoader) translationLoader.style.display = 'none';
            if (resultPlaceholder) resultPlaceholder.style.display = 'block';
            if (btnCopyResult) btnCopyResult.disabled = true;
            if (btnTtsDest) btnTtsDest.disabled = true;
        } finally {
            btnTriggerTranslate.disabled = false;
            btnTriggerTranslate.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Dịch thuật';
        }
    });

    // Khởi tạo giao diện ban đầu
    updatePanelTitles();
});
