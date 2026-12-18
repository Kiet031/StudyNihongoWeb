// Today's review queue, shared by the home page (script.js) and the set list (FlashCard/review-callout.js):
// how many cards are due, how many tomorrow, and with a limit the first due cards. A visitor never reaches the API.
window.NihongoReviewDue = {
    // { signedIn: false } for a visitor; otherwise { signedIn: true, due, tomorrow, cards }. A failed request throws.
    async load(limit = 0) {
        await window.authSession?.ready;
        if (!window.authSession?.isSignedIn()) return { signedIn: false, due: 0, tomorrow: 0, cards: [] };
        const response = await window.fetchWithAuth(`/api/flashcards/review?limit=${limit}`);
        if (!response.ok) throw new Error(`Không tải được lịch ôn (${response.status}).`);
        const data = await response.json();
        return {
            signedIn: true,
            due: Number(data.due) || 0,
            tomorrow: Number(data.tomorrow) || 0,
            cards: Array.isArray(data.cards) ? data.cards : []
        };
    },
    // An estimate: about 9 seconds a card (read, turn, grade), rounded up to whole minutes.
    minutes: due => Math.max(1, Math.ceil(due * 9 / 60))
};
