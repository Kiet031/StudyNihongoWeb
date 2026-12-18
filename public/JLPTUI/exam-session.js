'use strict';

const jlptSession = (() => {
    const skills = {
        vocabulary: 'Từ vựng',
        grammar: 'Ngữ pháp',
        reading: 'Đọc hiểu',
        listening: 'Nghe hiểu',
        unclassified: 'Chưa phân loại'
    };
    const outcomes = {
        correct: 'Đúng',
        incorrect: 'Sai',
        blank: 'Bỏ trống',
        ungraded: 'Chưa chấm'
    };
    // Current JLPT format: https://www.jlpt.jp/e/guideline/testsections.html
    const times = {
        N1: [110, 55],
        N2: [105, 50],
        N3: [30, 70, 40],
        N4: [25, 55, 35],
        N5: [20, 40, 30]
    };

    function skillOf(record) {
        if (Object.hasOwn(skills, record.section)) return record.section;
        return record.requiresAudio ? 'listening' : 'unclassified';
    }

    function testParts(level, records) {
        if (!Object.hasOwn(times, level)) return [];
        const durations = times[level];
        const groups = durations.length === 2
            ? [
                ['Từ vựng, ngữ pháp và đọc hiểu', ['vocabulary', 'grammar', 'reading', 'unclassified']],
                ['Nghe hiểu', ['listening']]
            ]
            : [
                ['Từ vựng', ['vocabulary', 'unclassified']],
                ['Ngữ pháp và đọc hiểu', ['grammar', 'reading']],
                ['Nghe hiểu', ['listening']]
            ];
        return groups.map(([label, included], index) => ({
            label,
            minutes: durations[index],
            listening: included.includes('listening'),
            questions: records.flatMap((record, questionIndex) => included.includes(skillOf(record)) ? [questionIndex] : [])
        }));
    }

    function restoreAttempt(exam, saved) {
        const parts = testParts(exam.level, exam.records).filter(part => part.questions.length);
        // played: questions whose own clip has started, so a timed part plays each clip once, also across a reload.
        const attempt = { parts, partIndex: -1, deadline: null, current: 0, picked: new Map(), audioStartedAt: null, played: new Set() };
        if (!saved || saved.revision !== exam.revision || !Number.isInteger(saved.partIndex) ||
            saved.partIndex < 0 || saved.partIndex > parts.length ||
            (saved.partIndex < parts.length && !Number.isFinite(saved.deadline)) ||
            !Array.isArray(saved.picked)) return attempt;

        attempt.partIndex = saved.partIndex;
        const part = parts[attempt.partIndex];
        attempt.deadline = part ? saved.deadline : null;
        const unlocked = parts.slice(0, saved.partIndex + 1).flatMap(item => item.questions);
        const records = new Map(unlocked.map(index => [exam.records[index].id, exam.records[index]]));
        for (const entry of saved.picked) {
            if (!Array.isArray(entry)) continue;
            const [id, choice] = entry;
            if (records.get(id)?.choices.some(option => option.id === choice)) attempt.picked.set(id, choice);
        }
        attempt.current = part?.questions.includes(saved.current) ? saved.current : part?.questions[0] ?? 0;
        const ids = new Set(exam.records.map(record => record.id));
        if (Array.isArray(saved.played)) attempt.played = new Set(saved.played.filter(id => ids.has(id)));
        if (part?.listening && Number.isFinite(saved.audioStartedAt)) attempt.audioStartedAt = saved.audioStartedAt;
        return attempt;
    }

    function advance(attempt, now) {
        if (attempt.partIndex >= attempt.parts.length) return null;
        const part = attempt.parts[++attempt.partIndex];
        attempt.deadline = part ? now + part.minutes * 60_000 : null;
        attempt.audioStartedAt = null;
        if (part) attempt.current = part.questions[0];
        return part ?? null;
    }

    function secondsLeft(deadline, now) {
        return Math.max(0, Math.ceil((deadline - now) / 1000));
    }

    function summarize(records, marked) {
        const totals = { correct: 0, incorrect: 0, blank: 0, ungraded: 0 };
        const bySkill = new Map();
        const questions = records.map((record, index) => {
            const skill = skillOf(record);
            const result = marked.get(record.id);
            let outcome = 'ungraded';
            if (result?.correctChoice != null) {
                if (result.correct) outcome = 'correct';
                else outcome = result.choice === null ? 'blank' : 'incorrect';
            }
            if (!bySkill.has(skill)) bySkill.set(skill, { correct: 0, incorrect: 0, blank: 0, ungraded: 0 });
            bySkill.get(skill)[outcome]++;
            totals[outcome]++;
            return { skill, outcome, index };
        });
        return { totals, bySkill, questions };
    }

    return { skills, outcomes, skillOf, testParts, restoreAttempt, advance, secondsLeft, summarize };
})();

if (typeof module === 'object') module.exports = jlptSession;
