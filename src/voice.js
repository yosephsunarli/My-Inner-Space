// Voice typing with the browser's speech recognition (Chrome / Edge / Safari). Listens in the
// app's language (Indonesian or English).
import { t, getLang } from './i18n.js';
// Android Chrome is unreliable with continuous mode, so each phrase is one short session and
// we restart automatically until the user taps the mic again.
const SR = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
export const voiceSupported = !!SR;

export function createVoice({ onFinal, onInterim = () => {}, onState = () => {}, onError = () => {} }) {
  let rec = null;
  let active = false;

  function start() {
    if (!SR || active) return;
    active = true;
    onState(true);
    listen();
  }
  function listen() {
    rec = new SR();
    rec.lang = getLang() === 'en' ? 'en-US' : 'id-ID';
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r.isFinal) onFinal(r[0].transcript.trim());
        else interim += r[0].transcript;
      }
      onInterim(interim);
    };
    rec.onerror = (ev) => {
      if (ev.error === 'no-speech' || ev.error === 'aborted') return;
      const msg = {
        'not-allowed': t('voice.denied'),
        'service-not-allowed': t('voice.notAllowed'),
        network: t('voice.network'),
      }[ev.error] || t('voice.error');
      onError(msg);
      stop();
    };
    rec.onend = () => {
      onInterim('');
      if (active) {
        try {
          listen();
        } catch {
          stop();
        }
      }
    };
    try {
      rec.start();
    } catch {
      /* already started */
    }
  }
  function stop() {
    active = false;
    onState(false);
    onInterim('');
    try {
      rec?.stop();
    } catch {
      /* ignore */
    }
    rec = null;
  }
  return { start, stop, toggle: () => (active ? stop() : start()), isActive: () => active };
}
