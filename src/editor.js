// WYSIWYG editor (TipTap / ProseMirror). Content is stored as TipTap JSON.
import { Editor, Mark } from '@tiptap/core';
import { AudioNode } from './audio.js';
import { VideoNode } from './video.js';
import { PageDoc, MomentNode, photoView, addMoment, toStore, fromStore } from './timeline.js';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import Highlight from '@tiptap/extension-highlight';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import { Placeholder } from '@tiptap/extensions';
import { t } from './i18n.js';
import { MARK_CSS, DEFAULT_FONT, DEFAULT_SIZE } from './textstyle.js';

// Inline font + size marks: <span data-font="caveat">, <span data-size="l"> (styled by MARK_CSS).
const attrMark = (name) =>
  Mark.create({
    name,
    addAttributes() {
      return {
        [name]: {
          default: null,
          parseHTML: (el) => el.getAttribute('data-' + name),
          renderHTML: (a) => (a[name] ? { ['data-' + name]: a[name] } : {}),
        },
      };
    },
    parseHTML() {
      return [{ tag: `span[data-${name}]` }];
    },
    renderHTML({ HTMLAttributes }) {
      return ['span', HTMLAttributes, 0];
    },
  });
const FontMark = attrMark('font');
const SizeMark = attrMark('size');

let cssAdded = false;
function addMarkCss() {
  if (cssAdded || typeof document === 'undefined') return;
  const st = document.createElement('style');
  st.textContent = MARK_CSS;
  document.head.appendChild(st);
  cssAdded = true;
}

export const currentFont = (e) => e.getAttributes('font').font || DEFAULT_FONT;
export const currentSize = (e) => e.getAttributes('size').size || DEFAULT_SIZE;
// Apply to the selection, or to what is typed next when nothing is selected.
export function setFont(e, id) {
  const c = e.chain().focus();
  (id === DEFAULT_FONT ? c.unsetMark('font') : c.setMark('font', { font: id })).run();
}
export function setSize(e, id) {
  const c = e.chain().focus();
  (id === DEFAULT_SIZE ? c.unsetMark('size') : c.setMark('size', { size: id })).run();
}

// what is kept of the page (a timeline is stored in a way older app versions can read)
export const pageJSON = (e) => toStore(e.getJSON());

export function createEditor(el, { content, placeholder, onUpdate, onImageFiles }) {
  const takeImages = (files) => {
    const imgs = [...(files || [])].filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) return false;
    onImageFiles?.(imgs);
    return true;
  };
  addMarkCss();
  return new Editor({
    element: el,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        code: false,
        codeBlock: false,
        document: false, // PageDoc takes its place
        link: { openOnClick: false, autolink: true, linkOnPaste: true },
      }),
      PageDoc,
      MomentNode.configure({ onPhoto: onImageFiles }),
      Image.extend({ addNodeView: () => photoView }).configure({ allowBase64: true }),
      Highlight,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder }),
      FontMark,
      SizeMark,
      AudioNode,
      VideoNode,
    ],
    content: fromStore(content) || '',
    editorProps: {
      attributes: { class: 'prose', spellcheck: 'true', 'aria-label': t('entry.bodyLabel'), 'aria-multiline': 'true', role: 'textbox' },
      // keep the cursor clear of the sticky top bar and the two-row toolbar
      scrollMargin: { top: 80, bottom: 90, left: 5, right: 5 },
      scrollThreshold: { top: 80, bottom: 90, left: 5, right: 5 },
      handlePaste: (_view, event) => takeImages(event.clipboardData?.files),
      handleDrop: (_view, event) => takeImages(event.dataTransfer?.files),
    },
    onUpdate: ({ editor }) => onUpdate?.(editor),
  });
}

// Insert dictated text at the cursor with sensible spacing and capitals.
export function insertSpoken(editor, text) {
  if (!text) return;
  const { from } = editor.state.selection;
  const before = editor.state.doc.textBetween(Math.max(0, from - 2), from, '\n', '\n');
  const atStart = !before.trim() || /[.!?]\s*$/.test(before);
  let t = atStart ? text.charAt(0).toUpperCase() + text.slice(1) : text;
  if (before && !/\s$/.test(before)) t = ' ' + t;
  editor.chain().focus().insertContent(t).run();
}

export const TOOLS = [
  { id: 'bold', icon: 'bold', get label() { return t('tool.bold'); }, run: (e) => e.chain().focus().toggleBold().run(), active: (e) => e.isActive('bold') },
  { id: 'italic', icon: 'italic', get label() { return t('tool.italic'); }, run: (e) => e.chain().focus().toggleItalic().run(), active: (e) => e.isActive('italic') },
  { id: 'underline', icon: 'underline', get label() { return t('tool.underline'); }, run: (e) => e.chain().focus().toggleUnderline().run(), active: (e) => e.isActive('underline') },
  { id: 'highlight', icon: 'highlight', get label() { return t('tool.highlight'); }, run: (e) => e.chain().focus().toggleHighlight().run(), active: (e) => e.isActive('highlight') },
  { id: 'heading', icon: 'heading', get label() { return t('tool.heading'); }, run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(), active: (e) => e.isActive('heading') },
  { id: 'timeline', icon: 'clock', get label() { return t('tool.timeline'); }, run: (e) => addMoment(e), active: (e) => e.isActive('moment') },
  { id: 'bullet', icon: 'list', get label() { return t('tool.bullet'); }, run: (e) => e.chain().focus().toggleBulletList().run(), active: (e) => e.isActive('bulletList') },
  { id: 'task', icon: 'check', get label() { return t('tool.task'); }, run: (e) => e.chain().focus().toggleTaskList().run(), active: (e) => e.isActive('taskList') },
  { id: 'quote', icon: 'quote', get label() { return t('tool.quote'); }, run: (e) => e.chain().focus().toggleBlockquote().run(), active: (e) => e.isActive('blockquote') },
];
