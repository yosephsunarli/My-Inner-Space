// Mood list. `score` (1-5) feeds the mood line chart and the year-in-colour grid.
// The stored key never changes; the label follows the app language.
import { t } from './i18n.js';

const mood = (key, emoji, score) => ({
  key,
  emoji,
  score,
  get label() {
    return t('mood.' + key);
  },
});
export const MOODS = [
  mood('luarbiasa', '🤩', 5),
  mood('senang', '😄', 4),
  mood('syukur', '🥰', 4),
  mood('tenang', '😌', 4),
  mood('biasa', '😐', 3),
  mood('capek', '😴', 2),
  mood('cemas', '😰', 2),
  mood('sedih', '😔', 2),
  mood('marah', '😠', 1),
  mood('hancur', '😭', 1),
];

const BY_KEY = new Map(MOODS.map((m) => [m.key, m]));
export const moodOf = (key) => BY_KEY.get(key) || null;

// One colour per score step, warm-to-cool, used for the year grid (light/dark tuned in CSS vars).
export const SCORE_VARS = ['', '--mood-1', '--mood-2', '--mood-3', '--mood-4', '--mood-5'];
export const scoreLabel = (s) => t('score.' + s);
