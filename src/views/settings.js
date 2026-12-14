// Settings: Google account + sync, PIN lock, look, backup. (Books live on the Rak tab; the
// language switch sits in the app bar on every screen.)
import { h, esc, formatTime, relativeAgo } from '../util.js';
import { t } from '../i18n.js';
import { exportAll, importAll, pendingCount } from '../store.js';
import * as google from '../google.js';
import { hasPin, clearPin, autoLockMs, setAutoLockMs } from '../pin.js';
import { showPinPad } from '../lock.js';
import { pickFile } from '../image.js';
import { icon, openSheet, confirmSheet, toast } from '../ui.js';
import { resetTours } from '../tour.js';
import { isPlayApp } from '../install.js';
import { canInstall, onInstallChange } from '../install.js';

export function renderSettings(root, app) {
  const view = h('<div class="view settings-view"></div>');
  root.appendChild(view);
  let unsub = null;

  function accountHtml(s) {
    if (!google.isConfigured()) return `<p class="hint">${t('acc.notConfigured')}</p>`;
    const acc = google.account();
    if (!acc) {
      return `<p class="hint">${t('acc.localOnly')}</p>
        <button class="btn google wide" data-act="connect"><span class="g-logo">G</span> ${esc(t('acc.signIn'))}</button>`;
    }
    const statusText = {
      syncing: t('acc.syncing'),
      ok: t('acc.synced', s.lastSync ? `${formatTime(s.lastSync)} (${relativeAgo(s.lastSync)})` : ''),
      'needs-tap': t('acc.needsTap'),
      offline: t('acc.offline'),
      error: t('acc.error', esc(s.error?.message || '')),
      local: '',
    }[s.status];
    return `<div class="acc">
        ${acc.picture ? `<img class="acc-pic" src="${esc(acc.picture)}" alt="" referrerpolicy="no-referrer">` : `<span class="acc-pic">${esc(acc.name[0] || '?')}</span>`}
        <div><strong>${esc(acc.name)}</strong><small>${esc(acc.email)}</small></div></div>
      <p class="sync-line ${s.status}">${icon('cloud')} ${statusText}${s.pending ? ` · ${t('acc.pending', s.pending)}` : ''}</p>
      <div class="row-btns"><button class="btn primary" data-act="sync" ${s.status === 'syncing' ? 'disabled' : ''}>${icon('refresh')} ${esc(t('acc.syncNow'))}</button>
      <button class="btn ghost" data-act="signout">${esc(t('acc.signOut'))}</button></div>`;
  }

  const seg = (key, current, options) =>
    `<div class="seg" data-seg="${key}">${options.map(([v, l]) => `<button class="${current === v ? 'on' : ''}" data-v="${v}">${esc(l)}</button>`).join('')}</div>`;

  function draw() {
    const theme = localStorage.getItem('lembar.theme') || 'auto';
    const lockMs = autoLockMs();
    view.innerHTML = `
      <h1 class="page-title">${esc(t('tab.settings'))}</h1>

      <section class="card" data-tour="acc"><h2 class="card-title">${icon('cloud')} ${esc(t('acc.title'))}</h2><div class="acc-box"></div></section>

      ${
        canInstall()
          ? `<section class="card"><h2 class="card-title">${icon('phone')} ${esc(t('inst.title'))}</h2>
        <button class="btn primary wide" data-act="install">${icon('download')} ${esc(t('inst.btn'))}</button></section>`
          : ''
      }

      <section class="card" data-tour="pin"><h2 class="card-title">${icon('lock')} ${esc(t('pin.title'))}</h2>
        ${
          hasPin()
            ? `<p class="hint">${esc(t('pin.onHint'))}</p>
          <label class="field"><span>${esc(t('pin.autoLock'))}</span>
            <select data-act="autolock">
              ${[
                [0, t('pin.now')],
                [60000, t('pin.min', 1)],
                [300000, t('pin.min', 5)],
              ]
                .map(([v, l]) => `<option value="${v}" ${lockMs === v ? 'selected' : ''}>${esc(l)}</option>`)
                .join('')}
            </select></label>
          <div class="row-btns"><button class="btn ghost" data-act="changepin">${esc(t('pin.change'))}</button><button class="btn ghost danger-text" data-act="removepin">${esc(t('pin.remove'))}</button></div>`
            : `<p class="hint">${esc(t('pin.offHint'))}</p><button class="btn primary wide" data-act="setpin">${esc(t('pin.set'))}</button>`
        }
      </section>

      <section class="card"><h2 class="card-title">${icon('palette')} ${esc(t('set.look'))}</h2>
        <div class="field"><span>${esc(t('set.theme'))}</span>${seg('theme', theme, [
          ['auto', t('set.auto')],
          ['light', t('set.light')],
          ['dark', t('set.dark')],
        ])}</div>
        <div class="field"><span>${esc(t('set.motion'))}</span>${seg('motion', localStorage.getItem('lembar.motion') || 'on', [
          ['on', t('set.on')],
          ['off', t('set.off')],
        ])}</div>
        <div class="field"><span>${esc(t('set.start'))}</span>${seg('start', localStorage.getItem('lembar.start') || 'kalender', [
          ['kalender', t('tab.home')],
          ['rak', t('set.shelf')],
        ])}</div>
      </section>

      <section class="card"><h2 class="card-title">${icon('cloudsun')} ${esc(t('set.pages'))}</h2>
        <div class="field"><span>${esc(t('set.autoWx'))}</span>${seg('autowx', localStorage.getItem('lembar.autowx') || 'on', [
          ['on', t('set.on')],
          ['off', t('set.off')],
        ])}</div>
      </section>

      <section class="card" data-tour="backup"><h2 class="card-title">${icon('download')} ${esc(t('backup.title'))}</h2>
        <p class="hint">${esc(t('backup.hint'))}</p>
        <div class="row-btns"><button class="btn ghost" data-act="export">${icon('download')} ${esc(t('backup.export'))}</button>
        <button class="btn ghost" data-act="import">${icon('upload')} ${esc(t('backup.import'))}</button></div>
      </section>

      <p class="about">${t('set.about', __APP_VERSION__)}</p>
      ${isPlayApp() ? '' : `<a class="btn kofi" href="https://ko-fi.com/Q8U62AZYPA" target="_blank" rel="noopener">${icon('coffee')} ${esc(t('set.kofi'))}</a>`}
      <button class="about-btn" data-act="tour">${esc(t('tour.again'))}</button>
      <button class="about-btn wide-only" data-act="keys">${esc(t('kb.title'))}</button>`;
    if (unsub) unsub();
    unsub = app.sync.subscribe((s) => {
      const box = view.querySelector('.acc-box');
      if (!box) return;
      box.innerHTML = accountHtml(s);
      google.armSignIn(box);
    });
  }

  // ---------- sign out ----------
  async function signOut() {
    const pending = pendingCount();
    const s = openSheet({
      title: t('out.title'),
      body: `<p class="sheet-msg">${t('out.msg', pending)}</p>
        <div class="menu">
          <button class="menu-item" data-a="keep">${icon('phone')}<span>${esc(t('out.keep'))}<small>${esc(t('out.keepSub'))}</small></span></button>
          <button class="menu-item danger" data-a="wipe">${icon('trash')}<span>${esc(t('out.wipe'))}<small>${esc(pending ? t('out.wipeLose') : t('out.wipeSub'))}</small></span></button>
        </div>`,
    });
    s.body.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (!a) return;
      s.close();
      await app.signOut(a === 'wipe');
      draw();
    });
  }

  // ---------- events ----------
  view.addEventListener('click', async (e) => {
    const sg = e.target.closest('[data-seg] [data-v]');
    if (sg) {
      const key = sg.parentElement.dataset.seg;
      localStorage.setItem(`lembar.${key}`, sg.dataset.v);
      app.applyLook();
      return draw();
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'connect') {
      try {
        await app.connectGoogle();
      } catch (err) {
        toast(err.message || t('g.failed'), 4000);
      }
      draw();
    }
    if (act === 'sync') app.sync.run({ interactive: true });
    if (act === 'install') app.install();
    if (act === 'keys') app.shortcuts();
    if (act === 'tour') {
      resetTours();
      window.scrollTo(0, 0);
      app.showTour();
    }
    if (act === 'signout') signOut();
    if (act === 'setpin' || act === 'changepin') {
      showPinPad({
        mode: 'set',
        onDone: () => {
          toast(t('pin.done'));
          draw();
        },
      });
    }
    if (act === 'removepin') {
      const ok = await confirmSheet({ title: t('pin.removeQ'), message: esc(t('pin.removeMsg')), ok: t('pin.removeOk') });
      if (ok) {
        clearPin();
        draw();
      }
    }
    if (act === 'export') {
      const data = await exportAll();
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${t('backup.file')}-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
    if (act === 'import') {
      const f = await pickFile('application/json,.json');
      if (!f) return;
      try {
        const res = await importAll(JSON.parse(await f.text()));
        toast(t('backup.restored', res.entries, res.books));
        app.sync.soon();
        draw();
      } catch (err) {
        toast(err.message || t('backup.broken'), 4000);
      }
    }
  });
  view.addEventListener('change', (e) => {
    if (e.target.matches('[data-act=autolock]')) setAutoLockMs(Number(e.target.value));
  });

  draw();
  const unInstall = onInstallChange(() => draw());
  return {
    redraw: draw,
    cleanup: () => {
      unsub?.();
      unInstall();
    },
  };
}
