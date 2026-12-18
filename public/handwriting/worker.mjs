import { createRecognizer, readPatterns } from './recognizer.mjs';

const model = fetch(new URL('./patterns-a9214105.bin', import.meta.url))
    .then(response => {
        if (!response.ok) throw new Error('Handwriting data could not be loaded');
        return response.arrayBuffer();
    })
    .then(buffer => createRecognizer(readPatterns(buffer)));

model.then(() => self.postMessage({ type: 'ready' }), () => self.postMessage({ type: 'unavailable' }));

self.addEventListener('message', async ({ data }) => {
    try {
        const recognize = await model;
        const candidates = recognize(data.strokes, data.script);
        self.postMessage({ type: 'candidates', revision: data.revision, candidates });
    } catch {
        self.postMessage({ type: 'unavailable' });
    }
});
