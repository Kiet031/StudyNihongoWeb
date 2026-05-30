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

    // 3. Khởi tạo Sàn đấu
    function initGame(sourceCards) {
        cardsData = [];
        matchedPairs = 0;
        score = 0;
        scoreDisplay.innerText = "0";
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
            
            cardEl.addEventListener('click', () => handleCardClick(cardEl, item));
            board.appendChild(cardEl);
        });

        clearInterval(timerInterval);
        isGameRunning = true;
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
});