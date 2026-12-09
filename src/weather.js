// Weather + place for a diary page. Free services, no API key:
//   Open-Meteo (weather now, forecast-range days, and the archive for older days)
//   BigDataCloud reverse-geocode-client (the place name for the phone's own location)
// Nothing is sent anywhere until the page asks for it (automatically for today's page once you write,
// or with the "Pakai lokasi sekarang" button). Only a rounded position (about 1 km) is kept.
import { t, getLang } from './i18n.js';
import { todayStr, parseDate } from './util.js';

// weather kinds the page can show; `n` = the night look for "now" readings
export const WEATHER = [
  { k: 'clear', e: '☀️', n: '🌙' },
  { k: 'partly', e: '⛅', n: '☁️' },
  { k: 'cloudy', e: '☁️' },
  { k: 'fog', e: '🌫️' },
  { k: 'drizzle', e: '🌦️' },
  { k: 'rain', e: '🌧️' },
  { k: 'storm', e: '⛈️' },
  { k: 'wind', e: '💨' },
  { k: 'snow', e: '❄️' },
];
export const weatherKind = (k) => WEATHER.find((w) => w.k === k) || null;
export const weatherEmoji = (w) => {
  const kind = weatherKind(w?.k);
  if (!kind) return '';
  return w.night && kind.n ? kind.n : kind.e;
};

// WMO weather code (Open-Meteo) -> one of the kinds above
export function kindFromCode(code) {
  const c = Number(code);
  if (c === 0) return 'clear';
  if (c === 1 || c === 2) return 'partly';
  if (c === 3) return 'cloudy';
  if (c === 45 || c === 48) return 'fog';
  if (c >= 51 && c <= 57) return 'drizzle';
  if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return 'rain';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
  if (c >= 95 && c <= 99) return 'storm';
  return 'cloudy';
}

// what a page keeps: { name, lat, lon } and { k, t, night }
export function cleanPlace(p) {
  if (!p || typeof p !== 'object') return null;
  const name = typeof p.name === 'string' ? p.name.trim().slice(0, 80) : '';
  const num = (v, lim) => (Number.isFinite(v) && Math.abs(v) <= lim ? Math.round(v * 100) / 100 : null);
  const lat = num(p.lat, 90);
  const lon = num(p.lon, 180);
  if (!name && (lat === null || lon === null)) return null;
  return { name, lat, lon };
}
export function cleanWeather(w) {
  if (!w || typeof w !== 'object' || !weatherKind(w.k)) return null;
  const out = { k: w.k };
  if (Number.isFinite(w.t) && w.t > -90 && w.t < 70) out.t = Math.round(w.t);
  if (w.night) out.night = true;
  return out;
}
export function weatherLine(place, weather) {
  const parts = [];
  if (weather) parts.push(`${weatherEmoji(weather)}${Number.isFinite(weather.t) ? ` ${weather.t}°` : ''}`);
  if (place?.name) parts.push(place.name);
  return parts.join(' · ');
}

const DAY = 86400000;
const getJson = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};

export function getPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(Object.assign(new Error('geo'), { code: 2 }));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      (e) => reject(e),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 15 * 60000 },
    );
  });
}

// Weather at lat/lon on `date` (YYYY-MM-DD): right now for today, that day's main weather otherwise.
export async function fetchWeather(lat, lon, date) {
  const base = `latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&timezone=auto`;
  const today = todayStr();
  if (date === today) {
    const d = await getJson(`https://api.open-meteo.com/v1/forecast?${base}&current=temperature_2m,weather_code,is_day`);
    return cleanWeather({ k: kindFromCode(d.current?.weather_code), t: d.current?.temperature_2m, night: d.current?.is_day === 0 });
  }
  const days = Math.round((parseDate(date) - parseDate(today)) / DAY);
  if (days > 14) return null; // too far ahead to know
  // the forecast service covers about the last three months; older days come from the archive
  const host = days >= -85 ? 'https://api.open-meteo.com/v1/forecast' : 'https://archive-api.open-meteo.com/v1/archive';
  const d = await getJson(`${host}?${base}&daily=weather_code,temperature_2m_max&start_date=${date}&end_date=${date}`);
  const code = d.daily?.weather_code?.[0];
  if (code == null) return null;
  return cleanWeather({ k: kindFromCode(code), t: d.daily?.temperature_2m_max?.[0] });
}

// "Tanah Abang, Jakarta" style name for a position (in the app language)
export async function fetchPlaceName(lat, lon) {
  const d = await getJson(
    `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&localityLanguage=${getLang()}`,
  );
  const city = d.city || d.principalSubdivision || '';
  const local = d.locality && d.locality !== city ? d.locality : '';
  return [local, city].filter(Boolean).join(', ') || d.countryName || '';
}

// Everything for one page. Throws { code: 1 } when location is refused.
export async function lookUpHere(date) {
  const pos = await getPosition();
  const [weather, name] = await Promise.all([fetchWeather(pos.lat, pos.lon, date).catch(() => null), fetchPlaceName(pos.lat, pos.lon).catch(() => '')]);
  return { place: cleanPlace({ name, lat: pos.lat, lon: pos.lon }), weather };
}

export const autoWeatherOn = () => localStorage.getItem('lembar.autowx') !== 'off';
export const weatherLabel = (k) => t(`wx.${k}`);
