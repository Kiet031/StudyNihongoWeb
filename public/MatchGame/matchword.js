document.addEventListener("DOMContentLoaded", () => {
    const deckSelect = document.getElementById('deck-select');
    const btnStart = document.getElementById('btn-start-game');
    const btnLeaderboard = document.getElementById('btn-show-leaderboard');
    const board = document.getElementById('match-board');
    const timerDisplay = document.getElementById('timer-display');
    const scoreDisplay = document.getElementById('score-display');

    let cardsData = []; 
    let firstCard = null;
    let secondCard = null;
    let matchedPairs = 0;
    let totalPairs = 0;
    
    let score = 0;
    let startTime = null;
    let timerInterval = null;
    let isGameRunning = false;
    
    let currentSourceCards = []; // Lưu trữ bộ thẻ hiện tại để reset
    let isPaused = false;
    let elapsedMs = 0;

    // 1. Lấy danh sách bộ thẻ hiển thị vào Dropdown
    async function loadDeckOptions() {
        if(!localStorage.getItem('token')) return;
        try {
            const response = await fetchWithAuth('http://localhost:3000/api/flashcards/my-sets', { 
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` } 
            });
            const data = await response.json();
            if (response.ok && data.sets) {
                data.sets.forEach(set => {
                    const option = document.createElement('option');
                    option.value = set.id;
                    option.textContent = `${set.title} (${set.total_cards} thẻ)`;
                    deckSelect.appendChild(option);
                });
            }
        } catch (err) { console.error("Lỗi lấy danh sách bộ thẻ", err); }
    }
    loadDeckOptions();

    // Hiện nút Bảng xếp hạng khi chọn bộ thẻ
    deckSelect.addEventListener('change', () => {
        if (deckSelect.value) btnLeaderboard.style.display = 'inline-block';
        else btnLeaderboard.style.display = 'none';
    });

    // 2. Bắt đầu trò chơi
    btnStart.addEventListener('click', async () => {
        const setId = deckSelect.value;
        const filterMode = document.getElementById('filter-select').value;
        const pairSize = parseInt(document.getElementById('size-select').value);

        if (!setId) return window.showToast("Vui lòng chọn một bộ thẻ!", "warning");

        btnStart.innerText = "Đang tải...";
        btnStart.disabled = true;

        try {
            // Lấy danh sách TOÀN BỘ thẻ từ API
            const response = await fetchWithAuth(`http://localhost:3000/api/flashcards/set/${setId}/study`, { 
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` } 
            });
            const data = await response.json();

            if (response.ok && data.cards && data.cards.length > 0) {
                let filteredCards = data.cards;

                // TIẾN HÀNH LỌC DỮ LIỆU TẠI FRONTEND
                if (filterMode === 'learning') {
                    filteredCards = data.cards.filter(c => c.is_known === 0);
                } else if (filterMode === 'known') {
                    filteredCards = data.cards.filter(c => c.is_known === 1);
                } else if (filterMode === 'starred') {
                    filteredCards = data.cards.filter(c => c.is_starred === 1);
                }

                // Nếu lọc xong mà không có thẻ nào
                if (filteredCards.length === 0) {
                    window.showToast("Không có từ vựng nào khớp với lựa chọn của bạn!", "warning");
                    return;
                }

                // Chốt số lượng cặp thẻ (nếu user đòi 15 cặp nhưng bộ thẻ chỉ có 10 từ thì lấy 10)
                const actualPairCount = Math.min(pairSize, filteredCards.length);

                // Xáo trộn mảng ngẫu nhiên và cắt đúng số lượng user yêu cầu
                const gameCards = filteredCards.sort(() => 0.5 - Math.random()).slice(0, actualPairCount);
                
                totalPairs = gameCards.length;
                currentSourceCards = gameCards; // Lưu lại để reset khi cần

                // Ẩn khu vực cài đặt, hiện thanh điều khiển
                const controlsSection = document.querySelector('.match-controls');
                if (controlsSection) controlsSection.style.display = 'none';
                const gameControlBar = document.getElementById('game-control-box');
                if (gameControlBar) gameControlBar.style.display = 'flex';

                // Làm sạch trạng thái Pause cũ nếu có
                isPaused = false;
                elapsedMs = 0;
                const pauseOverlay = document.getElementById('pause-overlay');
                if (pauseOverlay) pauseOverlay.remove();

                const pauseBtn = document.getElementById('btn-pause-game');
                if (pauseBtn) {
                    pauseBtn.innerHTML = '<i class="fa-solid fa-pause"></i><span class="tooltip">Tạm dừng</span>';
                    pauseBtn.title = "Tạm dừng";
                }

                initGame(gameCards);
            } else {
                window.showToast("Bộ thẻ này trống!", "warning");
            }
        } catch (error) { 
            window.showToast("Lỗi kết nối máy chủ", "error"); 
            console.error(error);
        } 
        finally { 
            btnStart.innerText = "Bắt đầu"; 
            btnStart.disabled = false; 
        }
    });

    // Hàm tự động tính toán ma trận lưới thích ứng và cho phép cuộn dọc an toàn
    function updateGridLayout() {
        if ((!isGameRunning && !isPaused) || !cardsData.length) return;
        const N = cardsData.length;
        const width = window.innerWidth;
        let cols;

        if (width < 600) {
            // Điện thoại màn hình nhỏ: Tối đa 3 cột để tận dụng chiều dọc màn hình điện thoại
            cols = 3;
        } else if (width < 900) {
            // Máy tính bảng hoặc màn hình vừa: Tối đa 4 cột
            cols = 4;
        } else {
            // Máy tính màn hình lớn: Phân bổ 4, 5, hoặc 6 cột tùy số lượng thẻ của ván
            if (N <= 12) cols = 4;
            else if (N <= 20) cols = 5;
            else cols = 6;
        }

        board.style.display = 'grid';
        board.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
        board.style.gridAutoRows = 'minmax(80px, auto)'; // Chiều cao hàng tự thích ứng theo nội dung thẻ
        board.style.gridTemplateRows = 'none'; // Xóa ràng buộc bắt buộc ép cứng hàng ngang
    }

    // Đăng ký sự kiện resize màn hình để tính toán lại ma trận lưới tức thì
    window.addEventListener('resize', updateGridLayout);

    // 3. Khởi tạo Sàn đấu
    function initGame(sourceCards) {
        cardsData = [];
        matchedPairs = 0;
        score = 0;
        scoreDisplay.innerText = "0";
        timerDisplay.innerText = "0.0s";
        board.innerHTML = "";
        
        // Hàm loại bỏ thẻ HTML (nếu thẻ flashcard đang dùng HTML để trang trí)
        const stripHTML = (html) => {
            let tmp = document.createElement("DIV");
            tmp.innerHTML = html;
            return tmp.textContent || tmp.innerText || "";
        };

        // Tách mỗi thẻ ra làm 2 mảnh (Mặt trước & Mặt sau)
        sourceCards.forEach(card => {
            cardsData.push({ id: card.id, text: stripHTML(card.frontHTML), type: 'front' });
            cardsData.push({ id: card.id, text: stripHTML(card.backHTML), type: 'back' });
        });

        // Xáo trộn bài (Thuật toán Fisher-Yates chuẩn)
        for (let i = cardsData.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [cardsData[i], cardsData[j]] = [cardsData[j], cardsData[i]];
        }

        // Đổ bài ra giao diện
        cardsData.forEach((item) => {
            const cardEl = document.createElement('div');
            cardEl.className = 'match-card';
            cardEl.innerText = item.text;
            // Thêm font tiếng Nhật nếu là mặt trước
            if(item.type === 'front') cardEl.setAttribute('lang', 'ja');
            
            // THUẬT TOÁN ĐIỀU CHỈNH PHÔNG CHỮ ĐỘNG (DYNAMIC FONT SCALING)
            const len = item.text.length;
            if (len > 35) {
                cardEl.style.fontSize = 'clamp(9px, 1.5vh, 12px)';
            } else if (len > 20) {
                cardEl.style.fontSize = 'clamp(10px, 1.8vh, 14px)';
            } else if (len > 10) {
                cardEl.style.fontSize = 'clamp(11px, 2vh, 16px)';
            }
            
            cardEl.addEventListener('click', () => handleCardClick(cardEl, item));
            board.appendChild(cardEl);
        });

        isGameRunning = true;
        updateGridLayout(); // Cấu hình ma trận lưới thích nghi ngay khi chia bài

        clearInterval(timerInterval);
        startTime = Date.now();
        timerInterval = setInterval(updateTimer, 100);
    }

    // 4. Xử lý logic Click Ghép Cặp
    function handleCardClick(cardEl, item) {
        if (!isGameRunning || cardEl.classList.contains('matched') || cardEl.classList.contains('selected')) return;

        cardEl.classList.add('selected');

        if (!firstCard) {
            firstCard = { el: cardEl, data: item };
        } else {
            secondCard = { el: cardEl, data: item };
            checkMatch();
        }
    }

    function checkMatch() {
        // Đúng nếu: ID thẻ giống nhau VÀ khác mặt (1 front - 1 back)
        if (firstCard.data.id === secondCard.data.id && firstCard.data.type !== secondCard.data.type) {
            firstCard.el.classList.add('matched');
            secondCard.el.classList.add('matched');
            
            score += 100; // Cộng 100đ điểm cơ bản
            scoreDisplay.innerText = score;
            matchedPairs++;

            if (matchedPairs === totalPairs) endGame();
            resetSelection();
        } else {
            // Sai: Rung lắc rồi úp lại
            const card1 = firstCard.el;
            const card2 = secondCard.el;
            card1.classList.add('wrong');
            card2.classList.add('wrong');
            
            isGameRunning = false; // Tạm khóa click
            setTimeout(() => {
                card1.classList.remove('selected', 'wrong');
                card2.classList.remove('selected', 'wrong');
                resetSelection();
                isGameRunning = true;
            }, 500);
        }
    }

    function resetSelection() { firstCard = null; secondCard = null; }

    function updateTimer() {
        const elapsedTime = (Date.now() - startTime) / 1000;
        timerDisplay.innerText = elapsedTime.toFixed(1) + "s";
    }

    // 5. Kết thúc game & Gửi điểm lên API
    async function endGame() {
        clearInterval(timerInterval);
        isGameRunning = false;

        // Hiện lại phần cài đặt, ẩn thanh điều khiển
        const controlsSection = document.querySelector('.match-controls');
        if (controlsSection) controlsSection.style.display = 'flex';
        const gameControlBar = document.getElementById('game-control-box');
        if (gameControlBar) gameControlBar.style.display = 'none';

        const finalTime = ((Date.now() - startTime) / 1000).toFixed(1);
        
        // Thưởng điểm thời gian (Thời gian mốc 60s, càng dư nhiều càng nhiều điểm)
        let timeBonus = Math.max(0, Math.floor((60 - finalTime) * 10));
        score += timeBonus;
        scoreDisplay.innerText = score;

        window.showToast(`🎉 Hoàn thành trong ${finalTime}s. Điểm: ${score}`, "success");

        // Gọi API lưu Kỷ lục
        const setId = deckSelect.value;
        try {
            await fetchWithAuth('http://localhost:3000/api/minigames/match/score', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('token')}` },
                body: JSON.stringify({ setId: setId, score: score, timeSeconds: parseFloat(finalTime) })
            });
        } catch (err) { console.error("Lỗi lưu điểm", err); }
    }

    // ==========================================
    // 6. XỬ LÝ MODAL BẢNG XẾP HẠNG
    // ==========================================
    const lbModal = document.getElementById('leaderboard-modal');
    const lbContent = document.getElementById('leaderboard-content');
    const closeLbBtn = document.getElementById('close-leaderboard');

    btnLeaderboard.addEventListener('click', async () => {
        const setId = deckSelect.value;
        if (!setId) return;

        lbModal.style.display = 'flex';
        lbContent.innerHTML = '<p style="text-align:center; color:gray;">Đang tải bảng xếp hạng...</p>';

        try {
            const res = await fetchWithAuth(`http://localhost:3000/api/minigames/match/leaderboard/${setId}`, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
            });
            const data = await res.json();

            if (res.ok && data.leaderboard.length > 0) {
                let tableHTML = `
                    <table class="lb-table">
                        <tr><th width="40px">Hạng</th><th>Học viên</th><th>Điểm số</th><th>Thời gian</th></tr>
                `;
                data.leaderboard.forEach((item, idx) => {
                    let rankIcon = idx === 0 ? '🥇' : (idx === 1 ? '🥈' : (idx === 2 ? '🥉' : idx + 1));
                    tableHTML += `
                        <tr>
                            <td class="lb-rank">${rankIcon}</td>
                            <td>${item.username}</td>
                            <td style="color: var(--primary); font-weight: bold;">${item.score}</td>
                            <td style="color: var(--text-muted);">${item.time_seconds}s</td>
                        </tr>
                    `;
                });
                tableHTML += `</table>`;
                lbContent.innerHTML = tableHTML;
            } else {
                lbContent.innerHTML = '<p style="text-align:center;">Chưa có kỷ lục nào. Hãy là người đầu tiên!</p>';
            }
        } catch (err) { lbContent.innerHTML = '<p style="color:red; text-align:center;">Lỗi kết nối máy chủ.</p>'; }
    });

    closeLbBtn.addEventListener('click', () => { lbModal.style.display = 'none'; });
    lbModal.addEventListener('click', (e) => { if(e.target === lbModal) lbModal.style.display = 'none'; });

    // ==========================================
    // 7. XỬ LÝ THANH ĐIỀU KHIỂN GAME (BACK, RESET, PAUSE)
    // ==========================================
    const btnBackSettings = document.getElementById('btn-back-settings');
    const btnResetGame = document.getElementById('btn-reset-game');
    const btnPauseGame = document.getElementById('btn-pause-game');

    // Nút 1: Quay lại phần cài đặt (Back to Settings)
    btnBackSettings.addEventListener('click', () => {
        clearInterval(timerInterval);
        isGameRunning = false;
        isPaused = false;
        elapsedMs = 0;

        // Reset các giá trị hiển thị và biến trạng thái
        timerDisplay.innerText = "0.0s";
        scoreDisplay.innerText = "0";
        score = 0;
        matchedPairs = 0;
        totalPairs = 0;
        firstCard = null;
        secondCard = null;
        currentSourceCards = [];

        // Gỡ bỏ pause overlay nếu có
        const pauseOverlay = document.getElementById('pause-overlay');
        if (pauseOverlay) pauseOverlay.remove();

        // Khôi phục board về trạng thái chờ
        board.innerHTML = `
            <div class="empty-state">
                <i class="fa-solid fa-layer-group" style="font-size: 50px; color: #dfe6e9; margin-bottom: 15px;"></i>
                <p>Hãy chọn một bộ thẻ ở trên và bấm <b>Bắt đầu</b> để rèn luyện trí nhớ!</p>
            </div>
        `;
        board.style.display = 'flex';
        board.style.gridTemplateColumns = 'none';

        // Hiện phần cài đặt, ẩn thanh điều khiển
        const controlsSection = document.querySelector('.match-controls');
        if (controlsSection) controlsSection.style.display = 'flex';
        const gameControlBar = document.getElementById('game-control-box');
        if (gameControlBar) gameControlBar.style.display = 'none';
    });

    // Nút 2: Đặt lại trò chơi (Reset Game)
    btnResetGame.addEventListener('click', () => {
        if (currentSourceCards.length === 0) return;

        // Khôi phục trạng thái pause nếu đang tạm dừng
        isPaused = false;
        elapsedMs = 0;
        const pauseOverlay = document.getElementById('pause-overlay');
        if (pauseOverlay) pauseOverlay.remove();

        const pauseBtn = document.getElementById('btn-pause-game');
        if (pauseBtn) {
            pauseBtn.innerHTML = '<i class="fa-solid fa-pause"></i><span class="tooltip">Tạm dừng</span>';
            pauseBtn.title = "Tạm dừng";
        }

        initGame(currentSourceCards);
    });

    // Nút 3: Tạm dừng / Tiếp tục trò chơi (Pause/Resume Game)
    btnPauseGame.addEventListener('click', () => {
        if (!isGameRunning && !isPaused) return; // Chỉ tạm dừng khi trận đấu đang thực sự diễn ra

        const pauseBtn = document.getElementById('btn-pause-game');

        if (!isPaused) {
            // Thực hiện Tạm dừng
            isPaused = true;
            isGameRunning = false; // Ngăn chặn tương tác click các thẻ
            elapsedMs = Date.now() - startTime;
            clearInterval(timerInterval);

            // Bơm lớp phủ mờ blur che giấu đáp án
            let pauseOverlay = document.getElementById('pause-overlay');
            if (!pauseOverlay) {
                pauseOverlay = document.createElement('div');
                pauseOverlay.id = 'pause-overlay';
                pauseOverlay.className = 'pause-overlay';
                pauseOverlay.innerHTML = `
                    <div class="pause-content">
                        <i class="fa-solid fa-circle-pause pause-icon"></i>
                        <span>Đang tạm dừng</span>
                    </div>
                `;
                board.appendChild(pauseOverlay);
            }

            // Đổi icon và tooltip nút bấm
            if (pauseBtn) {
                pauseBtn.innerHTML = '<i class="fa-solid fa-play"></i><span class="tooltip">Tiếp tục</span>';
                pauseBtn.title = "Tiếp tục";
            }
        } else {
            // Thực hiện Tiếp tục
            isPaused = false;
            isGameRunning = true;
            startTime = Date.now() - elapsedMs;

            // Xóa bỏ lớp phủ mờ
            const pauseOverlay = document.getElementById('pause-overlay');
            if (pauseOverlay) pauseOverlay.remove();

            // Khôi phục icon và tooltip nút bấm
            if (pauseBtn) {
                pauseBtn.innerHTML = '<i class="fa-solid fa-pause"></i><span class="tooltip">Tạm dừng</span>';
                pauseBtn.title = "Tạm dừng";
            }

            // Kích hoạt lại bộ đếm thời gian
            timerInterval = setInterval(updateTimer, 100);
        }
    });
});