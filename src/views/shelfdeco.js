// "Hias rak": a panel at the bottom with the bookcase live above it. Two tabs: what the bookcase is
// made of, and the ornaments of the shelf that is picked (tap a shelf in the bookcase to pick it).
// Every tap is saved right away, so there is nothing to confirm.
import { h, esc } from '../util.js';
import { t } from '../i18n.js';
import { icon, closeWatcher, calm, toast } from '../ui.js';
import { compressImage, pickFile } from '../image.js';
import {
  WOOD_IDS, PAINT, PAINTS, ORNAMENT_IDS, HANGING_IDS, DECOR_MAX, applyWood, shelfLook, saveWood, saveOrnaments,
  ornamentHtml, ornamentName, ornamentWidth, isHanging, photosFull, newPhotoId,
} from '../shelflook.js';

// shelf(key) → { items, cap, k } standing there now; rowEl(key) → its element in the bookcase
export function decoPanel({ app, view, shelf, rowEl, onClose }) {
  let tab = 'wood';
  let picked = 'b0';
  let closed = false;
  const panel = h(`<section class="deco-panel" role="dialog" aria-label="${esc(t('deco.title'))}">
    <header class="deco-head">
      <div class="seg" role="tablist">${['wood', 'ornaments'].map((k) => `<button role="tab" data-pane="${k}">${esc(t('deco.' + k))}</button>`).join('')}</div>
      <button class="btn primary" data-a="done">${esc(t('deco.done'))}</button>
    </header>
    <div class="deco-body"></div>
  </section>`);
  const body = panel.querySelector('.deco-body');
  document.body.appendChild(panel);
  view.classList.add('decorating');
  const watcher = closeWatcher(() => close());
  const onKey = (e) => e.key === 'Escape' && !e.defaultPrevented && close();
  if (!watcher) document.addEventListener('keydown', onKey);

  function close(instant = false) {
    if (closed) return;
    closed = true;
    watcher?.destroy();
    document.removeEventListener('keydown', onKey);
    view.classList.remove('decorating');
    view.style.paddingBottom = '';
    mark();
    if (instant || calm()) panel.remove();
    else {
      panel.classList.add('closing');
      setTimeout(() => panel.remove(), 180);
    }
    onClose?.();
  }

  // the picked shelf wears a ring; it is moved into the part of the screen the panel leaves free
  function mark() {
    for (const x of view.querySelectorAll('.shelf-row.picked')) x.classList.remove('picked');
    const picking = !closed && tab === 'ornaments';
    view.classList.toggle('picking', picking); // the other shelves show they can be tapped
    if (picking) rowEl(picked)?.classList.add('picked');
  }
  function reveal() {
    const target = tab === 'ornaments' ? rowEl(picked) : view.querySelector('.bookcase');
    if (!target) return;
    const top = (document.querySelector('.appbar')?.getBoundingClientRect().bottom || 0) + 8;
    const bottom = window.innerHeight - panel.offsetHeight - 24;
    const box = target.getBoundingClientRect();
    const by = tab === 'wood' || box.top < top || box.height > bottom - top ? box.top - top : box.bottom > bottom ? box.bottom - bottom : 0;
    if (Math.abs(by) > 2) window.scrollBy({ top: by, behavior: calm() ? 'auto' : 'smooth' });
  }

  // the materials, then the paint colours picked like a book's cover colour (round colours + the wheel)
  function paintWood() {
    const look = shelfLook();
    const painted = look.wood === PAINT;
    const own = painted && !PAINTS.includes(look.color);
    body.innerHTML = `
      <div class="field"><span>${esc(t('deco.material'))}</span><div class="deco-grid woods">
        ${WOOD_IDS.map((id) => `<button class="wd-tile ${look.wood === id ? 'on' : ''}" data-wood="${id}" aria-pressed="${look.wood === id}"><span class="wd-sw"><i></i></span><small>${esc(t('wood.' + id))}</small></button>`).join('')}
      </div></div>
      <div class="field"><span>${esc(t('deco.paint'))}</span><div class="colors">
        ${PAINTS.map((c) => `<button class="color ${painted && look.color === c ? 'on' : ''}" style="--c:${c}" data-paint="${c}" aria-label="${esc(t('ce.colorN', c))}"></button>`).join('')}
        <label class="color custom ${own ? 'on' : ''}" style="--c:${look.color}" title="${esc(t('ce.otherColor'))}"><input type="color" value="${look.color}" aria-label="${esc(t('ce.otherColor'))}"></label>
      </div></div>`;
    for (const x of body.querySelectorAll('[data-wood]')) applyWood(x.querySelector('.wd-sw'), { wood: x.dataset.wood });
  }

  // what stands on the shelf is numbered from left to right; something hanging gets a tick
  function paintOrnaments() {
    const look = shelfLook();
    const { items } = shelf(picked) || { items: [] };
    const standing = items.filter((x) => !isHanging(x));
    const tile = (id) => {
      const on = items.includes(id);
      const no = standing.indexOf(id) + 1;
      const s = isHanging(id) ? 1 : Math.min(0.62, 46 / ornamentWidth(id));
      const name = id.startsWith('foto:') ? t('deco.photoN') : ornamentName(id);
      return `<button class="orn-tile ${on ? 'on' : ''} ${isHanging(id) ? 'hanging' : ''}" data-orn="${esc(id)}" aria-pressed="${on}" aria-label="${esc(no ? `${name}, ${no}` : name)}" title="${esc(name)}">${ornamentHtml(id, look, s)}${on ? `<span class="orn-no">${no || icon('check2')}</span>` : ''}</button>`;
    };
    body.innerHTML = `<div class="deco-grid">
      <button class="orn-tile text ${items.length ? '' : 'on'}" data-a="none">${icon('close')}<small>${esc(t('deco.none'))}</small></button>
      <button class="orn-tile text" data-a="photo">${icon('image')}<small>${esc(t('deco.photo'))}</small></button>
      ${[...items.filter((x) => x.startsWith('foto:')), ...ORNAMENT_IDS, ...HANGING_IDS].map(tile).join('')}</div>`;
  }

  function paint() {
    for (const b of panel.querySelectorAll('[data-pane]')) {
      b.classList.toggle('on', b.dataset.pane === tab);
      b.setAttribute('aria-selected', b.dataset.pane === tab);
    }
    const y = body.scrollTop;
    tab === 'wood' ? paintWood() : paintOrnaments();
    body.scrollTop = y;
    mark();
  }
  // the panel covers the foot of the page: leave room to scroll the last shelf above it
  const fit = () => (view.style.paddingBottom = `${panel.offsetHeight}px`);

  async function put(items, photos) {
    await saveOrnaments(picked, items, photos);
    app.sync.soon();
  }
  // a shelf that is full makes room: the ornament that has been there longest goes
  function add(id) {
    const { items, cap, k } = shelf(picked);
    const list = [...items, id];
    const standing = () => list.filter((x) => !isHanging(x));
    const full = () => standing().length > DECOR_MAX || standing().reduce((n, x) => n + ornamentWidth(x, k), 0) > cap;
    while (standing().length > 1 && full()) list.splice(list.indexOf(standing()[0]), 1);
    // one kind of hanging per shelf
    return isHanging(id) ? list.filter((x) => x === id || !isHanging(x)) : list;
  }

  panel.addEventListener('click', async (e) => {
    const at = (sel) => e.target.closest(sel);
    if (at('[data-a=done]')) return close();
    const tb = at('[data-pane]');
    if (tb) {
      if (tab === tb.dataset.pane) return;
      tab = tb.dataset.pane;
      body.scrollTop = 0;
      paint();
      return reveal();
    }
    if (at('[data-wood]')) {
      await saveWood(at('[data-wood]').dataset.wood);
      return app.sync.soon();
    }
    if (at('[data-paint]')) {
      await saveWood(PAINT, at('[data-paint]').dataset.paint);
      return app.sync.soon();
    }
    if (!shelf(picked)) return;
    const { items } = shelf(picked);
    if (at('[data-a=none]')) return put([]);
    const orn = at('[data-orn]')?.dataset.orn;
    if (orn) return put(items.includes(orn) ? items.filter((x) => x !== orn) : add(orn));
    if (at('[data-a=photo]')) {
      if (photosFull()) return toast(t('deco.photosFull'));
      const f = await pickFile();
      if (!f || closed) return;
      try {
        const { dataUrl } = await compressImage(f, { max: 240, quality: 0.8 });
        const id = newPhotoId();
        await put(add(`foto:${id}`), { [id]: dataUrl });
      } catch (err) {
        toast(err.message);
      }
    }
  });
  // the colour wheel: the bookcase follows the colour while it is being picked; saved when it is settled
  body.addEventListener('input', (e) => {
    if (e.target.type !== 'color') return;
    applyWood(view.querySelector('.bookcase'), { wood: PAINT, color: e.target.value });
    e.target.closest('.color').style.setProperty('--c', e.target.value);
  });
  body.addEventListener('change', async (e) => {
    if (e.target.type !== 'color') return;
    await saveWood(PAINT, e.target.value);
    app.sync.soon();
  });

  paint();
  fit();
  requestAnimationFrame(() => !closed && reveal());

  return {
    close,
    select(key) {
      picked = key;
      const same = tab === 'ornaments';
      tab = 'ornaments';
      if (!same) body.scrollTop = 0;
      paint();
      reveal();
    },
    // the bookcase was drawn again (something changed, or the window did)
    sync() {
      if (!shelf(picked)) picked = 'b0';
      paint();
      fit();
    },
  };
}
