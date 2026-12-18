// One diary page: date, mood, title, tags, rich text (mixed fonts & sizes), photos, stickers,
// audio clips, background, voice typing, writing prompt. In a sketchbook the page has a drawing
// on top (see sketch.js) and the text under it is for a few words about it.
import { h, esc, debounce, formatLong, parseDate, dayName, monthShort, cleanTag, TAG_MAX, todayStr, cleanPerson, personKey, PEOPLE_MAX, peopleIndex, peopleRanked } from '../util.js';
import { t } from '../i18n.js';
import { MOODS, moodOf } from '../moods.js';
import { PRESETS, applyBg, resolveBg } from '../backgrounds.js';
import { FONTS, SIZES } from '../textstyle.js';
import { pickPrompt, promptText, randomPrompt } from '../prompts.js';
import { getBook, getBody, getEntry, entryId, saveEntry, deleteEntry, updateBook, allEntries, putMedia } from '../store.js';
import { createEditor, pageJSON, insertSpoken, TOOLS, currentFont, currentSize, setFont, setSize } from '../editor.js';
import { compressImage, pickFile } from '../image.js';
import { createVoice, voiceSupported } from '../voice.js';
import { icon, openSheet, confirmSheet, toast, langToggle, scrollHints, personChip, calm } from '../ui.js';
import { createStickerLayer, stickerSheet } from '../stickers.js';
import { WEATHER, weatherEmoji, weatherLabel, cleanPlace, cleanWeather, lookUpHere, autoWeatherOn } from '../weather.js';
import { audioSheet } from '../audio.js';
import { applyCover } from '../cover.js';
import { VIDEO_MAX_MB, probeVideo } from '../video.js';
import { inMoment, hasMoments, addPhoto } from '../timeline.js';
import { chapterList, inChapter, chapterOfTag, chapterChipStyle } from './chapter.js';
import { createSketch } from '../sketch.js';

export function renderEntry(root, app, date) {
  const book = getBook(app.bookId);
  const id = entryId(book.id, date);
  const dream = book.kind === 'dream'; // a dream book: dream questions, dream tags, voice tools first
  const sketchy = book.kind === 'sketch'; // a sketchbook: the drawing first, no writing questions
  let alive = true;
  let editor = null;
  let sketch = null;
  let voice = null;
  const pset = dream ? 'dream' : 'day';
  let promptIdx = pickPrompt(date, [], pset);
  const state = { title: '', mood: null, tags: [], people: [], fav: false, bg: null, content: null, stickers: [], drawing: null, place: null, weather: null, existed: false };

  const d = parseDate(date);
  const tool = (act, ic, label) => `<button class="tool" data-act="${act}" aria-label="${esc(label)}" title="${esc(label)}">${icon(ic)}</button>`;
  const view = h(`<div class="view entry-view">
    <header class="topbar">
      <button class="icon-btn" data-act="back" aria-label="${esc(t('common.back'))}">${icon('back')}</button>
      <div class="topbar-title save-wrap">
        <button class="entry-book" data-act="book" aria-label="${esc(t('shell.switchBook'))}: ${esc(book.name)}"><span class="book-spine"></span><span class="eb-name">${esc(book.name)}</span>${icon('down', 'bs-caret')}</button>
        <span class="save-status" aria-live="polite"></span>
      </div>
      ${langToggle('mini')}
      <button class="icon-btn" data-act="del" aria-label="${esc(t('entry.delete'))}" disabled>${icon('trash')}</button>
    </header>
    <div class="entry-scroll">
      <article class="paper page">
        <div class="page-head">
          <div class="page-date"><span class="pd-day">${d.getDate()}</span><span class="pd-rest">${monthShort(d.getMonth())} ${d.getFullYear()}<br>${dayName(d.getDay())}</span></div>
          <button class="wx-badge" data-act="wx" aria-label="${esc(t('wx.edit'))}" hidden></button>
          <button class="mood-btn" data-act="mood" aria-label="${esc(t('entry.pickMood'))}"></button>
        </div>
        <div class="title-row">
          <textarea class="title-input" rows="1" maxlength="120" placeholder="${esc(t(dream ? 'dream.titlePh' : 'entry.titlePh'))}" aria-label="${esc(t('entry.titleLabel'))}"></textarea>
          <button class="fav-btn" data-act="fav" aria-pressed="false" aria-label="${esc(t('fav.add'))}">${icon('star')}</button>
        </div>
        <div class="tag-field" role="group" aria-label="${esc(t('tag.label'))}">
          <span class="tf-ic">${icon('hash')}</span>
          <span class="tf-chips"></span>
          <input class="tf-input" type="text" maxlength="40" enterkeyhint="done" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="${esc(t('tag.add'))}">
        </div>
        <div class="tf-suggest" hidden></div>
        <div class="tag-field people-field" role="group" aria-label="${esc(t('ppl.label'))}">
          <span class="tf-ic">${icon('user')}</span>
          <span class="tf-chips pf-chips"></span>
          <input class="tf-input pf-input" type="text" maxlength="40" enterkeyhint="done" autocomplete="off" autocapitalize="words" spellcheck="false" aria-label="${esc(t('ppl.add'))}">
        </div>
        <div class="tf-suggest pf-suggest" hidden></div>
        <div class="prompt-chip" hidden>
          <span class="pc-ic">${icon('bulb')}</span>
          <span class="pc-text"></span>
          <span class="pc-actions"><button class="chip-btn" data-act="use-prompt">${esc(t('prompt.use'))}</button><button class="chip-btn ghost" data-act="next-prompt" aria-label="${esc(t('prompt.another'))}">${icon('refresh')}</button></span>
        </div>
        ${sketchy ? '<div class="sketch-host"></div>' : ''}
        <div class="editor-host"></div>
      </article>
    </div>
    <div class="voice-bubble" hidden></div>
    <nav class="toolbar" aria-label="${esc(t('entry.tools'))}">
      <div class="tool-panel" hidden><div class="tp-row"></div></div>
      <div class="toolbar-inner">
        <div class="tool-scroll">
          ${dream ? `${voiceSupported ? tool('mic', 'mic', t('entry.voice')) : ''}${tool('audio', 'wave', t('aud.title'))}<span class="tool-sep"></span>` : ''}
          ${sketchy ? `${tool('draw', 'brush', t('sk.draw'))}<span class="tool-sep"></span>` : ''}
          ${TOOLS.map((x) => `<button class="tool" data-tool="${x.id}" aria-label="${esc(x.label)}" title="${esc(x.label)}">${icon(x.icon)}</button>`).join('')}
          <span class="tool-sep"></span>
          ${tool('font', 'type', t('style.font'))}
          ${tool('size', 'size', t('style.size'))}
          <span class="tool-sep"></span>
          ${tool('image', 'image', t('entry.addPhoto'))}
          ${tool('sticker', 'sticker', t('stk.title'))}
          ${dream ? '' : tool('audio', 'wave', t('aud.title'))}
          ${tool('video', 'video', t('vid.title'))}
          ${voiceSupported && !dream ? tool('mic', 'mic', t('entry.voice')) : ''}
          ${sketchy ? '' : tool('prompt', 'bulb', t('prompt.needIdea'))}
          ${tool('wx', 'cloudsun', t('wx.title'))}
          ${tool('bg', 'palette', t('bgsheet.title'))}
          <span class="tool-sep"></span>
          ${tool('undo', 'undo', t('entry.undo'))}
          ${tool('redo', 'redo', t('entry.redo'))}
        </div>
      </div></nav>
  </div>`);
  root.appendChild(view);

  const paper = view.querySelector('.page');
  const titleEl = view.querySelector('.title-input');
  const moodBtn = view.querySelector('.mood-btn');
  const statusEl = view.querySelector('.save-status');
  const chip = view.querySelector('.prompt-chip');
  const tagChips = view.querySelector('.tf-chips');
  const tagInput = view.querySelector('.tf-input');
  const suggestEl = view.querySelector('.tf-suggest');
  const pplChips = view.querySelector('.pf-chips');
  const pplInput = view.querySelector('.pf-input');
  const pplSuggest = view.querySelector('.pf-suggest');
  const favBtn = view.querySelector('[data-act=fav]');
  const panel = view.querySelector('.tool-panel');
  const bubble = view.querySelector('.voice-bubble');
  const stickers = createStickerLayer(paper, {
    onChange: (list) => {
      state.stickers = list;
      changed();
    },
  });

  // ---------- toolbar: one row that scrolls sideways ----------
  const tbInner = view.querySelector('.toolbar-inner');
  const tbScroll = view.querySelector('.tool-scroll');
  const tbHints = scrollHints(tbInner, tbScroll);
  const tpRow = panel.querySelector('.tp-row');
  const tpHints = scrollHints(panel, tpRow);
  // the first few times, slide the row a little so people see that it moves
  const nudges = Number(localStorage.getItem('lembar.tbNudge') || 0);
  if (nudges < 3 && !calm()) {
    setTimeout(() => {
      if (!alive || tbScroll.scrollWidth <= tbScroll.clientWidth + 4 || tbScroll.scrollLeft > 0) return;
      localStorage.setItem('lembar.tbNudge', String(nudges + 1));
      tbScroll.scrollTo({ left: 110, behavior: 'smooth' });
      setTimeout(() => alive && tbScroll.scrollTo({ left: 0, behavior: 'smooth' }), 700);
    }, 900);
  }

  // ---------- rendering bits ----------
  const renderMood = () => {
    const m = moodOf(state.mood);
    moodBtn.innerHTML = m ? `<span class="mb-emoji">${m.emoji}</span><span class="mb-label">${esc(m.label)}</span>` : `<span class="mb-emoji add">+</span><span class="mb-label">${esc(t(dream ? 'dream.mood' : 'entry.mood'))}</span>`;
    moodBtn.classList.toggle('set', !!m);
  };
  const renderBg = () => applyBg(paper, resolveBg(state.bg, getBook(book.id)));
  const wxBadge = view.querySelector('.wx-badge');
  const renderWx = () => {
    const { place, weather } = state;
    wxBadge.hidden = !place?.name && !weather;
    wxBadge.innerHTML =
      (weather
        ? `<span class="wxb-top"><span class="wxb-e">${weatherEmoji(weather)}</span>${Number.isFinite(weather.t) ? `<b>${weather.t}°</b>` : ''}</span>`
        : '') + (place?.name ? `<span class="wxb-place">${weather ? '' : icon('pin')}${esc(place.name)}</span>` : '');
    wxBadge.title = [weather ? weatherLabel(weather.k) : '', place?.name || ''].filter(Boolean).join(' · ');
  };
  applyCover(view.querySelector('.entry-book .book-spine'), book);
  const autosize = () => {
    titleEl.style.height = 'auto';
    titleEl.style.height = titleEl.scrollHeight + 'px';
  };
  const isEmpty = () =>
    !state.title.trim() && !state.mood && !state.stickers.length && !state.drawing?.src && (!editor || (editor.isEmpty && !/"type":"(image|audio|video)"/.test(JSON.stringify(editor.getJSON()))));
  const renderChip = () => {
    chip.hidden = sketchy || !editor || !editor.isEmpty || hasMoments(editor);
    chip.querySelector('.pc-text').textContent = promptText(promptIdx, pset);
  };
  // the top bar only says whether the page is saving or saved; the trash button is always there,
  // dimmed while the page has nothing to delete yet
  const delBtn = view.querySelector('[data-act=del]');
  const setStatus = (s, done = false) => {
    statusEl.innerHTML = s ? `${done ? icon('check2') : ''}${esc(s)}` : '';
    delBtn.disabled = !state.existed && isEmpty();
  };
  const renderTools = () => {
    if (!editor) return;
    for (const x of TOOLS) view.querySelector(`[data-tool="${x.id}"]`)?.classList.toggle('on', x.active(editor));
    view.querySelector('[data-act=font]').classList.toggle('on', editor.isActive('font') || panelKind === 'font');
    view.querySelector('[data-act=size]').classList.toggle('on', editor.isActive('size') || panelKind === 'size');
    view.querySelector('[data-act=undo]').disabled = !editor.can().undo();
    view.querySelector('[data-act=redo]').disabled = !editor.can().redo();
  };

  // ---------- tags (own field, like a blog post) ----------
  const renderTags = () => {
    tagChips.innerHTML = state.tags
      .map((x) => {
        const ch = chapterOfTag(x);
        return `<span ${chipLook(ch, 'tchip')}>${ch ? icon('layers') : ''}#${esc(x)}<button data-untag="${esc(x)}" aria-label="${esc(t('tag.remove', x))}">${icon('close')}</button></span>`;
      })
      .join('');
    const full = state.tags.length >= TAG_MAX;
    tagInput.disabled = full;
    tagInput.placeholder = full ? t('tag.full', TAG_MAX) : state.tags.length ? t('tag.more') : t('tag.add');
  };
  // a life chapter's tag wears that chapter's colour and its icon
  const chipLook = (ch, cls) => (ch ? `class="${cls} is-ch" style="${chapterChipStyle(ch)}" title="${esc(t('ch.title'))}: ${esc(ch.title)}"` : `class="${cls}"`);
  const addTag = (raw) => {
    const c = cleanTag(raw);
    if (!c || state.tags.includes(c) || state.tags.length >= TAG_MAX) return false;
    state.tags = [...state.tags, c];
    renderTags();
    changed();
    return true;
  };
  const removeTag = (x) => {
    state.tags = state.tags.filter((y) => y !== x);
    renderTags();
    changed();
  };
  const knownTags = () => {
    const n = new Map();
    for (const e of allEntries()) if (e.id !== id) for (const x of e.tags || []) n.set(x, (n.get(x) || 0) + 1);
    const used = [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([x]) => x);
    // life chapters: the ones this day falls in come first, the others after the tags already used
    const chs = chapterList().filter((ch) => ch.tag);
    const now = chs.filter((ch) => inChapter(ch, date)).map((ch) => ch.tag);
    const rest = chs.map((ch) => ch.tag);
    return [...new Set([...now, ...(dream ? t('dream.tags') : []), ...used, ...rest])];
  };
  const renderSuggest = () => {
    const q = cleanTag(tagInput.value);
    const list = document.activeElement === tagInput && state.tags.length < TAG_MAX ? knownTags().filter((x) => !state.tags.includes(x) && (!q || x.includes(q))).slice(0, 8) : [];
    suggestEl.hidden = !list.length;
    suggestEl.innerHTML = list.length
      ? `<small>${esc(t(dream ? 'dream.tagsLabel' : 'tag.used'))}</small>${list
          .map((x) => {
            const ch = chapterOfTag(x);
            return `<button ${chipLook(ch, 'tag')} data-sugg="${esc(x)}">${ch ? icon('layers') : ''}#${esc(x)}</button>`;
          })
          .join('')}`
      : '';
  };
  const commitInput = () => {
    const v = tagInput.value;
    tagInput.value = '';
    if (v.trim()) addTag(v);
    renderSuggest();
  };

  // ---------- people on this page (names as typed; one key per person) ----------
  const renderPeople = () => {
    pplChips.innerHTML = state.people
      .map((x) => personChip(x, `<button data-unperson="${esc(personKey(x))}" aria-label="${esc(t('ppl.remove', x))}">${icon('close')}</button>`, 'tchip'))
      .join('');
    const full = state.people.length >= PEOPLE_MAX;
    pplInput.disabled = full;
    pplInput.placeholder = full ? t('ppl.full', PEOPLE_MAX) : state.people.length ? t('ppl.more') : t('ppl.add');
  };
  // the newest spelling of a name someone already wrote about wins ("ayu" becomes "Ayu")
  const knownPeople = () => peopleRanked(peopleIndex(allEntries().filter((e) => e.id !== id)));
  const addPerson = (raw) => {
    let name = cleanPerson(raw);
    const key = personKey(name);
    if (!key || state.people.some((p) => personKey(p) === key) || state.people.length >= PEOPLE_MAX) return false;
    name = knownPeople().find((p) => p.key === key)?.name || name;
    state.people = [...state.people, name];
    renderPeople();
    changed();
    return true;
  };
  const removePerson = (key) => {
    state.people = state.people.filter((p) => personKey(p) !== key);
    renderPeople();
    changed();
  };
  const renderPplSuggest = () => {
    const q = personKey(cleanPerson(pplInput.value));
    const mine = new Set(state.people.map(personKey));
    const list =
      document.activeElement === pplInput && state.people.length < PEOPLE_MAX
        ? knownPeople()
            .filter((p) => !mine.has(p.key) && (!q || p.key.includes(q)))
            .slice(0, 8)
        : [];
    pplSuggest.hidden = !list.length;
    pplSuggest.innerHTML = list.length
      ? `<small>${esc(t('ppl.used'))}</small>${list.map((p) => personChip(p.name, '', 'tag', `data-psugg="${esc(p.name)}"`, 'button')).join('')}`
      : '';
  };
  const commitPerson = () => {
    const v = pplInput.value;
    pplInput.value = '';
    if (v.trim()) addPerson(v);
    renderPplSuggest();
  };
  const renderFav = () => {
    favBtn.classList.toggle('on', state.fav);
    favBtn.setAttribute('aria-pressed', String(state.fav));
    favBtn.setAttribute('aria-label', t(state.fav ? 'fav.remove' : 'fav.add'));
  };

  // ---------- font / size panel above the toolbar ----------
  let panelKind = null;
  const closePanel = () => {
    panelKind = null;
    panel.hidden = true;
    renderTools();
  };
  const renderPanel = () => {
    if (!panelKind || !editor) return closePanel();
    if (panelKind === 'font') {
      const cur = currentFont(editor);
      tpRow.innerHTML = FONTS.map(
        (f) => `<button class="tp-opt ${cur === f.id ? 'on' : ''}" data-font="${f.id}" style="font-family:${f.family};font-size:${(1.02 * f.scale).toFixed(2)}rem">${esc(f.name)}</button>`,
      ).join('');
    } else {
      const cur = currentSize(editor);
      tpRow.innerHTML = SIZES.map(
        (z) => `<button class="tp-opt ${cur === z.id ? 'on' : ''}" data-size="${z.id}"><span style="font-size:${(1.05 * z.em).toFixed(2)}rem">A</span>${esc(z.name)}</button>`,
      ).join('');
    }
    if (panel.hidden) tpRow.scrollLeft = 0;
    panel.hidden = false;
    tpHints.update();
    renderTools();
  };
  const togglePanel = (kind) => {
    panelKind = panelKind === kind ? null : kind;
    renderPanel();
  };

  // ---------- saving ----------
  let saving = Promise.resolve();
  const doSave = async () => {
    if (!editor) return;
    if (isEmpty() && !state.existed) {
      setStatus('');
      return;
    }
    const content = pageJSON(editor);
    const text = editor.getText({ blockSeparator: '\n' });
    const isNew = !state.existed;
    saving = saving.then(() =>
      saveEntry(book.id, date, { title: state.title.trim(), mood: state.mood, tags: state.tags, people: state.people, fav: state.fav, content, text, bg: state.bg, stickers: state.stickers, drawing: state.drawing, place: state.place, weather: state.weather }),
    );
    await saving;
    state.existed = true;
    if (isNew) autoWeather();
    setStatus(t('entry.saved'), true);
    app.sync.soon();
  };
  const save = debounce(doSave, 700);
  const changed = () => {
    setStatus(t('entry.saving'));
    save();
  };

  // ---------- load ----------
  (async () => {
    const meta = getEntry(id);
    const body = meta ? await getBody(id) : null;
    if (!alive) return;
    if (meta) {
      state.existed = true;
      state.title = meta.title || '';
      state.mood = meta.mood;
      state.tags = meta.tags || [];
      state.people = meta.people || [];
      state.fav = !!meta.fav;
      state.bg = body?.bg || null;
      state.content = body?.content || null;
      state.stickers = body?.stickers || [];
      state.drawing = body?.drawing || null;
      state.place = meta.place || null;
      state.weather = meta.weather || null;
    }
    setStatus('');
    titleEl.value = state.title;
    autosize();
    renderMood();
    renderBg();
    renderTags();
    renderPeople();
    renderFav();
    renderWx();
    stickers.set(state.stickers);
    state.stickers = stickers.get();
    if (sketchy) {
      sketch = createSketch(view.querySelector('.sketch-host'), {
        value: state.drawing,
        barHost: view,
        onChange: (v) => {
          state.drawing = v;
          changed();
        },
        onMode: (on) => {
          view.classList.toggle('drawing', on);
          if (on) closePanel();
        },
      });
    }
    editor = createEditor(view.querySelector('.editor-host'), {
      content: state.content,
      placeholder: t(dream ? 'dream.bodyPh' : sketchy ? 'sk.bodyPh' : 'entry.bodyPh'),
      onUpdate: () => {
        renderChip();
        changed();
      },
      onImageFiles: (files) => insertImages(files),
    });
    editor.on('transaction', () => {
      renderTools();
      if (panelKind) renderPanel();
    });
    editor.on('focus', () => {
      suggestEl.hidden = true;
      pplSuggest.hidden = true;
    });
    renderTools();
    renderChip();
  })();

  // ---------- photos: stuck on the page like stickers; in a timeline they go into the moment being written ----------
  // (older pages may still have photos inside the text)
  async function insertImages(files) {
    for (const f of files) {
      try {
        toast(t('entry.addingPhoto'), 1500);
        const { dataUrl, width, height } = await compressImage(f, { max: 1080, quality: 0.8 });
        if (!alive) return;
        if (!editor || !inMoment(editor) || !addPhoto(editor, dataUrl)) stickers.add('photo', { src: dataUrl, a: height / width });
      } catch (e) {
        toast(e.message || t('entry.photoFail'));
      }
    }
  }

  // ---------- weather & place ----------
  // A new page for today gets them by itself once something is written (can be turned off in Settings).
  function autoWeather() {
    if (state.place || state.weather || date !== todayStr() || !autoWeatherOn()) return;
    lookUpHere(date)
      .then(({ place, weather }) => {
        if (!alive || state.place || state.weather || (!place && !weather)) return;
        state.place = place;
        state.weather = weather;
        renderWx();
        changed();
      })
      .catch(() => {});
  }
  function weatherSheet() {
    let pick = state.weather ? { ...state.weather } : null;
    let found = state.place ? { ...state.place } : null; // keeps the position of a looked-up place
    const s = openSheet({
      title: t('wx.title'),
      className: 'wx-sheet',
      body: `<button class="btn ghost wide" data-a="here">${icon('pin')} <span>${esc(t('wx.here'))}</span></button>
        <label class="field"><span>${esc(t('wx.place'))}</span><input class="wx-name" type="text" maxlength="80" autocomplete="off"></label>
        <div class="field"><span>${esc(t('wx.weather'))}</span><div class="wx-grid">${WEATHER.map(
          (w) => `<button class="wx-opt" data-k="${w.k}" aria-pressed="false"><span class="wx-e">${w.e}</span><small>${esc(weatherLabel(w.k))}</small></button>`,
        ).join('')}</div></div>
        <label class="field"><span>${esc(t('wx.temp'))}</span><span class="wx-temp"><input type="number" inputmode="numeric" min="-60" max="60" step="1"><b>°C</b></span></label>
        <div class="row-btns"><button class="btn ghost danger-text" data-a="clear">${esc(t('wx.remove'))}</button><button class="btn primary" data-a="save">${esc(t('common.save'))}</button></div>`,
    });
    const nameEl = s.body.querySelector('.wx-name');
    const tempEl = s.body.querySelector('.wx-temp input');
    const hereBtn = s.body.querySelector('[data-a=here]');
    const fill = () => {
      nameEl.value = found?.name || '';
      tempEl.value = Number.isFinite(pick?.t) ? pick.t : '';
      for (const b of s.body.querySelectorAll('.wx-opt')) {
        const on = b.dataset.k === pick?.k;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      }
    };
    fill();
    s.body.addEventListener('click', async (e) => {
      const opt = e.target.closest('.wx-opt');
      if (opt) {
        pick = pick?.k === opt.dataset.k ? null : { k: opt.dataset.k, t: tempEl.value === '' ? undefined : Number(tempEl.value) };
        return fill();
      }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'here') {
        hereBtn.disabled = true;
        hereBtn.querySelector('span').textContent = t('wx.finding');
        try {
          const r = await lookUpHere(date);
          if (r.place) found = r.place;
          if (r.weather) pick = r.weather;
          fill();
        } catch (err) {
          toast(err?.code === 1 ? t('wx.denied') : t('wx.fail'), 4500);
        }
        hereBtn.disabled = false;
        hereBtn.querySelector('span').textContent = t('wx.here');
      }
      if (a === 'clear') {
        state.place = null;
        state.weather = null;
      }
      if (a === 'save') {
        const name = nameEl.value.trim();
        // a place typed by hand has no position; a looked-up one keeps it while the name is only tidied
        state.place = cleanPlace(name ? { ...(found || {}), name, ...(found && found.name !== name ? { lat: null, lon: null } : {}) } : null);
        const tv = tempEl.value === '' ? NaN : Number(tempEl.value);
        state.weather = cleanWeather(pick ? { ...pick, t: tv } : null);
      }
      if (a === 'clear' || a === 'save') {
        renderWx();
        changed();
        s.close();
      }
    });
  }

  // ---------- audio clips ----------
  function insertAudio(clip) {
    if (!alive || !editor) return;
    const clipNodes = [{ type: 'audio', attrs: clip }, { type: 'paragraph' }];
    const sel = editor.state.selection;
    // a picked-up clip or photo stays: the new clip goes right after it instead of replacing it
    if (!sel.empty && sel.node) editor.chain().focus().insertContentAt(sel.to, clipNodes).run();
    else editor.chain().focus().insertContent(clipNodes).run();
  }

  // ---------- video clips: the file is kept apart from the page, the page holds a card ----------
  let addingVideo = false;
  async function insertVideo(file) {
    if (!file || !alive || !editor || addingVideo) return;
    if (!file.type.startsWith('video/') && !/.(mp4|m4v|mov|webm|mkv|3gp)$/i.test(file.name || '')) return toast(t('vid.cantRead'), 4500);
    if (file.size > VIDEO_MAX_MB * 1024 * 1024) return toast(t('vid.tooBig', VIDEO_MAX_MB), 4500);
    addingVideo = true;
    toast(t('vid.adding'));
    try {
      const blob = new Blob([file], { type: file.type || 'video/mp4' });
      const info = await probeVideo(blob);
      if (!info) return toast(t('vid.cantRead'), 4500);
      const rec = await putMedia(blob);
      if (!alive || !editor) return;
      const nodes = [{ type: 'video', attrs: { mid: rec.id, poster: info.poster, duration: Math.round(info.duration * 10) / 10, w: info.w, h: info.h } }, { type: 'paragraph' }];
      const sel = editor.state.selection;
      if (!sel.empty && sel.node) editor.chain().focus().insertContentAt(sel.to, nodes).run();
      else editor.chain().focus().insertContent(nodes).run();
    } catch {
      toast(t('vid.fail'), 4500);
    } finally {
      addingVideo = false;
    }
  }

  // ---------- writing prompt ----------
  function promptSheetOpen() {
    let p = randomPrompt(promptIdx, pset);
    const s = openSheet({
      title: t('prompt.needIdea'),
      body: `<blockquote class="prompt-big"></blockquote>
        <div class="sheet-actions"><button class="btn ghost" data-a="next">${icon('refresh')} ${esc(t('prompt.other'))}</button><button class="btn primary" data-a="use">${esc(t('prompt.useThis'))}</button></div>`,
    });
    const q = s.body.querySelector('.prompt-big');
    q.textContent = promptText(p, pset);
    s.body.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'next') q.textContent = promptText((p = randomPrompt(p, pset)), pset);
      if (a === 'use') {
        usePrompt(promptText(p, pset));
        s.close();
      }
    });
  }
  // the question goes into the page as a quote, then the cursor waits under it
  function usePrompt(p) {
    if (!editor) return;
    const pos = editor.isEmpty ? 0 : editor.state.selection.from;
    editor
      .chain()
      .focus()
      .insertContentAt(editor.isEmpty ? { from: 0, to: editor.state.doc.content.size } : pos, [
        { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: p }] }] },
        { type: 'paragraph' },
      ])
      .run();
  }

  // ---------- sheets ----------
  function moodSheet() {
    const s = openSheet({
      title: t(dream ? 'dream.moodQ' : 'mood.question'),
      className: 'mood-sheet',
      body: `<div class="mood-grid">${MOODS.map(
        (m) => `<button class="mood-opt ${state.mood === m.key ? 'on' : ''}" data-mood="${m.key}"><span>${m.emoji}</span><small>${esc(m.label)}</small></button>`,
      ).join('')}</div>
      ${state.mood ? `<button class="btn ghost wide" data-mood="">${esc(t('mood.clear'))}</button>` : ''}`,
    });
    s.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mood]');
      if (!b) return;
      state.mood = b.dataset.mood || null;
      renderMood();
      changed();
      s.close();
    });
  }

  function bgSheet() {
    let target = 'entry';
    const s = openSheet({ title: t('bgsheet.title'), className: 'bg-sheet', body: '<div class="bg-sheet-inner"></div>' });
    const inner = s.body.querySelector('.bg-sheet-inner');
    const draw = () => {
      const bk = getBook(book.id);
      const current = target === 'entry' ? state.bg : bk.bg;
      const isOn = (bg) => (target === 'entry' && !state.bg ? false : current?.type === bg.type && (bg.type === 'photo' || current?.id === bg.id));
      inner.innerHTML = `
        <div class="seg" role="tablist">
          <button class="${target === 'entry' ? 'on' : ''}" data-target="entry">${esc(t('scope.entry'))}</button>
          <button class="${target === 'book' ? 'on' : ''}" data-target="book">${esc(t('scope.book'))}</button>
        </div>
        <p class="hint">${target === 'entry' ? esc(t('bgsheet.entryHint')) : t('bgsheet.bookHint', esc(bk.name))}</p>
        <div class="swatches">
          ${target === 'entry' ? `<button class="swatch follow ${!state.bg ? 'on' : ''}" data-bg="follow"><span class="sw paper-mini" data-follow></span><small>${esc(t('bg.follow'))}</small></button>` : ''}
          ${PRESETS.map((p) => `<button class="swatch ${isOn({ type: 'preset', id: p.id }) ? 'on' : ''}" data-bg="${p.id}"><span class="sw paper-${p.id}"></span><small>${esc(p.name)}</small></button>`).join('')}
          <button class="swatch ${current?.type === 'photo' && isOn({ type: 'photo' }) ? 'on' : ''}" data-bg="photo"><span class="sw sw-photo">${icon('image')}</span><small>${esc(t('bg.photo'))}</small></button>
        </div>
        ${current?.type === 'photo' && isOn({ type: 'photo' }) ? `<label class="field range"><span>${esc(t('bgsheet.veil'))}</span><input type="range" min="0.15" max="0.9" step="0.05" value="${current.veil ?? 0.55}" data-veil></label>` : ''}`;
      const follow = inner.querySelector('[data-follow]');
      if (follow) applyBg(follow, bk.bg);
    };
    const setBg = async (bg) => {
      if (target === 'entry') {
        state.bg = bg;
        changed();
      } else {
        await updateBook(book.id, { bg });
        if (state.bg) {
          state.bg = null;
          changed();
        }
        app.sync.soon();
      }
      renderBg();
      draw();
    };
    inner.addEventListener('click', async (e) => {
      const tg = e.target.closest('[data-target]');
      if (tg) {
        target = tg.dataset.target;
        return draw();
      }
      const b = e.target.closest('[data-bg]');
      if (!b) return;
      const v = b.dataset.bg;
      if (v === 'follow') return setBg(null);
      if (v === 'photo') {
        const f = await pickFile();
        if (!f) return;
        try {
          const { dataUrl } = await compressImage(f, { max: 1400, quality: 0.75 });
          return setBg({ type: 'photo', data: dataUrl, veil: 0.55 });
        } catch (err) {
          return toast(err.message);
        }
      }
      setBg({ type: 'preset', id: v });
    });
    inner.addEventListener('input', (e) => {
      if (!e.target.matches('[data-veil]')) return;
      const veil = Number(e.target.value);
      const cur = target === 'entry' ? state.bg : getBook(book.id).bg;
      const nb = { ...cur, veil };
      if (target === 'entry') state.bg = nb;
      applyBg(paper, target === 'entry' ? nb : resolveBg(state.bg, { bg: nb }));
      saveVeil(nb);
    });
    const saveVeil = debounce(async (nb) => {
      if (target === 'entry') changed();
      else {
        await updateBook(book.id, { bg: nb });
        app.sync.soon();
      }
    }, 400);
    draw();
  }

  async function deletePage() {
    const ok = await confirmSheet({
      title: t('entry.deleteQ'),
      message: t('entry.deleteMsg', esc(formatLong(date))),
      ok: t('common.delete'),
      danger: true,
    });
    if (!ok) return;
    save.cancel();
    await saving; // a save already on its way must not bring the page back
    if (state.existed || getEntry(id)) await deleteEntry(id);
    state.existed = false;
    alive = false;
    app.sync.soon();
    toast(t('entry.deleted'));
    app.back();
  }

  // ---------- voice ----------
  if (voiceSupported) {
    voice = createVoice({
      onFinal: (x) => editor && insertSpoken(editor, x),
      onInterim: (x) => {
        bubble.hidden = !voice?.isActive();
        bubble.textContent = x || t('voice.listening');
      },
      onState: (on) => {
        view.querySelector('[data-act=mic]')?.classList.toggle('rec', on);
        bubble.hidden = !on;
        if (on) bubble.textContent = t('voice.listening');
      },
      onError: (m) => toast(m, 4000),
    });
  }

  // ---------- events ----------
  view.addEventListener('pointerdown', (e) => {
    // keep the editor / tag box focused (and the phone keyboard open) when tapping these
    if (e.target.closest('.toolbar button, [data-sugg], [data-untag], [data-psugg], [data-unperson]')) e.preventDefault();
  });
  view.addEventListener('click', (e) => {
    const lang = e.target.closest('[data-lang]');
    if (lang) return app.setLang(lang.dataset.lang); // re-renders this page after saving it
    if (e.target.closest('[data-hs]')) return;
    const tl = e.target.closest('[data-tool]');
    if (tl && editor) {
      TOOLS.find((x) => x.id === tl.dataset.tool)?.run(editor);
      return;
    }
    const f = e.target.closest('.tool-panel [data-font]');
    if (f && editor) {
      setFont(editor, f.dataset.font);
      return closePanel();
    }
    const z = e.target.closest('.tool-panel [data-size]');
    if (z && editor) {
      setSize(editor, z.dataset.size);
      return closePanel();
    }
    const un = e.target.closest('[data-untag]');
    if (un) return removeTag(un.dataset.untag);
    const sg = e.target.closest('[data-sugg]');
    if (sg) {
      tagInput.value = '';
      addTag(sg.dataset.sugg);
      return renderSuggest();
    }
    const unp = e.target.closest('[data-unperson]');
    if (unp) return removePerson(unp.dataset.unperson);
    const ps = e.target.closest('[data-psugg]');
    if (ps) {
      pplInput.value = '';
      addPerson(ps.dataset.psugg);
      return renderPplSuggest();
    }
    const field = e.target.closest('.tag-field');
    const fieldInput = field?.querySelector('input');
    if (fieldInput && !fieldInput.disabled) fieldInput.focus();
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    if (act !== 'font' && act !== 'size' && panelKind) closePanel();
    if (act === 'back') app.back();
    if (act === 'del') deletePage();
    if (act === 'fav') {
      state.fav = !state.fav;
      renderFav();
      changed();
    }
    if (act === 'mood') moodSheet();
    if (act === 'draw') sketch?.enter();
    if (act === 'bg') bgSheet();
    if (act === 'wx') weatherSheet();
    if (act === 'book') app.pickBook();
    if (act === 'font' || act === 'size') togglePanel(act);
    if (act === 'prompt') promptSheetOpen();
    if (act === 'use-prompt') usePrompt(promptText(promptIdx, pset));
    if (act === 'next-prompt') {
      promptIdx = randomPrompt(promptIdx, pset);
      renderChip();
    }
    if (act === 'image') pickFile().then((file) => file && insertImages([file]));
    if (act === 'mic') voice?.toggle();
    if (act === 'sticker') stickerSheet((v) => stickers.add(v));
    if (act === 'video') pickFile('video/*').then((file) => file && insertVideo(file));
    if (act === 'audio') audioSheet({ onAudio: insertAudio, beforeRecord: () => voice?.isActive() && voice.stop() });
    if (act === 'undo') editor?.chain().focus().undo().run();
    if (act === 'redo') editor?.chain().focus().redo().run();
  });
  titleEl.addEventListener('input', () => {
    state.title = titleEl.value.replace(/\n/g, ' ');
    autosize();
    changed();
  });
  titleEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      editor?.commands.focus('start');
    }
  });
  // tag box: Enter, comma or space finishes a tag; Backspace in an empty box takes the last one off
  tagInput.addEventListener('input', () => {
    const parts = tagInput.value.split(/[\s,]+/);
    if (parts.length > 1) {
      tagInput.value = parts.pop();
      for (const x of parts) addTag(x);
    }
    renderSuggest();
  });
  tagInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitInput();
    } else if (e.key === 'Backspace' && !tagInput.value && state.tags.length) {
      removeTag(state.tags[state.tags.length - 1]);
    }
  });
  tagInput.addEventListener('focus', renderSuggest);
  // people box: Enter or comma finishes a name (names may have spaces); Backspace in an empty box takes the last one off
  pplInput.addEventListener('input', () => {
    const parts = pplInput.value.split(/[,;\n]+/);
    if (parts.length > 1) {
      pplInput.value = parts.pop();
      for (const x of parts) addPerson(x);
    }
    renderPplSuggest();
  });
  pplInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitPerson();
    } else if (e.key === 'Backspace' && !pplInput.value && state.people.length) {
      removePerson(personKey(state.people[state.people.length - 1]));
    }
  });
  pplInput.addEventListener('focus', renderPplSuggest);
  pplInput.addEventListener('blur', () => {
    commitPerson();
    pplSuggest.hidden = true;
  });
  tagInput.addEventListener('blur', () => {
    commitInput();
    suggestEl.hidden = true;
  });
  const onHide = () => {
    if (document.visibilityState !== 'hidden') return;
    sketch?.flush();
    save.flush();
  };
  document.addEventListener('visibilitychange', onHide);
  const onSaveKey = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 's') return;
    e.preventDefault();
    sketch?.flush();
    if (save.pending()) save.flush();
    else if (state.existed) setStatus(t('entry.saved'), true);
  };
  document.addEventListener('keydown', onSaveKey);
  // the title's height depends on its font and width: measure again once fonts load or the screen changes size
  document.fonts?.ready.then(() => alive && autosize());
  window.addEventListener('resize', autosize);

  // ---------- cleanup ----------
  return async () => {
    document.removeEventListener('visibilitychange', onHide);
    document.removeEventListener('keydown', onSaveKey);
    window.removeEventListener('resize', autosize);
    voice?.stop();
    if (tagInput.value.trim()) commitInput();
    if (pplInput.value.trim()) commitPerson();
    if (alive) {
      sketch?.flush();
      save.flush();
      await saving;
      if (state.existed && isEmpty()) {
        await deleteEntry(id);
        app.sync.soon();
      }
    }
    alive = false;
    tbHints.destroy();
    tpHints.destroy();
    stickers.destroy();
    sketch?.destroy();
    editor?.destroy();
    editor = null;
  };
}
