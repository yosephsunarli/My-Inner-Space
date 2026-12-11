// "Install as app". Chrome, Edge and Samsung Internet hand over their install prompt so our own
// button can open it; iPhone/iPad have no prompt, so there we show how to add it to the home screen.
let deferred = null; // the browser's install prompt, kept for our button
const subs = new Set();
const emit = (what) => subs.forEach((fn) => fn(what));

export const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// true when a tap on "Install" can do something here
export const canInstall = () => !isInstalled() && (!!deferred || isIOS());

export function onInstallChange(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // our bar replaces the browser's own little banner
  deferred = e;
  emit();
});
window.addEventListener('appinstalled', () => {
  deferred = null;
  emit('installed');
});

// 'accepted' | 'dismissed' | 'ios' (show the steps) | 'none'
export async function install() {
  if (deferred) {
    const ev = deferred;
    deferred = null; // a prompt opens only once; the browser offers a new one later
    emit();
    await ev.prompt();
    const choice = await ev.userChoice.catch(() => null);
    return choice?.outcome || 'dismissed';
  }
  return isIOS() && !isInstalled() ? 'ios' : 'none';
}
