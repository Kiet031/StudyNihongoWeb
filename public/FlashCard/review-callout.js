// "Thẻ cần ôn hôm nay" above the set list: how many cards are due, linking to review.html; once they are done, a thin strip with 完.
(async () => {
    const callout = document.getElementById('review-callout');
    if (!callout || !window.NihongoReviewDue) return;
    try {
        const { signedIn, due, tomorrow } = await window.NihongoReviewDue.load(0);
        if (!signedIn || (!due && !tomorrow)) return;   // nothing scheduled yet: studying a set adds cards
        document.getElementById('review-callout-count').textContent = due;
        // the count sits big beside the title, so the title does not repeat it
        document.getElementById('review-callout-title').textContent = due ? 'thẻ cần ôn hôm nay' : 'Đã ôn xong hôm nay';
        document.getElementById('review-callout-note').textContent = due
            ? `Khoảng ${window.NihongoReviewDue.minutes(due)} phút` : `mai ${tomorrow} thẻ`;
        callout.classList.toggle('is-clear', !due);
        document.getElementById('review-callout-action').textContent = due ? 'Ôn ngay' : 'Xem lịch ôn';
        callout.hidden = false;
    } catch {
        // The set list works without it.
    }
})();
