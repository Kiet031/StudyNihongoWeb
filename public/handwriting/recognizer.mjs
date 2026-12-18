import { KanjiCanvas } from './kanjicanvas-core.mjs';

const MAX_STROKES = 32;
const SHAPE_SIZE = 256;
const FEATURE_INTERVAL = 20;
const COARSE_LIMIT = 100;
const SMALL_KANA = new Map(Array.from('あぁいぃうぅえぇおぉつっやゃゆゅよょわゎかゕけゖアァイィウゥエェオォツッヤャユュヨョワヮカヵケヶ')
    .flatMap((char, index, chars) => index % 2 === 0 ? [[char, chars[index + 1]]] : []));

function evenPoints(stroke) {
    const result = [stroke[0]];
    const interval = 0.012;
    let remaining = interval;
    let previous = stroke[0];
    for (const point of stroke.slice(1)) {
        const dx = point[0] - previous[0];
        const dy = point[1] - previous[1];
        const distance = Math.hypot(dx, dy);
        for (; remaining <= distance; remaining += interval) {
            const ratio = remaining / distance;
            result.push([previous[0] + ratio * dx, previous[1] + ratio * dy]);
        }
        remaining -= distance;
        previous = point;
    }
    if (interval - remaining >= interval / 2) result.push(previous);
    return result;
}

export function strokeFeatures(strokes) {
    if (!strokes.length || strokes.length > MAX_STROKES || strokes.some(stroke =>
        !stroke.length || stroke.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1))) return [];
    const samples = strokes.map(evenPoints);
    const allPoints = samples.flat();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let sumX = 0;
    let sumY = 0;
    let points = 0;
    for (const [x, y] of allPoints) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
        sumX += x;
        sumY += y;
        points++;
    }
    const width = maxX - minX;
    const height = maxY - minY;
    const extent = Math.max(width, height);
    if (extent < 0.016 || !Number.isFinite(extent)) return [];
    const centerX = sumX / points;
    const centerY = sumY / points;
    let varianceX = 0;
    let varianceY = 0;
    for (const [x, y] of allPoints) {
        varianceX += (x - centerX) ** 2;
        varianceY += (y - centerY) ** 2;
    }
    const aspect = Math.sqrt(Math.sin(Math.PI * Math.min(width, height) / (2 * extent)));
    const shapeWidth = SHAPE_SIZE * (width < height ? aspect : 1);
    const shapeHeight = SHAPE_SIZE * (height < width ? aspect : 1);
    const scaleX = varianceX ? shapeWidth / (4 * Math.sqrt(varianceX / points)) : 0;
    const scaleY = varianceY ? shapeHeight / (4 * Math.sqrt(varianceY / points)) : 0;
    const normalized = samples.map(stroke => stroke.map(([x, y]) =>
        [SHAPE_SIZE / 2 + scaleX * (x - centerX), SHAPE_SIZE / 2 + scaleY * (y - centerY)]));
    return KanjiCanvas.extractFeatures(normalized, FEATURE_INTERVAL);
}

export function scriptOf(char) {
    if (/\p{Script=Hiragana}/u.test(char)) return 'hiragana';
    if (char === 'ー' || /\p{Script=Katakana}/u.test(char)) return 'katakana';
    return 'kanji';
}

export function readPatterns(buffer) {
    const data = new DataView(buffer);
    if (data.byteLength < 6 || data.getUint32(0) !== 0x4e485231) throw new Error('Invalid handwriting data');
    const count = data.getUint16(4, true);
    const patterns = [];
    let offset = 6;
    for (let i = 0; i < count; i++) {
        const char = String.fromCharCode(data.getUint16(offset, true));
        const strokeCount = data.getUint8(offset + 2);
        offset += 3;
        const strokes = [];
        for (let j = 0; j < strokeCount; j++) {
            const pointCount = data.getUint8(offset++);
            const points = [];
            for (let k = 0; k < pointCount; k++) {
                const x = data.getUint8(offset++) * 2.125 - 96;
                const y = data.getUint8(offset++) * 2.125 - 96;
                points.push([x, y]);
            }
            strokes.push(points);
        }
        patterns.push({ char, strokes, script: scriptOf(char) });
    }
    if (offset !== buffer.byteLength || !patterns.length) throw new Error('Invalid handwriting data length');
    return patterns;
}

function pointDistance(source, target) {
    let total = 0;
    for (const [x, y] of source) {
        // Cap outliers so a pen movement joining two strokes does not dominate.
        let best = 60 ** 2;
        for (const [tx, ty] of target) {
            const distance = (x - tx) ** 2 + (y - ty) ** 2;
            if (distance < best) best = distance;
        }
        total += Math.sqrt(best);
    }
    return total / source.length;
}

export function createRecognizer(patterns) {
    const buckets = new Map();
    for (const pattern of patterns) {
        const count = pattern.strokes.length;
        if (!buckets.has(count)) buckets.set(count, []);
        buckets.get(count).push({ ...pattern, points: pattern.strokes.flat() });
    }
    return (strokes, script = 'all') => {
        const input = strokeFeatures(strokes);
        if (!input.length) return [];
        const inputPoints = input.flat();
        const candidates = [];
        for (let count = Math.max(1, input.length - 1); count <= input.length + 2; count++) {
            for (const pattern of buckets.get(count) || []) {
                if (script !== 'all' && pattern.script !== script) continue;
                const reference = pattern.strokes;
                const distance = KanjiCanvas.endPointDistance;
                const pairs = KanjiCanvas.getMap(reference, input, distance);
                const map = KanjiCanvas.completeMap(reference, input, distance, pairs);
                const score = KanjiCanvas.computeDistance(reference, input, distance, map) / Math.min(count, input.length);
                candidates.push({ pattern, score: score + 4 * Math.abs(count - input.length) });
            }
        }
        candidates.sort((left, right) => left.score - right.score);
        const results = candidates.slice(0, COARSE_LIMIT).map(({ pattern }) => {
            const reference = pattern.strokes;
            const pairs = KanjiCanvas.getMap(reference, input, KanjiCanvas.initialDistance);
            const map = KanjiCanvas.completeMap(reference, input, KanjiCanvas.wholeWholeDistance, pairs);
            const score = KanjiCanvas.computeWholeDistanceWeighted(reference, input, map) / Math.min(reference.length, input.length);
            const shape = (pointDistance(inputPoints, pattern.points) + pointDistance(pattern.points, inputPoints)) / 2;
            return { char: pattern.char, score: 0.6 * score + shape + 4 * Math.abs(reference.length - input.length) };
        }).filter(entry => Number.isFinite(entry.score));
        results.sort((left, right) => left.score - right.score);
        const characters = [...new Set(results.map(entry => entry.char))].slice(0, 10);
        // An isolated small kana can have the same shape as its full-size form.
        const small = characters.slice(0, 3).map(char => SMALL_KANA.get(char)).filter(char => char && !characters.includes(char));
        return characters.slice(0, 10 - small.length).concat(small);
    };
}
