// Timeline inside a diary page: moments with the time on the left and what happened on the right
// (text, photos, lists, audio, video). In the editor a moment is a block of its own, only at the top
// level of the page. In storage it is a quote that carries a time ({ type: 'blockquote', attrs: { time } }):
// app versions from before v1.2 know quotes, so they still show the page. A block they don't know would
// make the page look empty to them, and they delete an empty page when it is closed.
import { Node } from '@tiptap/core';
import { NodeSelection, Plugin, Selection, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { t } from './i18n.js';
import { esc } from './util.js';
import { icon, openSheet, confirmSheet } from './ui.js';
import { pickFile } from './image.js';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isTime = (s) => typeof s === 'string' && TIME_RE.test(s);
export const nowTime = (d = new Date()) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const label = (time) => (isTime(time) ? time.replace(':', '.') : '–');

// ---------- storage ----------
const mapTop = (doc, fn) => (doc && Array.isArray(doc.content) ? { ...doc, content: doc.content.map(fn) } : doc);
export const toStore = (doc) => mapTop(doc, (n) => (n?.type === 'moment' ? { ...n, type: 'blockquote' } : n));
export const fromStore = (doc) => mapTop(doc, (n) => (n?.type === 'blockquote' && isTime(n.attrs?.time) ? { ...n, type: 'moment' } : n));

// Where a moment belongs after its time is changed: its new index among `times` (the moments next to
// each other, in page order). It stays put when it already fits there, and in the small hours, because
// 00.30 at the end of a page is the same night, not the morning before.
export function placeFor(times, i, time) {
  const prev = times[i - 1];
  const next = times[i + 1];
  if (time < '04:00' || ((!prev || prev <= time) && (!next || time <= next))) return i;
  const rest = times.filter((_, j) => j !== i);
  const at = rest.findIndex((x) => x > time);
  return at < 0 ? rest.length : at;
}

// ---------- helpers on the page ----------
const isMoment = (n) => n?.type.name === 'moment';
const isBlank = (n) => n?.type.name === 'paragraph' && n.content.size === 0;
const blankMoment = (n) => isMoment(n) && n.childCount === 1 && isBlank(n.firstChild);
// the moment the cursor is in: { node, pos, index }
function momentAt(state) {
  const { $from } = state.selection;
  const node = $from.depth > 0 ? $from.node(1) : state.selection.node;
  return isMoment(node) ? { node, pos: $from.depth > 0 ? $from.before(1) : $from.pos, index: $from.index(0) } : null;
}
const startOf = (doc, index) => {
  let pos = 0;
  for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
  return pos;
};
const runEnd = (doc, i) => {
  while (i + 1 < doc.childCount && isMoment(doc.child(i + 1))) i++;
  return i;
};

// Photos go into the moment that is being written. A page that was only opened has its cursor at the
// top without anyone putting it there, so that does not count.
export const inMoment = (editor) => !!editor.storage.moment.touched && !!momentAt(editor.state);
export const hasMoments = (editor) => {
  let found = false;
  editor.state.doc.forEach((n) => (found ||= isMoment(n)));
  return found;
};

// A new moment, stamped with the time it is now: after the timeline the cursor is in, else under the
// block the cursor is in (an empty line is used up), else at the end of the page.
export function addMoment(editor, time = nowTime()) {
  const { state } = editor;
  const { doc, selection, schema } = state;
  const last = doc.childCount - 1;
  let i = last;
  if (editor.storage.moment.touched) i = selection.node && selection.$from.depth === 0 ? selection.$from.index(0) : Math.min(selection.$to.index(0), last);
  if (isMoment(doc.child(i))) i = runEnd(doc, i);
  // at the end of the page the last line is usually empty: the timeline above it goes on
  else if (isBlank(doc.child(i)) && i > 0 && isMoment(doc.child(i - 1))) i -= 1;
  const cur = doc.child(i);
  const start = startOf(doc, i);
  const tr = state.tr;
  let at = start;
  if (blankMoment(cur)) tr.setNodeMarkup(start, undefined, { ...cur.attrs, time }); // one empty moment is enough
  else {
    const node = schema.nodes.moment.create({ time }, schema.nodes.paragraph.create());
    if (isBlank(cur)) tr.replaceWith(start, start + cur.nodeSize, node);
    else tr.insert((at = start + cur.nodeSize), node);
  }
  tr.setSelection(TextSelection.create(tr.doc, at + 2));
  editor.view.dispatch(tr);
  editor.chain().focus().scrollIntoView().run();
}

// A photo in the moment the cursor is in, with the cursor under it for a few words.
export function addPhoto(editor, src) {
  const { state } = editor;
  const here = momentAt(state);
  if (!here) return false;
  const { schema, selection, tr } = state;
  const { $from } = selection;
  const inside = $from.depth > 1;
  const child = inside ? $from.node(2) : selection.node;
  const from = inside ? $from.before(2) : $from.pos;
  const photo = schema.nodes.image.create({ src });
  let end;
  if (isBlank(child)) {
    tr.replaceWith(from, from + child.nodeSize, photo);
    end = from + photo.nodeSize;
  } else {
    const to = child ? from + child.nodeSize : from;
    tr.insert(to, photo);
    end = to + photo.nodeSize;
  }
  if (!tr.doc.nodeAt(end)?.isTextblock) tr.insert(end, schema.nodes.paragraph.create());
  tr.setSelection(TextSelection.create(tr.doc, end + 1));
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus(); // back from the photo picker
  return true;
}

function setTime(editor, pos, time) {
  const { doc, tr } = editor.state;
  const node = doc.nodeAt(pos);
  if (!isMoment(node) || !isTime(time)) return;
  const i = doc.resolve(pos).index(0);
  let first = i;
  while (first > 0 && isMoment(doc.child(first - 1))) first--;
  const times = [];
  for (let j = first; j <= runEnd(doc, i); j++) times.push(doc.child(j).attrs.time || '');
  const to = first + placeFor(times, i - first, time);
  if (to === i) tr.setNodeMarkup(pos, undefined, { ...node.attrs, time });
  else {
    tr.delete(pos, pos + node.nodeSize);
    tr.insert(startOf(tr.doc, to), node.type.create({ ...node.attrs, time }, node.content));
  }
  editor.view.dispatch(tr);
}

// take a moment off the page; the cursor goes to the end of what is above it
function dropMoment(state, tr, pos, node) {
  if (state.doc.childCount === 1) tr.replaceWith(pos, pos + node.nodeSize, state.schema.nodes.paragraph.create());
  else tr.delete(pos, pos + node.nodeSize);
  return tr.setSelection(Selection.near(tr.doc.resolve(Math.min(pos, tr.doc.content.size)), -1));
}

function timeSheet(time, { onSet, onRemove }) {
  const s = openSheet({
    title: t('tl.time'),
    className: 'time-sheet',
    body: `<input class="time-in" type="time" value="${isTime(time) ? time : nowTime()}" aria-label="${esc(t('tl.time'))}" required>
      <div class="row-btns"><button class="btn ghost danger-text" data-a="remove">${esc(t('tl.remove'))}</button><button class="btn primary" data-a="save">${esc(t('common.save'))}</button></div>`,
  });
  const input = s.body.querySelector('.time-in');
  const save = () => {
    const v = input.value.slice(0, 5);
    if (!isTime(v)) return input.focus();
    onSet(v);
    s.close();
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && save());
  s.body.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'save') save();
    if (a === 'remove') {
      onRemove();
      s.close();
    }
  });
}

// ---------- the editor blocks ----------
// moments stand only at the top level of the page, never inside each other or in a list
export const PageDoc = Node.create({ name: 'doc', topNode: true, content: '(block | moment)+' });

export const MomentNode = Node.create({
  name: 'moment',
  content: 'block+',
  defining: true,
  // not "isolating": that would let the cursor stand between two moments, where nobody can see it
  selectable: false,
  priority: 200, // its Enter and Backspace come before the general ones
  addOptions: () => ({ onPhoto: null }),
  addStorage: () => ({ touched: false }),
  onFocus() {
    this.storage.touched = true;
  },
  addAttributes() {
    return { time: { default: null, parseHTML: (el) => el.getAttribute('data-time'), renderHTML: (a) => ({ 'data-time': a.time }) } };
  },
  parseHTML() {
    return [{ tag: 'div[data-moment]', contentElement: '[data-moment-body]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ['div', { ...HTMLAttributes, 'data-moment': '' }, ['p', {}, label(node.attrs.time)], ['div', { 'data-moment-body': '' }, 0]];
  },
  addKeyboardShortcuts() {
    return {
      // Enter is always a new line in the same moment, also on an empty one (the general Enter would
      // lift an empty line out of the moment, or cut the moment in two)
      Enter: ({ editor }) => {
        const { $from, empty } = editor.state.selection;
        return !!momentAt(editor.state) && empty && $from.depth === 2 && isBlank($from.parent) && editor.commands.splitBlock();
      },
      // Backspace only takes away what is right before the cursor. The time stays as long as there is
      // something beside it, and a photo is picked first, so it never goes without warning.
      Backspace: ({ editor }) => {
        const { state, view } = editor;
        const { $from, empty } = state.selection;
        if (!empty || $from.parentOffset > 0) return false;
        const { tr } = state;
        const here = momentAt(state);
        if (here) {
          if ($from.depth !== 2) return false;
          const i = $from.index(1);
          if (i > 0) {
            const above = here.node.child(i - 1);
            if (!above.isAtom) return false;
            tr.setSelection(NodeSelection.create(state.doc, $from.before(2) - above.nodeSize));
          } else if (blankMoment(here.node)) dropMoment(state, tr, here.pos, here.node);
          else return true;
        } else {
          // the line under a timeline: an empty one goes, words move into the moment above
          const i = $from.index(0);
          if ($from.depth !== 1 || i === 0 || !isMoment(state.doc.child(i - 1))) return false;
          const at = $from.before(1);
          tr.delete(at, $from.after(1));
          if (isBlank($from.parent)) tr.setSelection(Selection.near(tr.doc.resolve(at - 1), -1));
          else {
            tr.insert(at - 1, $from.parent);
            tr.setSelection(TextSelection.create(tr.doc, at));
          }
        }
        view.dispatch(tr.scrollIntoView());
        return true;
      },
      // at the end of a moment there is nothing to pull in
      Delete: ({ editor }) => {
        const { $from, empty } = editor.state.selection;
        const here = momentAt(editor.state);
        return !!here && empty && $from.pos === Selection.atEnd(here.node).$from.pos + here.pos + 1;
      },
    };
  },
  // the moment being written stands out from the others
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          decorations: (state) => {
            const here = momentAt(state);
            return here && DecorationSet.create(state.doc, [Decoration.node(here.pos, here.pos + here.node.nodeSize, { class: 'on' })]);
          },
        },
      }),
    ];
  },
  addNodeView() {
    const { onPhoto } = this.options;
    return ({ node, getPos, editor }) => {
      const dom = document.createElement('div');
      dom.className = 'moment';
      const time = document.createElement('button');
      time.type = 'button';
      time.className = 'm-time';
      time.contentEditable = 'false';
      const body = document.createElement('div');
      body.className = 'm-body';
      body.dataset.ph = t('tl.ph');
      // the empty line under a moment; its buttons show while the moment is being written
      const acts = document.createElement('div');
      acts.className = 'm-acts';
      acts.contentEditable = 'false';
      acts.innerHTML = `<button type="button" data-m="photo">${icon('image')}${esc(t('tl.photo'))}</button><button type="button" data-m="more">${icon('plus')}${esc(t('tl.more'))}</button><button type="button" class="m-del" data-m="del" aria-label="${esc(t('tl.remove'))}">${icon('trash')}</button>`;
      dom.append(time, body, acts);
      let cur = node;
      const paint = () => {
        dom.classList.toggle('blank', blankMoment(cur));
        time.textContent = label(cur.attrs.time);
        time.setAttribute('aria-label', `${t('tl.edit')}: ${label(cur.attrs.time)}`);
      };
      paint();
      const remove = () => editor.view.dispatch(dropMoment(editor.state, editor.state.tr, getPos(), cur));
      time.addEventListener('click', () => timeSheet(cur.attrs.time, { onSet: (v) => setTime(editor, getPos(), v), onRemove: remove }));
      // a tap beside or under the words puts the cursor at the end of this moment
      const beside = (e) => e.target === dom || e.target === acts;
      dom.addEventListener('mousedown', (e) => {
        if (acts.contains(e.target)) e.preventDefault(); // the keyboard stays open
        if (!beside(e)) return;
        e.preventDefault();
        const { state, view } = editor;
        view.dispatch(state.tr.setSelection(Selection.near(state.doc.resolve(getPos() + cur.nodeSize - 1), -1)));
        view.focus();
      });
      acts.addEventListener('click', async (e) => {
        const a = e.target.closest('[data-m]')?.dataset.m;
        if (a === 'more') addMoment(editor);
        if (a === 'photo') pickFile().then((file) => file && onPhoto?.([file]));
        if (a === 'del' && (blankMoment(cur) || (await confirmSheet({ title: t('tl.removeQ'), message: t('tl.removeMsg'), ok: t('common.delete'), danger: true })))) remove();
      });
      return {
        dom,
        contentDOM: body,
        update(n) {
          if (n.type !== cur.type) return false;
          cur = n;
          paint();
          return true;
        },
        stopEvent: (e) => time.contains(e.target) || acts.contains(e.target) || (e.type === 'mousedown' && beside(e)),
        ignoreMutation: (m) => m.type !== 'selection' && (m.target === body ? m.type === 'attributes' : !body.contains(m.target)),
      };
    };
  },
});

// a photo in the text: tap it to pick it, then the × takes it off
export const photoView = ({ node, getPos, editor }) => {
  const dom = document.createElement('figure');
  dom.className = 'pic';
  dom.contentEditable = 'false';
  dom.innerHTML = `<img alt=""><button type="button" class="pic-x" aria-label="${esc(t('tl.noPhoto'))}">${icon('close')}</button>`;
  const img = dom.querySelector('img');
  let cur = node;
  const paint = () => {
    img.src = cur.attrs.src || '';
    img.alt = cur.attrs.alt || '';
  };
  paint();
  // in a timeline a photo takes up whole lines, so the words under it still sit on the ruled paper
  const snap = () => {
    const lh = parseFloat(getComputedStyle(dom).lineHeight);
    const high = img.offsetHeight;
    dom.style.marginBottom = lh && high && dom.closest('.moment') ? `${Math.ceil((high + 12) / lh) * lh - high - 6}px` : '';
  };
  const ro = new ResizeObserver(snap);
  ro.observe(img);
  dom.querySelector('.pic-x').addEventListener('click', () => {
    const pos = getPos();
    if (pos != null) editor.chain().focus().deleteRange({ from: pos, to: pos + cur.nodeSize }).run();
  });
  return {
    dom,
    update(n) {
      if (n.type !== cur.type) return false;
      cur = n;
      paint();
      return true;
    },
    stopEvent: (e) => !!e.target.closest?.('button'),
    ignoreMutation: () => true,
    destroy: () => ro.disconnect(),
  };
};
