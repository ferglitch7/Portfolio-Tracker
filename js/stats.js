// Context figures for the asset detail screen: the day's range, distance from
// the high, market cap. Whatever the available sources return; nothing made up.
// Each row is { label, value } already formatted for display.

import * as F from './format.js';

const CG = 'https://api.coingecko.com/api/v3';
const CB = 'https://api.exchange.coinbase.com';
const FINNHUB = 'https://finnhub.io/api/v1';
const TD = 'https://api.twelvedata.com';
const FNG = 'https://api.alternative.me/fng/?limit=1';

// Crypto Fear & Greed index (alternative.me, free, no key). Updated once a day.
const FG_NAMES = { 'Extreme Fear': 'Miedo extremo', Fear: 'Miedo', Neutral: 'Neutral', Greed: 'Codicia', 'Extreme Greed': 'Codicia extrema' };
let fgHit = null; // { t, fg }
/** { value 0–100, label } or null. Never throws. */
export async function loadFearGreed() {
  if (fgHit && Date.now() - fgHit.t < 30 * 60e3) return fgHit.fg;
  try {
    const d = ((await json(FNG)).data || [])[0];
    const value = Math.round(Number(d && d.value));
    if (Number.isFinite(value) && value >= 0 && value <= 100) {
      fgHit = { t: Date.now(), fg: { value, label: FG_NAMES[d.value_classification] || fgName(value) } };
    }
  } catch { /* keep whatever was cached */ }
  return fgHit ? fgHit.fg : null;
}
/** Same bands as alternative.me: 0–24, 25–46, 47–54, 55–75, 76–100. */
export const fgName = v => v < 25 ? 'Miedo extremo' : v < 47 ? 'Miedo' : v < 55 ? 'Neutral' : v < 76 ? 'Codicia' : 'Codicia extrema';

const cache = new Map(); // asset id -> { t, raw }
const num = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };

async function json(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

// raw: { high, low, peak, peakLabel, cap } in USD, any of them may be null.
async function crypto(a) {
  try {
    const d = (await json(`${CG}/coins/markets?vs_currency=usd&ids=${encodeURIComponent(a.cg)}`))[0];
    if (d) return { dayLabel: '24 h', high: num(d.high_24h), low: num(d.low_24h), peak: num(d.ath), peakLabel: 'Máximo histórico', cap: num(d.market_cap) };
  } catch { /* rate limited: fall through to the exchange */ }
  if (!a.cb) return null;
  const s = await json(`${CB}/products/${a.cb}/stats`);
  return { dayLabel: '24 h', high: num(s.high), low: num(s.low), peak: null, cap: null };
}

async function twelve(sym, key) {
  const d = await json(`${TD}/quote?symbol=${encodeURIComponent(sym)}&apikey=${encodeURIComponent(key)}`);
  if (d.status === 'error' || d.code) throw new Error(d.message || 'error');
  const y = d.fifty_two_week || {};
  return { dayLabel: 'del día', high: num(d.high), low: num(d.low), peak: num(y.high), peakLabel: 'Máximo de 52 semanas', cap: null };
}

async function stock(a, { finnhubKey, historyKey }) {
  const sym = a.sym.replace('-', '.');
  if (finnhubKey) {
    try {
      const token = encodeURIComponent(finnhubKey);
      const [q, m] = await Promise.all([
        json(`${FINNHUB}/quote?symbol=${encodeURIComponent(sym)}&token=${token}`),
        json(`${FINNHUB}/stock/metric?symbol=${encodeURIComponent(sym)}&metric=all&token=${token}`).catch(() => null),
      ]);
      const metric = (m && m.metric) || {};
      const capM = num(metric.marketCapitalization); // reported in millions
      return { dayLabel: 'del día', high: num(q.h), low: num(q.l), peak: num(metric['52WeekHigh']), peakLabel: 'Máximo de 52 semanas', cap: capM ? capM * 1e6 : null };
    } catch { /* try the other source */ }
  }
  return historyKey ? twelve(sym, historyKey) : null;
}

async function fetchRaw(a, keys) {
  if (a.kind === 'crypto') return crypto(a);
  if (a.kind === 'stock') return stock(a, keys);
  if (a.kind === 'metal' && a.sym === 'XAU' && keys.historyKey) return twelve('XAU/USD', keys.historyKey);
  return null;
}

/** price: live USD price; rate: display currency per USD. Never throws. */
export async function loadStats(a, { price, rate, ccy, finnhubKey, historyKey }) {
  const fgP = a.kind === 'crypto' && a.cg === 'bitcoin' ? loadFearGreed() : null;
  let hit = cache.get(a.id);
  if (!hit || Date.now() - hit.t > 5 * 60e3) {
    try {
      const raw = await fetchRaw(a, { finnhubKey, historyKey });
      if (raw) { hit = { t: Date.now(), raw }; cache.set(a.id, hit); }
    } catch { /* keep whatever was cached */ }
  }
  const s = hit ? hit.raw : {}, rows = [];
  const money = v => F.price(v * rate, ccy);
  if (s.high) rows.push({ label: `Máximo ${s.dayLabel}`, value: money(s.high) });
  if (s.low) rows.push({ label: `Mínimo ${s.dayLabel}`, value: money(s.low) });
  if (s.peak) {
    rows.push({ label: s.peakLabel, value: money(s.peak) });
    if (price) rows.push({ label: 'Distancia al máximo', value: F.pct(Math.min(0, price / s.peak - 1)) });
  }
  if (s.cap) rows.push({ label: 'Capitalización', value: F.compactMoney(s.cap * rate, ccy) });
  const fg = fgP && await fgP;
  if (fg) rows.push({ label: 'Miedo y codicia', value: `${fg.value} · ${fg.label}`, fg });
  return rows;
}
