document.addEventListener("DOMContentLoaded", async () => {
    await window.authSession.ready;
    /* =========================================================
       1. KIỂM TRA BẢO MẬT & ĐĂNG NHẬP GUEST
       ========================================================= */
    if (!window.authSession.isSignedIn()) {
        window.showAuthRedirectModal("Vui lòng đăng nhập để sử dụng tính năng tạo học phần mới!");
        return;
    }

    /* =========================================================
       2. KHAI BÁO CÁC PHẦN TỬ DOM CHÍNH
       ========================================================= */
    const creatorCardList = document.getElementById('creator-card-list');
    const btnAddCardBottom = document.getElementById('btn-add-card-bottom');
    const setTitleInput = document.getElementById('set-title');
    const setDescriptionInput = document.getElementById('set-description');

    const btnCreateTop = document.getElementById('btn-create-top');
    const btnCreateStudyTop = document.getElementById('btn-create-study-top');
    const btnCreateBottom = document.getElementById('btn-create-bottom');
    const btnCreateStudyBottom = document.getElementById('btn-create-study-bottom');

    const btnSwapAll = document.getElementById('btn-swap-all');
    const btnClearAll = document.getElementById('btn-clear-all');

    // Các phần tử chuyển đổi luồng tạo mới (Selection Workflow)
    const selectionView = document.getElementById('creator-selection-view');
    const formView = document.getElementById('creator-form-view');
    const uploadView = document.getElementById('creator-upload-view');

    const selectOptionManual = document.getElementById('select-option-manual');
    const selectOptionUpload = document.getElementById('select-option-upload');

    const btnBackManual = document.getElementById('btn-back-to-selection-manual');
    const btnBackUpload = document.getElementById('btn-back-to-selection-upload');

    // Các phần tử modal nhập thô (Bulk Import)
    const bulkImportModal = document.getElementById('bulk-import-modal');
    const btnOpenBulkImport = document.getElementById('btn-open-bulk-import');
    const btnBulkImportCancel = document.getElementById('btn-bulk-import-cancel');
    const btnBulkImportConfirm = document.getElementById('btn-bulk-import-confirm');
    const bulkModalCloseX = document.getElementById('bulk-modal-close-x');
    const bulkRawText = document.getElementById('bulk-raw-text');
    const bulkPreviewCount = document.getElementById('bulk-preview-count');
    const bulkPreviewList = document.getElementById('bulk-preview-list');

    const btnBulkFileUpload = document.getElementById('btn-bulk-file-upload');
    const bulkFileInput = document.getElementById('bulk-file-input');

    const colDelimiterRadios = document.getElementsByName('col-delimiter');
    const rowDelimiterRadios = document.getElementsByName('row-delimiter');
    const colDelimiterCustom = document.getElementById('col-delimiter-custom');
    const rowDelimiterCustom = document.getElementById('row-delimiter-custom');

    let parsedCards = []; // Chứa danh sách thẻ bóc tách được từ thô

    // Các phần tử Excel / CSV / TXT Importer
    const fileInput = document.getElementById('excel-file-input');
    const mappingArea = document.getElementById('column-mapping-area');
    const loadedFilesPanel = document.getElementById('loaded-files-panel');
    const loadedFilesList = document.getElementById('loaded-files-list');
    const btnSelectMergeMode = document.getElementById('btn-select-merge-mode');
    const btnSelectSplitMode = document.getElementById('btn-select-split-mode');
    const btnBackToUpload = document.getElementById('btn-back-to-upload');
    const btnConfirmMapping = document.getElementById('btn-confirm-mapping');
    const multiFileUploadContainer = document.getElementById('multi-file-upload-container');

    const mergeModeScreen = document.getElementById('merge-mode-screen');
    const mergeTitleInput = document.getElementById('merge-title-input');
    const mergeDescInput = document.getElementById('merge-desc-input');
    const mergePreviewCount = document.getElementById('merge-preview-count');
    const mergePreviewList = document.getElementById('merge-preview-list');
    const btnBackFromMerge = document.getElementById('btn-back-from-merge');
    const btnSubmitMerge = document.getElementById('btn-submit-merge');

    const splitModeScreen = document.getElementById('split-mode-screen');
    const splitSetsContainer = document.getElementById('split-sets-container');
    const btnBackFromSplit = document.getElementById('btn-back-from-split');
    const btnSubmitSplit = document.getElementById('btn-submit-split');

    const filePreviewModal = document.getElementById('file-preview-modal');
    const filePreviewModalTitle = document.getElementById('file-preview-modal-title');
    const filePreviewModalBody = document.getElementById('file-preview-modal-body');
    const filePreviewModalClose = document.getElementById('file-preview-modal-close');
    const filePreviewModalOk = document.getElementById('file-preview-modal-ok');

    let uploadedFiles = [];
    let excelColumns = [];
    let selectedFrontOrder = [];
    let selectedBackOrder = [];
    let frontColumnIndex = 0;
    let backColumnIndex = [];
    let hasHeaders = false;
    let currentProcessMode = 'merge'; // 'merge' hoặc 'split'
    let mergedCards = [];

    /* =========================================================
       3. QUẢN LÝ DÒNG THẺ HỌC ĐỘNG (DYNAMIC CARD ROWS)
       ========================================================= */
    let cardCount = 0;

    // Hàm chèn dòng thẻ trống/đầy đủ
    function addNewCardRow(term = "", definition = "", imgBase64 = "") {
        cardCount++;
        const row = document.createElement('div');
        row.className = 'creator-card-row';
        row.dataset.rowId = cardCount;

        row.innerHTML = `
            <div class="row-header-bar">
                <div class="row-index-group">
                    <i class="fa-solid fa-bars row-drag-handle" title="Nhấn giữ để di chuyển vị trí"></i>
                    <span class="row-index">${cardCount}</span>
                </div>
                <div class="row-actions-group">
                    <button class="row-action-btn swap" data-tooltip="Tráo đổi mặt trước/sau"><i class="fa-solid fa-right-left"></i></button>
                    <button class="row-action-btn delete" data-tooltip="Xóa thẻ học này"><i class="fa-regular fa-trash-can"></i></button>
                </div>
            </div>
            <div class="row-body-inputs">
                <div class="input-box-wrap">
                    <span class="card-label">Thuật ngữ</span>
                    <textarea class="card-textarea term-input" rows="1" lang="ja" placeholder="Nhập thuật ngữ...">${window.escapeHtml(term)}</textarea>
                </div>
                <div class="input-box-wrap">
                    <span class="card-label">Định nghĩa</span>
                    <textarea class="card-textarea def-input" rows="1" placeholder="Nhập định nghĩa...">${window.escapeHtml(definition)}</textarea>
                </div>
                
                <!-- Ô TẢI ẢNH CỤC BỘ -->
                <div class="card-image-box" title="Click để tải ảnh minh họa">
                    <input type="file" class="row-image-input" accept="image/*" style="display: none;">
                    ${imgBase64 ? `
                        <img src="${window.escapeHtml(imgBase64)}" class="card-image-preview">
                        <button class="card-image-remove" title="Xóa ảnh"><i class="fa-solid fa-xmark"></i></button>
                    ` : `
                        <i class="fa-regular fa-image image-upload-icon"></i>
                        <span class="image-upload-text">+ Ảnh</span>
                    `}
                </div>
            </div>
        `;

        creatorCardList.appendChild(row);

        // Bắt sự kiện chỉnh sửa tự giãn ô textarea
        const textareas = row.querySelectorAll('.card-textarea');
        textareas.forEach(ta => {
            ta.addEventListener('input', function () {
                this.style.height = 'auto';
                this.style.height = (this.scrollHeight) + 'px';
            });
            // Giãn thử ngay khi khởi tạo
            setTimeout(() => {
                ta.style.height = 'auto';
                ta.style.height = (ta.scrollHeight) + 'px';
            }, 50);
        });

        // Bắt sự kiện click tráo đổi mặt đơn lẻ
        row.querySelector('.row-action-btn.swap').addEventListener('click', (e) => {
            e.preventDefault();
            const termArea = row.querySelector('.term-input');
            const defArea = row.querySelector('.def-input');
            const tempVal = termArea.value;
            termArea.value = defArea.value;
            defArea.value = tempVal;
            // Kích hoạt giãn chiều cao sau swap
            termArea.dispatchEvent(new Event('input'));
            defArea.dispatchEvent(new Event('input'));
        });

        // Bắt sự kiện xóa dòng thẻ đơn lẻ
        row.querySelector('.row-action-btn.delete').addEventListener('click', (e) => {
            e.preventDefault();
            row.remove();
            updateRowIndexes();
        });

        // Bắt sự kiện quản lý tải ảnh minh họa cục bộ
        const imageBox = row.querySelector('.card-image-box');
        const imgInput = row.querySelector('.row-image-input');

        imageBox.addEventListener('click', (e) => {
            // Nếu bấm vào nút X xóa ảnh
            if (e.target.closest('.card-image-remove')) {
                e.preventDefault();
                e.stopPropagation();
                imgInput.value = '';
                imageBox.innerHTML = `
                    <input type="file" class="row-image-input" accept="image/*" style="display: none;">
                    <i class="fa-regular fa-image image-upload-icon"></i>
                    <span class="image-upload-text">+ Ảnh</span>
                `;
                return;
            }

            // Mở hộp thoại chọn file
            if (e.target.tagName !== 'INPUT') {
                imgInput.click();
            }
        });

        imgInput.addEventListener('change', function (e) {
            const file = e.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onload = function (evt) {
                const base64Str = evt.target.result;
                imageBox.innerHTML = `
                    <input type="file" class="row-image-input" accept="image/*" style="display: none;">
                    <img src="${base64Str}" class="card-image-preview">
                    <button class="card-image-remove" title="Xóa ảnh"><i class="fa-solid fa-xmark"></i></button>
                `;
                // Gắn lại sự kiện file đầu vào mới trong node vừa vẽ lại
                row.querySelector('.row-image-input').files = e.target.files;
            };
            reader.readAsDataURL(file);
        });

        updateRowIndexes();
    }

    // Đánh lại số thứ tự động sau khi kéo thả/xóa
    function updateRowIndexes() {
        const rows = creatorCardList.querySelectorAll('.creator-card-row');
        rows.forEach((row, idx) => {
            row.querySelector('.row-index').innerText = idx + 1;
        });
    }

    // Khởi tạo 5 dòng thẻ mặc định ban đầu
    for (let i = 0; i < 2; i++) {
        addNewCardRow();
    }

    // Nút thêm thẻ mới ở dưới cùng
    btnAddCardBottom.addEventListener('click', () => {
        addNewCardRow();
        // Cuộn nhẹ xuống dưới
        window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
    });

    // Kéo thả sắp xếp hàng loạt
    new Sortable(creatorCardList, {
        handle: '.row-drag-handle',
        animation: 150,
        ghostClass: 'sortable-ghost',
        onEnd: updateRowIndexes
    });

    /* =========================================================
       4. CÁC NÚT TƯƠNG TÁC NHANH (TOOLBAR ACTION)
       ========================================================= */

    // Đổi vị trí tất cả các thẻ
    btnSwapAll.addEventListener('click', () => {
        const rows = creatorCardList.querySelectorAll('.creator-card-row');
        if (rows.length === 0) return;

        rows.forEach(row => {
            const termArea = row.querySelector('.term-input');
            const defArea = row.querySelector('.def-input');
            const temp = termArea.value;
            termArea.value = defArea.value;
            defArea.value = temp;

            termArea.dispatchEvent(new Event('input'));
            defArea.dispatchEvent(new Event('input'));
        });
        window.showToast("Đã tráo đổi tất cả mặt thẻ thuật ngữ và định nghĩa!", "info");
    });

    // Xóa sạch form
    btnClearAll.addEventListener('click', async () => {
        const confirmClear = await window.showConfirm("Xác nhận xóa sạch form", "Bạn có chắc chắn muốn xóa tất cả các thẻ đang nhập trên biểu mẫu không?");
        if (confirmClear) {
            creatorCardList.innerHTML = '';
            cardCount = 0;
            for (let i = 0; i < 5; i++) {
                addNewCardRow();
            }
            window.showToast("Đã dọn dẹp và đặt lại form!", "success");
        }
    });

    /* =========================================================
       5. MODAL NHẬP BẬT/TẮT & DELIMITERS CONFIG
       ========================================================= */
    btnOpenBulkImport.addEventListener('click', () => {
        bulkImportModal.style.display = 'flex';
        bulkRawText.focus();
        parseRawText(); // Chạy parse ban đầu
    });

    const closeModal = () => {
        bulkImportModal.style.display = 'none';
        bulkRawText.value = '';
        parsedCards = [];
        bulkPreviewList.innerHTML = '';
        bulkPreviewCount.innerText = "Xem trước (0 thẻ)";
    };

    btnBulkImportCancel.addEventListener('click', closeModal);
    bulkModalCloseX.addEventListener('click', closeModal);

    // Kích hoạt/Vô hiệu hóa Custom Inputs của ký tự phân tách
    const handleRadioDelimChange = () => {
        // Cột
        const selectedCol = document.querySelector('input[name="col-delimiter"]:checked').value;
        colDelimiterCustom.disabled = selectedCol !== 'custom';

        // Dòng
        const selectedRow = document.querySelector('input[name="row-delimiter"]:checked').value;
        rowDelimiterCustom.disabled = selectedRow !== 'custom';

        parseRawText();
    };

    colDelimiterRadios.forEach(radio => radio.addEventListener('change', handleRadioDelimChange));
    rowDelimiterRadios.forEach(radio => radio.addEventListener('change', handleRadioDelimChange));
    colDelimiterCustom.addEventListener('input', parseRawText);
    rowDelimiterCustom.addEventListener('input', parseRawText);
    bulkRawText.addEventListener('input', parseRawText);

    /* =========================================================
       6. THUẬT TOÁN BÓC TÁCH VÀ XEM TRƯỚC THỜI GIAN THỰC
       ========================================================= */
    function parseRawText() {
        const raw = bulkRawText.value;
        if (!raw.trim()) {
            parsedCards = [];
            bulkPreviewList.innerHTML = '';
            bulkPreviewCount.innerText = "Xem trước (0 thẻ)";
            return;
        }

        // 1. Xác định ký tự phân tách dòng
        let rowDelim = '\n';
        const rowOption = document.querySelector('input[name="row-delimiter"]:checked').value;
        if (rowOption === 'semicolon') {
            rowDelim = ';';
        } else if (rowOption === 'custom') {
            rowDelim = rowDelimiterCustom.value || '\n';
        }

        // 2. Xác định ký tự phân tách cột
        let colDelim = '\t';
        const colOption = document.querySelector('input[name="col-delimiter"]:checked').value;
        if (colOption === 'comma') {
            colDelim = ',';
        } else if (colOption === 'custom') {
            colDelim = colDelimiterCustom.value || '\t';
        }

        // 3. Tiến hành phân tách dòng
        const rawLines = raw.split(rowDelim);
        parsedCards = [];

        rawLines.forEach(line => {
            if (!line.trim()) return;

            // Phân tách cột
            const parts = line.split(colDelim);
            const term = parts[0] ? parts[0].trim() : "";

            // Re-join remaining parts if delimited character exists in definition
            const definition = parts.slice(1).join(colDelim).trim();

            if (term || definition) {
                parsedCards.push({ term, definition });
            }
        });

        // 4. Render Live Preview
        renderLivePreview();
    }

    function renderLivePreview() {
        bulkPreviewCount.innerText = `Xem trước (${parsedCards.length} thẻ)`;
        bulkPreviewList.innerHTML = '';

        // Tối đa xem trước 50 thẻ để tránh lag DOM
        const previewLimit = Math.min(50, parsedCards.length);

        for (let i = 0; i < previewLimit; i++) {
            const card = parsedCards[i];
            const div = document.createElement('div');
            div.className = 'preview-mini-card';
            div.innerHTML = `
                <span class="preview-index">${i + 1}</span>
                <span class="preview-col term" title="${window.escapeHtml(card.term)}">${window.escapeHtml(card.term || '<Rỗng>')}</span>
                <span class="preview-col definition" title="${window.escapeHtml(card.definition)}">${window.escapeHtml(card.definition || '<Rỗng>')}</span>
            `;
            bulkPreviewList.appendChild(div);
        }

        if (parsedCards.length > 50) {
            const moreDiv = document.createElement('div');
            moreDiv.style.cssText = "text-align: center; font-size: 13px; color: var(--dark-text-muted); padding: 10px 0;";
            moreDiv.innerText = `... và ${parsedCards.length - 50} thẻ khác ...`;
            bulkPreviewList.appendChild(moreDiv);
        }
    }

    // Cho phép tải trực tiếp file thô .txt hoặc .csv
    btnBulkFileUpload.onclick = () => bulkFileInput.click();

    bulkFileInput.addEventListener('change', function (e) {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = function (evt) {
            bulkRawText.value = evt.target.result;
            parseRawText(); // Chạy bóc tách ngay
            window.showToast(`Đã nạp file văn bản: ${file.name}`, "success");
        };
        reader.readAsText(file, "UTF-8");
        e.target.value = ''; // Reset input
    });

    // NHẬP XÁC NHẬN (CONFIRM BULK IMPORT)
    btnBulkImportConfirm.addEventListener('click', () => {
        if (parsedCards.length === 0) {
            window.showToast("Chưa nhận diện được thẻ nào để nhập!", "warning");
            return;
        }

        // Dọn sạch biểu mẫu hiện có
        creatorCardList.innerHTML = '';
        cardCount = 0;

        // Điền đè dữ liệu mới
        parsedCards.forEach(c => {
            addNewCardRow(c.term, c.definition);
        });

        window.showToast(`Đã nhập thành công ${parsedCards.length} thẻ học vào biểu mẫu!`, "success");
        closeModal();
    });

    /* =========================================================
       7. LUỒNG LƯU BỘ THẺ & GỌI API (SAVE LIFECYCLE HOOKS)
       ========================================================= */
    async function saveFlashcardSet(redirectToStudy = false) {
        const title = setTitleInput.value.trim();
        const description = setDescriptionInput.value.trim();

        if (!title) {
            window.showToast("Vui lòng nhập tiêu đề học phần trước khi lưu!", "warning");
            setTitleInput.focus();
            return;
        }

        const rows = creatorCardList.querySelectorAll('.creator-card-row');
        const cardsToSave = [];

        rows.forEach(row => {
            const term = row.querySelector('.term-input').value.trim();
            const definition = row.querySelector('.def-input').value.trim();

            // Lấy ảnh base64 nếu có
            const imgEl = row.querySelector('.card-image-preview');
            const imgBase64 = imgEl ? imgEl.src : "";

            // Bỏ qua các hàng trống hoàn toàn cả hai mặt
            if (term !== "" || definition !== "") {
                // Định dạng HTML mặt trước / mặt sau đúng chuẩn
                const formattedFront = `<div class="fc-dynamic-field" lang="ja">${term}</div>`;

                let formattedBack = `<div class="fc-dynamic-field" lang="ja" style="font-size: 32px; line-height: 1.5;">${definition}</div>`;
                if (imgBase64) {
                    // Nhét inline base64 của ảnh thẳng vào HTML mặt sau
                    formattedBack += `<div style="text-align: center; margin-top: 15px;"><img src="${window.escapeHtml(imgBase64)}" style="max-height: 140px; max-width: 100%; border-radius: var(--ds-radius-sm); border: 1px solid var(--dark-border);" /></div>`;
                }

                cardsToSave.push({
                    frontHTML: formattedFront,
                    backHTML: formattedBack
                });
            }
        });

        if (cardsToSave.length === 0) {
            window.showToast("Vui lòng nhập ít nhất 1 thẻ học trước khi tạo học phần!", "warning");
            return;
        }

        // Khóa các nút gửi để tránh spam double submit
        const allSubmitButtons = [btnCreateTop, btnCreateStudyTop, btnCreateBottom, btnCreateStudyBottom];
        allSubmitButtons.forEach(btn => {
            btn.disabled = true;
            btn.dataset.originalText = btn.innerText;
            btn.innerText = "Đang lưu...";
        });

        try {
            const response = await fetchWithAuth('/api/flashcards/create-set', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    title: title + (description ? ` - ${description}` : ''),
                    cards: cardsToSave
                })
            });

            const data = await response.json();

            if (response.ok && data.success) {
                window.showToast("🎉 Lưu học phần mới thành công!", "success");

                setTimeout(() => {
                    if (redirectToStudy && data.setId) {
                        // Chuyển thẳng về phòng học chuyên sâu (Trang 2)
                        window.location.href = `flashcard.html?deckId=${data.setId}`;
                    } else {
                        // Trở về dashboard danh sách học phần (Trang 1)
                        window.location.href = 'flashcard.html';
                    }
                }, 1000);
            } else {
                window.showToast(data.error || "Gặp lỗi khi lưu học phần!", "error");
                // Mở khóa các nút
                allSubmitButtons.forEach(btn => {
                    btn.disabled = false;
                    btn.innerText = btn.dataset.originalText;
                });
            }
        } catch (err) {
            console.error(err);
            window.showToast("Không thể kết nối đến máy chủ!", "error");
            // Mở khóa các nút
            allSubmitButtons.forEach(btn => {
                btn.disabled = false;
                btn.innerText = btn.dataset.originalText;
            });
        }
    }

    /* =========================================================
       SELECTION WORKFLOW & VIEW SWITCH LOGIC
    ========================================================= */
    selectOptionManual.addEventListener('click', () => {
        selectionView.style.display = 'none';
        formView.style.display = 'block';
        uploadView.style.display = 'none';
    });

    selectOptionUpload.addEventListener('click', () => {
        selectionView.style.display = 'none';
        formView.style.display = 'none';
        uploadView.style.display = 'block';
    });

    btnBackManual.addEventListener('click', () => {
        selectionView.style.display = 'block';
        formView.style.display = 'none';
        uploadView.style.display = 'none';
    });

    btnBackUpload.addEventListener('click', () => {
        selectionView.style.display = 'block';
        formView.style.display = 'none';
        uploadView.style.display = 'none';
    });

    /* =========================================================
       EXCEL / CSV / TXT MULTI-FILE PARALLEL IMPORTER LOGIC
    ========================================================= */
    function renderSelectableColumns(containerId, columns, isFront) {
        const container = document.getElementById(containerId);
        if (!container) return;

        container.innerHTML = columns.map((col, i) => {
            if (isFront) {
                const isActive = (i === frontColumnIndex);
                return `
                    <label class="column-badge-btn ${isActive ? 'active' : ''}" data-index="${i}">
                        <input type="radio" name="front-column-radio" value="${i}" ${isActive ? 'checked' : ''}>
                        <span>${window.escapeHtml(col)}</span>
                    </label>
                `;
            } else {
                const isActive = backColumnIndex.includes(i);
                return `
                    <label class="column-badge-btn ${isActive ? 'active-back' : ''}" data-index="${i}">
                        <input type="checkbox" name="back-column-checkbox" value="${i}" ${isActive ? 'checked' : ''}>
                        <span>${window.escapeHtml(col)}</span>
                    </label>
                `;
            }
        }).join('');

        // Bind events
        container.querySelectorAll('.column-badge-btn').forEach(btn => {
            btn.onclick = function (e) {
                // Do not trigger twice if input was clicked (which triggers label click)
                if (e.target.tagName === 'INPUT') return;
                e.preventDefault();

                const idx = parseInt(this.getAttribute('data-index'));
                const input = this.querySelector('input');

                if (isFront) {
                    frontColumnIndex = idx;
                    // Update classes and checked state of all badges in this container
                    container.querySelectorAll('.column-badge-btn').forEach(b => {
                        const bIdx = parseInt(b.getAttribute('data-index'));
                        const bInput = b.querySelector('input');
                        if (bIdx === idx) {
                            b.classList.add('active');
                            bInput.checked = true;
                        } else {
                            b.classList.remove('active');
                            bInput.checked = false;
                        }
                    });
                } else {
                    if (backColumnIndex.includes(idx)) {
                        // Keep at least one column checked
                        if (backColumnIndex.length > 1) {
                            backColumnIndex = backColumnIndex.filter(val => val !== idx);
                            this.classList.remove('active-back');
                            input.checked = false;
                        } else {
                            window.showToast("Phải chọn ít nhất 1 cột định nghĩa cho mặt sau!", "warning");
                        }
                    } else {
                        backColumnIndex.push(idx);
                        this.classList.add('active-back');
                        input.checked = true;
                    }
                }

                // Sync selectedFrontOrder and selectedBackOrder
                selectedFrontOrder = [excelColumns[frontColumnIndex]];
                selectedBackOrder = backColumnIndex.map(i => excelColumns[i]);

                // Update live preview
                updateLivePreview();
            };
        });

        // Bind raw inputs changes as backup
        container.querySelectorAll('input').forEach(input => {
            input.onchange = function (e) {
                e.stopPropagation();
                const idx = parseInt(this.closest('.column-badge-btn').getAttribute('data-index'));
                if (isFront) {
                    frontColumnIndex = idx;
                    container.querySelectorAll('.column-badge-btn').forEach(b => {
                        const bIdx = parseInt(b.getAttribute('data-index'));
                        b.classList.toggle('active', bIdx === idx);
                    });
                } else {
                    const isChecked = this.checked;
                    if (!isChecked) {
                        if (backColumnIndex.length > 1) {
                            backColumnIndex = backColumnIndex.filter(val => val !== idx);
                            this.closest('.column-badge-btn').classList.remove('active-back');
                        } else {
                            this.checked = true;
                            window.showToast("Phải chọn ít nhất 1 cột định nghĩa cho mặt sau!", "warning");
                        }
                    } else {
                        if (!backColumnIndex.includes(idx)) {
                            backColumnIndex.push(idx);
                        }
                        this.closest('.column-badge-btn').classList.add('active-back');
                    }
                }

                selectedFrontOrder = [excelColumns[frontColumnIndex]];
                selectedBackOrder = backColumnIndex.map(i => excelColumns[i]);
                updateLivePreview();
            };
        });
    }

    function updateLivePreview() {
        const livePreviewContainer = document.getElementById('live-card-preview');
        const previewFrontVal = document.getElementById('preview-front-val');
        const previewBackVal = document.getElementById('preview-back-val');

        if (!livePreviewContainer || !previewFrontVal || !previewBackVal) return;

        // Show container if we have files
        const activeFiles = uploadedFiles.filter(f => f !== null);
        if (activeFiles.length === 0 || !activeFiles[0].rows || activeFiles[0].rows.length === 0) {
            livePreviewContainer.style.display = 'none';
            return;
        }

        livePreviewContainer.style.display = 'block';

        const file = activeFiles[0];
        const dataRows = hasHeaders ? file.rows.slice(1) : file.rows;

        if (dataRows.length === 0) {
            previewFrontVal.innerHTML = '<span style="color: var(--dark-text-muted); font-style: italic;">Không có dữ liệu</span>';
            previewBackVal.innerHTML = '<span style="color: var(--dark-text-muted); font-style: italic;">Không có dữ liệu</span>';
            return;
        }

        const sampleRow = dataRows[0];

        const buildFront = getMappedCardHTML(hasHeaders, selectedFrontOrder, true);
        const buildBack = getMappedCardHTML(hasHeaders, selectedBackOrder, false);

        const frontHTML = buildFront(sampleRow);
        const backHTML = buildBack(sampleRow);

        previewFrontVal.innerHTML = window.safeFlashcardHtml(frontHTML) || '<span style="color: var(--dark-text-muted); font-style: italic;">Trống (Chưa chọn cột)</span>';
        previewBackVal.innerHTML = window.safeFlashcardHtml(backHTML) || '<span style="color: var(--dark-text-muted); font-style: italic;">Trống (Chưa chọn cột)</span>';
    }

    // 1. ĐỌC NHIỀU FILE SONG SONG VÀ KIỂM TRA LỖI CẤU TRÚC
    fileInput.addEventListener('change', async function (e) {
        const files = Array.from(e.target.files);
        if (files.length === 0) return;

        uploadedFiles = [];
        const filePromises = files.map(file => {
            return new Promise((resolve, reject) => {
                const reader = new FileReader();
                const ext = file.name.split('.').pop().toLowerCase();

                if (ext === 'txt') {
                    reader.onload = function (event) {
                        const text = event.target.result;
                        const rows = [];
                        const lines = text.split(/\r?\n/);
                        lines.forEach(line => {
                            if (!line.trim()) return;
                            const delim = line.includes('\t') ? '\t' : (line.includes(',') ? ',' : '\t');
                            const cells = line.split(delim).map(c => c.trim());
                            rows.push(cells);
                        });
                        resolve({ name: file.name, rows: rows });
                    };
                    reader.onerror = () => reject(new Error("Lỗi đọc file text"));
                    reader.readAsText(file, 'UTF-8');
                } else {
                    reader.onload = function (event) {
                        try {
                            const data = new Uint8Array(event.target.result);
                            const workbook = XLSX.read(data, { type: 'array' });
                            const sheet = workbook.Sheets[workbook.SheetNames[0]];
                            const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
                            const cleanRows = rows.filter(r => r.length > 0 && r.some(cell => cell.toString().trim() !== ""));
                            resolve({ name: file.name, rows: cleanRows });
                        } catch (err) {
                            reject(err);
                        }
                    };
                    reader.onerror = () => reject(new Error("Lỗi đọc file nhị phân"));
                    reader.readAsArrayBuffer(file);
                }
            });
        });

        try {
            const results = await Promise.all(filePromises);

            // BẮT LỖI CẤU TRÚC: KIỂM TRA CỘT LỆCH CỦA TẤT CẢ FILE
            const firstFileColCount = results[0].rows[0].length;
            for (let i = 1; i < results.length; i++) {
                if (results[i].rows[0].length !== firstFileColCount) {
                    window.showToast("Lỗi định dạng: Các tệp tải lên phải có cùng số lượng cột dữ liệu!", "error");
                    fileInput.value = '';
                    return;
                }
            }

            uploadedFiles = results;

            // KIỂM TRA ĐỒNG NHẤT TIÊU ĐỀ
            const firstFileHeaderStr = JSON.stringify(results[0].rows[0]);
            let isHeaderIdentical = true;
            for (let i = 1; i < results.length; i++) {
                if (JSON.stringify(results[i].rows[0]) !== firstFileHeaderStr) {
                    isHeaderIdentical = false;
                    break;
                }
            }

            hasHeaders = isHeaderIdentical;
            if (hasHeaders) {
                excelColumns = results[0].rows[0].map(h => h.toString().trim() || "Cột không tên");
            } else {
                excelColumns = Array.from({ length: firstFileColCount }, (_, i) => `Cột ${i + 1}`);
            }

            frontColumnIndex = 0;
            backColumnIndex = Array.from({ length: excelColumns.length - 1 }, (_, i) => i + 1);
            if (backColumnIndex.length === 0) {
                backColumnIndex = [0];
            }
            selectedFrontOrder = [excelColumns[frontColumnIndex]];
            selectedBackOrder = backColumnIndex.map(idx => excelColumns[idx]);

            // Cập nhật giao diện tệp tin
            loadedFilesList.innerHTML = results.map(f => `
                <li><strong>${window.escapeHtml(f.name)}</strong> - <em>${f.rows.length - (hasHeaders ? 1 : 0)} từ vựng</em></li>
            `).join('');

            multiFileUploadContainer.style.display = 'none';
            loadedFilesPanel.style.display = 'block';
            window.showToast(`Đã nạp thành công ${results.length} tệp tin!`, "success");

        } catch (error) {
            console.error(error);
            window.showToast("Lỗi: Không thể phân tích một trong các tệp đã chọn!", "error");
            fileInput.value = '';
        }
    });

    btnSelectMergeMode.onclick = () => {
        currentProcessMode = 'merge';
        loadedFilesPanel.style.display = 'none';
        mappingArea.style.display = 'block';
        renderSelectableColumns('front-checkboxes', excelColumns, true);
        renderSelectableColumns('back-checkboxes', excelColumns, false);
        updateLivePreview();
    };

    btnSelectSplitMode.onclick = () => {
        currentProcessMode = 'split';
        loadedFilesPanel.style.display = 'none';
        mappingArea.style.display = 'block';
        renderSelectableColumns('front-checkboxes', excelColumns, true);
        renderSelectableColumns('back-checkboxes', excelColumns, false);
        updateLivePreview();
    };

    btnBackToUpload.onclick = () => {
        mappingArea.style.display = 'none';
        loadedFilesPanel.style.display = 'none';
        multiFileUploadContainer.style.display = 'block';
        fileInput.value = '';
    };

    function getMappedCardHTML(headerExists, selectedCols, isFront) {
        const separator = ' <span style="color: var(--ds-ink); font-weight: bold; margin: 0 8px;">-</span> ';
        const indices = selectedCols.map(col => excelColumns.indexOf(col)).filter(idx => idx !== -1);

        return function (row) {
            const values = indices.map(idx => row[idx]).filter(val => val !== undefined && val.toString().trim() !== "");
            if (values.length === 0) return '';

            const joinedText = values.join(separator);
            if (isFront) return `<div class="fc-dynamic-field" lang="ja">${joinedText}</div>`;
            else return `<div class="fc-dynamic-field" lang="ja" style="font-size: 32px; line-height: 1.5;">${joinedText}</div>`;
        };
    }

    // XÁC NHẬN MAPPING
    btnConfirmMapping.onclick = () => {
        if (selectedFrontOrder.length === 0 || selectedBackOrder.length === 0) {
            window.showToast("Vui lòng chọn ít nhất 1 trường dữ liệu cho mỗi mặt!", "warning");
            return;
        }

        mappingArea.style.display = 'none';

        if (currentProcessMode === 'merge') {
            mergedCards = [];
            const buildFront = getMappedCardHTML(hasHeaders, selectedFrontOrder, true);
            const buildBack = getMappedCardHTML(hasHeaders, selectedBackOrder, false);

            const stripHTML = (html) => {
                return window.textFromHtml(html);
            };

            uploadedFiles.forEach(file => {
                if (!file) return;
                const dataRows = hasHeaders ? file.rows.slice(1) : file.rows;
                dataRows.forEach(row => {
                    const frontHTML = buildFront(row);
                    const backHTML = buildBack(row);
                    if (frontHTML || backHTML) {
                        mergedCards.push({
                            frontHTML,
                            backHTML,
                            term: stripHTML(frontHTML),
                            def: stripHTML(backHTML)
                        });
                    }
                });
            });

            mergePreviewCount.innerText = `Xem trước từ vựng (${mergedCards.length} thẻ)`;
            mergePreviewList.innerHTML = mergedCards.map((c, i) => `
                <div class="preview-row-item" style="padding: 10px; background: var(--ds-surface); border: 1px solid var(--light-border); border-radius: var(--ds-radius-sm); display: grid; grid-template-columns: 40px 1fr 1.5fr; gap: 10px; font-size: 13px; align-items: center;">
                    <span style="font-weight: bold; color: var(--charcoal-text-muted);">${i + 1}</span>
                    <span style="font-weight: 600; color: var(--charcoal-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${window.escapeHtml(c.term)}">${window.escapeHtml(c.term)}</span>
                    <span style="color: var(--charcoal-text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border-left: 1px solid var(--light-border); padding-left: 10px;" title="${window.escapeHtml(c.def)}">${window.escapeHtml(c.def)}</span>
                </div>
            `).join('');

            const fileNames = uploadedFiles.filter(f => f !== null).map(f => f.name.replace(/\.[^/.]+$/, ""));
            mergeTitleInput.value = `Bộ thẻ Gộp (${fileNames.join(" + ")})`;
            mergeDescInput.value = `Được tạo tự động bằng chế độ Gộp từ ${fileNames.length} tệp.`;

            mergeModeScreen.style.display = 'block';
        } else {
            splitSetsContainer.innerHTML = uploadedFiles.map((file, fileIdx) => {
                if (!file) return '';
                const cleanName = file.name.replace(/\.[^/.]+$/, "");
                const vocabCount = file.rows.length - (hasHeaders ? 1 : 0);

                return `
                    <div class="split-row-item" data-file-idx="${fileIdx}" style="background: var(--ds-surface); border: 1px solid var(--light-border); padding: 20px; border-radius: var(--ds-radius-sm); display: flex; align-items: center; gap: 20px; flex-wrap: wrap; box-shadow: none;">
                        <div class="split-file-name" title="${window.escapeHtml(file.name)}" style="flex: 1; min-width: 200px; font-weight: 600; color: var(--charcoal-text);"><i class="fa-regular fa-file-excel" style="color: var(--ds-moss); margin-right: 8px;"></i> ${window.escapeHtml(file.name)} <span style="font-weight: normal; font-size: 13px; color: var(--charcoal-text-muted);">(${vocabCount} thẻ)</span></div>
                        <div class="split-inputs" style="display: flex; gap: 10px; flex: 2; min-width: 300px;">
                            <input type="text" class="split-input split-title" value="${window.escapeHtml(cleanName)}" placeholder="Tiêu đề bộ thẻ (Bắt buộc)" style="flex: 1; padding: 10px; border: 1px solid var(--light-border); border-radius: var(--ds-radius-sm); font-size: 13px; outline: none;">
                            <input type="text" class="split-input split-desc" value="Tạo từ file ${window.escapeHtml(file.name)}" placeholder="Mô tả bộ thẻ (Không bắt buộc)" style="flex: 1.5; padding: 10px; border: 1px solid var(--light-border); border-radius: var(--ds-radius-sm); font-size: 13px; outline: none;">
                        </div>
                        <div class="split-actions" style="display: flex; gap: 8px;">
                            <button class="icon-tool info-preview-btn" data-file-idx="${fileIdx}" data-tooltip="Xem trước từ vựng" style="width: 40px; height: 40px; border-radius:  50%; border: none; background: var(--ds-paper); color: var(--accent-purple); cursor: var(--ds-cursor-pointer, pointer); display: flex; align-items: center; justify-content: center; font-size: 16px;"><i class="fa-solid fa-eye"></i></button>
                            <button class="icon-tool delete-split-btn" data-file-idx="${fileIdx}" data-tooltip="Loại bỏ tệp này" style="width: 40px; height: 40px; border-radius:  50%; border: none; background: var(--ds-surface); color: var(--ds-shu-deep); cursor: var(--ds-cursor-pointer, pointer); display: flex; align-items: center; justify-content: center; font-size: 16px;"><i class="fa-solid fa-trash-can"></i></button>
                        </div>
                    </div>
                `;
            }).join('');

            bindSplitActions();
            splitModeScreen.style.display = 'block';
        }
    };

    btnBackFromMerge.onclick = () => {
        mergeModeScreen.style.display = 'none';
        mappingArea.style.display = 'block';
    };

    btnBackFromSplit.onclick = () => {
        splitModeScreen.style.display = 'none';
        mappingArea.style.display = 'block';
    };

    function bindSplitActions() {
        document.querySelectorAll('.info-preview-btn').forEach(btn => {
            btn.onclick = (e) => {
                e.preventDefault();
                const fileIdx = parseInt(btn.getAttribute('data-file-idx'));
                const file = uploadedFiles[fileIdx];
                if (!file) return;

                const dataRows = hasHeaders ? file.rows.slice(1) : file.rows;
                const buildFront = getMappedCardHTML(hasHeaders, selectedFrontOrder, true);
                const buildBack = getMappedCardHTML(hasHeaders, selectedBackOrder, false);

                const stripHTML = (html) => {
                    return window.textFromHtml(html);
                };

                const fileCards = dataRows.map((row, i) => {
                    const front = buildFront(row);
                    const back = buildBack(row);
                    return {
                        idx: i + 1,
                        term: stripHTML(front),
                        def: stripHTML(back)
                    };
                });

                filePreviewModalTitle.innerText = `Xem trước tệp: ${file.name} (${fileCards.length} thẻ)`;
                filePreviewModalBody.innerHTML = fileCards.map(c => `
                    <div class="preview-row-item" style="padding: 10px; background: var(--ds-surface); border: 1px solid var(--light-border); border-radius: var(--ds-radius-sm); display: grid; grid-template-columns: 40px 1fr 1.5fr; gap: 10px; font-size: 13px; align-items: center;">
                        <span style="font-weight: bold; color: var(--charcoal-text-muted);">${c.idx}</span>
                        <span style="font-weight: 600; color: var(--charcoal-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${window.escapeHtml(c.term)}">${window.escapeHtml(c.term)}</span>
                        <span style="color: var(--charcoal-text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border-left: 1px solid var(--light-border); padding-left: 10px;" title="${window.escapeHtml(c.def)}">${window.escapeHtml(c.def)}</span>
                    </div>
                `).join('');

                filePreviewModal.style.display = 'flex';
            };
        });

        document.querySelectorAll('.delete-split-btn').forEach(btn => {
            btn.onclick = (e) => {
                e.preventDefault();
                const fileIdx = parseInt(btn.getAttribute('data-file-idx'));
                btn.closest('.split-row-item').remove();
                uploadedFiles[fileIdx] = null;

                const activeFiles = uploadedFiles.filter(f => f !== null);
                if (activeFiles.length === 0) {
                    window.showToast("Không còn tệp nào trong danh sách. Quay lại màn hình tải tệp!", "warning");
                    btnBackToUpload.click();
                }
            };
        });
    }

    filePreviewModalClose.onclick = () => { filePreviewModal.style.display = 'none'; };
    filePreviewModalOk.onclick = () => { filePreviewModal.style.display = 'none'; };
    window.addEventListener('click', (e) => {
        if (e.target === filePreviewModal) {
            filePreviewModal.style.display = 'none';
        }
    });

    // LƯU BỘ THẺ GỘP
    btnSubmitMerge.onclick = async () => {
        const title = mergeTitleInput.value.trim();
        const desc = mergeDescInput.value.trim();

        if (!title) {
            window.showToast("Vui lòng nhập tiêu đề cho bộ thẻ gộp!", "warning");
            mergeTitleInput.focus();
            return;
        }

        if (mergedCards.length === 0) {
            window.showToast("Không có từ vựng nào để tạo bộ thẻ!", "warning");
            return;
        }

        btnSubmitMerge.disabled = true;
        btnSubmitMerge.innerText = "Đang tạo bộ thẻ...";

        try {
            const cards = mergedCards.map(c => {
                return {
                    frontHTML: c.frontHTML,
                    backHTML: c.backHTML
                };
            });

            const response = await fetchWithAuth('/api/flashcards/create-set', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    title: title + (desc ? ` - ${desc}` : ""),
                    cards
                })
            });

            if (response.ok) {
                window.showToast("🎉 Đã gộp và tạo bộ thẻ thành công!", "success");
                setTimeout(() => window.location.href = 'flashcard.html', 1500);
            } else {
                window.showToast("Lỗi máy chủ khi tạo bộ thẻ gộp!", "error");
                btnSubmitMerge.disabled = false;
                btnSubmitMerge.innerText = "Tạo bộ thẻ gộp";
            }
        } catch (err) {
            console.error(err);
            window.showToast("Lỗi kết nối mạng!", "error");
            btnSubmitMerge.disabled = false;
            btnSubmitMerge.innerText = "Tạo bộ thẻ gộp";
        }
    };

    // LƯU TẤT CẢ BỘ THẺ TÁCH
    btnSubmitSplit.onclick = async () => {
        const splitRows = document.querySelectorAll('.split-row-item');
        const tasks = [];

        for (let i = 0; i < splitRows.length; i++) {
            const row = splitRows[i];
            const fileIdx = parseInt(row.getAttribute('data-file-idx'));
            const file = uploadedFiles[fileIdx];
            if (!file) continue;

            const title = row.querySelector('.split-title').value.trim();
            const desc = row.querySelector('.split-desc').value.trim();

            if (!title) {
                window.showToast(`Lỗi: Vui lòng nhập tiêu đề cho bộ thẻ từ tệp "${file.name}"!`, "warning");
                row.querySelector('.split-title').focus();
                return;
            }

            const dataRows = hasHeaders ? file.rows.slice(1) : file.rows;
            const buildFront = getMappedCardHTML(hasHeaders, selectedFrontOrder, true);
            const buildBack = getMappedCardHTML(hasHeaders, selectedBackOrder, false);

            const cards = dataRows.map(r => {
                return {
                    frontHTML: buildFront(r),
                    backHTML: buildBack(r)
                };
            }).filter(c => c.frontHTML !== "" || c.backHTML !== "");

            if (cards.length === 0) continue;

            tasks.push({
                title: title + (desc ? ` - ${desc}` : ""),
                cards
            });
        }

        if (tasks.length === 0) {
            window.showToast("Không có tệp nào có dữ liệu hợp lệ để tạo!", "warning");
            return;
        }

        btnSubmitSplit.disabled = true;
        btnSubmitSplit.innerText = "Đang tạo các bộ thẻ...";

        try {
            for (let i = 0; i < tasks.length; i++) {
                const task = tasks[i];
                const response = await fetchWithAuth('/api/flashcards/create-set', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(task)
                });

                if (!response.ok) {
                    throw new Error(`Lỗi tạo bộ thẻ "${task.title}"`);
                }
            }

            window.showToast(`🎉 Đã tạo thành công ${tasks.length} bộ thẻ độc lập!`, "success");
            setTimeout(() => window.location.href = 'flashcard.html', 1500);
        } catch (err) {
            console.error(err);
            window.showToast("Có lỗi xảy ra khi tạo các bộ thẻ tách biệt!", "error");
            btnSubmitSplit.disabled = false;
            btnSubmitSplit.innerText = "Tạo tất cả bộ thẻ riêng";
        }
    };

    // Đăng ký sự kiện click cho các nút Lưu
    btnCreateTop.addEventListener('click', () => saveFlashcardSet(false));
    btnCreateBottom.addEventListener('click', () => saveFlashcardSet(false));
    btnCreateStudyTop.addEventListener('click', () => saveFlashcardSet(true));
    btnCreateStudyBottom.addEventListener('click', () => saveFlashcardSet(true));

    // Bộ chọn quyền riêng tư (Privacy Selector Toggle)
    const privacyPublicBtn = document.getElementById('privacy-public-btn');
    const privacyPrivateBtn = document.getElementById('privacy-private-btn');
    const visibilityCheckbox = document.getElementById('visibility-checkbox');

    if (privacyPublicBtn && privacyPrivateBtn && visibilityCheckbox) {
        privacyPublicBtn.addEventListener('click', (e) => {
            e.preventDefault();
            privacyPublicBtn.classList.add('active');
            privacyPrivateBtn.classList.remove('active');
            visibilityCheckbox.checked = true;
        });

        privacyPrivateBtn.addEventListener('click', (e) => {
            e.preventDefault();
            privacyPrivateBtn.classList.add('active');
            privacyPublicBtn.classList.remove('active');
            visibilityCheckbox.checked = false;
        });
    }
});
