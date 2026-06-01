document.addEventListener("DOMContentLoaded", () => {
    const chatBox = document.getElementById('chat-box');
    const chatInput = document.getElementById('chat-input');
    const sendBtn = document.getElementById('send-btn');

    // TẠO BỘ NHỚ LƯU TRỮ LỊCH SỬ CHAT (Mới thêm)
    let conversationHistory = [];

    // KIỂM TRA ĐĂNG NHẬP GUEST CHO AI CHAT
    if (!localStorage.getItem('token')) {
        if (chatInput) {
            chatInput.disabled = true;
            chatInput.placeholder = "Vui lòng đăng nhập để trò chuyện cùng AI Sensei...";
        }
        if (sendBtn) {
            sendBtn.disabled = true;
        }

        const aiPanel = document.querySelector('.ai-panel');
        if (aiPanel) {
            aiPanel.addEventListener('click', (e) => {
                e.stopPropagation();
                window.showAuthRedirectModal("Vui lòng đăng nhập để sử dụng tính năng trợ lý ảo AI Sensei!");
            }, true); // Dùng capturing phase để bắt mọi click tương tác kể cả phần tử bị disable
        }
    }

    // Hàm tự động cuộn xuống tin nhắn mới nhất
    function scrollToBottom() {
        chatBox.scrollTop = chatBox.scrollHeight;
    }

    // Hàm tạo bong bóng tin nhắn
    function appendMessage(sender, text) {
        const messageDiv = document.createElement('div');
        messageDiv.classList.add('message', sender === 'user' ? 'msg-user' : 'msg-ai');
        
        if (sender === 'ai') {
            messageDiv.innerHTML = marked.parse(text); 
        } else {
            messageDiv.textContent = text;
        }

        chatBox.appendChild(messageDiv);
        scrollToBottom();
    }

    // Hàm hiện hiệu ứng "Sensei đang suy nghĩ..."
    function showTypingIndicator() {
        const typingDiv = document.createElement('div');
        typingDiv.id = "typing-indicator";
        typingDiv.classList.add('message', 'msg-ai');
        typingDiv.innerHTML = "<span style='color: #747d8c;'><em>Sensei đang suy nghĩ... ⏳</em></span>";
        chatBox.appendChild(typingDiv);
        scrollToBottom();
    }

    // Hàm ẩn hiệu ứng suy nghĩ sau khi có câu trả lời
    function removeTypingIndicator() {
        const typingDiv = document.getElementById("typing-indicator");
        if (typingDiv) {
            typingDiv.remove();
        }
    }

    // Hàm CHÍNH: Xử lý gửi tin nhắn
    async function handleSend() {
        const question = chatInput.value.trim();
        if (!question) return; 

        // 1. Hiện câu hỏi của User và xóa trắng ô nhập
        appendMessage('user', question);
        chatInput.value = ''; 
        
        // 2. KHÓA NÚT GỬI & Ô NHẬP (Chống spam API)
        sendBtn.disabled = true;
        chatInput.disabled = true;
        
        // 3. Hiện "Sensei đang suy nghĩ..."
        showTypingIndicator();

        // GIỚI HẠN BỘ NHỚ: Giữ lại 10 tin nhắn gần nhất (Sliding Window)
        if (conversationHistory.length > 10) {
            conversationHistory = conversationHistory.slice(-10);
        }

        try {
            // 4. Gọi điện lên Backend Node.js
            const response = await fetchWithAuth('http://localhost:3000/api/ai/ask', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                // SỬA CHỖ NÀY: Gửi kèm lịch sử lên Backend
                body: JSON.stringify({ 
                    question: question, 
                    history: conversationHistory 
                })
            });

            const data = await response.json();

            // 5. Xóa chữ "đang suy nghĩ..."
            removeTypingIndicator();

            // 6. In câu trả lời ra màn hình
            if (response.ok) {
                appendMessage('ai', data.answer);

                // THÊM CHỖ NÀY: Cất câu hỏi và câu trả lời vào bộ nhớ cho lần sau
                conversationHistory.push({ role: "user", parts: [{ text: question }] });
                conversationHistory.push({ role: "model", parts: [{ text: data.answer }] });

            } else {
                appendMessage('ai', `Gomen nasai (Xin lỗi) 🙇‍♀️! ${data.error || "Sensei đang hơi quá tải, em đợi 1 phút rồi hỏi lại nhé!"}`);
            }

        } catch (error) {
            console.error("Lỗi gọi API AI:", error);
            removeTypingIndicator();
            appendMessage('ai', "Mất kết nối mạng rồi em ơi! Kiểm tra lại mạng nhé. 🔌");
        } finally {
            // 7. Mở khóa lại nút gửi và ô nhập liệu
            sendBtn.disabled = false;
            chatInput.disabled = false;
            chatInput.focus(); 
        }
    }

    // Bắt sự kiện 1: Bấm chuột vào nút gửi
    if (sendBtn) {
        sendBtn.addEventListener('click', handleSend);
    }

    // Bắt sự kiện 2: Nhấn phím Enter trên bàn phím
    if (chatInput) {
        chatInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                handleSend();
            }
        });
    }
});