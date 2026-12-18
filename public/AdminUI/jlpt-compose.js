// Pure helpers for the JLPT review editor: the stored text formats (★ slots, （　） blanks, underline offsets), deleting
// and restoring questions, and numbering gaps. Shared by jlpt-import.js and the node tests.
(root => {
    const blankSequence = /(?<![_★])(?:____|__★__|★)(?:[^\S\r\n]+(?:____|__★__|★)){3}(?![_★])/gu;
    const parenBlank = /([(（][^\S\r\n]*[)）])/u;
    const PAREN_BLANK = '（　　）';

    function convertStarSlot(prompt, forStorage) {
        return prompt.replace(blankSequence, blanks => {
            if (blanks.indexOf('★') === -1 || blanks.indexOf('★') !== blanks.lastIndexOf('★')) return blanks;
            return forStorage ? blanks.replace(/(?<!_)★(?!_)/u, '__★__') : blanks.replace('__★__', '★');
        });
    }

    // Underlines are [start, end) in code points. Text typed before or after a mark moves it; text typed inside drops it.
    function keepUnderlines(before, after, underlines) {
        if (!underlines?.length || before === after) return underlines;
        const oldChars = Array.from(before);
        const newChars = Array.from(after);
        let prefix = 0;
        let suffix = 0;
        while (prefix < Math.min(oldChars.length, newChars.length) && oldChars[prefix] === newChars[prefix]) prefix++;
        while (suffix < Math.min(oldChars.length, newChars.length) - prefix &&
            oldChars.at(-1 - suffix) === newChars.at(-1 - suffix)) suffix++;
        const delta = newChars.length - oldChars.length;
        return underlines.flatMap(([start, end]) => end <= prefix ? [[start, end]] :
            start >= oldChars.length - suffix ? [[start + delta, end + delta]] : []);
    }

    // The four answer slots of a 並べ替え question, in the stored form, with ★ on slot `position` (1–4).
    function starCluster(position) {
        const star = Math.min(4, Math.max(1, Number(position) || 3));
        return [1, 2, 3, 4].map(slot => slot === star ? '__★__' : '____').join(' ');
    }

    // A textarea selection is counted in UTF-16 units; stored offsets are code points.
    function codePoints(text, units) {
        return Array.from(text.slice(0, units)).length;
    }

    // The prompt field shows a bare ★ where the stored prompt has __★__. Map a code-point offset in the shown text to
    // the stored text by marking the spot and converting the whole text (a mark inside a slot group is left as is).
    function storageOffset(shown, offset) {
        const chars = Array.from(shown);
        const marked = convertStarSlot([...chars.slice(0, offset), '\u0000', ...chars.slice(offset)].join(''), true);
        const at = Array.from(marked).indexOf('\u0000');
        return at === -1 ? offset : at;
    }

    // Adds a mark over [start, end), or removes it when the whole span is already marked. Returns sorted, merged spans.
    function toggleUnderline(underlines, start, end, length) {
        const top = Math.max(length ?? 0, end, ...(underlines ?? []).map(([, stop]) => stop));
        const marked = new Uint8Array(top);
        for (const [from, to] of underlines ?? []) marked.fill(1, Math.max(0, from), Math.min(top, to));
        if (end <= start) return (underlines ?? []).map(span => [...span]);
        const covered = marked.subarray(start, end).every(Boolean);
        marked.fill(covered ? 0 : 1, start, end);
        const spans = [];
        for (let index = 0; index < top; index++) {
            if (!marked[index]) continue;
            if (spans.length && spans.at(-1)[1] === index) spans.at(-1)[1] = index + 1;
            else spans.push([index, index + 1]);
        }
        return spans;
    }

    // Splits text of `length` code points into runs with their marks (underline and/or bold may overlap).
    // Spans that are not [start, end) integers inside the text are ignored, as the test page does.
    function markSegments(length, underlines, bold) {
        const valid = spans => (Array.isArray(spans) ? spans : []).filter(span => Array.isArray(span) &&
            Number.isInteger(span[0]) && Number.isInteger(span[1]) && span[0] >= 0 && span[0] < span[1] && span[1] <= length);
        const marks = { underline: valid(underlines), bold: valid(bold) };
        const cuts = new Set([0, length]);
        for (const spans of Object.values(marks)) for (const [start, end] of spans) cuts.add(start).add(end);
        const points = [...cuts].sort((a, b) => a - b);
        const covers = (spans, at) => spans.some(([start, end]) => start <= at && at < end);
        const runs = [];
        for (let index = 0; index < points.length - 1; index++) {
            const [start, end] = [points[index], points[index + 1]];
            const run = { start, end, underline: covers(marks.underline, start), bold: covers(marks.bold, start) };
            const last = runs.at(-1);
            if (last && last.underline === run.underline && last.bold === run.bold) last.end = end;
            else runs.push(run);
        }
        return runs;
    }

    // The part of a page to show for a question: its box with room above and below for the neighbouring questions,
    // kept inside the page. Returns [left, top, right, bottom] in page pixels.
    function viewAround(box, width, height) {
        const padX = Math.round(width * 0.03);
        const padY = Math.round(Math.max(height * 0.06, (box[3] - box[1]) * 0.5));
        return [Math.max(0, box[0] - padX), Math.max(0, box[1] - padY), Math.min(width, box[2] + padX), Math.min(height, box[3] + padY)];
    }

    // Where the missing numbers sit in the list: before the question that comes after the hole, with the question
    // before it (same numbering run as numberGaps). Returns [{ index, previous, numbers }].
    function gapSlots(records) {
        const runOf = record => record.section === 'listening' ? `listening:${record.group}` :
            record.section ? `section:${record.section}` : `scope:${record.numberingScope}`;
        const present = new Map();
        for (const record of records) {
            if (!Number.isInteger(record.number) || record.number < 1) continue;
            if (!present.has(runOf(record))) present.set(runOf(record), new Set());
            present.get(runOf(record)).add(record.number);
        }
        const last = new Map();
        const slots = [];
        records.forEach((record, index) => {
            if (!Number.isInteger(record.number) || record.number < 1) return;
            const run = runOf(record);
            const previous = last.get(run);
            if (previous !== undefined && record.number > records[previous].number + 1) {
                const numbers = [];
                for (let number = records[previous].number + 1; number < record.number && numbers.length < 30; number++) {
                    if (!present.get(run).has(number)) numbers.push(number);
                }
                if (numbers.length) slots.push({ index, previous, numbers });
            }
            if (previous === undefined || record.number > records[previous].number) last.set(run, index);
        });
        return slots;
    }

    // Rescan comparison, part by part. sources: [{ key, label, record }], the current question first, then the merged
    // careful read, each recognizer's read and the AI read. For each part (prompt with its marks, each choice, the
    // pictures) the sources that read the same thing share one option; the merged read is preselected when it differs.
    const signature = (record, key) => {
        if (key === 'prompt') return JSON.stringify([record.prompt ?? '', record.promptUnderlines ?? [], record.promptBold ?? []]);
        if (key === 'figures') return record.figure || record.choiceFigure ? JSON.stringify([Boolean(record.figure), Boolean(record.choiceFigure)]) : null;
        const choice = record.choices?.[Number(key.slice(7))];
        return choice ? JSON.stringify([choice.text ?? '', choice.underlines ?? [], choice.bold ?? [], choice.presentation ?? null]) : null;
    };

    function partOptions(sources) {
        const [current, preferred] = sources;
        const count = Math.max(...sources.map(source => source.record.choices?.length ?? 0));
        const keys = ['prompt', ...Array.from({ length: count }, (_, index) => `choice-${index}`)];
        if (sources.slice(1).some(source => source.record.figure || source.record.choiceFigure)) keys.push('figures');
        return keys.map(key => {
            const options = [];
            for (const source of sources) {
                const value = signature(source.record, key);
                if (value === null && source !== current) continue;
                const same = options.find(option => option.value === value);
                if (same) same.labels.push(source.label);
                else options.push({ value, sourceKey: source.key, labels: [source.label], isCurrent: source === current });
            }
            const label = key === 'prompt' ? 'Nội dung câu' : key === 'figures' ? 'Hình trong đề' : `Lựa chọn ${Number(key.slice(7)) + 1}`;
            const preferredOption = preferred && options.find(option => option.sourceKey === preferred.key);
            const selected = preferredOption && !preferredOption.isCurrent ? preferredOption.sourceKey : current.key;
            return { key, label, differs: options.length > 1, selected,
                options: options.map(({ value, ...option }) => option) };
        });
    }

    function applyParts(record, candidate, keys) {
        const picked = new Set(keys);
        if (picked.has('prompt')) {
            record.prompt = candidate.prompt;
            for (const field of ['promptUnderlines', 'promptBold']) {
                if (candidate[field]) record[field] = candidate[field];
                else delete record[field];
            }
        }
        candidate.choices.forEach((choice, index) => {
            if (picked.has(`choice-${index}`)) record.choices[index] = { ...choice, id: index + 1 };
        });
        if (picked.has('figures')) {
            for (const field of ['figure', 'choiceFigure']) {
                if (candidate[field]) record[field] = candidate[field];
            }
        }
        if (record.correctChoice > record.choices.length) record.correctChoice = null;
        return record;
    }

    // What stands between the exam and the learners. 'block' items keep it private (the server checks them again);
    // 'warn' items only need a confirmation. `filter` names the question-list filter that shows the questions.
    // Empty hand-made drafts are not saved, so they are left out.
    // hasClip: whether a question has its own recording (the page also counts clips not yet uploaded).
    function publishChecks(records, { hasListening = false, hasAudio = false, conflicts = 0, hasClip = record => Boolean(record.audio) } = {}) {
        const filled = records.filter(record => !(record.addedManually && !record.prompt?.trim() &&
            record.choices.every(choice => !choice.text?.trim())));
        const seen = new Map();
        for (const record of filled) {
            if (record.number == null) continue;
            const key = `${record.numberingScope}|${record.group}|${record.number}`;
            seen.set(key, (seen.get(key) ?? 0) + 1);
        }
        const duplicates = filled.filter(record => record.number != null &&
            seen.get(`${record.numberingScope}|${record.group}|${record.number}`) > 1).length;
        const listening = filled.filter(record => record.requiresAudio || record.section === 'listening');
        const withoutClip = listening.filter(record => !hasClip(record)).length;
        const gaps = gapSlots(filled).reduce((total, slot) => total + slot.numbers.length, 0);
        const checks = [
            { key: 'missing', level: 'block', count: filled.filter(record => !record.correctChoice).length,
                label: count => `${count} câu thiếu đáp án`, filter: 'missing' },
            { key: 'duplicate', level: 'block', count: duplicates, label: count => `${count} câu trùng số trong cùng nhóm`, filter: 'duplicate' },
            { key: 'audio', level: 'block', count: hasListening && !hasAudio ? (listening.length ? withoutClip : 1) : 0,
                label: count => `${count} câu Nghe hiểu chưa có tệp nghe`, filter: 'audio' },
            { key: 'review', level: 'warn', count: filled.filter(record => record.reviewStatus !== 'reviewed').length,
                label: count => `${count} câu chưa duyệt`, filter: 'review' },
            { key: 'gaps', level: 'warn', count: gaps, label: count => `${count} số câu bị hổng`, filter: 'gaps' },
            { key: 'conflicts', level: 'warn', count: conflicts, label: count => `${count} mục đáp án mâu thuẫn trong tệp gốc`, filter: null }
        ];
        return checks.filter(check => check.count > 0).map(check => ({ ...check, label: check.label(check.count) }));
    }

    // Takes questions out of a scan result. Their answers go with them; a passage goes when no remaining question uses it.
    // Returns what restoreRecords needs to put everything back exactly.
    function removeRecords(result, indices) {
        const order = [...new Set(indices)].filter(index => result.records[index]).sort((a, b) => a - b);
        const removed = order.map(index => ({ index, record: result.records[index] }));
        for (const { index } of [...removed].reverse()) result.records.splice(index, 1);
        const used = new Set(result.records.map(record => record.passageId).filter(id => id != null));
        const dropped = new Set(removed.map(({ record }) => record.passageId).filter(id => id != null && !used.has(id)));
        const passages = [];
        if (dropped.size && result.passages) {
            result.passages = result.passages.filter((passage, index) => {
                if (!dropped.has(passage.id)) return true;
                passages.push({ index, passage });
                return false;
            });
        }
        // Answers read from the source document are counted in autoReport; an attached key's are not.
        const applied = removed.filter(({ record }) => record.correctChoice && record.answerSource &&
            record.answerSource.source !== 'attachment').length;
        if (result.autoReport?.applied) result.autoReport.applied = Math.max(0, result.autoReport.applied - applied);
        return { removed, passages, applied };
    }

    function restoreRecords(result, { removed, passages, applied }) {
        if (passages.length) {
            result.passages ??= [];
            for (const { index, passage } of passages) result.passages.splice(index, 0, passage);
        }
        for (const { index, record } of removed) result.records.splice(index, 0, record);
        if (applied && result.autoReport) result.autoReport.applied = (result.autoReport.applied || 0) + applied;
    }

    // Numbers missing inside each numbering run: a paper section counts on across its 問題 groups, the listening part
    // starts again in every group, and questions without a section fall back to their scan's numbering scope.
    function numberGaps(records) {
        const runs = new Map();
        for (const record of records) {
            if (!Number.isInteger(record.number) || record.number < 1) continue;
            const key = record.section === 'listening' ? `listening:${record.group}` :
                record.section ? `section:${record.section}` : `scope:${record.numberingScope}`;
            if (!runs.has(key)) runs.set(key, { section: record.section ?? null, numbers: new Set() });
            runs.get(key).numbers.add(record.number);
        }
        const gaps = [];
        for (const { section, numbers } of runs.values()) {
            const sorted = [...numbers].sort((a, b) => a - b);
            const missing = [];
            for (let number = sorted[0]; number < sorted.at(-1) && missing.length < 30; number++) {
                if (!numbers.has(number)) missing.push(number);
            }
            if (missing.length) gaps.push({ section, missing });
        }
        return gaps;
    }

    // The order the list should have: paper part (unknown part first, hand-added questions with no part last), then 問題,
    // then question number; anything without a group or number stays after its numbered neighbours, ties keep their order.
    // Returns the old indices in the new order.
    const PART_ORDER = { vocabulary: 1, grammar: 2, reading: 3, listening: 4 };
    function sortedOrder(records) {
        const part = record => PART_ORDER[record.section] ?? (record.addedManually ? 9 : 0);
        const num = value => (Number.isInteger(value) ? value : Infinity);
        return records.map((record, index) => index).sort((a, b) =>
            part(records[a]) - part(records[b]) || num(records[a].group) - num(records[b].group) ||
            num(records[a].number) - num(records[b].number) || a - b);
    }

    // The listening part of each level, Mondai by Mondai. `choices` marks a Mondai whose choices are only read out
    // (nothing to scan); `picture` one that prints only a picture. jlpt.jp names the item types but not the counts, so
    // these follow recent papers (N3: 6/6/3/4/9 in the 24 sessions 2010–2022, 8 in Mondai 5 in 2011); a paper with more
    // questions still gets them from its clips. For N1 and N2, Mondai 5 lists only 統合理解 1–2: question 3 is printed.
    const LISTENING = {
        N1: [{ group: 1, count: 5 }, { group: 2, count: 6 }, { group: 3, count: 5, choices: 4 }, { group: 4, count: 11, choices: 3 },
            { group: 5, count: 2, choices: 4 }],
        N2: [{ group: 1, count: 5 }, { group: 2, count: 6 }, { group: 3, count: 5, choices: 4 }, { group: 4, count: 12, choices: 3 },
            { group: 5, count: 2, choices: 4 }],
        N3: [{ group: 1, count: 6 }, { group: 2, count: 6 }, { group: 3, count: 3, choices: 4 },
            { group: 4, count: 4, choices: 3, picture: true }, { group: 5, count: 9, choices: 3 }],
        N4: [{ group: 1, count: 8 }, { group: 2, count: 7 }, { group: 3, count: 5, choices: 3, picture: true }, { group: 4, count: 8, choices: 3 }],
        N5: [{ group: 1, count: 7 }, { group: 2, count: 6 }, { group: 3, count: 5, choices: 3, picture: true }, { group: 4, count: 6, choices: 3 }]
    };
    const listeningMondai = (level, group) => LISTENING[level]?.find(item => item.group === group);

    // The read-out questions of a level that the records do not have yet: { group, number, choices, picture }.
    function missingReadOut(records, level) {
        const have = new Set(records.filter(record => record.section === 'listening' || record.requiresAudio)
            .map(record => `${record.group}|${record.number}`));
        return (LISTENING[level] ?? []).filter(mondai => mondai.choices).flatMap(({ group, count, choices, picture }) =>
            Array.from({ length: count }, (_, index) => ({ group, number: index + 1, choices, picture: Boolean(picture) })))
            .filter(question => !have.has(`${question.group}|${question.number}`));
    }

    const api = { sortedOrder, LISTENING, listeningMondai, missingReadOut, blankSequence, parenBlank, PAREN_BLANK, convertStarSlot, keepUnderlines, starCluster, codePoints,
        storageOffset, toggleUnderline, markSegments, viewAround, gapSlots, partOptions, applyParts, publishChecks, removeRecords,
        restoreRecords, numberGaps };
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.JlptCompose = api;
})(globalThis);
