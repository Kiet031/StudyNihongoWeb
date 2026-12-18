((root) => {
    function readingGroupOffset(records, series) {
        const groups = new Map();
        records.filter(record => record.section === 'reading').forEach(record => {
            groups.set(record.group, (groups.get(record.group) || 0) + 1);
        });
        const keys = series.filter(entry => entry.section === 'reading');
        return groups.size === 4 && keys.length === 4 &&
            [1, 2, 3, 4].every(group => keys.some(entry =>
                entry.group === group && groups.get(group + 3) === entry.choices.length)) ? 3 : 0;
    }

    function assignAnswerKey(records, key, { scope, filename, source = 'embedded' } = {}) {
        const numbered = key.entries || [];
        const series = key.series || [];
        const report = { recognized: numbered.length + series.reduce((count, item) => count + item.choices.length, 0),
            applied: 0, confirmed: 0, unresolved: 0, conflicts: 0 };
        const plans = new Map();
        const matchesScope = (record, entry) => {
            const section = entry.section || scope;
            return (!section || record.section === section) && (!entry.group || record.group === entry.group) &&
                (!entry.day || record.day === entry.day);
        };
        function plan(record, entry) {
            if (!record || !record.choices.some(choice => choice.id === entry.choice)) {
                report.unresolved++;
                return;
            }
            const proposals = plans.get(record) || [];
            proposals.push(entry);
            plans.set(record, proposals);
        }
        for (const entry of numbered) {
            const matched = records.filter(record => record.number === entry.number && matchesScope(record, entry));
            const candidate = matched.length === 1 ? matched[0] : null;
            const uncertainNumber = candidate?.reviewFlags?.includes('check_number') &&
                candidate.printedNumber !== candidate.number;
            plan(uncertainNumber ? null : candidate, entry);
        }
        const offset = readingGroupOffset(records, series);
        for (const entry of series) {
            if ((!entry.section && !scope) || !entry.group) {
                report.unresolved += entry.choices.length;
                continue;
            }
            const scoped = { ...entry, group: entry.group + (entry.section === 'reading' ? offset : 0) };
            const matched = records.filter(record => matchesScope(record, scoped));
            // A sequence can only use the order printed in the exam when the whole group is present.
            if (matched.length !== entry.choices.length || matched.some(record => !record.sourceBox)) {
                report.unresolved += entry.choices.length;
                continue;
            }
            matched.sort((a, b) => a.page - b.page || a.sourceBox[1] - b.sourceBox[1] || a.sourceBox[0] - b.sourceBox[0]);
            matched.forEach((record, index) => plan(record, { ...entry, choice: entry.choices[index] }));
        }
        for (const [record, entries] of plans) {
            const first = entries[0];
            if (entries.some(entry => entry.choice !== first.choice) || (record.correctChoice && record.correctChoice !== first.choice)) {
                report.conflicts += entries.length;
            } else if (record.correctChoice) {
                report.confirmed += entries.length;
            } else {
                record.correctChoice = first.choice;
                record.answerSource = { source, filename, page: first.page ?? null, box: first.box ?? null };
                record.reviewFlags = (record.reviewFlags || []).filter(flag => flag !== 'missing_answer');
                record.edited = source === 'attachment';
                report.applied++;
                report.confirmed += entries.length - 1;
            }
        }
        return report;
    }

    if (typeof module === 'object' && module.exports) module.exports = { assignAnswerKey };
    else root.assignJlptAnswerKey = assignAnswerKey;
})(globalThis);
