document.addEventListener("DOMContentLoaded", () => {
    const chatBox = document.getElementById('chat-box');
    const chatInput = document.getElementById('chat-input');
    const sendBtn = document.getElementById('send-btn');

    // TẠO BỘ NHỚ LƯU TRỮ LỊCH SỬ CHAT (Mới thêm)
    let conversationHistory = [];
    const introNode = chatBox?.firstElementChild?.cloneNode(true);
    const renderedActionIds = new Set();
    let lastAuthToken = null;

    function syncAuthState() {
        const token = localStorage.getItem('token');
        const signedIn = Boolean(token);
        if (token !== lastAuthToken) {
            if (lastAuthToken) {
                chatBox.replaceChildren(...(introNode ? [introNode.cloneNode(true)] : []));
                conversationHistory = [];
                renderedActionIds.clear();
            }
            lastAuthToken = token;
            if (token) void restorePendingActions(token);
        }
        if (chatInput) {
            chatInput.disabled = !signedIn;
            chatInput.placeholder = signedIn
                ? 'Bạn muốn hỏi Sensei điều gì?'
                : 'Đăng nhập để trò chuyện với Sensei';
        }
        if (sendBtn) sendBtn.disabled = !signedIn;
    }

    syncAuthState();
    document.addEventListener('nihongo:auth-changed', syncAuthState);
    const aiPanel = document.querySelector('.ai-panel');
    if (aiPanel) {
        aiPanel.addEventListener('click', (e) => {
            if (localStorage.getItem('token')) return;
            e.stopPropagation();
            window.showAuthRedirectModal('Bạn đăng nhập để trò chuyện với Sensei nhé.');
        }, true);
    }

    // Hàm tự động cuộn xuống tin nhắn mới nhất
    function scrollToBottom() {
        chatBox.scrollTop = chatBox.scrollHeight;
    }

    // Hàm tạo bong bóng tin nhắn
    function appendMessage(sender, text, metadata = null) {
        const messageDiv = document.createElement('div');
        messageDiv.classList.add('message', sender === 'user' ? 'msg-user' : 'msg-ai');

        if (sender === 'ai') {
            if (typeof window.renderSafeMarkdown === 'function') {
                window.renderSafeMarkdown(messageDiv, text);
            } else {
                messageDiv.textContent = text;
            }
        } else {
            messageDiv.textContent = text;
        }

        if (sender === 'ai' && metadata?.intent !== 'site_help' && Array.isArray(metadata?.sources)) {
            const labels = new Set(metadata.sources.map((source) => source?.label).filter((label) => typeof label === 'string' && label));
            if (labels.size) {
                const sourceNote = document.createElement('p');
                sourceNote.className = 'message-source';
                sourceNote.textContent = `Nguồn: ${[...labels].join(', ')}`;
                messageDiv.appendChild(sourceNote);
            }
        }

        if (sender === 'ai' && metadata?.pendingAction) {
            appendActionCard(messageDiv, metadata.pendingAction);
            renderedActionIds.add(metadata.pendingAction.id);
        }
        if (sender === 'ai' && metadata?.countChoice) appendCountChoice(messageDiv, metadata.countChoice);

        chatBox.appendChild(messageDiv);
        scrollToBottom();
    }

    function appendCountChoice(messageDiv, choice) {
        if (typeof choice.topic !== 'string' || choice.topic.length > 120 || choice.min !== 10 || choice.max !== 30) return;
        const card = document.createElement('section');
        card.className = 'sensei-action';
        const label = document.createElement('label');
        label.className = 'sensei-action__label';
        label.textContent = `Số từ cho chủ đề “${choice.topic}”:`;
        const select = document.createElement('select');
        select.className = 'sensei-action__name-input';
        for (let count = 10; count <= 30; count += 1) {
            const option = document.createElement('option');
            option.value = String(count);
            option.textContent = `${count} từ`;
            select.appendChild(option);
        }
        select.value = '15';
        label.appendChild(select);
        const controls = document.createElement('div');
        controls.className = 'sensei-action__controls';
        const choose = document.createElement('button');
        choose.type = 'button';
        choose.className = 'sensei-action__confirm';
        choose.textContent = 'Chuẩn bị danh sách từ';
        choose.addEventListener('click', () => {
            if (!localStorage.getItem('token') || chatInput.disabled) return;
            choose.disabled = true;
            chatInput.value = `Tạo bộ thẻ chủ đề ${choice.topic} ${select.value} từ`;
            void handleSend();
        });
        controls.appendChild(choose);
        card.append(label, controls);
        messageDiv.appendChild(card);
    }

    async function restorePendingActions(token) {
        try {
            const response = await window.fetchWithAuth('/api/ai/actions/pending');
            if (!response.ok) return;
            const data = await response.json();
            if (localStorage.getItem('token') !== token || !Array.isArray(data.pendingActions)) return;
            for (const action of data.pendingActions) {
                if (typeof action?.id !== 'string' || renderedActionIds.has(action.id)) continue;
                appendMessage('ai', 'Bạn còn một việc chưa xác nhận. Xem lại bên dưới nếu bạn muốn tiếp tục nhé.', { pendingAction: action });
            }
        } catch {
            // Chat remains usable if pending proposals cannot be restored.
        }
    }

    function appendActionCard(messageDiv, action) {
        if (typeof action.id !== 'string') return;
        let heading;
        let confirmLabel;
        let details;
        let typedName = null;
        let needsPassword = false;
        let needsGoogle = false;
        if (action.type === 'create_folder' && typeof action.folderName === 'string') {
            heading = 'Xác nhận tạo thư mục';
            confirmLabel = 'Xác nhận tạo';
            details = [`Tên thư mục: ${action.folderName}`];
        } else if (action.type === 'rename_folder' && typeof action.oldName === 'string' && typeof action.newName === 'string') {
            heading = 'Xác nhận đổi tên thư mục';
            confirmLabel = 'Xác nhận đổi tên';
            details = [`Thư mục hiện tại: ${action.oldName}`, `Tên mới: ${action.newName}`];
        } else if (action.type === 'add_set_to_folder' && typeof action.setTitle === 'string' && typeof action.folderName === 'string') {
            heading = 'Xác nhận thêm bộ thẻ';
            confirmLabel = 'Xác nhận thêm';
            details = [`Bộ thẻ: ${action.setTitle}`, `Thư mục: ${action.folderName}`];
        } else if (action.type === 'delete_folder' && typeof action.folderName === 'string'
            && Number.isSafeInteger(action.impact?.linkedSets)) {
            heading = 'Xem trước xóa thư mục';
            confirmLabel = 'Xóa thư mục vĩnh viễn';
            details = [`Thư mục: ${action.folderName}`, `Thư mục có ${action.impact.linkedSets} bộ thẻ. Khi xóa thư mục, các bộ thẻ vẫn còn trong tài khoản của bạn.`];
            typedName = action.folderName;
        } else if (action.type === 'delete_set' && typeof action.setTitle === 'string'
            && ['cards', 'linkedFolders', 'progressRows', 'scoreRows'].every((key) => Number.isSafeInteger(action.impact?.[key]))) {
            heading = 'Xem trước xóa bộ thẻ';
            confirmLabel = 'Xóa bộ thẻ vĩnh viễn';
            details = [
                `Bộ thẻ: ${action.setTitle}`,
                `Bạn sẽ mất ${action.impact.cards} thẻ, ${action.impact.progressRows} mục tiến độ học và ${action.impact.scoreRows} kết quả ghép thẻ. Bộ thẻ cũng sẽ biến mất khỏi ${action.impact.linkedFolders} thư mục đang chứa nó.`
            ];
            typedName = action.setTitle;
        } else if (['create_deck', 'rename_deck', 'add_card', 'edit_card', 'remove_set_from_folder', 'clear_history', 'delete_account', 'workflow'].includes(action.type)
            && Array.isArray(action.steps) && action.steps.length > 0 && action.steps.length <= 5) {
            heading = action.type === 'create_deck' ? 'Xem trước bộ thẻ' : 'Xem lại trước khi xác nhận';
            confirmLabel = action.type === 'delete_account' ? 'Xóa tài khoản vĩnh viễn' : action.type === 'clear_history' ? 'Xóa lịch sử' : action.type === 'create_deck' ? 'Tạo bộ thẻ trong tài khoản' : 'Xác nhận thực hiện';
            details = action.steps.map((step, index) => `${index + 1}. ${step.preview}`);
            typedName = action.requiresTypedConfirmation ? action.confirmationName : null;
            needsPassword = action.requiresPassword === true;
            needsGoogle = action.requiresGoogleReauth === true;
        } else {
            return;
        }
        const card = document.createElement('section');
        card.className = typedName === null ? 'sensei-action' : 'sensei-action sensei-action--destructive';
        card.setAttribute('aria-label', 'Đề xuất hành động cần xác nhận');

        const title = document.createElement('h4');
        title.textContent = heading;
        const detailElements = details.map((value) => {
            const detail = document.createElement('p');
            detail.textContent = value;
            return detail;
        });
        const expiry = document.createElement('p');
        expiry.className = 'sensei-action__hint';
        expiry.textContent = 'Bạn có 5 phút để chọn. Sensei chưa thay đổi gì.';
        const deckChoice = action.type === 'create_deck' ? document.createElement('p') : null;
        if (deckChoice) {
            deckChoice.className = 'sensei-action__choice';
            deckChoice.textContent = 'Bạn muốn Sensei tạo luôn bộ thẻ trong tài khoản hay chỉ tải tệp về máy?';
        }
        let confirmationInput = null;
        let confirmationLabel = null;
        let passwordInput = null;
        let googleCredential = null;
        if (typedName !== null) {
            const warning = document.createElement('p');
            warning.className = 'sensei-action__warning';
            warning.textContent = 'Bạn sẽ không lấy lại được những gì đã xóa. Hãy kiểm tra kỹ trước khi xác nhận.';
            confirmationLabel = document.createElement('label');
            confirmationLabel.className = 'sensei-action__label';
            confirmationLabel.textContent = `Nhập lại chính xác tên “${typedName}” để xác nhận:`;
            confirmationInput = document.createElement('input');
            confirmationInput.type = 'text';
            confirmationInput.className = 'sensei-action__name-input';
            confirmationInput.autocomplete = 'off';
            confirmationInput.spellcheck = false;
            confirmationLabel.appendChild(confirmationInput);
            card.appendChild(warning);
        }
        if (needsPassword) {
            const passwordLabel = document.createElement('label');
            passwordLabel.className = 'sensei-action__label';
            passwordLabel.textContent = 'Mật khẩu hiện tại:';
            passwordInput = document.createElement('input');
            passwordInput.type = 'password';
            passwordInput.className = 'sensei-action__name-input';
            passwordInput.autocomplete = 'current-password';
            passwordLabel.appendChild(passwordInput);
            card.appendChild(passwordLabel);
        }
        if (needsGoogle) {
            const googleWrap = document.createElement('div');
            googleWrap.className = 'sensei-action__google';
            googleWrap.setAttribute('aria-label', 'Xác thực lại bằng Google');
            card.appendChild(googleWrap);
            fetch('/api/config').then((response) => response.json()).then((config) => {
                if (!window.google?.accounts?.id || !config.googleClientId) throw new Error('Google chưa sẵn sàng.');
                window.google.accounts.id.initialize({ client_id: config.googleClientId, callback: (response) => {
                    googleCredential = response.credential;
                    confirm.disabled = confirmationInput.value.trim() !== typedName || !googleCredential;
                } });
                window.google.accounts.id.renderButton(googleWrap, { theme: 'outline', size: 'large', type: 'standard', text: 'signin_with' });
            }).catch(() => { googleWrap.textContent = 'Chưa mở được nút đăng nhập Google. Bạn tải lại trang rồi thử lại nhé.'; });
        }
        const controls = document.createElement('div');
        controls.className = 'sensei-action__controls';
        const confirm = document.createElement('button');
        confirm.type = 'button';
        confirm.className = 'sensei-action__confirm';
        confirm.textContent = confirmLabel;
        if (typedName !== null) confirm.disabled = true;
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'sensei-action__cancel';
        cancel.textContent = 'Hủy';
        const downloadOnly = action.type === 'create_deck' ? document.createElement('button') : null;
        if (downloadOnly) {
            downloadOnly.type = 'button';
            downloadOnly.className = 'sensei-action__cancel';
            downloadOnly.textContent = 'Chỉ tải tệp';
        }
        const status = document.createElement('p');
        status.className = 'sensei-action__status';
        status.setAttribute('role', 'status');
        controls.append(confirm, ...(downloadOnly ? [downloadOnly] : []), cancel);
        card.prepend(title, ...detailElements, expiry);
        for (const step of action.steps || []) {
            if (!Array.isArray(step.cards) || step.cards.length === 0) continue;
            const listDetails = document.createElement('details');
            listDetails.className = 'sensei-action__cards';
            const summary = document.createElement('summary');
            summary.textContent = `Xem đầy đủ ${step.cards.length} từ và nghĩa`;
            const list = document.createElement('ol');
            for (const item of step.cards) {
                const row = document.createElement('li');
                row.textContent = `${item.front} — ${item.back}`;
                list.appendChild(row);
            }
            listDetails.append(summary, list);
            card.appendChild(listDetails);
        }
        if (confirmationLabel) card.appendChild(confirmationLabel);
        if (deckChoice) card.appendChild(deckChoice);
        card.append(controls, status);
        messageDiv.appendChild(card);

        if (confirmationInput) {
            confirmationInput.addEventListener('input', () => {
                confirm.disabled = confirmationInput.value.trim() !== typedName || (needsPassword && !passwordInput.value) || (needsGoogle && !googleCredential);
            });
        }
        if (passwordInput) passwordInput.addEventListener('input', () => {
            confirm.disabled = confirmationInput.value.trim() !== typedName || !passwordInput.value;
        });

        async function decide(decision) {
            if (decision === 'confirm' && typedName !== null && confirmationInput.value.trim() !== typedName) return;
            confirm.disabled = true;
            cancel.disabled = true;
            if (downloadOnly) downloadOnly.disabled = true;
            status.textContent = 'Đang xử lý...';
            try {
                const response = await window.fetchWithAuth(`/api/ai/actions/${encodeURIComponent(action.id)}/${decision}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(decision === 'confirm'
                        ? { confirm: true, ...(typedName === null ? {} : { confirmationText: confirmationInput.value }), ...(needsPassword ? { password: passwordInput.value } : {}), ...(needsGoogle ? { googleCredential } : {}) }
                        : {})
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || 'Sensei chưa làm được việc này. Bạn thử lại nhé.');
                if (data.status === 'confirmed' && data.type === action.type) {
                    status.textContent = action.type === 'delete_account'
                        ? 'Đã xóa tài khoản và dữ liệu liên quan. Phiên đăng nhập sẽ kết thúc.'
                        : action.type === 'clear_history'
                            ? `Đã xóa ${data.results?.[0]?.deleted ?? 0} mục lịch sử.`
                            : action.type === 'create_deck'
                                ? 'Sensei đã lưu bộ thẻ vào tài khoản của bạn.'
                                : ['rename_deck', 'add_card', 'edit_card', 'remove_set_from_folder', 'workflow'].includes(action.type)
                                    ? 'Sensei đã làm xong các thay đổi bạn xác nhận.'
                                : action.type === 'delete_folder'
                        ? `Đã xóa thư mục “${data.folderName}”. Các bộ thẻ vẫn còn.`
                        : action.type === 'delete_set'
                            ? `Đã xóa bộ thẻ “${data.setTitle}” và dữ liệu liên quan.`
                            : action.type === 'create_folder'
                        ? `Đã tạo thư mục “${data.folderName}”.`
                        : action.type === 'rename_folder'
                            ? `Đã đổi tên thư mục thành “${data.folderName}”.`
                            : `Bộ thẻ “${data.setTitle}” hiện nằm trong thư mục “${data.folderName}”.`;
                    if (typeof window.loadSidebarFolders === 'function') window.loadSidebarFolders();
                    if (action.type === 'create_deck') appendDeckDownloads(card, action.steps[0]?.cards);
                    if (action.type === 'delete_account') {
                        localStorage.removeItem('token');
                        localStorage.removeItem('refreshToken');
                        document.dispatchEvent(new Event('nihongo:auth-changed'));
                    }
                } else if (data.status === 'cancelled') {
                    status.textContent = 'Đã hủy. Sensei chưa thay đổi gì.';
                } else if (data.status === 'invalidated') {
                    status.textContent = 'Thông tin đã thay đổi kể từ lúc bạn xem trước. Bạn gửi lại yêu cầu để Sensei kiểm tra lại nhé.';
                } else if (data.status === 'reauth_failed') {
                    status.textContent = data.attemptsRemaining > 0
                        ? `Sensei chưa xác nhận được đây là tài khoản của bạn. Bạn còn ${data.attemptsRemaining} lần thử.`
                        : 'Yêu cầu đã được hủy sau ba lần thử không thành công.';
                    if (passwordInput) passwordInput.value = '';
                    googleCredential = null;
                    confirm.disabled = true;
                    cancel.disabled = data.attemptsRemaining === 0;
                    if (confirmationInput) confirmationInput.disabled = data.attemptsRemaining === 0;
                    if (passwordInput) passwordInput.disabled = data.attemptsRemaining === 0;
                    return;
                } else {
                    status.textContent = 'Đã hết thời gian xác nhận. Bạn gửi lại yêu cầu nhé.';
                }
                for (const option of card.querySelectorAll('.sensei-action__download-options button')) option.disabled = true;
                if (confirmationInput) confirmationInput.disabled = true;
                if (passwordInput) passwordInput.value = '';
                googleCredential = null;
            } catch (error) {
                status.textContent = error.message || 'Lỗi kết nối. Vui lòng thử lại.';
                confirm.disabled = typedName !== null && confirmationInput.value.trim() !== typedName;
                cancel.disabled = false;
                if (downloadOnly) downloadOnly.disabled = false;
            }
        }
        confirm.addEventListener('click', () => decide('confirm'));
        cancel.addEventListener('click', () => decide('cancel'));
        if (downloadOnly) {
            downloadOnly.addEventListener('click', () => {
                if (card.querySelector('.sensei-action__download-options')) return;
                confirm.disabled = true;
                downloadOnly.disabled = true;
                let downloadCompleted = false;
                const options = document.createElement('div');
                options.className = 'sensei-action__controls sensei-action__download-options';
                const prompt = document.createElement('p');
                prompt.className = 'sensei-action__hint';
                prompt.textContent = 'Chọn định dạng để tải. Bộ thẻ sẽ không được lưu vào tài khoản.';
                card.append(prompt, options);
                for (const format of ['CSV', 'TXT', 'Excel']) {
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.className = 'sensei-action__cancel';
                    button.textContent = `Tải ${format}`;
                    button.addEventListener('click', async () => {
                        for (const option of options.querySelectorAll('button')) option.disabled = true;
                        status.textContent = 'Đang chuẩn bị tệp...';
                        try {
                            const response = await window.fetchWithAuth(`/api/ai/actions/${encodeURIComponent(action.id)}/download`, { method: 'POST' });
                            const data = await response.json();
                            if (!response.ok || data.status !== 'downloaded' || data.type !== 'create_deck') throw new Error(data.error || 'Không thể tải tệp.');
                            downloadCompleted = true;
                            confirm.disabled = true;
                            cancel.disabled = true;
                            downloadOnly.disabled = true;
                            downloadDeckFile(data.cards, format);
                            status.textContent = 'Đã bắt đầu tải tệp. Sensei không lưu bộ thẻ vào tài khoản.';
                            if (!card.dataset.downloadGuided) {
                                card.dataset.downloadGuided = 'true';
                                appendImportGuidance();
                                conversationHistory = [];
                            }
                        } catch (error) {
                            status.textContent = error.message || 'Không thể tải tệp. Vui lòng thử lại.';
                        } finally {
                            for (const option of options.querySelectorAll('button')) option.disabled = false;
                            back.disabled = downloadCompleted;
                        }
                    });
                    options.appendChild(button);
                }
                const back = document.createElement('button');
                back.type = 'button';
                back.className = 'sensei-action__cancel';
                back.textContent = 'Quay lại lựa chọn';
                back.addEventListener('click', () => {
                    if (downloadCompleted) return;
                    prompt.remove();
                    options.remove();
                    confirm.disabled = false;
                    downloadOnly.disabled = false;
                    status.textContent = '';
                });
                options.appendChild(back);
                scrollToBottom();
            });
        }
    }

    function appendImportGuidance() {
        const message = document.createElement('div');
        message.className = 'message msg-ai';
        const copy = document.createElement('p');
        copy.textContent = 'Sau khi tệp tải xong, bạn có thể dùng tệp đó để tạo bộ thẻ. Mở trang tạo bộ thẻ, chọn “Tải tập tin (Excel/CSV/TXT)” và mở tệp vừa tải. Chọn “Gộp”, dùng cột từ vựng cho mặt trước và cột nghĩa cho mặt sau, rồi lưu bộ thẻ.';
        const link = document.createElement('a');
        link.href = '/FlashCard/creator.html';
        link.textContent = 'Mở trang Tạo bộ thẻ';
        message.append(copy, link);
        chatBox.appendChild(message);
        scrollToBottom();
    }

    function downloadDeckFile(cards, format) {
        if (!Array.isArray(cards) || !cards.length || cards.some((item) => typeof item.front !== 'string' || typeof item.back !== 'string')) throw new Error('Nội dung tệp không hợp lệ.');
        const spreadsheetSafe = (value) => /^[\s]*[=+\-@]/u.test(value) ? `'${value}` : value;
        const csvCell = (value) => `"${spreadsheetSafe(value).replaceAll('"', '""')}"`;
        const xml = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
        const files = {
            CSV: ['text/csv;charset=utf-8', '.csv', '\uFEFF' + ['Từ vựng,Nghĩa', ...cards.map((item) => `${csvCell(item.front)},${csvCell(item.back)}`)].join('\r\n')],
            TXT: ['text/plain;charset=utf-8', '.txt', cards.map((item) => `${spreadsheetSafe(item.front)}\t${spreadsheetSafe(item.back)}`).join('\n')],
            Excel: ['application/vnd.ms-excel;charset=utf-8', '.xls', `<?xml version="1.0" encoding="UTF-8"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Tu vung"><Table>${[['Từ vựng', 'Nghĩa'], ...cards.map((item) => [item.front, item.back])].map((row) => `<Row>${row.map((cell) => `<Cell><Data ss:Type="String">${xml(cell)}</Data></Cell>`).join('')}</Row>`).join('')}</Table></Worksheet></Workbook>`]
        };
        const file = files[format];
        if (!file) throw new Error('Định dạng tệp không hợp lệ.');
        const url = URL.createObjectURL(new Blob([file[2]], { type: file[0] }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `sensei-tu-vung${file[1]}`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }

    function appendDeckDownloads(card, cards) {
        if (!Array.isArray(cards) || !cards.length || cards.some((item) => typeof item.front !== 'string' || typeof item.back !== 'string')) return;
        const wrap = document.createElement('div');
        wrap.className = 'sensei-action__controls';
        for (const label of ['CSV', 'TXT', 'Excel']) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'sensei-action__cancel';
            button.textContent = `Tải ${label}`;
            button.addEventListener('click', () => downloadDeckFile(cards, label));
            wrap.appendChild(button);
        }
        card.appendChild(wrap);
    }

    // Hàm hiện hiệu ứng "Sensei đang suy nghĩ..."
    function showTypingIndicator() {
        const typingDiv = document.createElement('div');
        typingDiv.id = "typing-indicator";
        typingDiv.classList.add('message', 'msg-ai');
        typingDiv.textContent = "Sensei đang suy nghĩ... ⏳";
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
        if (!localStorage.getItem('token')) {
            syncAuthState();
            window.showAuthRedirectModal('Bạn đăng nhập để trò chuyện với Sensei nhé.');
            return;
        }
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
            const response = await fetchWithAuth('/api/ai/ask', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                // SỬA CHỖ NÀY: Gửi kèm lịch sử lên Backend
                body: JSON.stringify({
                    question: question,
                    history: conversationHistory,
                    pageKey: 'ai_chat'
                })
            });

            const data = await response.json();

            // 5. Xóa chữ "đang suy nghĩ..."
            removeTypingIndicator();

            // 6. In câu trả lời ra màn hình
            if (response.ok) {
                appendMessage('ai', data.answer, data);

                // THÊM CHỖ NÀY: Cất câu hỏi và câu trả lời vào bộ nhớ cho lần sau
                conversationHistory.push({ role: "user", parts: [{ text: question }] });
                conversationHistory.push({ role: "model", parts: [{ text: data.answer }] });

            } else {
                appendMessage('ai', data.error || 'Sensei chưa trả lời được. Bạn thử lại sau một chút nhé.');
            }

        } catch (error) {
            console.error("Lỗi gọi API AI:", error);
            removeTypingIndicator();
            appendMessage('ai', 'Câu hỏi chưa gửi được. Bạn kiểm tra kết nối rồi thử lại nhé.');
        } finally {
            // 7. Mở khóa lại nút gửi và ô nhập liệu
            syncAuthState();
            if (!chatInput.disabled) chatInput.focus();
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
