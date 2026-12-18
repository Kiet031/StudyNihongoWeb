document.addEventListener("DOMContentLoaded", async () => {
    await window.authSession.ready;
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
    let isSwiping = false;

    // Live drag: the card follows the hand; leftwards it washes toward "Đang học" and the stamp inks in.
    const touchArea = document.querySelector('.fc-scene');
    let startX = 0, endX = 0, dragX = 0, pressed = false, dragged = false;
    function setLearnStamp(overlay) {
        if (!overlay.querySelector('.fc-learn-stamp')) overlay.innerHTML = '<span class="fc-learn-stamp"><i class="fa-solid fa-book-open" aria-hidden="true"></i> Đang học</span>';
    }
    function setDrag(dx) {
        dragX = dx;
        if (!touchArea) return;
        const learn = Math.min(1, Math.max(0, -dx / 140));
        touchArea.style.setProperty('--fc-drag-x', `${dx}px`);
        touchArea.style.setProperty('--fc-drag-r', `${Math.max(-8, Math.min(8, dx / 25))}deg`);
        touchArea.style.setProperty('--fc-learn-p', learn.toFixed(3));
        touchArea.style.setProperty('--fc-known-p', Math.min(1, Math.max(0, dx / 140)).toFixed(3));
        flashcard.classList.toggle('is-dragging', dx !== 0);
        const overlay = document.getElementById('fc-swipe-overlay');
        if (learn > 0) setLearnStamp(overlay);
        overlay.classList.toggle('is-learning-drag', learn > 0);
    }
    function followDrag(x) {
        if (!pressed || isSwiping || currentRoundCards.length === 0 || !flashcard.isConnected) return;
        const dx = x - startX;
        if (!dragX && Math.abs(dx) < 8) return;
        dragged = true;
        setDrag(dx);
    }

    const editCardList = document.getElementById('edit-card-list');

    const btnUndo = document.getElementById('fc-undo-btn');

    const elLearningCount = document.getElementById('count-learning');
    const elKnownCount = document.getElementById('count-known');
    const elDeckName = document.getElementById('qz-deck-name');

    const flashcard = document.getElementById('flashcard');
    const btnNext = document.getElementById('fc-next-btn');
    const btnPrev = document.getElementById('fc-prev-btn');
    const elCurrentIndex = document.getElementById('fc-current-index');
    const elTotal = document.getElementById('fc-total');
    const fcProgress = document.getElementById('fc-progress');
    // Graded share of this round; fc-sakuga.js rides it on a spring, plain scaleX without it.
    function setRoundProgress(p) {
        if (window.FcFx) window.FcFx.bar(fcProgress, p);
        else if (fcProgress) fcProgress.firstElementChild.style.transform = `scaleX(${p})`;
    }
    // Delays that line up with the drawn beats run on the Sakuga clock when it is loaded.
    const wait = (ms, fn) => (window.FcFx ? window.FcFx.wait(ms, fn) : setTimeout(fn, ms));
    let currentSetId = null;
    let currentDeckTitle = "";

    // LẤY VÀ LƯU TRỮ CÁC COMPONENT ĐỂ THỰC HIỆN UNMOUNT/MOUNT TRÁNH RÒ RỈ
    const flashcardWrapper = document.getElementById('flashcard-wrapper');
    const mySetsSection = document.getElementById('my-sets-section');
    const importSection = document.getElementById('import-section');
    const editSection = document.getElementById('edit-section');
    const folderDetailsSection = document.getElementById('folder-details-section');
    const mainContent = document.querySelector('.main-content');

    window.fcComponents = {
        wrapper: flashcardWrapper,
        mySets: mySetsSection,
        importSec: importSection,
        editSec: editSection,
        mainContent: mainContent,
        header: document.querySelector('#flashcard-wrapper .qz-header'),
        stats: document.querySelector('#flashcard-wrapper .qz-stats'),
        scene: document.querySelector('#flashcard-wrapper .fc-scene'),
        controls: document.querySelector('#flashcard-wrapper .qz-controls'),
        learnWrapper: document.getElementById('learn-wrapper')
    };

    // Phân tách luồng giao diện lập tức theo URL
    const initUrlParams = new URLSearchParams(window.location.search);
    const initDeckId = initUrlParams.get('deckId');
    const initFolderId = initUrlParams.get('folderId');
    if (initDeckId || initFolderId) {
        if (mySetsSection) mySetsSection.remove();
        if (importSection) importSection.remove();
    } else {
        if (flashcardWrapper) flashcardWrapper.remove();
        if (folderDetailsSection) folderDetailsSection.remove();
    }

    /* =========================================================
       KHỐI 2: LOGIC XỬ LÝ FLASHCARD & SRS (CỘNG DỒN ĐA VÒNG)
    ========================================================= */
    function renderCardFace(face, html) {
        face.innerHTML = window.safeFlashcardHtml(html);
        // Sensei saves plain text. Render it as a study field like an authored card.
        if (face.childElementCount === 0 && face.textContent.trim()) {
            const field = document.createElement('div');
            field.className = 'fc-dynamic-field fc-plain-field';
            field.textContent = face.textContent;
            face.replaceChildren(field);
        }
        face.scrollTop = 0;
    }

    function loadCard(index) {
        if (currentRoundCards.length === 0) {
            document.querySelector('.fc-front .fc-content').innerHTML = "Chưa có thẻ nào!";
            document.querySelector('.fc-back .fc-content').innerHTML = "Chưa có thẻ nào!";
            elCurrentIndex.textContent = 0;
            elTotal.textContent = 0;
            return;
        }

        if (currentSetId) {
            localStorage.setItem('flashcard_index_' + currentSetId, index);
            const currentCard = currentRoundCards[index];
            if (currentCard && currentCard.id) {
                localStorage.setItem('flashcard_current_card_id_' + currentSetId, currentCard.id);
            }
        }

        const word = currentRoundCards[index];
        const frontFace = document.querySelector('.fc-front .fc-content');
        const backFace = document.querySelector('.fc-back .fc-content');

        if (word.isDynamic || word.frontHTML) {
            renderCardFace(frontFace, word.frontHTML || word.front_html);
            renderCardFace(backFace, word.backHTML || word.back_html);
        }

        // GIẢI PHÁP TỐI ƯU: Lấy ID (thứ tự tạo) để làm vị trí gốc
        // Copy mảng vocabList và xếp lại theo ID để trả về đúng thứ tự lúc import Excel
        const sortedVocab = [...vocabList].sort((a, b) => a.id - b.id);
        const originalIndex = sortedVocab.findIndex(c => c.id === word.id);

        // Nếu tìm thấy thì in ra (originalIndex + 1), nếu lỗi thì in ra thứ tự hiện tại
        elCurrentIndex.textContent = originalIndex !== -1 ? (originalIndex + 1) : (index + 1);
        elTotal.textContent = vocabList.length;

        flashcard.classList.remove('is-flipped');
        setRoundProgress(index / currentRoundCards.length);
        updateStarUI();
    }

    function flipCard() {
        if (isSwiping || currentRoundCards.length === 0) return;
        let isFlipped = flashcard.classList.toggle('is-flipped');
        // "Tự phát âm khi lật thẻ" ở trang Cài đặt: nút loa tự chọn mặt trước hoặc cách đọc ở mặt sau.
        try { if (localStorage.getItem('nihongo.flashcard.autoSpeak') === 'true') document.querySelector('.fc-speak-btn')?.click(); } catch { /* storage blocked */ }
        if (isFlipped) {
            document.querySelector('.fc-top-left-actions').style.display = 'none';
            document.querySelector('.fc-star-btn').style.display = 'none';
        } else {
            document.querySelector('.fc-top-left-actions').style.display = 'block';
            document.querySelector('.fc-star-btn').style.display = 'block';
        }
    }

    async function updateCardProgress(status) {
        if (currentRoundCards.length === 0 || isSwiping) return;
        isSwiping = true;

        const progressToggle = document.querySelector('.qz-toggle input[type="checkbox"]');
        const isTracking = progressToggle ? progressToggle.checked : true;

        const currentCard = currentRoundCards[currentIndex];
        const oldState = currentCard.sessionState;
        const shownLearning = elLearningCount.textContent;
        const shownKnown = elKnownCount.textContent;

        const overlay = document.getElementById('fc-swipe-overlay');
        const bubbleLearning = document.getElementById('bubble-learning');
        const bubbleKnown = document.getElementById('bubble-known');
        window.FcFx?.prime();   // inside the user's gesture, so the stamp sound may play

        // CỘNG DỒN BỘ ĐẾM LIÊN TỤC QUA CÁC VÒNG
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
            if (currentCard.id && window.authSession.isSignedIn()) {
                try {
                    fetchWithAuth('/api/flashcards/update-progress', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ cardId: currentCard.id, isKnown: isKnownVal })
                    });
                } catch (e) { console.error("Lỗi lưu DB:", e); }
            }
        } else {
            if (status === 'forgot') nextRoundCards.push(currentCard);
        }

        // HIỆU ỨNG QUẸT THẺ
        if (status === 'remembered') {
            if (isTracking) {
                bubbleKnown.classList.remove('animate-bubble');
                void bubbleKnown.offsetWidth;
                bubbleKnown.classList.add('animate-bubble');
                // Same tally flip as Đang học: the new number shows from the flip's midpoint.
                if (shownKnown !== String(sessionKnownCount)) {
                    elKnownCount.classList.remove('is-flipping');
                    void elKnownCount.offsetWidth;
                    elKnownCount.classList.add('is-flipping');
                    elKnownCount.textContent = shownKnown;
                    wait(300, () => { elKnownCount.textContent = sessionKnownCount; });
                }
            }
            overlay.innerHTML = '<span class="fc-known-seal" aria-hidden="true">覚えた</span>Đã biết';
            overlay.className = "fc-swipe-overlay show-green";
            flashcard.classList.remove('is-dragging');
            touchArea?.style.setProperty('--fc-known-p', '1');
            // Mirror of Đang học: the card is filed into the Đã biết tally (or sent off to the right without tracking).
            const card = flashcard.getBoundingClientRect();
            const tally = elKnownCount.getBoundingClientRect();
            const fly = isTracking
                ? { x: tally.left + tally.width / 2 - (card.left + card.width / 2 - dragX), y: tally.top + tally.height / 2 - (card.top + card.height / 2) }
                : { x: card.width * 1.1, y: 0 };
            // The drawn stamp (fc-sakuga.js); under reduced motion or without the core, the CSS flight below.
            if (!window.FcFx?.stamp('known', { card: flashcard, overlay, fly })) {
                flashcard.style.setProperty('--fc-fly-x', `${fly.x}px`);
                flashcard.style.setProperty('--fc-fly-y', `${fly.y}px`);
                flashcard.classList.add(isTracking ? 'swipe-known' : 'swipe-right');
            }
        } else if (status === 'forgot') {
            setLearnStamp(overlay);
            overlay.className = "fc-swipe-overlay show-orange";
            flashcard.classList.remove('is-dragging');
            touchArea?.style.setProperty('--fc-learn-p', '1');
            // "Để ôn lại sau": the card is filed into the Đang học tally instead of thrown away (or sent off left without tracking).
            const card = flashcard.getBoundingClientRect();
            const tally = elLearningCount.getBoundingClientRect();
            const fly = isTracking
                ? { x: tally.left + tally.width / 2 - (card.left + card.width / 2 - dragX), y: tally.top + tally.height / 2 - (card.top + card.height / 2) }
                : { x: -card.width * 1.1, y: 0 };
            if (isTracking) {
                bubbleLearning.classList.remove('animate-bubble');
                void bubbleLearning.offsetWidth;
                bubbleLearning.classList.add('animate-bubble');
                // The tally turns over as the card lands; the new number shows from the flip's midpoint.
                if (shownLearning !== String(sessionLearningCount)) {
                    elLearningCount.classList.remove('is-flipping');
                    void elLearningCount.offsetWidth;
                    elLearningCount.classList.add('is-flipping');
                    elLearningCount.textContent = shownLearning;
                    wait(300, () => { elLearningCount.textContent = sessionLearningCount; });
                }
            }
            // The same drawn stamp as Đã biết, lighter (fc-sakuga.js); under reduced motion or without the core, the CSS flight.
            if (!window.FcFx?.stamp('learn', { card: flashcard, overlay, fly })) {
                flashcard.style.setProperty('--fc-fly-x', `${fly.x}px`);
                flashcard.style.setProperty('--fc-fly-y', `${fly.y}px`);
                flashcard.classList.add(isTracking ? 'swipe-learn' : 'swipe-left');
            }
        }

        // KIỂM TRA CHUYỂN THẺ / CHUYỂN VÒNG / HOÀN THÀNH
        wait(400, () => {
            // important: the base .fc-card transition is !important, so a plain inline 'none' never applied.
            flashcard.style.setProperty('transition', 'none', 'important');
            window.FcFx?.reset(flashcard, overlay);
            flashcard.classList.remove('swipe-right', 'swipe-left', 'swipe-learn', 'swipe-known');
            overlay.className = "fc-swipe-overlay";
            setDrag(0);

            currentIndex++;

            if (currentIndex < currentRoundCards.length) {
                // Vẫn đang trong vòng học -> Tải thẻ kế tiếp
                loadCard(currentIndex);
                // The next card slides in from the right (CSS .fc-next-anim; skipped under reduced motion).
                flashcard.classList.remove('fc-next-anim');
                requestAnimationFrame(() => flashcard.classList.add('fc-next-anim'));
                flashcard.addEventListener('animationend', () => flashcard.classList.remove('fc-next-anim'), { once: true });
            } else {
                // Đã quẹt hết số thẻ của vòng này: the bar fills and bursts first, then the summary.
                // The card stays hidden and grading stays locked until the summary is up.
                setRoundProgress(1);
                flashcard.style.visibility = 'hidden';
                const finish = () => { showSummaryModal(); flashcard.style.visibility = ''; isSwiping = false; };
                if (window.FcFx) window.FcFx.done(fcProgress, finish);
                else finish();
            }

            void flashcard.offsetWidth;
            flashcard.style.removeProperty('transition');
            if (currentIndex < currentRoundCards.length) isSwiping = false;
        });
    }

    function goBackCard() {
        if (currentIndex <= 0) {
            window.showToast("Đây là thẻ đầu tiên, không thể quay lại!", "warning");
            return;
        }

        if (isSwiping) return;
        isSwiping = true;

        currentIndex--;
        const currentCard = currentRoundCards[currentIndex];
        const oldState = currentCard.sessionState;

        const progressToggle = document.querySelector('.qz-toggle input[type="checkbox"]');
        const isTracking = progressToggle ? progressToggle.checked : true;

        // Xử lý bộ đếm và trạng thái
        if (oldState === 'known') {
            sessionKnownCount = Math.max(0, sessionKnownCount - 1);
        } else if (oldState === 'learning') {
            sessionLearningCount = Math.max(0, sessionLearningCount - 1);
        }

        currentCard.sessionState = 'unswiped';
        currentCard.is_known = null;

        // Xóa khỏi danh sách ôn tập vòng sau nếu có
        nextRoundCards = nextRoundCards.filter(c => c.id !== currentCard.id);

        elKnownCount.textContent = sessionKnownCount;
        elLearningCount.textContent = sessionLearningCount;

        // Cập nhật DB (set status về null để đưa từ vựng về trạng thái trung lập)
        if (isTracking && currentCard.id && window.authSession.isSignedIn()) {
            try {
                fetchWithAuth('/api/flashcards/update-progress', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ cardId: currentCard.id, isKnown: null })
                });
            } catch (e) { console.error("Lỗi lưu DB:", e); }
        }

        loadCard(currentIndex);

        // Hiệu ứng hoàn tác
        flashcard.classList.remove('fc-undo-anim', 'fc-next-anim');
        void flashcard.offsetWidth;
        flashcard.classList.add('fc-undo-anim');

        setTimeout(() => {
            flashcard.classList.remove('fc-undo-anim');
            isSwiping = false;
        }, 400);
    }

    function showSummaryModal() {
        // Tạo modal overlay
        const overlay = document.createElement('div');
        overlay.className = 'summary-modal-overlay';
        overlay.id = 'session-summary-modal';

        const totalCards = vocabList.length;
        const knownPercent = totalCards > 0 ? Math.round((sessionKnownCount / totalCards) * 100) : 0;

        overlay.innerHTML = `
            <div class="summary-modal-box">
                <div style="font-size: 54px; margin-bottom: 10px; animation: victoryBounce 1s infinite alternate;"><i class="fa-solid fa-trophy" style="color: var(--ds-marker);"></i></div>
                <h3 class="summary-modal-title">Kết Quả Phiên Học!</h3>
                <p class="summary-modal-desc">Chúc mừng bạn đã hoàn thành bộ thẻ <strong>"${window.escapeHtml(currentDeckTitle)}"</strong>!</p>
                
                <!-- Donut Chart -->
                <div class="donut-chart-container" style="position: relative; width: 160px; height: 160px; margin: 20px auto;">
                    <div class="donut-chart" style="width: 100%; height: 100%; border-radius:  50%; background: var(--ds-moss);"></div>
                    <div class="donut-center" style="position: absolute; top: 18px; left: 18px; width: 124px; height: 124px; border-radius:  50%; background: var(--ds-surface); display: flex; flex-direction: column; align-items: center; justify-content: center; box-shadow: none; border: var(--ds-border-soft);">
                        <span id="summary-percentage-text" style="font-size: 26px; font-weight: 700; color: var(--ds-ink);">0%</span>
                        <span style="font-size: 11px; color: var(--ds-ink-soft); font-weight: 700; text-transform: none; letter-spacing: 0.5px;">Đã thuộc</span>
                    </div>
                </div>

                <!-- Legend -->
                <div class="summary-legend">
                    <div class="legend-item">
                        <div class="legend-color known"></div>
                        <span>Đã biết: ${sessionKnownCount}</span>
                    </div>
                    <div class="legend-item">
                        <div class="legend-color learning"></div>
                        <span>Đang học: ${sessionLearningCount}</span>
                    </div>
                </div>

                <!-- Actions -->
                <div class="summary-modal-actions">
                    <button class="summary-btn primary" id="btn-summary-continue">
                        <i class="fa-solid fa-graduation-cap"></i> Học tiếp
                    </button>
                    <button class="summary-btn danger" id="btn-summary-reset">
                        <i class="fa-solid fa-rotate-right"></i> Đặt lại tiến độ
                    </button>
                    <button class="summary-btn secondary" id="btn-summary-exit">
                        <i class="fa-solid fa-right-from-bracket"></i> Thoát
                    </button>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        // Animate circular chart and percentage count
        const duration = 1000; // 1 second
        const startTime = performance.now();
        const donutChartEl = overlay.querySelector('.donut-chart');
        const percentTextEl = overlay.querySelector('#summary-percentage-text');

        function animateDonut(timestamp) {
            const elapsed = timestamp - startTime;
            const progress = Math.min(elapsed / duration, 1);

            // Ease out cubic
            const easeProgress = 1 - Math.pow(1 - progress, 3);
            const currentPercent = Math.round(easeProgress * knownPercent);

            if (donutChartEl) {
                donutChartEl.style.background = `conic-gradient(var(--ds-moss) 0% ${currentPercent}%, var(--ds-shu) ${currentPercent}% 100%)`;
            }
            if (percentTextEl) {
                percentTextEl.textContent = `${currentPercent}%`;
            }

            if (progress < 1) {
                requestAnimationFrame(animateDonut);
            }
        }
        requestAnimationFrame(animateDonut);

        // Click-outside backdrop or Tap-outside dismissal
        const dismissModal = (e) => {
            if (e.target === overlay) {
                overlay.remove();
            }
        };
        overlay.addEventListener('click', dismissModal);
        overlay.addEventListener('touchend', (e) => {
            if (e.target === overlay) {
                e.preventDefault();
                overlay.remove();
            }
        }, { passive: false });

        // Bind events
        document.getElementById('btn-summary-continue').onclick = () => {
            overlay.remove();
            if (sessionLearningCount > 0) {
                window.showToast("Bắt đầu ôn luyện các từ chưa thuộc...", "info");
                loadSetToStudy(currentSetId, currentDeckTitle, 'learning');
            } else {
                window.showToast("Bạn đã thuộc tất cả các từ! Đang chuyển sang Học thông minh...", "success");
                const tabLearn = document.getElementById('tab-learn');
                if (tabLearn) tabLearn.click();
            }
        };

        document.getElementById('btn-summary-reset').onclick = async () => {
            overlay.remove(); // Đóng hoàn toàn Hộp thoại báo cáo trước khi hiện xác nhận
            const confirmed = await window.showConfirm("Đặt lại tiến độ?", "Bạn có chắc muốn đặt lại trạng thái tất cả thẻ về 'Đang học' không?");
            if (confirmed) {
                try {
                    let success = false;
                    if (currentSetId && currentSetId.toString().startsWith('folder_')) {
                        const resetPromises = currentFolderSets.map(set =>
                            fetchWithAuth(`/api/flashcards/set/${set.id}/reset-progress`, {
                                method: 'POST',
                                })
                        );
                        const responses = await Promise.all(resetPromises);
                        success = responses.every(res => res.ok);
                    } else {
                        const response = await fetchWithAuth(`/api/flashcards/set/${currentSetId}/reset-progress`, {
                            method: 'POST',
                            });
                        success = response.ok;
                    }

                    if (success) {
                        window.showToast("Đã đặt lại tiến độ thành công!", "success");
                        localStorage.setItem('flashcard_index_' + currentSetId, 0);
                        localStorage.setItem('flashcard_current_card_id_' + currentSetId, '');
                        if (currentSetId.toString().startsWith('folder_')) {
                            studyFolder();
                        } else {
                            loadSetToStudy(currentSetId, currentDeckTitle, 'all');
                        }
                    } else {
                        window.showToast("Lỗi khi đặt lại tiến độ!", "error");
                        showSummaryModal();
                    }
                } catch (err) {
                    window.showToast("Lỗi kết nối đến máy chủ.", "error");
                    showSummaryModal();
                }
            } else {
                showSummaryModal();
            }
        };

        document.getElementById('btn-summary-exit').onclick = () => {
            overlay.remove();
            window.location.href = 'flashcard.html';
        };
    }

    // =========================================================
    // KHỐI 2.5: LOGIC ĐÁNH DẤU SAO VÀ LỌC THẺ
    // =========================================================
    function updateStarUI() {
        const isStarred = vocabList[currentIndex]?.is_starred;
        document.querySelectorAll('.fc-star-btn').forEach(btn => {
            // The star SVG stays; CSS fills it when .starred is on.
            btn.classList.toggle('starred', Boolean(isStarred));
            btn.setAttribute('aria-pressed', String(Boolean(isStarred)));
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
            if (currentCard.id && window.authSession.isSignedIn()) {
                try {
                    await fetchWithAuth('/api/flashcards/star', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ cardId: currentCard.id, isStarred: newStarStatus })
                    });
                } catch (e) { console.error(e); }
            }
        });
    });

    // Sự kiện bấm nút Loa phát âm
    document.querySelectorAll('.fc-speak-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation(); // Ngăn lật thẻ khi bấm loa
            if (vocabList.length === 0) return;

            // Cả hai mặt đều đọc từ tiếng Nhật theo cách đọc ghi trên thẻ (開く → あく), không để giọng đọc tự đoán âm kanji.
            const frontText = document.querySelector('.fc-front .fc-content')?.textContent ?? '';
            const backText = document.querySelector('.fc-back .fc-content')?.textContent ?? '';
            const textToSpeak = window.NihongoCardSpeech?.cardSpeech(frontText, backText) ?? frontText.trim();

            // Gọi dịch vụ phát âm lõi tiếng Nhật
            window.speakText(textToSpeak, 'ja-JP');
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
    if (btnUndo) btnUndo.addEventListener('click', goBackCard);

    // Sự kiện quay lại Bảng điều khiển (Trang 1)
    const btnBackToDashboard = document.getElementById('btn-back-to-dashboard');
    if (btnBackToDashboard) {
        btnBackToDashboard.addEventListener('click', () => {
            document.body.classList.remove('mode-study', 'mode-edit');
            window.location.href = 'flashcard.html';
        });
    }

    document.addEventListener('keydown', (e) => {
        const summaryModal = document.getElementById('session-summary-modal');
        if (summaryModal) {
            e.preventDefault();
            summaryModal.remove();
            return;
        }

        if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
        if (document.getElementById('auth-modal')?.style.display === 'flex') return;
        // Smart Learn / Listening unmount the card scene; their own keys must not flip or grade a hidden card.
        if (!flashcard.isConnected) return;

        if (e.code === 'Space') { e.preventDefault(); flipCard(); }
        else if (e.code === 'ArrowRight' || e.key === '>' || e.key === '.') { updateCardProgress('remembered'); }
        else if (e.code === 'ArrowLeft' || e.key === '<' || e.key === ',') { updateCardProgress('forgot'); }
        else if (e.code === 'Backspace' || (e.ctrlKey && e.code === 'KeyZ')) { e.preventDefault(); goBackCard(); }
    });

    function handleSwipe() {
        const swipeDistance = endX - startX;
        pressed = false;
        if (swipeDistance < -50) updateCardProgress('forgot');
        else if (swipeDistance > 50) updateCardProgress('remembered');
        if (dragX && !isSwiping) {
            // Not far enough (or nothing to grade): the card settles back under the hand.
            flashcard.classList.add('is-snapping');
            setDrag(0);
            setTimeout(() => flashcard.classList.remove('is-snapping'), 240);
        }
    }
    if (touchArea) {
        touchArea.addEventListener('touchstart', e => { startX = e.changedTouches[0].screenX; pressed = true; }, { passive: true });
        touchArea.addEventListener('touchmove', e => followDrag(e.changedTouches[0].screenX), { passive: true });
        touchArea.addEventListener('touchend', e => { endX = e.changedTouches[0].screenX; handleSwipe(); }, { passive: true });
        touchArea.addEventListener('touchcancel', () => { endX = startX; handleSwipe(); }, { passive: true });
        touchArea.addEventListener('mousedown', e => { startX = e.screenX; pressed = true; });
        touchArea.addEventListener('mousemove', e => followDrag(e.screenX));
        touchArea.addEventListener('mouseup', e => { endX = e.screenX; handleSwipe(); });
        touchArea.addEventListener('mouseleave', () => { if (pressed) { endX = startX; handleSwipe(); } });
        // A mouse drag ends in a click on the card; it should not also turn the card over.
        flashcard.addEventListener('click', e => { if (dragged) { dragged = false; e.stopImmediatePropagation(); } }, true);
        touchArea.addEventListener('touchstart', () => { dragged = false; }, { passive: true });
        touchArea.addEventListener('mousedown', () => { dragged = false; });
    }



    /* =========================================================
       KHỐI 5: HIỂN THỊ VÀ LOAD BỘ THẺ
    ========================================================= */
    const setsContainer = document.getElementById('sets-container');
    let allSets = [];

    async function fetchWithAuthMySets() {
        if (!window.authSession.isSignedIn()) {
            // [MỚI] KIỂM TRA BẢO VỆ: Nếu đang ở link có deckId mà chưa đăng nhập
            const urlParams = new URLSearchParams(window.location.search);
            if (urlParams.get('deckId')) {
                // Ép quay về trang danh sách và bật form login
                window.location.href = 'flashcard.html?action=login';
                return;
            }

            // Luồng mặc định nếu đang ở trang danh sách
            showSetsMessage('fa-solid fa-right-to-bracket', 'Đăng nhập để xem các bộ thẻ của bạn.');
            return;
        }
        try {
            const response = await fetchWithAuth('/api/flashcards/my-sets');
            const data = await response.json();
            if (response.ok) {
                allSets = data.sets;
                applyFilterAndSort();

                // KIỂM TRA ĐƯỜNG DẪN TRANG 2 QUA QUERY PARAMETER
                const urlParams = new URLSearchParams(window.location.search);
                const deckId = urlParams.get('deckId');
                const folderId = urlParams.get('folderId');
                if (deckId) {
                    const matchedSet = data.sets.find(s => s.id.toString() === deckId);
                    if (matchedSet) {
                        // Unmount Trang 1 hoàn toàn để cách ly giao diện
                        if (mySetsSection) mySetsSection.remove();
                        if (importSection) importSection.remove();
                        if (folderDetailsSection) folderDetailsSection.remove();

                        // Mount Trang 2 (Học) vào DOM
                        if (flashcardWrapper && !flashcardWrapper.isConnected) {
                            mainContent.appendChild(flashcardWrapper);
                        }

                        // Hiện nút back ở Trang 2
                        const backBar = document.getElementById('study-back-bar');
                        if (backBar) backBar.style.display = 'flex';
                        // Học tập chuyên sâu
                        loadSetToStudy(matchedSet.id, matchedSet.title, 'all');
                    } else {
                        // Nếu không tìm thấy, xóa tham số URL ảo
                        window.history.replaceState({}, '', 'flashcard.html');
                    }
                } else if (folderId) {
                    // Unmount các section khác
                    if (mySetsSection) mySetsSection.remove();
                    if (importSection) importSection.remove();
                    if (flashcardWrapper) flashcardWrapper.remove();

                    // Mount Folder Details
                    if (folderDetailsSection && !folderDetailsSection.isConnected) {
                        mainContent.appendChild(folderDetailsSection);
                    }
                    if (folderDetailsSection) folderDetailsSection.style.display = 'block';

                    loadFolderDetails(folderId);
                } else {
                    // Unmount Folder Details & Trang 2
                    if (folderDetailsSection) folderDetailsSection.remove();
                    if (flashcardWrapper) flashcardWrapper.remove();

                    // Mount Trang 1 (Dashboard)
                    if (mySetsSection && !mySetsSection.isConnected) {
                        mainContent.appendChild(mySetsSection);
                    }
                    if (importSection && !importSection.isConnected) {
                        mainContent.appendChild(importSection);
                    }

                    // Nếu đang ở Trang 1 (Dashboard), ẩn nút quay lại
                    const backBar = document.getElementById('study-back-bar');
                    if (backBar) backBar.style.display = 'none';
                }
            }
            else showSetsMessage('fa-solid fa-right-to-bracket', 'Đăng nhập để xem các bộ thẻ của bạn.');
        } catch (err) { showSetsMessage('fa-solid fa-plug-circle-xmark', 'Không kết nối được máy chủ. Hãy tải lại trang.', { error: true }); }
    }

    const SETS_PER_PAGE = 12;
    let setsPage = 1;

    function applyFilterAndSort() {
        const searchInput = document.getElementById('search-sets-input');
        const sortSelect = document.getElementById('sort-sets-select');

        let filtered = [...allSets];

        // A. LỌC TÌM KIẾM
        if (searchInput) {
            const query = searchInput.value.trim().toLowerCase();
            if (query) {
                filtered = filtered.filter(set => set.title.toLowerCase().includes(query));
            }
        }

        // B. SẮP XẾP
        if (sortSelect) {
            const val = sortSelect.value;
            if (val === 'title-asc') {
                filtered.sort((a, b) => a.title.localeCompare(b.title));
            } else if (val === 'title-desc') {
                filtered.sort((a, b) => b.title.localeCompare(a.title));
            } else if (val === 'newest') {
                filtered.sort((a, b) => b.id - a.id);
            } else if (val === 'oldest') {
                filtered.sort((a, b) => a.id - b.id);
            }
        }

        const pages = Math.max(1, Math.ceil(filtered.length / SETS_PER_PAGE));
        setsPage = Math.min(setsPage, pages);   // a search, a sort or a delete can leave fewer pages
        renderSets(filtered.slice((setsPage - 1) * SETS_PER_PAGE, setsPage * SETS_PER_PAGE));
        renderSetsPager(pages);
    }

    // Pages of the list: ‹ 1 … 4 5 6 … 9 › (all numbers up to 7 pages).
    function renderSetsPager(pages) {
        const pager = document.getElementById('sets-pager');
        if (!pager) return;
        pager.hidden = pages < 2;
        if (pager.hidden) return pager.replaceChildren();
        const shown = pages <= 7 ? Array.from({ length: pages }, (_, i) => i + 1)
            : [...new Set([1, setsPage - 1, setsPage, setsPage + 1, pages])].filter(n => n >= 1 && n <= pages).sort((a, b) => a - b);
        const numbers = shown.map((n, i) => (i && n - shown[i - 1] > 1 ? '<li class="sets-pager-gap" aria-hidden="true">…</li>' : '')
            + `<li><button class="sets-pager-btn" type="button" data-page="${n}" aria-label="Trang ${n}"${n === setsPage ? ' aria-current="page"' : ''}>${n}</button></li>`).join('');
        pager.innerHTML = `
            <button class="sets-pager-btn" type="button" data-page="${setsPage - 1}" aria-label="Trang trước"${setsPage === 1 ? ' disabled' : ''}><i class="fa-solid fa-chevron-left" aria-hidden="true"></i></button>
            <ol class="sets-pager-pages">${numbers}</ol>
            <span class="sets-pager-status" aria-hidden="true">${setsPage} / ${pages}</span>
            <button class="sets-pager-btn" type="button" data-page="${setsPage + 1}" aria-label="Trang sau"${setsPage === pages ? ' disabled' : ''}><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>`;
    }

    document.getElementById('sets-pager')?.addEventListener('click', e => {
        const button = e.target.closest('.sets-pager-btn');
        if (!button || button.disabled || Number(button.dataset.page) === setsPage) return;
        setsPage = Number(button.dataset.page);
        applyFilterAndSort();
        // the new page starts at the top of the list; focus its first set so a keyboard or screen reader lands there
        document.querySelector('.deck-list-heading')?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        setsContainer.querySelector('.set-link')?.focus({ preventScroll: true });
    });

    // Gắn sự kiện cho thanh công cụ tìm kiếm và sắp xếp
    const searchSetsInput = document.getElementById('search-sets-input');
    const sortSetsSelect = document.getElementById('sort-sets-select');
    if (searchSetsInput) {
        searchSetsInput.addEventListener('input', () => { setsPage = 1; applyFilterAndSort(); });
    }
    if (sortSetsSelect) {
        sortSetsSelect.addEventListener('change', () => { setsPage = 1; applyFilterAndSort(); });
    }

    // Công khai: ai cũng xem, học thử và lưu bản sao bộ thẻ ở trang Khám phá; chuyển về riêng tư thì bộ biến khỏi đó.
    async function togglePublic(setId) {
        const set = allSets.find(item => String(item.id) === String(setId));
        if (!set) return;
        const makePublic = !set.is_public;
        if (makePublic && !await window.showConfirm('Công khai bộ thẻ?',
            `Mọi người sẽ thấy "${set.title}", toàn bộ thẻ trong bộ và tên người dùng của bạn. Họ có thể học thử và lưu một bản sao về thư viện của mình.`,
            { okLabel: 'Công khai' })) return;
        try {
            const response = await fetchWithAuth(`/api/flashcards/set/${set.id}/visibility`, {
                method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isPublic: makePublic })
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.error || 'Không đổi được chế độ công khai của bộ thẻ.');
            set.is_public = makePublic ? 1 : 0;
            applyFilterAndSort();
            window.showToast(makePublic ? 'Đã công khai. Mọi người có thể tìm bộ này ở trang Khám phá bộ thẻ.' : 'Bộ thẻ đã về chế độ riêng tư.', 'success');
        } catch (error) {
            window.showToast(error.message, 'error');
        }
    }

    async function deleteDeckSet(setId, setTitle, rowElement) {
        const confirmed = await window.showConfirm("Xác nhận xóa bộ thẻ", `Bạn có chắc chắn muốn xóa bộ thẻ "${setTitle}" không?`);
        if (confirmed) {
            try {
                const response = await fetchWithAuth(`/api/flashcards/set/${setId}`, {
                    method: 'DELETE',
                    });

                if (response.ok) {
                    if (rowElement) {
                        rowElement.remove();
                    }
                    allSets = allSets.filter(s => s.id.toString() !== setId.toString());
                    applyFilterAndSort();   // the next set moves up into this page; an emptied last page steps back
                    window.showToast("Đã xóa bộ thẻ thành công.", "success");
                }
                else window.showToast("Không thể xóa bộ thẻ.", "error");
            } catch (err) { window.showToast("Đã xảy ra lỗi khi xóa bộ thẻ.", "error"); }
        }
    }

    // One message in place of the list: loading, nothing yet, no match, signed out, no connection.
    function showSetsMessage(icon, text, { error = false, action = '' } = {}) {
        if (!setsContainer) return;
        setsContainer.removeAttribute('role');
        setsContainer.removeAttribute('aria-label');
        setsContainer.innerHTML = `<div class="sets-empty${error ? ' is-error' : ''}" role="status"><i class="${icon}" aria-hidden="true"></i><p>${text}</p>${action}</div>`;
    }

    // A name too long for its row fades out at the end; a name that fits is left whole.
    function markCutTitles() {
        setsContainer?.querySelectorAll('.set-row-title').forEach(title => title.classList.toggle('is-cut', title.scrollWidth > title.clientWidth));
    }
    if (setsContainer && 'ResizeObserver' in window) new ResizeObserver(markCutTitles).observe(setsContainer);
    document.fonts?.ready.then(markCutTitles);

    let setsEntered = false;   // the rows slide in on the first render only, not on every search or sort

    function renderSets(sets) {
        if (!setsContainer) return;
        if (!sets || sets.length === 0) {
            const query = document.getElementById('search-sets-input')?.value.trim();
            if (allSets.length && query) showSetsMessage('fa-solid fa-magnifying-glass', `Không có bộ nào khớp “${window.escapeHtml(query)}”.`);
            else showSetsMessage('fa-regular fa-clone', 'Bạn chưa có bộ thẻ nào.',
                { action: '<a class="sets-empty-action" href="creator.html"><i class="fa-solid fa-plus" aria-hidden="true"></i>Tạo bộ thẻ đầu tiên</a>' });
            return;
        }

        const entering = !setsEntered;
        setsEntered = true;
        setsContainer.setAttribute('role', 'list');
        setsContainer.setAttribute('aria-label', 'Bộ thẻ của tôi');
        setsContainer.innerHTML = sets.map((set, index) => {
            const title = window.escapeHtml(set.title);
            const visibility = set.is_public
                ? '<i class="fa-solid fa-globe set-vis is-public" role="img" aria-label="Đang công khai" title="Đang công khai"></i>'
                : '<i class="fa-solid fa-lock set-vis" role="img" aria-label="Riêng tư" title="Riêng tư"></i>';
            return `
            <div class="set-row${entering ? ' is-entering' : ''}" role="listitem" style="--i: ${index}" data-id="${set.id}" data-title="${title}">
                <span class="set-glyph" aria-hidden="true"><i class="fa-solid fa-layer-group"></i></span>
                <h4 class="set-row-title" title="${title}"><a class="set-link" href="flashcard.html?deckId=${set.id}">${title}</a></h4>
                <span class="set-count" title="${set.total_cards} thẻ"><i class="fa-regular fa-clone" aria-hidden="true"></i>${set.total_cards}<span class="ds-visually-hidden"> thẻ</span></span>
                ${visibility}
                <div class="set-row-right">
                    <button class="set-menu-btn" type="button" data-id="${set.id}" data-title="${title}" aria-haspopup="true" aria-label="Thao tác cho bộ ${title}" title="Thao tác">
                        <i class="fa-solid fa-ellipsis-vertical" aria-hidden="true"></i>
                    </button>
                    <div class="set-row-dropdown" id="dropdown-${set.id}">
                        <button class="dropdown-opt opt-view" data-id="${set.id}" data-title="${title}">
                            <i class="fa-solid fa-eye" aria-hidden="true"></i> Xem bài học
                        </button>
                        <button class="dropdown-opt opt-edit" data-id="${set.id}" data-title="${title}">
                            <i class="fa-solid fa-pen-to-square" aria-hidden="true"></i> Sửa bộ thẻ
                        </button>
                        <button class="dropdown-opt opt-public" data-id="${set.id}">
                            <i class="fa-solid ${set.is_public ? 'fa-lock' : 'fa-globe'}" aria-hidden="true"></i> ${set.is_public ? 'Chuyển về riêng tư' : 'Công khai bộ thẻ'}
                        </button>
                        <button class="dropdown-opt opt-delete text-danger" data-id="${set.id}" data-title="${title}">
                            <i class="fa-solid fa-trash-can" aria-hidden="true"></i> Xóa bộ thẻ
                        </button>
                    </div>
                </div>
            </div>`;
        }).join('');
        markCutTitles();

        // Đăng ký click dòng để mở học
        document.querySelectorAll('.set-row').forEach(row => {
            row.addEventListener('click', function (e) {
                if (e.target.closest('.set-menu-btn') || e.target.closest('.set-row-dropdown') || e.target.closest('.set-link')) return;
                const deckId = this.getAttribute('data-id');
                window.location.href = `flashcard.html?deckId=${deckId}`;
            });
        });

        // Toggle action dropdown menu hoặc Bottom Sheet di động
        document.querySelectorAll('.set-menu-btn').forEach(btn => {
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                const deckId = this.getAttribute('data-id');
                const deckTitle = this.getAttribute('data-title');

                if (window.innerWidth < 768) {
                    openMobileBottomSheet(deckId, deckTitle);
                } else {
                    document.querySelectorAll('.set-row-dropdown').forEach(dd => {
                        if (dd.id !== `dropdown-${deckId}`) dd.classList.remove('show');
                    });
                    const dropdown = document.getElementById(`dropdown-${deckId}`);
                    if (dropdown) dropdown.classList.toggle('show');
                }
            });
        });

        // Click options trong dropdown PC
        document.querySelectorAll('.dropdown-opt.opt-view').forEach(btn => {
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                const id = this.getAttribute('data-id');
                window.location.href = `flashcard.html?deckId=${id}`;
            });
        });

        document.querySelectorAll('.dropdown-opt.opt-edit').forEach(btn => {
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                const id = this.getAttribute('data-id');
                const title = this.getAttribute('data-title');

                this.closest('.set-row-dropdown').classList.remove('show');

                currentSetId = id;
                currentDeckTitle = title;
                openEditMode();
            });
        });

        document.querySelectorAll('.dropdown-opt.opt-delete').forEach(btn => {
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                this.closest('.set-row-dropdown').classList.remove('show');

                const id = this.getAttribute('data-id');
                const title = this.getAttribute('data-title');
                deleteDeckSet(id, title, this.closest('.set-row'));
            });
        });

        document.querySelectorAll('.dropdown-opt.opt-public').forEach(btn => {
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                this.closest('.set-row-dropdown').classList.remove('show');
                togglePublic(this.getAttribute('data-id'));
            });
        });

        // Tự động ẩn menu khi di chuột ra ngoài (mouseleave)
        document.querySelectorAll('.set-row-dropdown').forEach(dd => {
            dd.addEventListener('mouseleave', function () {
                this.classList.remove('show');
            });
        });
    }

    // Đóng dropdown menu khi click ra ngoài
    document.addEventListener('click', () => {
        document.querySelectorAll('.set-row-dropdown').forEach(dd => dd.classList.remove('show'));
    });

    // MOBILE BOTTOM SHEET LOGIC
    const mobileBottomSheet = document.getElementById('mobile-bottom-sheet');
    const sheetOverlay = document.getElementById('sheet-overlay');
    const sheetDeckTitle = document.getElementById('sheet-deck-title');
    const btnCloseSheet = document.getElementById('btn-close-sheet');

    let activeSheetDeckId = null;
    let activeSheetDeckTitle = "";

    function openMobileBottomSheet(deckId, deckTitle) {
        activeSheetDeckId = deckId;
        activeSheetDeckTitle = deckTitle;
        if (sheetDeckTitle) sheetDeckTitle.textContent = deckTitle;
        const isPublic = allSets.find(item => String(item.id) === String(deckId))?.is_public;
        if (sheetOptPublic) sheetOptPublic.lastElementChild.textContent = isPublic ? 'Chuyển về riêng tư' : 'Công khai bộ thẻ';
        if (mobileBottomSheet) mobileBottomSheet.classList.add('show');
    }

    function closeMobileBottomSheet() {
        if (mobileBottomSheet) mobileBottomSheet.classList.remove('show');
    }

    if (sheetOverlay) sheetOverlay.addEventListener('click', closeMobileBottomSheet);
    if (btnCloseSheet) btnCloseSheet.addEventListener('click', closeMobileBottomSheet);

    const sheetOptView = document.querySelector('.sheet-opt-btn.opt-view');
    const sheetOptEdit = document.querySelector('.sheet-opt-btn.opt-edit');
    const sheetOptDelete = document.querySelector('.sheet-opt-btn.opt-delete');
    const sheetOptPublic = document.querySelector('.sheet-opt-btn.opt-public');
    if (sheetOptPublic) {
        sheetOptPublic.addEventListener('click', () => {
            closeMobileBottomSheet();
            if (activeSheetDeckId) togglePublic(activeSheetDeckId);
        });
    }

    if (sheetOptView) {
        sheetOptView.addEventListener('click', () => {
            closeMobileBottomSheet();
            if (activeSheetDeckId) {
                window.location.href = `flashcard.html?deckId=${activeSheetDeckId}`;
            }
        });
    }

    if (sheetOptEdit) {
        sheetOptEdit.addEventListener('click', () => {
            closeMobileBottomSheet();
            if (activeSheetDeckId) {
                currentSetId = activeSheetDeckId;
                currentDeckTitle = activeSheetDeckTitle;
                openEditMode();
            }
        });
    }

    if (sheetOptDelete) {
        sheetOptDelete.addEventListener('click', () => {
            closeMobileBottomSheet();
            if (activeSheetDeckId) {
                const targetRow = document.querySelector(`.set-row[data-id="${activeSheetDeckId}"]`);
                deleteDeckSet(activeSheetDeckId, activeSheetDeckTitle, targetRow);
            }
        });
    }

    async function loadSetToStudy(setId, title, filter = 'all') {
        // [MỚI] CHỐT CHẶN BẢO VỆ: Tránh API chạy ngầm khi mất token
        if (!window.authSession.isSignedIn()) {
            window.location.href = 'flashcard.html?action=login';
            return;
        }
        currentSetId = setId;
        currentDeckTitle = title;

        try {
            const response = await fetchWithAuth(`/api/flashcards/set/${setId}/study?filter=${filter}`);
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
                    fetchWithAuth(`/api/flashcards/set/${setId}/reset-progress`, {
                        method: 'POST', });

                    vocabList.forEach(c => { c.is_known = null; c.sessionState = 'unswiped'; });
                    localStorage.setItem('flashcard_index_' + setId, 0);
                    localStorage.setItem('flashcard_current_card_id_' + setId, '');
                    sessionKnownCount = 0;
                    sessionLearningCount = 0;
                    currentRoundCards = [...vocabList]; // Học lại toàn bộ từ đầu
                    window.showToast("Bạn đã thuộc bộ thẻ này. Bắt đầu ôn tập lại từ đầu!", "info");
                }
                else if (learningCards.length === vocabList.length || (knownCards.length === 0 && learningCards.length === 0)) {
                    // TRƯỜNG HỢP B: BẮT ĐẦU MỚI TINH HOẶC VỪA BẤM NÚT "RESET TIẾN ĐỘ"
                    // Ép tất cả thẻ về trạng thái "Chưa quẹt" để hai bộ đếm xuất phát từ số 0
                    vocabList.forEach(c => c.sessionState = 'unswiped');
                    localStorage.setItem('flashcard_index_' + setId, 0);
                    localStorage.setItem('flashcard_current_card_id_' + setId, '');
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
                const savedCardId = localStorage.getItem('flashcard_current_card_id_' + setId);
                if (savedCardId) {
                    const cardIdNum = parseInt(savedCardId, 10);
                    const foundIndex = currentRoundCards.findIndex(c => c.id === cardIdNum);
                    if (foundIndex !== -1) {
                        currentIndex = foundIndex;
                    } else {
                        const savedIndexStr = localStorage.getItem('flashcard_index_' + setId);
                        if (savedIndexStr !== null) {
                            const savedIdx = parseInt(savedIndexStr, 10);
                            if (savedIdx >= 0 && savedIdx < currentRoundCards.length) {
                                currentIndex = savedIdx;
                            }
                        }
                    }
                } else {
                    const savedIndexStr = localStorage.getItem('flashcard_index_' + setId);
                    if (savedIndexStr !== null) {
                        const savedIdx = parseInt(savedIndexStr, 10);
                        if (savedIdx >= 0 && savedIdx < currentRoundCards.length) {
                            currentIndex = savedIdx;
                        }
                    }
                }
                nextRoundCards = [];

                elDeckName.textContent = title;
                elKnownCount.textContent = sessionKnownCount;
                elLearningCount.textContent = sessionLearningCount;

                document.body.classList.remove('mode-edit');
                document.body.classList.add('mode-study');

                document.getElementById('flashcard-wrapper').style.display = 'flex';
                loadCard(currentIndex);

                // Tự động ẩn thanh gợi ý thao tác sau 2 giây
                const fcScene = document.querySelector('.fc-scene');
                if (fcScene) {
                    fcScene.classList.remove('hide-shortcut');
                    if (window.shortcutTimeout) clearTimeout(window.shortcutTimeout);
                    window.shortcutTimeout = setTimeout(() => {
                        fcScene.classList.add('hide-shortcut');
                    }, 2000);
                }

                // Expose current deck data to the global scope for the Learn module
                window.currentVocabList = vocabList;
                window.currentSetId = currentSetId;
                window.currentDeckTitle = currentDeckTitle;
                if (typeof window.onDeckLoaded === 'function') {
                    window.onDeckLoaded(vocabList, currentSetId, currentDeckTitle);
                }

                document.getElementById('flashcard-wrapper').scrollIntoView({ behavior: 'smooth' });
            } else {
                window.showToast("Không có thẻ nào khớp với bộ lọc này!", "warning");
                vocabList = []; loadCard(0);
            }
        } catch (err) { window.showToast("Không thể tải dữ liệu bộ thẻ.", "error"); }
    }

    /* =========================================================
       KHỐI 5.5: HỆ THỐNG QUẢN LÝ THƯ MỤC (FOLDERS SYSTEM)
    ========================================================= */
    let folderInfo = null;
    let currentFolderSets = [];
    let folderSearchQuery = "";
    let folderFilterMode = "all";

    async function loadFolderDetails(fId) {
        const folderDetailsSec = document.getElementById('folder-details-section');
        if (!folderDetailsSec) return;

        folderDetailsSec.style.display = 'block';
        folderDetailsSec.innerHTML = `<p style="color: var(--ds-ink); text-align: center; padding: 40px 0;"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải thông tin thư mục...</p>`;

        try {
            const response = await fetchWithAuth(`/api/folders/${fId}`);
            const data = await response.json();
            if (response.ok) {
                folderInfo = data.folder;
                currentFolderSets = data.sets;
                renderFolderDetails();
            } else {
                folderDetailsSec.innerHTML = `<p style="color: var(--ds-shu-deep); text-align: center; padding: 40px 0;">Không thể tải thư mục: ${window.escapeHtml(data.error || 'Lỗi không xác định')}</p>`;
            }
        } catch (err) {
            console.error("Lỗi khi tải chi tiết thư mục:", err);
            folderDetailsSec.innerHTML = `<p style="color: var(--ds-shu-deep); text-align: center; padding: 40px 0;">Lỗi kết nối máy chủ.</p>`;
        }
    }

    function renderFolderDetails() {
        const folderDetailsSec = document.getElementById('folder-details-section');
        if (!folderDetailsSec || !folderInfo) return;

        let filteredSets = [...currentFolderSets];
        if (folderSearchQuery.trim() !== '') {
            const q = folderSearchQuery.toLowerCase();
            filteredSets = filteredSets.filter(s => s.title.toLowerCase().includes(q));
        }

        if (folderFilterMode === 'cards') {
            filteredSets = filteredSets.filter(s => s.total_cards > 0);
        }

        folderDetailsSec.innerHTML = `
            <div class="folder-details-container" style="max-width: 800px; margin: 0 auto; display: flex; flex-direction: column; gap: 20px; padding-bottom: 100px; position: relative;">
                
                <div class="folder-back-container" style="display: flex; align-items: center; margin-bottom: 5px;">
                    <a href="flashcard.html" class="btn-back btn-back-dashboard" style="text-decoration: none;">
                        <i class="fa-solid fa-arrow-left"></i> <span class="back-text">Quay lại Bảng điều khiển</span>
                    </a>
                </div>

                <div class="folder-header-row" style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid var(--ds-line-soft); padding-bottom: 15px; margin-bottom: 10px;">
                    <div style="display: flex; align-items: center; gap: 15px; min-width: 0; flex: 1;">
                        <div class="folder-detail-icon" style="width: 50px; height: 50px; border-radius: var(--ds-radius-sm); background: var(--ds-paper); color: var(--ds-ink); display: flex; align-items: center; justify-content: center; font-size: 24px; flex-shrink: 0;">
                            <i class="fa-solid fa-folder-open"></i>
                        </div>
                        <div style="min-width: 0; flex: 1;">
                            <h2 style="margin: 0; color: var(--ds-ink); font-size: 24px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" id="folder-name-heading">${window.escapeHtml(folderInfo.name)}</h2>
                            <div style="font-size: 13px; color: var(--ds-ink-soft); margin-top: 4px;">
                                <i class="fa-regular fa-clone"></i> ${currentFolderSets.length} học phần &nbsp;•&nbsp; 
                                <i class="fa-regular fa-user"></i> Tôi
                            </div>
                        </div>
                    </div>
                    <div class="folder-menu-container" style="position: relative;">
                        <button id="btn-folder-menu" class="set-menu-btn" title="Thao tác thư mục">
                            <i class="fa-solid fa-ellipsis-vertical"></i>
                        </button>
                        <div id="folder-dropdown-menu" class="set-row-dropdown">
                            <button class="dropdown-opt" id="btn-edit-folder-name" type="button"><i class="fa-solid fa-pen"></i> Đổi tên thư mục</button>
                            <button class="dropdown-opt" id="btn-share-folder" type="button"><i class="fa-solid fa-share-nodes"></i> Chia sẻ</button>
                            <button class="dropdown-opt text-danger" id="btn-delete-folder" type="button"><i class="fa-solid fa-trash-can"></i> Xóa thư mục</button>
                        </div>
                    </div>
                </div>

                <div class="folder-toolbar">
                    <div class="search-wrap" style="flex: 1; display: flex; align-items: center; position: relative;">
                        <i class="fa-solid fa-magnifying-glass"></i>
                        <input type="text" id="folder-search-input" placeholder="Tìm kiếm thư mục này..." value="${window.escapeHtml(folderSearchQuery)}">
                    </div>
                </div>

                <div class="folder-sets-list" style="display: flex; flex-direction: column; gap: 12px;">
                    ${filteredSets.length === 0
                ? `<p style="color: var(--ds-ink-soft); text-align: center; padding: 40px 0; background: var(--ds-surface); border: 1px solid var(--ds-line-soft); border-radius: var(--ds-radius-sm);">Không có học phần nào trong thư mục.</p>`
                : filteredSets.map(set => `
                            <div class="set-row folder-set-row" data-id="${set.id}" data-title="${window.escapeHtml(set.title)}">
                                <div class="set-row-left">
                                    <div class="set-row-icon">
                                        <i class="fa-solid fa-layer-group"></i>
                                    </div>
                                    <div class="set-row-info">
                                        <h4 class="set-row-title">${window.escapeHtml(set.title)}</h4>
                                        <div class="set-row-meta">
                                            <span class="meta-item"><i class="fa-regular fa-clone"></i> ${set.total_cards} thuật ngữ</span>
                                            <span class="meta-divider">•</span>
                                            <span class="meta-item"><i class="fa-regular fa-user"></i> ${window.escapeHtml(set.username || 'Tôi')}</span>
                                        </div>
                                    </div>
                                </div>
                                <div class="set-row-right">
                                    <button class="btn-remove-set-from-folder text-danger" data-id="${set.id}" style="background: none; border: none; font-size: 18px; color: var(--ds-shu-deep); cursor: var(--ds-cursor-pointer, pointer); width: 36px; height: 36px; border-radius:  50%; display: flex; align-items: center; justify-content: center; transition: 0.2s;" title="Xóa khỏi thư mục">
                                        <i class="fa-solid fa-trash-can"></i>
                                    </button>
                                </div>
                            </div>
                        `).join('')
            }
                </div>

                <div class="folder-sticky-footer">
                    <div style="width: 100%; max-width: 800px; display: flex; gap: 15px;">
                        <button id="btn-folder-study" class="btn-fill">
                            <i class="fa-solid fa-graduation-cap"></i> Học
                        </button>
                        <button id="btn-folder-manage-sets" class="btn-outline">
                            <i class="fa-solid fa-plus"></i>Thêm học phần
                        </button>
                    </div>
                </div>

            </div>
        `;

        registerFolderDetailsEvents();
    }

    function registerFolderDetailsEvents() {
        const menuBtn = document.getElementById('btn-folder-menu');
        const dropdownMenu = document.getElementById('folder-dropdown-menu');

        if (menuBtn && dropdownMenu) {
            menuBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                // Lệnh toggle sẽ tự động kiểm tra: Nếu chưa có class 'show' thì thêm vào, nếu có rồi thì xóa đi
                dropdownMenu.classList.toggle('show');
            });

            document.addEventListener('click', (e) => {
                // Nếu click ra ngoài cả nút menu và chính bản thân cái dropdown
                if (!menuBtn.contains(e.target) && !dropdownMenu.contains(e.target)) {
                    // Xóa class 'show' để ẩn menu đi
                    dropdownMenu.classList.remove('show');
                }
            });
        }

        // Đổi tên thư mục
        const editNameBtn = document.getElementById('btn-edit-folder-name');
        if (editNameBtn) {
            editNameBtn.addEventListener('click', async () => {
                if (dropdownMenu) dropdownMenu.classList.remove('show');
                const newName = await window.showPrompt("Đổi tên thư mục", "Nhập tên mới cho thư mục:", folderInfo.name);
                if (!newName || newName.trim() === '' || newName.trim() === folderInfo.name) return;

                try {
                    const response = await fetchWithAuth(`/api/folders/${folderInfo.id}`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ name: newName })
                    });
                    if (response.ok) {
                        window.showToast("Đã đổi tên thư mục thành công!", "success");
                        folderInfo.name = newName.trim();
                        const heading = document.getElementById('folder-name-heading');
                        if (heading) heading.textContent = newName.trim();
                        if (window.loadSidebarFolders) window.loadSidebarFolders();
                    } else {
                        const data = await response.json();
                        window.showToast(data.error || "Lỗi khi đổi tên thư mục.", "error");
                    }
                } catch (err) {
                    window.showToast("Lỗi kết nối đến máy chủ.", "error");
                }
            });
        }

        // Xóa thư mục
        const deleteFolderBtn = document.getElementById('btn-delete-folder');
        if (deleteFolderBtn) {
            deleteFolderBtn.addEventListener('click', async () => {
                if (dropdownMenu) dropdownMenu.classList.remove('show');
                const confirmDelete = await window.showConfirm("Xác nhận xóa thư mục", `Bạn có chắc chắn muốn xóa thư mục "${folderInfo.name}" không? (Các học phần bên trong sẽ KHÔNG bị xóa)`);
                if (confirmDelete) {
                    try {
                        const response = await fetchWithAuth(`/api/folders/${folderInfo.id}`, {
                            method: 'DELETE',
                            });
                        if (response.ok) {
                            window.showToast("Đã xóa thư mục thành công!", "success");
                            if (window.loadSidebarFolders) window.loadSidebarFolders();
                            window.location.href = 'flashcard.html';
                        } else {
                            const data = await response.json();
                            window.showToast(data.error || "Lỗi khi xóa thư mục.", "error");
                        }
                    } catch (err) {
                        window.showToast("Lỗi kết nối đến máy chủ.", "error");
                    }
                }
            });
        }

        // Tìm kiếm
        const searchInput = document.getElementById('folder-search-input');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                folderSearchQuery = e.target.value;
                renderFolderDetails();
            });
        }

        // Chia sẻ thư mục
        const shareFolderBtn = document.getElementById('btn-share-folder');
        if (shareFolderBtn) {
            shareFolderBtn.addEventListener('click', () => {
                if (dropdownMenu) dropdownMenu.classList.remove('show');
                window.showToast("Đang phát triển", "info");
            });
        }

        // Xóa học phần khỏi thư mục
        document.querySelectorAll('.btn-remove-set-from-folder').forEach(btn => {
            btn.addEventListener('click', async function (e) {
                e.stopPropagation();
                const setId = this.getAttribute('data-id');
                const targetRow = this.closest('.folder-set-row');
                const title = targetRow ? targetRow.getAttribute('data-title') : 'bộ thẻ này';

                const confirmed = await window.showConfirm("Xóa khỏi thư mục", `Bạn có chắc chắn muốn xóa học phần "${title}" ra khỏi thư mục này không?`);
                if (confirmed) {
                    try {
                        const response = await fetchWithAuth(`/api/folders/${folderInfo.id}/sets/${setId}`, {
                            method: 'DELETE',
                            });
                        if (response.ok) {
                            window.showToast("Đã xóa học phần khỏi thư mục.", "success");
                            currentFolderSets = currentFolderSets.filter(s => s.id.toString() !== setId.toString());
                            renderFolderDetails();
                            if (window.loadSidebarFolders) window.loadSidebarFolders();
                        } else {
                            window.showToast("Không thể xóa học phần khỏi thư mục.", "error");
                        }
                    } catch (err) {
                        window.showToast("Lỗi kết nối máy chủ.", "error");
                    }
                }
            });
        });

        // Click hàng bộ thẻ để vào học riêng bộ đó
        document.querySelectorAll('.folder-set-row').forEach(row => {
            row.addEventListener('click', function () {
                const deckId = this.getAttribute('data-id');
                window.location.href = `flashcard.html?deckId=${deckId}`;
            });
        });

        // Nút "+ Thêm học phần" (Mở modal)
        const manageSetsBtn = document.getElementById('btn-folder-manage-sets');
        if (manageSetsBtn) {
            manageSetsBtn.addEventListener('click', openFolderSetsModal);
        }

        // Nút "Học" toàn bộ thư mục
        const studyFolderBtn = document.getElementById('btn-folder-study');
        if (studyFolderBtn) {
            studyFolderBtn.addEventListener('click', studyFolder);
        }
    }

    // Modal quản lý thêm bớt học phần
    const folderSetsModal = document.getElementById('folder-sets-modal');
    const rosterContainer = document.getElementById('modal-sets-roster');
    const closeRosterBtn = document.getElementById('btn-close-folder-sets-modal');
    const closeXBtn = document.getElementById('btn-close-x-folder-sets-modal');

    function closeFolderSetsModal() {
        if (folderSetsModal) folderSetsModal.style.display = 'none';
        if (folderInfo && folderInfo.id) {
            loadFolderDetails(folderInfo.id);
        }
    }

    if (closeRosterBtn) {
        closeRosterBtn.addEventListener('click', closeFolderSetsModal);
    }
    if (closeXBtn) {
        closeXBtn.addEventListener('click', closeFolderSetsModal);
    }
    if (folderSetsModal) {
        folderSetsModal.addEventListener('click', (e) => {
            if (e.target === folderSetsModal) {
                closeFolderSetsModal();
            }
        });
    }

    async function openFolderSetsModal() {
        if (!folderSetsModal || !rosterContainer || !folderInfo) return;

        rosterContainer.innerHTML = `<p style="color: var(--ds-ink-faint); text-align: center; padding: 20px 0;"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải danh sách học phần...</p>`;
        folderSetsModal.style.display = 'flex';

        try {
            // Lấy toàn bộ các bộ thẻ của người dùng
            let userSets = [...allSets];
            if (userSets.length === 0) {
                const response = await fetchWithAuth('/api/flashcards/my-sets');
                if (response.ok) {
                    const data = await response.json();
                    userSets = data.sets;
                    allSets = userSets;
                }
            }

            if (userSets.length === 0) {
                rosterContainer.innerHTML = `<p style="color: var(--ds-ink-faint); text-align: center; padding: 20px 0;">Bạn chưa tạo học phần nào.</p>`;
                return;
            }

            const activeSetIds = new Set(currentFolderSets.map(s => s.id));

            rosterContainer.innerHTML = userSets.map(set => {
                const isAttached = activeSetIds.has(set.id);
                const iconClass = isAttached ? 'fa-solid fa-square-check' : 'fa-regular fa-square';
                const iconColor = isAttached ? 'var(--ds-moss)' : 'var(--ds-ink-soft)';
                return `
                    <div class="roster-set-row" data-id="${set.id}" data-attached="${isAttached}">
                        <div style="display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1;">
                            <span style="color: var(--ds-ink-soft); font-size: 16px;"><i class="fa-solid fa-layer-group"></i></span>
                            <span style="font-weight: 600; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${window.escapeHtml(set.title)}">${window.escapeHtml(set.title)}</span>
                        </div>
                        <div class="roster-toggle-btn" style="color: ${iconColor}; font-size: 20px; display: flex; align-items: center;">
                            <i class="${iconClass}"></i>
                        </div>
                    </div>
                `;
            }).join('');

            // Đăng ký sự kiện click cho các dòng roster
            rosterContainer.querySelectorAll('.roster-set-row').forEach(row => {
                row.addEventListener('click', async function () {
                    const setId = this.getAttribute('data-id');
                    const isAttached = this.getAttribute('data-attached') === 'true';
                    const toggleBtn = this.querySelector('.roster-toggle-btn');

                    try {
                        let response;
                        if (isAttached) {
                            // Detach
                            response = await fetchWithAuth(`/api/folders/${folderInfo.id}/sets/${setId}`, {
                                method: 'DELETE',
                                });
                        } else {
                            // Attach
                            response = await fetchWithAuth(`/api/folders/${folderInfo.id}/sets`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ setId })
                            });
                        }

                        if (response.ok) {
                            const newAttached = !isAttached;
                            this.setAttribute('data-attached', newAttached.toString());
                            if (toggleBtn) {
                                toggleBtn.style.color = newAttached ? 'var(--ds-moss)' : 'var(--ds-ink-soft)';
                                toggleBtn.innerHTML = `<i class="${newAttached ? 'fa-solid fa-square-check' : 'fa-regular fa-square'}"></i>`;
                            }
                            window.showToast(newAttached ? "Đã thêm học phần vào thư mục." : "Đã xóa học phần khỏi thư mục.", "success");
                            if (window.loadSidebarFolders) window.loadSidebarFolders();
                        } else {
                            window.showToast("Không thể cập nhật liên kết học phần.", "error");
                        }
                    } catch (err) {
                        window.showToast("Lỗi kết nối máy chủ.", "error");
                    }
                });
            });

        } catch (err) {
            rosterContainer.innerHTML = `<p style="color: var(--ds-shu-deep); text-align: center; padding: 20px 0;">Không thể tải danh sách.</p>`;
        }
    }

    async function studyFolder() {
        if (currentFolderSets.length === 0) {
            window.showToast("Thư mục trống! Vui lòng thêm học phần trước khi học.", "warning");
            return;
        }

        const btnFolderStudy = document.getElementById('btn-folder-study');
        const originalText = btnFolderStudy ? btnFolderStudy.innerHTML : 'Học';
        if (btnFolderStudy) {
            btnFolderStudy.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Đang tải...`;
            btnFolderStudy.disabled = true;
        }

        try {
            const cardsPromises = currentFolderSets.map(async (set) => {
                const response = await fetchWithAuth(`/api/flashcards/set/${set.id}/study?filter=all`);
                if (response.ok) {
                    const data = await response.json();
                    return data.cards || [];
                }
                return [];
            });

            const cardsArrays = await Promise.all(cardsPromises);
            let combinedCards = [].concat(...cardsArrays);

            if (combinedCards.length === 0) {
                window.showToast("Các học phần trong thư mục không có thẻ nào!", "warning");
                if (btnFolderStudy) {
                    btnFolderStudy.innerHTML = originalText;
                    btnFolderStudy.disabled = false;
                }
                return;
            }

            currentSetId = 'folder_' + folderInfo.id;
            currentDeckTitle = "Thư mục: " + folderInfo.name;

            vocabList = combinedCards.map(card => {
                let state = 'unswiped';
                if (card.is_known === 1) state = 'known';
                else if (card.is_known === 0) state = 'learning';

                return {
                    id: card.id, isDynamic: true, frontHTML: card.frontHTML, backHTML: card.backHTML,
                    is_known: card.is_known, is_starred: card.is_starred,
                    order_index: card.order_index,
                    sessionState: state
                };
            });

            const knownCards = vocabList.filter(c => c.sessionState === 'known');
            const learningCards = vocabList.filter(c => c.sessionState === 'learning');

            if (knownCards.length === vocabList.length && vocabList.length > 0) {
                vocabList.forEach(c => { c.is_known = null; c.sessionState = 'unswiped'; });
                sessionKnownCount = 0;
                sessionLearningCount = 0;
                currentRoundCards = [...vocabList];
            } else if (learningCards.length === vocabList.length || (knownCards.length === 0 && learningCards.length === 0)) {
                vocabList.forEach(c => c.sessionState = 'unswiped');
                sessionKnownCount = 0;
                sessionLearningCount = 0;
                currentRoundCards = [...vocabList];
            } else {
                sessionKnownCount = knownCards.length;
                sessionLearningCount = learningCards.length;
                currentRoundCards = vocabList.filter(c => c.sessionState !== 'known');
            }

            currentIndex = 0;
            nextRoundCards = [];

            elDeckName.textContent = currentDeckTitle;
            elKnownCount.textContent = sessionKnownCount;
            elLearningCount.textContent = sessionLearningCount;

            const editDeckBtn = document.getElementById('btn-edit-deck');
            const duplicateDeckBtn = document.getElementById('btn-duplicate-deck');
            if (editDeckBtn) editDeckBtn.style.display = 'none';
            if (duplicateDeckBtn) duplicateDeckBtn.style.display = 'none';

            document.body.classList.remove('mode-edit');
            document.body.classList.add('mode-study');

            if (folderDetailsSection) folderDetailsSection.remove();

            if (flashcardWrapper && !flashcardWrapper.isConnected) {
                mainContent.appendChild(flashcardWrapper);
            }
            flashcardWrapper.style.display = 'flex';

            loadCard(currentIndex);

            const fcScene = document.querySelector('.fc-scene');
            if (fcScene) {
                fcScene.classList.remove('hide-shortcut');
                if (window.shortcutTimeout) clearTimeout(window.shortcutTimeout);
                window.shortcutTimeout = setTimeout(() => {
                    fcScene.classList.add('hide-shortcut');
                }, 2000);
            }

            window.currentVocabList = vocabList;
            window.currentSetId = currentSetId;
            window.currentDeckTitle = currentDeckTitle;
            if (typeof window.onDeckLoaded === 'function') {
                window.onDeckLoaded(vocabList, currentSetId, currentDeckTitle);
            }

            flashcardWrapper.scrollIntoView({ behavior: 'smooth' });

        } catch (err) {
            console.error("Lỗi khi nạp học thư mục:", err);
            window.showToast("Không thể tải học phần thư mục.", "error");
        } finally {
            if (btnFolderStudy) {
                btnFolderStudy.innerHTML = originalText;
                btnFolderStudy.disabled = false;
            }
        }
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
                        const response = await fetchWithAuth(`/api/flashcards/set/${currentSetId}`, {
                            method: 'DELETE',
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
                        let success = false;
                        if (currentSetId.toString().startsWith('folder_')) {
                            const resetPromises = currentFolderSets.map(set =>
                                fetchWithAuth(`/api/flashcards/set/${set.id}/reset-progress`, {
                                    method: 'POST',
                                    })
                            );
                            const responses = await Promise.all(resetPromises);
                            success = responses.every(res => res.ok);
                        } else {
                            const response = await fetchWithAuth(`/api/flashcards/set/${currentSetId}/reset-progress`, {
                                method: 'POST',
                                });
                            success = response.ok;
                        }

                        if (success) {
                            window.showToast("Đã đặt lại tiến độ thành công!", "success");
                            localStorage.setItem('flashcard_index_' + currentSetId, 0);
                            localStorage.setItem('flashcard_current_card_id_' + currentSetId, '');

                            if (currentSetId.toString().startsWith('folder_')) {
                                studyFolder();
                            } else {
                                // Tải lại bộ thẻ ngay lập tức để giao diện đếm lại số lượng
                                const currentFilter = document.getElementById('fc-filter-select')?.value || 'all';
                                loadSetToStudy(currentSetId, currentDeckTitle, currentFilter);
                            }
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

    async function openEditMode() {
        if (!currentSetId) return;

        document.body.classList.remove('mode-study');
        document.body.classList.add('mode-edit');

        // Ẩn các khu vực khác, hiện khu vực Sửa
        // Nếu element không tồn tại (null), lệnh style sẽ tự động bị bỏ qua
        if (mySetsSection) mySetsSection.style.display = 'none';
        if (flashcardWrapper) flashcardWrapper.style.display = 'none';
        if (importSection) importSection.style.display = 'none';

        const backBar = document.getElementById('study-back-bar');
        if (backBar) backBar.style.display = 'none';

        // Đảm bảo editSection tồn tại trước khi bật
        if (editSection) editSection.style.display = 'block';

        const titleInput = document.getElementById('edit-set-title');
        if (titleInput) titleInput.value = currentDeckTitle;

        if (editCardList) {
            editCardList.innerHTML = '<p style="text-align:center; color: var(--ds-ink-soft);">Đang tải toàn bộ dữ liệu... Vui lòng chờ giây lát.</p>';
        } else {
            return; // Dừng hàm nếu không có vùng danh sách thẻ để edit
        }

        try {
            // Ép Backend trả về toàn bộ thẻ
            const response = await fetchWithAuth(`/api/flashcards/set/${currentSetId}/manage`);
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
            editCardList.innerHTML = '<p style="color: var(--ds-shu-deep); text-align:center;">Lỗi tải dữ liệu.</p>';
        }
    }

    // Hàm tạo HTML cho 1 dòng thẻ
    function createEditRow(id = "", front = "", back = "", number = "") {
        const row = document.createElement('div');
        row.className = 'edit-card-row';
        row.dataset.id = id;

        // Lọc bỏ các thẻ HTML cũ (nếu có) để khi sửa user chỉ thấy chữ thuần
        const stripHTML = (html) => {
            return window.textFromHtml(html);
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
                    <textarea class="edit-textarea front-input" rows="1" lang="ja" placeholder="Nhập mặt trước...">${window.escapeHtml(stripHTML(front))}</textarea>
                </div>
                <div class="input-group">
                    <label>Mặt sau (Định nghĩa)</label>
                    <textarea class="edit-textarea back-input" rows="1" lang="ja" placeholder="Nhập mặt sau...">${window.escapeHtml(stripHTML(back))}</textarea>
                </div>
            </div>
        `;

        // Tự động mở rộng textarea khi gõ nhiều chữ
        const textareas = row.querySelectorAll('textarea');
        textareas.forEach(ta => {
            ta.addEventListener('input', function () {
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
    document.getElementById('edit-excel-input').addEventListener('change', function (e) {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = function (event) {
            try {
                const data = new Uint8Array(event.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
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
        const urlParams = new URLSearchParams(window.location.search);
        const deckId = urlParams.get('deckId');
        if (deckId) {
            document.body.classList.remove('mode-edit');
            document.body.classList.add('mode-study');

            if (flashcardWrapper) flashcardWrapper.style.display = 'flex';
            const backBar = document.getElementById('study-back-bar');
            if (backBar) backBar.style.display = 'flex';
        } else {
            document.body.classList.remove('mode-study', 'mode-edit');

            if (mySetsSection) mySetsSection.style.display = '';   // back to its CSS grid
            if (importSection) importSection.style.display = 'block';
        }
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
            const response = await fetchWithAuth(`/api/flashcards/set/${currentSetId}/edit`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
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

    // Khôi phục trạng thái nút toggle theo dõi tiến độ từ localStorage
    const progressToggle = document.querySelector('.qz-toggle input[type="checkbox"]');

    function showProgressToast(enabled) {
        let container = document.getElementById('progress-toast-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'progress-toast-container';
            container.className = 'progress-toast-container';
            document.body.appendChild(container);
        }

        container.innerHTML = '';
        const toast = document.createElement('div');
        toast.className = 'progress-toast';
        toast.textContent = enabled ? "Đã bật theo dõi tiến độ học tập" : "Đã tắt theo dõi tiến độ học tập";

        container.appendChild(toast);
        void toast.offsetWidth; // Force reflow
        toast.classList.add('show');

        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => {
                toast.remove();
            }, 300);
        }, 1500);
    }

    if (progressToggle) {
        const savedTracking = localStorage.getItem('progress_tracking_enabled');
        if (savedTracking !== null) {
            progressToggle.checked = (savedTracking === 'true');
        }
        progressToggle.addEventListener('change', () => {
            localStorage.setItem('progress_tracking_enabled', progressToggle.checked);
            showProgressToast(progressToggle.checked);
        });
    }

    // Tích hợp Chú thích động (Tooltip/Popover) cho nút gạt Switch Tiến độ trên mobile khi chạm/nhấp giữ
    const toggleContainer = document.querySelector('.qz-toggle');
    if (toggleContainer) {
        toggleContainer.setAttribute('data-tooltip', 'Theo dõi tiến độ');

        let tooltipTimeout;
        const showTooltip = () => {
            toggleContainer.classList.add('show-mobile-tooltip');
            if (tooltipTimeout) clearTimeout(tooltipTimeout);
            tooltipTimeout = setTimeout(() => {
                toggleContainer.classList.remove('show-mobile-tooltip');
            }, 2000);
        };

        toggleContainer.addEventListener('touchstart', (e) => {
            showTooltip();
        }, { passive: true });

        toggleContainer.addEventListener('click', (e) => {
            showTooltip();
        });
    }

    /* =========================================================
       KHỐI 8: FIX LỖI VUỐT BACK (SWIPE BACK) TRÊN MOBILE
    ========================================================= */

    // 1. Lắng nghe sự kiện thay đổi Lịch sử duyệt web (Khi vuốt Back/Forward)
    window.addEventListener('popstate', function () {
        // Dọn dẹp tàn dư của giao diện Sửa (nếu đang mở)
        document.body.classList.remove('mode-study', 'mode-edit');
        if (editSection) editSection.style.display = 'none';

        // Chạy lại hàm phân luồng giao diện dựa theo URL hiện tại
        fetchWithAuthMySets();
    });

    // 2. Đặc trị lỗi BFCache trên iOS Safari (Trang được khôi phục từ RAM)
    window.addEventListener('pageshow', function (event) {
        // event.persisted = true nghĩa là trang không load mới mà load từ cache vuốt back
        if (event.persisted) {
            document.body.classList.remove('mode-study', 'mode-edit');
            if (editSection) editSection.style.display = 'none';
            fetchWithAuthMySets();
        }
    });
});
