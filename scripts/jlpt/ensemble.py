"""Careful region rescan: the same region read with each line recognizer, merged part by part.

Each run is (label, records). For the prompt and each choice the text most runs agree on wins, then the cleaner one;
every run's version is kept as an alternative the admin can pick instead."""
import copy
import re

JAPANESE = re.compile(r'[぀-ヿ㐀-鿿]')
GARBAGE = re.compile(r'\d{3,}|[%$#=]|(.)\1{3,}')
LEFTOVER_MARKER = re.compile(r'(?<![0-9])[1-4]\s*[.．、]')


def quality(text, choice=False):
    """How much a read looks like real exam text: Japanese, no runs of digits or repeats, no merged choice markers."""
    text = (text or '').strip()
    if not text:
        return -5.0
    score = 2 * len(JAPANESE.findall(text)) / len(text)
    if GARBAGE.search(text):
        score -= 3
    if choice and LEFTOVER_MARKER.search(text):
        score -= 2   # "よかった3.見つかった": two choices read as one
    if choice and len(text) > 40:
        score -= 1
    return score


def choose(candidates, choice=False):
    """candidates: [(label, text)] in run order. Most agreement first, then quality, then the earlier run."""
    texts = [text.strip() for _, text in candidates]
    def rank(item):
        index, (_, text) = item
        return (texts.count(text.strip()) if text.strip() else 0, quality(text, choice), -index)
    return max(enumerate(candidates), key=rank)[0]


def matching(records, record, index):
    if len(records) > index and records[index].get('number') == record.get('number'):
        return records[index]
    return next((other for other in records if other.get('number') is not None and other.get('number') == record.get('number')),
                records[index] if len(records) > index else None)


def merge_runs(runs):
    """runs: [(label, records)], the first run the default one. Returns its records, each part taken from the best run,
    with 'alternatives': one version per run."""
    base_label, base = runs[0]
    merged = []
    for index, record in enumerate(base):
        versions = [(label, matching(records, record, index)) for label, records in runs]
        versions = [(label, other) for label, other in versions if other]
        best = copy.deepcopy(record)
        pick = choose([(label, other.get('prompt', '')) for label, other in versions])
        source = versions[pick][1]
        best['prompt'] = source.get('prompt', '')
        if source.get('promptUnderlines'):
            best['promptUnderlines'] = copy.deepcopy(source['promptUnderlines'])
        else:
            best.pop('promptUnderlines', None)
        # Choices printed together are read well or badly together: take the whole set from the run whose set is
        # cleanest and most agreed on (two runs can be the same model, so a per-choice vote would be skewed),
        # and fill only an empty choice from the best other read.
        sets = [tuple((choice.get('text') or '').strip() for choice in other['choices']) for _, other in versions]
        best_run = max(range(len(versions)), key=lambda run: (
            sum(quality(text, True) for text in sets[run]) + sets.count(sets[run]), -run))
        chosen = versions[best_run][1]
        for position in range(len(best['choices'])):
            if position < len(chosen['choices']):
                best['choices'][position] = copy.deepcopy(chosen['choices'][position])
            if not (best['choices'][position].get('text') or '').strip():
                options = [(label, other['choices'][position].get('text', '') if position < len(other['choices']) else '')
                           for label, other in versions]
                fill = versions[choose(options, choice=True)][1]
                if position < len(fill['choices']):
                    best['choices'][position] = copy.deepcopy(fill['choices'][position])
        if all(choice.get('text') or choice.get('presentation') for choice in best['choices']):
            best['reviewFlags'] = [flag for flag in best.get('reviewFlags', []) if flag != 'check_choices']
        best['alternatives'] = [{'label': label, 'prompt': other.get('prompt', ''),
                                 'promptUnderlines': other.get('promptUnderlines'),
                                 'choices': [{'id': choice['id'], 'text': choice.get('text', ''),
                                              'underlines': choice.get('underlines'),
                                              **({'presentation': choice['presentation']} if choice.get('presentation') else {})}
                                             for choice in other['choices']]}
                                for label, other in versions]
        merged.append(best)
    return merged
