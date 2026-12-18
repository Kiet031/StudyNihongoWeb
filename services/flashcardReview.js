// Spaced review (SM-2, as Anki grades it): each answer sets the card's next review day from its interval and ease.
const DAY = 86_400_000;
const VIETNAM_OFFSET = 7 * 60 * 60 * 1000;
const RELEARN = 10 * 60 * 1000;   // a forgotten card comes back in the same session
const MIN_EASE = 130;
const MAX_INTERVAL = 3650;
const GRADES = ['again', 'hard', 'good', 'easy'];

// Midnight in Vietnam, so a card due "tomorrow" is ready from the start of the learner's day.
const dayStart = now => Math.floor((now + VIETNAM_OFFSET) / DAY) * DAY - VIETNAM_OFFSET;

// state: { interval (days), ease (×100), reps (correct answers in a row), lapses }; now: epoch ms.
function schedule(state, grade, now) {
    if (!GRADES.includes(grade)) throw new TypeError('Unknown grade');
    const reps = state.reps ?? 0;
    const interval = state.interval ?? 0;
    const lapses = state.lapses ?? 0;
    let ease = state.ease ?? 250;
    if (grade === 'again') {
        return { interval: 0, ease: Math.max(MIN_EASE, ease - 20), reps: 0, lapses: lapses + 1, due: now + RELEARN };
    }
    const good = reps === 0 ? 1 : reps === 1 ? Math.max(3, interval + 1) : Math.max(interval + 1, Math.round(interval * ease / 100));
    let days = good;
    if (grade === 'hard') {
        days = reps === 0 ? 1 : Math.max(interval + 1, Math.round(interval * 1.2));
        ease = Math.max(MIN_EASE, ease - 15);
    } else if (grade === 'easy') {
        days = reps === 0 ? 4 : Math.max(good + 1, Math.round(interval * ease / 100 * 1.3));   // always further than Nhớ
        ease += 15;
    }
    days = Math.min(days, MAX_INTERVAL);
    return { interval: days, ease, reps: reps + 1, lapses, due: dayStart(now) + days * DAY };
}

// The interval each grade would give, in days (0: again in a few minutes), for the buttons to show.
const preview = (state, now) => Object.fromEntries(GRADES.map(grade => [grade, schedule(state, grade, now).interval]));

module.exports = { GRADES, DAY, schedule, preview, dayStart };
