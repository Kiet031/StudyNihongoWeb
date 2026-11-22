const test = require('node:test');
const assert = require('node:assert/strict');
const { renderSafeMarkdown, safeHref } = require('../public/AIUI/safeMarkdown');

function fakeDocument() {
    const doc = { baseURI: 'https://example.test/AIUI/aiChat.html' };
    function element(tagName) {
        return {
            tagName,
            ownerDocument: doc,
            children: [],
            appendChild(child) { this.children.push(child); return child; },
            replaceChildren(...children) { this.children = children; }
        };
    }
    doc.createElement = element;
    doc.createTextNode = (text) => ({ tagName: '#text', text });
    return doc;
}

function walk(node) {
    return [node, ...(node.children || []).flatMap(walk)];
}

test('AI Markdown renderer keeps formatting while refusing raw HTML and unsafe links', () => {
    const doc = fakeDocument();
    const container = doc.createElement('div');
    const lexer = { lexer: () => [
        { type: 'heading', depth: 2, tokens: [{ type: 'text', text: 'Bài học' }] },
        { type: 'paragraph', tokens: [
            { type: 'strong', tokens: [{ type: 'text', text: '家族' }] },
            { type: 'text', text: ' nghĩa là gia đình.' },
            { type: 'link', href: 'javascript:alert(1)', tokens: [{ type: 'text', text: 'độc hại' }] },
            { type: 'link', href: '/FlashCard/flashcard.html', tokens: [{ type: 'text', text: 'Học thẻ' }] }
        ] },
        { type: 'html', text: '<img src=x onerror=alert(1)><script>alert(1)</script>' },
        { type: 'list', ordered: false, items: [
            { tokens: [{ type: 'text', text: 'Ví dụ' }] }
        ] }
    ] };
    renderSafeMarkdown(container, 'ignored by fake lexer', lexer);
    const nodes = walk(container);
    assert.equal(nodes.some((node) => ['img', 'script', 'svg'].includes(node.tagName)), false);
    assert.equal(nodes.some((node) => node.tagName === 'h2'), true);
    assert.equal(nodes.some((node) => node.tagName === 'strong'), true);
    assert.equal(nodes.some((node) => node.tagName === 'ul'), true);
    assert.equal(nodes.filter((node) => node.tagName === 'a').length, 1);
    assert.equal(nodes.find((node) => node.tagName === 'a').rel, 'noopener noreferrer');
    assert.equal(nodes.some((node) => node.tagName === '#text' && node.text.includes('<script>')), true);
});

test('unsafe URL schemes cannot become clickable links', () => {
    assert.equal(safeHref('javascript:alert(1)', 'https://example.test/'), null);
    assert.equal(safeHref('data:text/html,evil', 'https://example.test/'), null);
    assert.equal(safeHref('/FlashCard/flashcard.html', 'https://example.test/'),
        'https://example.test/FlashCard/flashcard.html');
});

test('Markdown lexer failures fall back to plain text', () => {
    const doc = fakeDocument();
    const container = doc.createElement('div');
    renderSafeMarkdown(container, '<script>alert(1)</script>', { lexer() { throw new Error('broken CDN'); } });
    assert.deepEqual(walk(container).map((node) => node.tagName), ['div', '#text']);
    assert.equal(container.children[0].text, '<script>alert(1)</script>');
});
