import { Mark } from '@tiptap/core';
export const fontSizes = [12, 14, 16, 18, 20, 24, 28, 32, 36, 48];
export const FontSize = Mark.create({
    name: 'fontSize',
    addAttributes() {
        return { size: {
            default: 16,
            parseHTML: el => fontSizes.includes(Number(el.getAttribute('data-font-size'))) ? Number(el.getAttribute('data-font-size')) : 16,
            renderHTML: attrs => ({ 'data-font-size': String(attrs.size) })
        } };
    },
    parseHTML() { return [{ tag: 'span[data-font-size]' }]; },
    renderHTML({ HTMLAttributes }) { return ['span', HTMLAttributes, 0]; },
    renderMarkdown(node, helpers) {
        const size = fontSizes.includes(Number(node.attrs?.size)) ? Number(node.attrs.size) : 16;
        return `<span data-font-size="${size}">${helpers.renderChildren(node)}</span>`;
    }
});
