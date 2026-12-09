// PIN keypad screen: unlock, or set a new PIN (typed twice).
import { h, esc } from './util.js';
import { t } from './i18n.js';
import { icon, confirmSheet, toast } from './ui.js';
import { PIN_LENGTH, checkPin, setPin, lockoutRemaining } from './pin.js';

export function showPinPad({ mode = 'unlock', onDone, onCancel, onForgot }) {
  let first = null;
  let value = '';
  const el = h(`<div class="lock" role="dialog" aria-modal="true" aria-label="${esc(t('pin.title'))}">
    <div class="lock-inner">
      <div class="lock-logo">${icon('lock')}</div>
      <h1 class="lock-title"></h1>
      <p class="lock-sub"></p>
      <div class="pin-dots">${'<i></i>'.repeat(PIN_LENGTH)}</div>
      <div class="keypad">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-k="${n}">${n}</button>`).join('')}
        <button data-k="x" class="kp-text">${esc(mode === 'unlock' ? (onForgot ? t('lock.forgot') : '') : t('common.cancel'))}</button>
        <button data-k="0">0</button>
        <button data-k="b" aria-label="${esc(t('lock.backspace'))}">${icon('backspace')}</button>
      </div>
    </div></div>`);
  document.body.appendChild(el);
  const title = el.querySelector('.lock-title');
  const sub = el.querySelector('.lock-sub');
  const dots = [...el.querySelectorAll('.pin-dots i')];

  const setText = () => {
    if (mode === 'unlock') {
      title.textContent = t('lock.locked');
      const wait = lockoutRemaining();
      sub.textContent = wait ? t('lock.wait', Math.ceil(wait / 1000)) : t('lock.enter');
    } else {
      title.textContent = first ? t('lock.repeat') : t('lock.new');
      sub.textContent = first ? t('lock.repeatSub') : t('lock.newSub', PIN_LENGTH);
    }
  };
  const paint = () => dots.forEach((d, i) => d.classList.toggle('on', i < value.length));
  const shake = () => {
    el.querySelector('.pin-dots').classList.remove('shake');
    void el.offsetWidth;
    el.querySelector('.pin-dots').classList.add('shake');
    navigator.vibrate?.(80);
  };
  const close = () => {
    document.removeEventListener('keydown', onKey);
    el.classList.add('out');
    setTimeout(() => el.remove(), 180);
  };

  async function complete() {
    if (mode === 'unlock') {
      if (lockoutRemaining()) {
        value = '';
        paint();
        setText();
        return shake();
      }
      if (await checkPin(value)) {
        close();
        return onDone?.();
      }
      value = '';
      paint();
      setText();
      return shake();
    }
    if (!first) {
      first = value;
      value = '';
      paint();
      return setText();
    }
    if (first !== value) {
      first = null;
      value = '';
      paint();
      setText();
      sub.textContent = t('lock.mismatch');
      return shake();
    }
    await setPin(value);
    close();
    onDone?.();
  }

  function press(k) {
    if (k === 'b') value = value.slice(0, -1);
    else if (k === 'x') {
      if (mode === 'set') {
        close();
        return onCancel?.();
      }
      if (onForgot) return onForgot(close);
      return;
    } else if (/^\d$/.test(k) && value.length < PIN_LENGTH) value += k;
    paint();
    if (value.length === PIN_LENGTH) setTimeout(complete, 120);
  }
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]');
    if (b) press(b.dataset.k);
  });
  const onKey = (e) => {
    if (/^\d$/.test(e.key)) press(e.key);
    if (e.key === 'Backspace') press('b');
  };
  document.addEventListener('keydown', onKey);
  setText();
  return { close };
}

export async function forgotPinFlow({ isConnected, verify, wipe, clearPin }, closePad) {
  if (isConnected()) {
    const ok = await confirmSheet({
      title: t('lock.forgotQ'),
      message: esc(t('lock.forgotGoogle')),
      ok: t('lock.forgotGoogleOk'),
    });
    if (!ok) return;
    try {
      if (await verify()) {
        clearPin();
        closePad();
        toast(t('lock.cleared'));
      } else toast(t('lock.otherAccount'));
    } catch (e) {
      toast(e.message || t('g.failed'));
    }
    return;
  }
  const ok = await confirmSheet({
    title: t('lock.forgotQ'),
    message: t('lock.forgotWipe'),
    ok: t('lock.forgotWipeOk'),
    danger: true,
  });
  if (!ok) return;
  await wipe();
  clearPin();
  closePad();
}
