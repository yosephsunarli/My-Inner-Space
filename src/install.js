// "Install as app". Chrome, Edge and Samsung Internet hand over their install prompt so our own
// button can open it; iPhone/iPad have no prompt, so there we show how to add it to the home screen.
let deferred = null; // the browser's install prompt, kept for our button
const subs = new Set();
const emit = (what) => subs.forEach((fn) => fn(what));

// Opened as the Play Store app (a Trusted Web Activity): Chrome names the app in the referrer of the
// first page only, so this tab keeps the answer for later pages (the sign-in comes back through a reload).
export const PLAY_PACKAGE = 'app.myinnerspace.diary';
const PLAY_KEY = 'lembar.playApp';
try {
  if (document.referrer.startsWith('android-app://' + PLAY_PACKAGE)) sessionStorage.setItem(PLAY_KEY, '1');
} catch {}
export const isPlayApp = () => {
  try {
    return sessionStorage.getItem(PLAY_KEY) === '1';
  } catch {
    return false;
  }
};

export const isInstalled = () =>
  isPlayApp() ||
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
