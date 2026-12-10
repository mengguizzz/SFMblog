import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import Image from '@tiptap/extension-image';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { createLowlight } from 'lowlight';
import { languages } from './languages';
import { FontSize } from './font-size';
import { Markdown } from '@tiptap/markdown';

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
                FontSize,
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
