import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { Extension, Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import Image from '@tiptap/extension-image';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { createLowlight } from 'lowlight';
import { languages } from './languages';
import { FontSize } from './font-size';
import { Markdown } from '@tiptap/markdown';

const previewKey = new PluginKey('fontSizePreview');
const FontSizePreview = Extension.create({
    name: 'fontSizePreview',
    addCommands() { return { previewFontSize: size => ({ tr, dispatch }) => { if (dispatch) dispatch(tr.setMeta(previewKey, size).setMeta('addToHistory', false)); return true; } }; },
    addProseMirrorPlugins() { return [new Plugin({
        key: previewKey,
        state: {
            init: () => DecorationSet.empty,
            apply(tr, value) {
                const size = tr.getMeta(previewKey);
                if (size === null || tr.docChanged || tr.selectionSet) return DecorationSet.empty;
                if (size === undefined) return value;
                const { from, to } = tr.selection;
                if (from === to || ![12,14,16,18,20,24,28,32,36,48].includes(size)) return DecorationSet.empty;
                return DecorationSet.create(tr.doc, [Decoration.inline(from, to, { class: 'font-size-preview', style: `font-size:${size}px !important` })]);
            }
        },
        props: { decorations(state) { return previewKey.getState(state); } }
    })]; }
});

const formatPreviewKey = new PluginKey('formatPreview');
const FormatPreview = Extension.create({
    name: 'formatPreview',
    addCommands() { return { previewFormat: format => ({ tr, dispatch }) => { if (dispatch) dispatch(tr.setMeta(formatPreviewKey, format).setMeta('addToHistory', false)); return true; } }; },
    addProseMirrorPlugins() { return [new Plugin({
        key: formatPreviewKey,
        state: { init: () => DecorationSet.empty, apply(tr, value) {
            const format = tr.getMeta(formatPreviewKey);
            if (format === null || tr.docChanged || tr.selectionSet) return DecorationSet.empty;
            if (format === undefined) return value;
            const styles = { bold: 'font-weight:700!important', italic: 'font-style:italic!important', strike: 'text-decoration:line-through!important', code: 'font-family:monospace!important;background:#9571ab33;border-radius:4px' };
            const { from, to } = tr.selection;
            if (styles[format] && from < to) return DecorationSet.create(tr.doc, [Decoration.inline(from, to, { class: 'format-preview', style: styles[format] })]);
            if (/^(paragraph|[1-4])$/.test(String(format))) {
                const sizes = { paragraph: 16, 1: 32, 2: 26, 3: 22, 4: 18 }, decorations = [];
                tr.doc.nodesBetween(from, to, (node, pos) => {
                    if (node.type.name === 'paragraph' || node.type.name === 'heading') {
                        decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: 'format-preview', style: `font-size:${sizes[format]}px!important;font-weight:${format === 'paragraph' ? 400 : 700}!important;line-height:1.5!important` }));
                        return false;
                    }
                });
                return DecorationSet.create(tr.doc, decorations);
            }
            return DecorationSet.empty;
        } },
        props: { decorations(state) { return formatPreviewKey.getState(state); } }
    })]; }
});

const lowlight = createLowlight(languages);
const highlight = lowlight.highlight.bind(lowlight);
const highlightAuto = lowlight.highlightAuto.bind(lowlight);
lowlight.highlight = (language, text, options) => highlight(text.length > 50000 ? 'plaintext' : language, text, options);
lowlight.highlightAuto = (text, options) => text.length > 50000 ? highlight('plaintext', text) : highlightAuto(text, { ...options, subset: ['javascript', 'python', 'bash', 'json', 'css', 'xml'] });

window.SFMBVisualEditor = {
    create({ element, onUpdate, onSelectionUpdate, upload }) {
        return new Editor({
            element,
            extensions: [
                StarterKit.configure({
                    heading: { levels: [1, 2, 3, 4, 5, 6] },
                    underline: false,
                    codeBlock: false,
                    link: { openOnClick: false, protocols: ['mailto'], HTMLAttributes: { rel: 'noopener noreferrer' } }
                }),
                FontSize, FontSizePreview, FormatPreview,
                CodeBlockLowlight.configure({ lowlight, defaultLanguage: 'plaintext' }),
                TableKit.configure({ table: { resizable: false } }),
                Image.configure({ allowBase64: false }),
                Markdown.configure({ markedOptions: { gfm: true, breaks: true } })
            ],
            // No Markdown shortcuts: typing punctuation is ordinary document text.
            enableInputRules: false,
            enablePasteRules: false,
            content: '',
            contentType: 'markdown',
            editorProps: {
                attributes: { role: 'textbox', 'aria-label': '文章正文', 'aria-multiline': 'true', spellcheck: 'true', 'data-placeholder': '写下你的故事…' },
                handlePaste(view, event) {
                    const files = Array.from(event.clipboardData?.files || []).filter(file => file.type.startsWith('image/'));
                    if (!files.length) return false;
                    event.preventDefault();
                    upload(files);
                    return true;
                },
                handleDrop(view, event, slice, moved) {
                    const files = Array.from(event.dataTransfer?.files || []).filter(file => file.type.startsWith('image/'));
                    if (moved || !files.length) return false;
                    event.preventDefault();
                    const pos = view.posAtCoords({ left: event.clientX, top: event.clientY });
                    if (pos) view.dispatch(view.state.tr.setSelection(view.state.selection.constructor.near(view.state.doc.resolve(pos.pos))));
                    upload(files);
                    return true;
                }
            },
            onUpdate,
            onSelectionUpdate
        });
    }
};
