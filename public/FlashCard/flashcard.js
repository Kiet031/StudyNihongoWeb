document.addEventListener("DOMContentLoaded", () => {
    /* =========================================================
       KHỐI 1: KHAI BÁO BIẾN
    ========================================================= */
    let vocabList = [];
    // CÁC BIẾN MỚI DÀNH CHO PHIÊN HỌC (SESSION)
    let currentRoundCards = []; // Danh sách thẻ đang học trong vòng hiện tại
    let nextRoundCards = [];    // Danh sách thẻ bị quẹt "Đang học" để dành ôn lại ở vòng sau
    let sessionLearningCount = 0; // Số thẻ đã quẹt "Đang học" trong vòng này
    let sessionKnownCount = 0;    // Số thẻ đã quẹt "Đã biết" trong vòng này

    let currentIndex = 0;
    let excelData = []; 
    let excelColumns = [];
    let isSwiping = false; 
    let historyStack = []; 

    let selectedFrontOrder = [];
    let selectedBackOrder = [];

    const btnUndo = document.getElementById('fc-undo-btn');

    let learningCount = 0;
    let knownCount = 0;
    const elLearningCount = document.getElementById('count-learning');
    const elKnownCount = document.getElementById('count-known');
    const elDeckName = document.getElementById('qz-deck-name');

    const flashcard = document.getElementById('flashcard');
    const btnNext = document.getElementById('fc-next-btn'); 
    const btnPrev = document.getElementById('fc-prev-btn'); 
    const elCurrentIndex = document.getElementById('fc-current-index');
    const elTotal = document.getElementById('fc-total');
    
    const fileInput = document.getElementById('excel-file-input');
    const mappingArea = document.getElementById('column-mapping-area');
    const generateBtn = document.getElementById('generate-cards-btn');

    let currentSetId = null; 
    let currentDeckTitle = ""; // Lưu lại tên deck để gọi API Filter

    /* =========================================================
       KHỐI 2: LOGIC XỬ LÝ FLASHCARD & SRS (CỘNG DỒN ĐA VÒNG)
    ========================================================= */
    function loadCard(index) {
        if (currentRoundCards.length === 0) {
            document.querySelector('.fc-front .fc-content').innerHTML = "Chưa có thẻ nào!";
            document.querySelector('.fc-back .fc-content').innerHTML = "Chưa có thẻ nào!";
            elCurrentIndex.textContent = 0;
            elTotal.textContent = 0;
            return;
        }

        const word = currentRoundCards[index];
        const frontFace = document.querySelector('.fc-front .fc-content'); 
        const backFace = document.querySelector('.fc-back .fc-content');

        if (word.isDynamic || word.frontHTML) {
            frontFace.innerHTML = word.frontHTML || word.front_html;
            backFace.innerHTML = word.backHTML || word.back_html;
        } 
        
        // GIẢI PHÁP TỐI ƯU: Lấy ID (thứ tự tạo) để làm vị trí gốc
        // Copy mảng vocabList và xếp lại theo ID để trả về đúng thứ tự lúc import Excel
        const sortedVocab = [...vocabList].sort((a, b) => a.id - b.id);
        const originalIndex = sortedVocab.findIndex(c => c.id === word.id);
        
        // Nếu tìm thấy thì in ra (originalIndex + 1), nếu lỗi thì in ra thứ tự hiện tại
        elCurrentIndex.textContent = originalIndex !== -1 ? (originalIndex + 1) : (index + 1);
        elTotal.textContent = vocabList.length;

        flashcard.classList.remove('is-flipped');
        updateStarUI();
    }

    function flipCard() { 
        if (isSwiping || currentRoundCards.length === 0) return; 
        flashcard.classList.toggle('is-flipped'); 
    }

    async function updateCardProgress(status) {
        if (currentRoundCards.length === 0 || isSwiping) return; 
        isSwiping = true; 

        const progressToggle = document.querySelector('.qz-toggle input[type="checkbox"]');
        const isTracking = progressToggle ? progressToggle.checked : true;

        const currentCard = currentRoundCards[currentIndex];
        const oldState = currentCard.sessionState; 

        // 1. LƯU LỊCH SỬ ĐỂ UNDO (Lưu cả trạng thái cũ của thẻ)
        historyStack.push({
            index: currentIndex,
            status: status,
            oldState: oldState
        });

        const overlay = document.getElementById('fc-swipe-overlay');
        const bubbleLearning = document.getElementById('bubble-learning');
        const bubbleKnown = document.getElementById('bubble-known');

        // 2. CỘNG DỒN BỘ ĐẾM LIÊN TỤC QUA CÁC VÒNG
        if (isTracking) {
            let isKnownVal = 0;
            
            if (status === 'remembered') {
                isKnownVal = 1;
                currentCard.sessionState = 'known';
                
                // Thẻ mới tinh -> Tăng "Đã biết"
                if (oldState === 'unswiped') {
                    sessionKnownCount++;
                } 
                // Thẻ từ vòng trước (đã quẹt trái) -> Trừ "Đang học", Tăng "Đã biết"
                else if (oldState === 'learning') {
                    sessionKnownCount++;
                    sessionLearningCount--;
                }
            } else if (status === 'forgot') {
                isKnownVal = 0;
                currentCard.sessionState = 'learning';
                
                // Chỉ tăng số "Đang học" khi đây là lần đầu tiên quẹt trái
                if (oldState === 'unswiped') {
                    sessionLearningCount++;
                }
                
                // Nhét thẻ này vào mảng chờ để ôn lại ở vòng kế tiếp
                nextRoundCards.push(currentCard);
            }

            elKnownCount.textContent = sessionKnownCount;
            elLearningCount.textContent = sessionLearningCount;

            // Gửi API lên Database
            if (currentCard.id && localStorage.getItem('token')) {
                try {
                    fetchWithAuth('http://localhost:3000/api/flashcards/update-progress', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('token')}` },
                        body: JSON.stringify({ cardId: currentCard.id, isKnown: isKnownVal })
                    });
                } catch (e) { console.error("Lỗi lưu DB:", e); }
            }
        } else {
             if (status === 'forgot') nextRoundCards.push(currentCard);
        }

        // 3. HIỆU ỨNG QUẸT THẺ
        if (status === 'remembered') {
            if (isTracking) {
                bubbleKnown.classList.remove('animate-bubble');
                void bubbleKnown.offsetWidth; 
                bubbleKnown.classList.add('animate-bubble');
            }
            overlay.textContent = "Đã biết";
            overlay.className = "fc-swipe-overlay show-green";
            flashcard.classList.add('swipe-right');
        } else if (status === 'forgot') {
            if (isTracking) {
                bubbleLearning.classList.remove('animate-bubble');
                void bubbleLearning.offsetWidth; 
                bubbleLearning.classList.add('animate-bubble');
            }
            overlay.textContent = "Đang học";
            overlay.className = "fc-swipe-overlay show-orange";
            flashcard.classList.add('swipe-left');
        }

        // 4. KIỂM TRA CHUYỂN THẺ / CHUYỂN VÒNG / HOÀN THÀNH
        setTimeout(() => {
            flashcard.style.transition = 'none';
            flashcard.classList.remove('swipe-right', 'swipe-left');
            overlay.className = "fc-swipe-overlay"; 

            currentIndex++; 

            if (currentIndex < currentRoundCards.length) {
                // Vẫn đang trong vòng học -> Tải thẻ kế tiếp
                loadCard(currentIndex);
            } else {
                // KẾT THÚC 1 VÒNG HỌC
                if (nextRoundCards.length > 0) {
                    window.showToast(`Chuyển sang vòng tiếp theo để ôn lại ${nextRoundCards.length} thẻ đang học!`, "warning");
                    currentRoundCards = [...nextRoundCards]; 
                    nextRoundCards = []; 
                    currentIndex = 0;    
                    historyStack = [];   
                    loadCard(currentIndex);
                } else {
                    // HOÀN THÀNH 100% TOÀN BỘ CÁC TỪ
                    window.showToast("🎉 Xuất sắc! Bạn đã ghi nhớ 100% bộ thẻ này.", "success");
                    
                    // TỰ ĐỘNG RESET SAU 2 GIÂY ĐỂ SẴN SÀNG HỌC LẠI TỪ ĐẦU
                    setTimeout(() => {
                        fetchWithAuth(`http://localhost:3000/api/flashcards/set/${currentSetId}/reset-progress`, {
                            method: 'POST', headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
                        });
                        
                        vocabList.forEach(c => c.sessionState = 'unswiped');
                        currentRoundCards = [...vocabList];
                        nextRoundCards = [];
                        currentIndex = 0;
                        historyStack = [];
                        
                        sessionLearningCount = 0;
                        sessionKnownCount = 0;
                        elLearningCount.textContent = "0";
                        elKnownCount.textContent = "0";
                        
                        loadCard(currentIndex);
                    }, 2000); 
                }
            }

            void flashcard.offsetWidth; 
            flashcard.style.transition = '';
            isSwiping = false; 
        }, 400); 
    }

    function undoAction() {
        if (historyStack.length === 0) {
            window.showToast("Không có thẻ nào để hoàn tác!", "warning");
            return; 
        }

        if (isSwiping) return; 
        isSwiping = true;

        const progressToggle = document.querySelector('.qz-toggle input[type="checkbox"]');
        const isTracking = progressToggle ? progressToggle.checked : true;

        const prevState = historyStack.pop();
        currentIndex = prevState.index;
        const currentCard = currentRoundCards[currentIndex];

        // Hoàn tác trừ ngược lại bộ đếm một cách chính xác
        if (isTracking) {
            if (prevState.status === 'remembered') {
                sessionKnownCount--;
                if (prevState.oldState === 'learning') sessionLearningCount++;
            } else if (prevState.status === 'forgot') {
                if (prevState.oldState === 'unswiped') sessionLearningCount--;
                nextRoundCards.pop(); // Rút thẻ khỏi danh sách chờ vòng sau
            }
        } else {
            if (prevState.status === 'forgot') nextRoundCards.pop();
        }

        currentCard.sessionState = prevState.oldState; // Khôi phục trạng thái

        elKnownCount.textContent = sessionKnownCount;
        elLearningCount.textContent = sessionLearningCount;

        loadCard(currentIndex);

        flashcard.classList.remove('fc-undo-anim');
        void flashcard.offsetWidth; 
        flashcard.classList.add('fc-undo-anim');

        setTimeout(() => {
            flashcard.classList.remove('fc-undo-anim');
            isSwiping = false; 
        }, 400);
    }

    // =========================================================
    // KHỐI 2.5: LOGIC ĐÁNH DẤU SAO VÀ LỌC THẺ
    // =========================================================
    function updateStarUI() {
        const isStarred = vocabList[currentIndex]?.is_starred;
        document.querySelectorAll('.fc-star-btn').forEach(btn => {
            if (isStarred) {
                btn.classList.add('starred');
                btn.innerHTML = '<i class="fa-solid fa-star"></i>';
            } else {
                btn.classList.remove('starred');
                btn.innerHTML = '<i class="fa-regular fa-star"></i>';
            }
        });
    }

    // Sự kiện bấm nút Sao
    document.querySelectorAll('.fc-star-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation(); // Ngăn lật thẻ khi bấm sao
            if (vocabList.length === 0) return;

            const currentCard = vocabList[currentIndex];
            const newStarStatus = currentCard.is_starred ? 0 : 1;
            
            // Cập nhật UI ngay lập tức
            currentCard.is_starred = newStarStatus;
            updateStarUI();

            // Gửi API lên Server
            if (currentCard.id && localStorage.getItem('token')) {
                try {
                    await fetchWithAuth('http://localhost:3000/api/flashcards/star', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('token')}` },
                        body: JSON.stringify({ cardId: currentCard.id, isStarred: newStarStatus })
                    });
                } catch(e) { console.error(e); }
            }
        });
    });

    // Sự kiện Filter thay đổi
    const filterSelect = document.getElementById('fc-filter-select');
    if (filterSelect) {
        filterSelect.addEventListener('change', (e) => {
            if (currentSetId) {
                loadSetToStudy(currentSetId, currentDeckTitle, e.target.value);
            }
        });
    }


    /* =========================================================
       KHỐI 3: SỰ KIỆN TƯƠNG TÁC (CLICK, KEYBOARD, SWIPE)
    ========================================================= */
    if (flashcard) flashcard.addEventListener('click', flipCard);
    if (btnNext) btnNext.addEventListener('click', () => updateCardProgress('remembered'));
    if (btnPrev) btnPrev.addEventListener('click', () => updateCardProgress('forgot')); 
    if (btnUndo) btnUndo.addEventListener('click', undoAction);

    document.addEventListener('keydown', (e) => {
        if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
        if (document.getElementById('auth-modal')?.style.display === 'flex') return;

        if (e.code === 'Space') { e.preventDefault(); flipCard(); } 
        else if (e.code === 'ArrowRight' || e.key === '>' || e.key === '.') { updateCardProgress('remembered'); } 
        else if (e.code === 'ArrowLeft' || e.key === '<' || e.key === ',') { updateCardProgress('forgot'); }
        else if (e.code === 'Backspace' || (e.ctrlKey && e.code === 'KeyZ')) { e.preventDefault(); undoAction(); }
    });

    let startX = 0, endX = 0;
    const touchArea = document.querySelector('.fc-scene');
    function handleSwipe() {
        const swipeDistance = endX - startX;
        if (Math.abs(swipeDistance) > 50) {
            if (swipeDistance < -50) updateCardProgress('forgot'); 
            else if (swipeDistance > 50) updateCardProgress('remembered'); 
        }
    }
    if (touchArea) {
        touchArea.addEventListener('touchstart', e => { startX = e.changedTouches[0].screenX; }, {passive: true});
        touchArea.addEventListener('touchend', e => { endX = e.changedTouches[0].screenX; handleSwipe(); }, {passive: true});
        touchArea.addEventListener('mousedown', e => { startX = e.screenX; });
        touchArea.addEventListener('mouseup', e => { endX = e.screenX; handleSwipe(); });
    }


    /* =========================================================
       KHỐI 4: LOGIC ĐỌC EXCEL VÀ TẠO BỘ THẺ
    ========================================================= */
    function renderSelectableColumns(containerId, columns, selectedArray, isFront) {
        const container = document.getElementById(containerId);
        if (!container) return;

        container.innerHTML = columns.map((col, i) => {
            const isDefault = isFront ? (i === 0) : (i !== 0);
            const activeClass = isDefault ? "checked" : "";
            const orderValue = isDefault ? selectedArray.indexOf(col) + 1 : "";

            return `
                <label class="checkbox-item ${activeClass}" data-column="${col}" data-order="${orderValue}">
                    <input type="checkbox" value="${col}" style="display:none;" ${isDefault ? 'checked' : ''}> 
                    ${col}
                </label>
            `;
        }).join('');

        container.querySelectorAll('.checkbox-item').forEach(item => {
            item.onclick = function(e) {
                e.preventDefault();
                const cb = this.querySelector('input');
                const colName = cb.value;

                if (!cb.checked) {
                    cb.checked = true;
                    selectedArray.push(colName);
                } else {
                    cb.checked = false;
                    const idx = selectedArray.indexOf(colName);
                    if (idx > -1) selectedArray.splice(idx, 1);
                }

                container.querySelectorAll('.checkbox-item').forEach(el => {
                    const val = el.querySelector('input').value;
                    const currentOrder = selectedArray.indexOf(val);

                    if (currentOrder > -1) {
                        el.classList.add('checked');
                        el.setAttribute('data-order', currentOrder + 1);
                    } else {
                        el.classList.remove('checked');
                        el.setAttribute('data-order', "");
                    }
                });
            };
        });
    }

    fileInput.addEventListener('change', function(e) {
        const file = e.target.files[0];
        if (!file) return;

        const fileNameDisplay = document.getElementById('file-name-display');
        if (fileNameDisplay) {
            fileNameDisplay.innerHTML = `<i class="fa-solid fa-file-excel"></i> ${file.name}`;
            fileNameDisplay.style.color = "#6c5ce7";
        }

        const reader = new FileReader();
        reader.onload = function(event) {
            try {
                const data = new Uint8Array(event.target.result);
                const workbook = XLSX.read(data, {type: 'array'});
                const worksheet = workbook.Sheets[workbook.SheetNames[0]];
                excelData = XLSX.utils.sheet_to_json(worksheet, { defval: "" });

                if (excelData.length > 0) {
                    excelColumns = Object.keys(excelData[0]);
                    selectedFrontOrder = [excelColumns[0]];
                    selectedBackOrder = excelColumns.slice(1);

                    renderSelectableColumns('front-checkboxes', excelColumns, selectedFrontOrder, true);
                    renderSelectableColumns('back-checkboxes', excelColumns, selectedBackOrder, false);

                    mappingArea.style.display = 'block';
                    window.showToast("Tải file thành công! Hãy chọn thứ tự hiển thị.", "success");
                }
            } catch (err) { 
                window.showToast("Lỗi đọc file Excel!", "error"); 
                console.error(err);
            }
        };
        reader.readAsArrayBuffer(file);
    });

    if (generateBtn) {
        generateBtn.addEventListener('click', async function() {
            if (selectedFrontOrder.length === 0 || selectedBackOrder.length === 0) return window.showToast("Vui lòng chọn ít nhất 1 trường dữ liệu!", "warning");
            
            const setTitle = await window.showPrompt("Tạo bộ thẻ mới", "Nhập tên gợi nhớ cho bộ bài này:", "Bộ thẻ mới");
            if (!setTitle) return; 

            const cards = excelData.map(row => {
                const buildHTML = (cols, isFront) => {
                    const values = cols.map(col => row[col]).filter(val => val && val.toString().trim() !== "");
                    if (values.length === 0) return '';
                    
                    const separator = ' <span style="color: #a8b1ff; font-weight: bold; margin: 0 8px;">-</span> ';
                    const joinedText = values.join(separator);

                    if (isFront) return `<div class="fc-dynamic-field" lang="ja">${joinedText}</div>`;
                    else return `<div class="fc-dynamic-field" lang="ja" style="font-size: 32px; line-height: 1.5;">${joinedText}</div>`;
                };

                return { frontHTML: buildHTML(selectedFrontOrder, true), backHTML: buildHTML(selectedBackOrder, false) };
            }).filter(c => c.frontHTML !== "" || c.backHTML !== "");

            try {
                generateBtn.innerText = "Đang lưu..."; generateBtn.disabled = true;
                const response = await fetchWithAuth('http://localhost:3000/api/flashcards/create-set', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('token')}` },
                    body: JSON.stringify({ title: setTitle, cards: cards })
                });
                if (response.ok) { window.showToast("Đã lưu bộ thẻ thành công!", "success"); window.location.reload(); } 
                else window.showToast("❌ Lỗi lưu dữ liệu!", "error");
            } catch (err) { window.showToast("Không thể kết nối máy chủ.", "error"); } 
            finally { generateBtn.innerText = "✨ Tạo Flashcard ngay"; generateBtn.disabled = false; }
        });
    }

    /* =========================================================
       KHỐI 5: HIỂN THỊ VÀ LOAD BỘ THẺ
    ========================================================= */
    const setsContainer = document.getElementById('sets-container');

    async function fetchWithAuthMySets() {
        if(!localStorage.getItem('token')) {
            setsContainer.innerHTML = `<p style="color: #ff8b00;">Vui lòng đăng nhập để xem bộ thẻ.</p>`;
            return;
        }
        try {
            const response = await fetchWithAuth('http://localhost:3000/api/flashcards/my-sets', { headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` } });
            const data = await response.json();
            if (response.ok) renderSets(data.sets);
            else setsContainer.innerHTML = `<p style="color: #ff8b00;">Vui lòng đăng nhập để xem bộ thẻ.</p>`;
        } catch (err) { setsContainer.innerHTML = `<p style="color: red;">Lỗi kết nối đến máy chủ.</p>`; }
    }

    function renderSets(sets) {
        if (!sets || sets.length === 0) return setsContainer.innerHTML = '<p>Bạn chưa có bộ thẻ nào.</p>';
        
        setsContainer.innerHTML = sets.map(set => `
            <div class="set-card-container" style="position: relative;">
                <div class="set-card" data-id="${set.id}" data-title="${set.title}">
                    <h4>${set.title}</h4>
                    <p>📇 ${set.total_cards} thẻ</p>
                </div>
                <button class="quick-delete-btn" data-id="${set.id}" data-title="${set.title}" title="Xóa bộ thẻ này">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </div>
        `).join('');

        document.querySelectorAll('.set-card').forEach(card => {
            card.addEventListener('click', function() {
                // Reset select box về "all" mỗi khi chọn bộ mới
                if(filterSelect) filterSelect.value = 'all';
                loadSetToStudy(this.getAttribute('data-id'), this.getAttribute('data-title'), 'all');
            });
        });

        document.querySelectorAll('.quick-delete-btn').forEach(btn => {
            btn.addEventListener('click', async function(e) {
                e.stopPropagation(); 
                const setId = this.getAttribute('data-id');
                const setTitle = this.getAttribute('data-title');

                const confirmed = await window.showConfirm("Xác nhận xóa bộ thẻ", `Bạn có chắc chắn muốn xóa nhanh bộ thẻ "${setTitle}" không?`);
                if (confirmed) {
                    try {
                        const response = await fetchWithAuth(`http://localhost:3000/api/flashcards/set/${setId}`, {
                            method: 'DELETE',
                            headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
                        });
                        
                        if (response.ok) this.closest('.set-card-container').remove();
                        else window.showToast("Không thể xóa bộ thẻ.", "error");
                    } catch (err) { window.showToast("Đã xảy ra lỗi khi xóa bộ thẻ.", "error"); }
                }
            });
        });
    }

    async function loadSetToStudy(setId, title, filter = 'all') {
        currentSetId = setId;
        currentDeckTitle = title;

        try {
            const response = await fetchWithAuth(`http://localhost:3000/api/flashcards/set/${setId}/study?filter=${filter}`, { 
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` } 
            });
            const data = await response.json();
            
            if (response.ok && data.cards.length > 0) {
                vocabList = data.cards.map(card => {
                    // Dịch trạng thái từ DB sang JS
                    let state = 'unswiped';
                    if (card.is_known === 1) state = 'known';
                    else if (card.is_known === 0) state = 'learning';

                    return { 
                        id: card.id, isDynamic: true, frontHTML: card.frontHTML, backHTML: card.backHTML,
                        is_known: card.is_known, is_starred: card.is_starred,
                        order_index: card.order_index, 
                        sessionState: state // Lưu trạng thái ảo
                    };
                });
                
                // 1. TÍNH TOÁN TIẾN ĐỘ ĐỂ PHÂN LUỒNG
                const knownCards = vocabList.filter(c => c.sessionState === 'known');
                const learningCards = vocabList.filter(c => c.sessionState === 'learning');
                
                if (knownCards.length === vocabList.length && vocabList.length > 0) {
                    // TRƯỜNG HỢP A: ĐÃ HỌC XONG 100% -> TỰ ĐỘNG RESET VỀ 0
                    fetchWithAuth(`http://localhost:3000/api/flashcards/set/${setId}/reset-progress`, {
                        method: 'POST', headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
                    });
                    
                    vocabList.forEach(c => { c.is_known = null; c.sessionState = 'unswiped'; });
                    sessionKnownCount = 0;
                    sessionLearningCount = 0;
                    currentRoundCards = [...vocabList]; // Học lại toàn bộ từ đầu
                    window.showToast("Bạn đã thuộc bộ thẻ này. Bắt đầu ôn tập lại từ đầu!", "info");
                } 
                else if (learningCards.length === vocabList.length || (knownCards.length === 0 && learningCards.length === 0)) {
                    // TRƯỜNG HỢP B: BẮT ĐẦU MỚI TINH HOẶC VỪA BẤM NÚT "RESET TIẾN ĐỘ"
                    // Ép tất cả thẻ về trạng thái "Chưa quẹt" để hai bộ đếm xuất phát từ số 0
                    vocabList.forEach(c => c.sessionState = 'unswiped');
                    sessionKnownCount = 0;
                    sessionLearningCount = 0;
                    currentRoundCards = [...vocabList];
                } 
                else {
                    // TRƯỜNG HỢP C: TIẾP TỤC HỌC DỞ (Có sự pha trộn giữa Đã biết, Đang học, Chưa học)
                    sessionKnownCount = knownCards.length;
                    sessionLearningCount = learningCards.length;
                    
                    // CHỈ lấy những thẻ Chưa học & Đang học ra để quẹt tiếp
                    currentRoundCards = vocabList.filter(c => c.sessionState !== 'known');
                }

                currentIndex = 0;
                historyStack = []; 
                nextRoundCards = []; 
                
                elDeckName.textContent = title;
                elKnownCount.textContent = sessionKnownCount;
                elLearningCount.textContent = sessionLearningCount;

                document.getElementById('flashcard-wrapper').style.display = 'flex'; 
                loadCard(currentIndex);
                document.getElementById('flashcard-wrapper').scrollIntoView({ behavior: 'smooth' });
            } else {
                window.showToast("Không có thẻ nào khớp với bộ lọc này!", "warning");
                vocabList = []; loadCard(0);
            }
        } catch (err) { window.showToast("Không thể tải dữ liệu bộ thẻ.", "error"); }
    }

    fetchWithAuthMySets();

    /* =========================================================
       KHỐI 6: TỔNG HỢP UI SETTINGS
    ========================================================= */
    const deckSettingsBtn = document.getElementById('deck-settings-btn');
    const deckDropdownMenu = document.getElementById('deck-dropdown-menu');

    if (deckSettingsBtn && deckDropdownMenu) {
        deckSettingsBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            deckDropdownMenu.classList.toggle('show');
        });

        document.addEventListener('click', (e) => {
            if (!deckDropdownMenu.contains(e.target)) deckDropdownMenu.classList.remove('show');
        });

        const btnDelete = document.getElementById('btn-delete-deck');
        if (btnDelete) {
            btnDelete.addEventListener('click', async () => {
                if (!currentSetId) return window.showToast("Không xác định được bộ thẻ cần xóa!", "warning");

                const confirmDelete = await window.showConfirm("⚠️ Chú ý: Toàn bộ từ vựng và tiến độ học trong bộ thẻ này sẽ bị xóa vĩnh viễn. Bạn có chắc chắn không?", '');
                
                if (confirmDelete) {
                    try {
                        const response = await fetchWithAuth(`http://localhost:3000/api/flashcards/set/${currentSetId}`, {
                            method: 'DELETE',
                            headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
                        });
                        const result = await response.json();

                        if (response.ok) {
                            window.showToast("✅ " + result.message, "success");
                            window.location.reload();
                        } else window.showToast("❌ Lỗi: " + result.error, "error");
                    } catch (err) { window.showToast("Không thể kết nối đến máy chủ.", "error"); }
                }
            });
        }

        // XỬ LÝ SỰ KIỆN: ĐẶT LẠI TIẾN ĐỘ
        const btnResetProgress = document.getElementById('btn-reset-progress');
        if (btnResetProgress) {
            btnResetProgress.addEventListener('click', async () => {
                if (!currentSetId) return;

                const confirmReset = await window.showConfirm("Đặt lại tiến độ?", "Bạn có chắc muốn đặt lại trạng thái tất cả thẻ về 'Đang học' không? (Các thẻ đã gắn sao sẽ KHÔNG bị mất)");
                
                if (confirmReset) {
                    try {
                        const response = await fetchWithAuth(`http://localhost:3000/api/flashcards/set/${currentSetId}/reset-progress`, {
                            method: 'POST',
                            headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
                        });
                        
                        if (response.ok) {
                            window.showToast("Đã đặt lại tiến độ thành công!", "success");
                            
                            // Tải lại bộ thẻ ngay lập tức để giao diện đếm lại số lượng
                            const currentFilter = document.getElementById('fc-filter-select')?.value || 'all';
                            loadSetToStudy(currentSetId, currentDeckTitle, currentFilter);
                        } else {
                            window.showToast("Lỗi khi đặt lại tiến độ!", "error");
                        }
                    } catch (err) {
                        window.showToast("Lỗi kết nối đến máy chủ.", "error");
                    }
                }
            });
        }

        document.getElementById('btn-edit-deck').addEventListener('click', openEditMode);
        document.getElementById('btn-duplicate-deck').addEventListener('click', () => window.showToast("Tính năng Sao chép đang phát triển!", "warning"));
    }

    /* =========================================================
       KHỐI 7: GIAO DIỆN SỬA BỘ THẺ (TÍCH HỢP KÉO THẢ)
    ========================================================= */
    const editSection = document.getElementById('edit-section');
    const editCardList = document.getElementById('edit-card-list');
    const mySetsSection = document.getElementById('my-sets-section');
    const flashcardWrapper = document.getElementById('flashcard-wrapper');
    const importSection = document.getElementById('import-section');

    async function openEditMode() {
        if (!currentSetId) return;

        // Ẩn các khu vực khác, hiện khu vực Sửa
        mySetsSection.style.display = 'none';
        flashcardWrapper.style.display = 'none';
        importSection.style.display = 'none';
        editSection.style.display = 'block';

        document.getElementById('edit-set-title').value = currentDeckTitle;
        editCardList.innerHTML = '<p style="text-align:center; color: var(--primary);">Đang tải toàn bộ dữ liệu... Vui lòng chờ giây lát.</p>';

        try {
            // Ép Backend trả về toàn bộ thẻ
            const response = await fetchWithAuth(`http://localhost:3000/api/flashcards/set/${currentSetId}/manage`, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` } 
            });
            const data = await response.json();
            
            editCardList.innerHTML = ''; // Xóa chữ loading
            
            if (response.ok && data.cards) {
                // 👉 IN RA CONSOLE ĐỂ KIỂM TRA LỖI BACKEND
                // console.log("Số lượng thẻ tải về từ Server:", data.cards.length);
                
                // TỐI ƯU HÓA HIỆU SUẤT: Dùng DocumentFragment để gom thẻ, chống giật lag
                const fragment = document.createDocumentFragment();

                data.cards.forEach((card, index) => {
                    fragment.appendChild(createEditRow(card.id, card.frontHTML, card.backHTML, index + 1));
                });

                // Đổ toàn bộ hàng ngàn thẻ vào màn hình trong 1 lần duy nhất
                editCardList.appendChild(fragment);
            }

            // KÍCH HOẠT KÉO THẢ BẰNG SORTABLE.JS
            new Sortable(editCardList, {
                handle: '.drag-handle', // Chỉ cho phép nắm vào icon 3 gạch để kéo
                animation: 150, 
                ghostClass: 'sortable-ghost',
                onEnd: updateRowNumbers 
            });

        } catch (err) {
            console.error(err);
            editCardList.innerHTML = '<p style="color:red; text-align:center;">Lỗi tải dữ liệu.</p>';
        }
    }

    // Hàm tạo HTML cho 1 dòng thẻ
    function createEditRow(id = "", front = "", back = "", number = "") {
        const row = document.createElement('div');
        row.className = 'edit-card-row';
        row.dataset.id = id;

        // Lọc bỏ các thẻ HTML cũ (nếu có) để khi sửa user chỉ thấy chữ thuần
        const stripHTML = (html) => {
            let tmp = document.createElement("DIV");
            tmp.innerHTML = html;
            return tmp.textContent || tmp.innerText || "";
        };

        row.innerHTML = `
            <div class="edit-row-header">
                <div style="display: flex; align-items: center; gap: 15px;">
                    <i class="fa-solid fa-bars drag-handle" title="Nhấn giữ để di chuyển"></i>
                    <span class="card-number">${number}</span>
                </div>
                <button class="btn-delete-row" title="Xóa thẻ này"><i class="fa-regular fa-trash-can"></i></button>
            </div>
            <div class="edit-row-inputs">
                <div class="input-group">
                    <label>Mặt trước (Thuật ngữ)</label>
                    <textarea class="edit-textarea front-input" rows="1" lang="ja" placeholder="Nhập mặt trước...">${stripHTML(front)}</textarea>
                </div>
                <div class="input-group">
                    <label>Mặt sau (Định nghĩa)</label>
                    <textarea class="edit-textarea back-input" rows="1" lang="ja" placeholder="Nhập mặt sau...">${stripHTML(back)}</textarea>
                </div>
            </div>
        `;

        // Tự động mở rộng textarea khi gõ nhiều chữ
        const textareas = row.querySelectorAll('textarea');
        textareas.forEach(ta => {
            ta.addEventListener('input', function() {
                this.style.height = 'auto';
                this.style.height = (this.scrollHeight) + 'px';
            });
            // Kích hoạt ngay lúc vừa load
            setTimeout(() => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; }, 10);
        });

        // Xóa dòng khi bấm thùng rác
        row.querySelector('.btn-delete-row').addEventListener('click', () => {
            row.remove();
            updateRowNumbers();
        });

        return row;
    }

    // Đánh lại số thứ tự sau khi xóa hoặc kéo thả
    function updateRowNumbers() {
        const rows = editCardList.querySelectorAll('.edit-card-row');
        rows.forEach((row, index) => {
            row.querySelector('.card-number').innerText = index + 1;
        });
    }

    // Sự kiện THÊM THẺ TRỐNG
    document.getElementById('btn-add-blank-card').addEventListener('click', () => {
        const newNumber = editCardList.querySelectorAll('.edit-card-row').length + 1;
        editCardList.appendChild(createEditRow("", "", "", newNumber));
        window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); // Cuộn xuống cuối
    });

    // Sự kiện QUÉT FILE EXCEL để bổ sung thẻ
    document.getElementById('edit-excel-input').addEventListener('change', function(e) {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = function(event) {
            try {
                const data = new Uint8Array(event.target.result);
                const workbook = XLSX.read(data, {type: 'array'});
                const worksheet = workbook.Sheets[workbook.SheetNames[0]];
                const excelArr = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: "" });

                if (excelArr.length > 0) {
                    let currentNum = editCardList.querySelectorAll('.edit-card-row').length + 1;
                    
                    // Duyệt qua từng dòng Excel (Lấy cột A làm Front, Cột B làm Back)
                    excelArr.forEach(row => {
                        const frontText = row[0] ? row[0].toString().trim() : "";
                        const backText = row[1] ? row[1].toString().trim() : "";
                        
                        if (frontText !== "" || backText !== "") {
                            editCardList.appendChild(createEditRow("", frontText, backText, currentNum++));
                        }
                    });
                    window.showToast(`Đã thêm ${excelArr.length} thẻ từ file Excel!`, "success");
                    e.target.value = ''; // Reset file input
                }
            } catch (err) { 
                window.showToast("Lỗi đọc file Excel!", "error"); 
            }
        };
        reader.readAsArrayBuffer(file);
    });

    // Sự kiện HỦY
    document.getElementById('btn-cancel-edit').addEventListener('click', () => {
        editSection.style.display = 'none';
        mySetsSection.style.display = 'block';
        window.scrollTo(0, 0);
    });

    // Sự kiện LƯU
    document.getElementById('btn-save-edit').addEventListener('click', async () => {
        const newTitle = document.getElementById('edit-set-title').value.trim();
        if (!newTitle) return window.showToast("Tiêu đề không được để trống!", "warning");

        const rows = editCardList.querySelectorAll('.edit-card-row');
        const cardsToSave = [];

        rows.forEach(row => {
            const front = row.querySelector('.front-input').value.trim();
            const back = row.querySelector('.back-input').value.trim();
            
            // Format HTML lại giống như lúc import mới để lúc học hiện đẹp
            const formattedFront = front ? `<div class="fc-dynamic-field" lang="ja">${front}</div>` : "";
            const formattedBack = back ? `<div class="fc-dynamic-field" lang="ja" style="font-size: 32px; line-height: 1.5;">${back}</div>` : "";

            if (front !== "" || back !== "") {
                cardsToSave.push({
                    id: row.dataset.id || null, // Thẻ cũ thì có ID, thẻ mới thì null
                    frontHTML: formattedFront,
                    backHTML: formattedBack
                });
            }
        });

        if (cardsToSave.length === 0) return window.showToast("Bộ thẻ phải có ít nhất 1 thẻ!", "warning");

        const btnSave = document.getElementById('btn-save-edit');
        btnSave.innerText = "Đang lưu..."; btnSave.disabled = true;

        try {
            const response = await fetchWithAuth(`http://localhost:3000/api/flashcards/set/${currentSetId}/edit`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('token')}` },
                body: JSON.stringify({ title: newTitle, cards: cardsToSave })
            });

            if (response.ok) {
                window.showToast("Đã lưu thay đổi thành công!", "success");
                setTimeout(() => window.location.reload(), 1000); // Tải lại trang để reset
            } else {
                window.showToast("Lỗi máy chủ khi lưu!", "error");
            }
        } catch (err) {
            window.showToast("Lỗi kết nối mạng!", "error");
        } finally {
            btnSave.innerText = "Hoàn tất"; btnSave.disabled = false;
        }
    });
});