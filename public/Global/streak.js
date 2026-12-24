// Chuỗi ngày học (bài tập mỗi ngày): số ngày liên tiếp và bảy ô của tuần này. Dùng ở trang chủ và DailyUI/daily.html.
window.NihongoStreak = (() => {
    const DAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
    const NAMES = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'];
    const NONE = { current: 0, longest: 0, total: 0, doneToday: false, week: DAYS.map(() => ({ done: false, today: false })) };

    // savedYesterday: hôm qua lỡ nhưng bùa giữ chuỗi (御守, mua ở cửa hàng GEM) đã che ngày đó.
    function note({ current, longest, doneToday, savedYesterday }) {
        if (savedYesterday && !doneToday) return 'Hôm qua bùa đã giữ chuỗi giúp bạn. Làm bài hôm nay nhé.';
        if (doneToday) return current > 1 && current === longest ? 'Đây là chuỗi dài nhất của bạn. Mai quay lại nhé.' : 'Hôm nay đã được tính. Mai quay lại để nối tiếp chuỗi.';
        if (current) return 'Làm bài hôm nay để giữ chuỗi.';
        return longest ? `Chuỗi dài nhất của bạn là ${longest} ngày. Bắt đầu lại từ hôm nay.` : 'Làm xong bài hôm nay để có ngày đầu tiên.';
    }

    // root: phần tử có class "streak"; text thay câu nhắc mặc định (khách chưa đăng nhập).
    function render(root, streak, text) {
        const data = streak || NONE;
        root.innerHTML = `
            <p class="streak-count"><strong>${Number(data.current)}</strong> <span>ngày liên tiếp</span></p>
            <ol class="streak-week" aria-label="Tuần này">${data.week.map((day, i) => `
                <li class="streak-day${day.done ? ' is-done' : day.saved ? ' is-saved' : ''}${day.today ? ' is-today' : ''}"${day.today ? ' aria-current="date"' : ''}>
                    <span aria-hidden="true">${DAYS[i]}</span>
                    <b class="${day.done ? 'ds-hanamaru' : ''}" lang="ja" aria-hidden="true">${day.done ? '済' : day.saved ? '守' : ''}</b>
                    <span class="ds-visually-hidden">${NAMES[i]}${day.today ? ' (hôm nay)' : ''}: ${day.done ? 'đã làm' : day.saved ? 'bùa đã giữ chuỗi' : 'chưa làm'}</span>
                </li>`).join('')}
            </ol>
            <p class="streak-note"></p>`;
        const line = root.querySelector('.streak-note');
        line.textContent = text || note(data);
        if (data.charms) line.insertAdjacentHTML('beforeend', ` <span class="streak-charms"><b lang="ja" aria-hidden="true">守</b> Còn ${Number(data.charms)} bùa.</span>`);
    }

    return { render };
})();
