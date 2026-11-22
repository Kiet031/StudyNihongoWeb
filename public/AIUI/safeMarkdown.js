// Render Markdown tokens as DOM nodes. Model text and raw HTML never enter innerHTML.
(function (root) {
    function appendText(parent, value, doc) {
        parent.appendChild(doc.createTextNode(String(value ?? '')));
    }

    function safeHref(value, baseURI) {
        if (typeof value !== 'string' || !value.trim()) return null;
        try {
            const parsed = new URL(value, baseURI);
            return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
        } catch {
            return null;
        }
    }

    function appendInline(parent, tokens, doc) {
        for (const token of tokens || []) {
            if (!token || typeof token !== 'object') continue;
            if (token.type === 'strong' || token.type === 'em' || token.type === 'del') {
                const element = doc.createElement(token.type === 'del' ? 's' : token.type);
                appendInline(element, token.tokens, doc);
                parent.appendChild(element);
            } else if (token.type === 'codespan') {
                const code = doc.createElement('code');
                appendText(code, token.text, doc);
                parent.appendChild(code);
            } else if (token.type === 'br') {
                parent.appendChild(doc.createElement('br'));
            } else if (token.type === 'link') {
                const href = safeHref(token.href, doc.baseURI);
                const link = doc.createElement(href ? 'a' : 'span');
                if (href) {
                    link.href = href;
                    link.target = '_blank';
                    link.rel = 'noopener noreferrer';
                }
                appendInline(link, token.tokens, doc);
                parent.appendChild(link);
            } else if (token.type === 'image') {
                appendText(parent, token.text || '', doc);
            } else if (token.tokens && token.type === 'text') {
                appendInline(parent, token.tokens, doc);
            } else {
                appendText(parent, token.text ?? token.raw ?? '', doc);
            }
        }
    }

    function appendBlocks(parent, tokens, doc) {
        for (const token of tokens || []) {
            if (!token || typeof token !== 'object' || token.type === 'space') continue;
            let element;
            if (token.type === 'paragraph' || token.type === 'text') {
                element = doc.createElement('p');
                appendInline(element, token.tokens || [token], doc);
            } else if (token.type === 'heading') {
                element = doc.createElement(`h${Math.min(Math.max(Number(token.depth) || 1, 1), 6)}`);
                appendInline(element, token.tokens || [token], doc);
            } else if (token.type === 'code') {
                element = doc.createElement('pre');
                const code = doc.createElement('code');
                appendText(code, token.text, doc);
                element.appendChild(code);
            } else if (token.type === 'list') {
                element = doc.createElement(token.ordered ? 'ol' : 'ul');
                for (const item of token.items || []) {
                    const listItem = doc.createElement('li');
                    appendBlocks(listItem, item.tokens || [], doc);
                    element.appendChild(listItem);
                }
            } else if (token.type === 'blockquote') {
                element = doc.createElement('blockquote');
                appendBlocks(element, token.tokens, doc);
            } else if (token.type === 'hr') {
                element = doc.createElement('hr');
            } else if (token.type === 'table') {
                element = doc.createElement('table');
                const header = doc.createElement('thead');
                const headerRow = doc.createElement('tr');
                for (const cell of token.header || []) {
                    const th = doc.createElement('th');
                    appendInline(th, cell.tokens || [{ type: 'text', text: cell.text }], doc);
                    headerRow.appendChild(th);
                }
                header.appendChild(headerRow);
                element.appendChild(header);
                const body = doc.createElement('tbody');
                for (const row of token.rows || []) {
                    const tr = doc.createElement('tr');
                    for (const cell of row) {
                        const td = doc.createElement('td');
                        appendInline(td, cell.tokens || [{ type: 'text', text: cell.text }], doc);
                        tr.appendChild(td);
                    }
                    body.appendChild(tr);
                }
                element.appendChild(body);
            } else {
                // Raw HTML and unsupported tokens are visible as text, never parsed.
                element = doc.createElement('p');
                appendText(element, token.text ?? token.raw ?? '', doc);
            }
            parent.appendChild(element);
        }
    }

    function renderSafeMarkdown(container, value, lexer = root.marked) {
        const doc = container.ownerDocument;
        const text = String(value ?? '');
        container.replaceChildren();
        if (!lexer || typeof lexer.lexer !== 'function') {
            appendText(container, text, doc);
            return;
        }
        try {
            appendBlocks(container, lexer.lexer(text), doc);
        } catch {
            container.replaceChildren();
            appendText(container, text, doc);
        }
    }

    root.renderSafeMarkdown = renderSafeMarkdown;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { renderSafeMarkdown, safeHref };
    }
})(typeof window === 'undefined' ? globalThis : window);
