// Context figures for the asset detail screen: the day's range, distance from
// the high, market cap. Whatever the available sources return; nothing made up.
// Each row is { label, value } already formatted for display.

import * as F from './format.js';

const CG = 'https://api.coingecko.com/api/v3';
const CB = 'https://api.exchange.coinbase.com';
const FINNHUB = 'https://finnhub.io/api/v1';
const TD = 'https://api.twelvedata.com';
const FNG = 'https://api.alternative.me/fng/?limit=31';
const RANKING = 'data/ranking.json'; // daily snapshot of companiesmarketcap.com (GitHub Action)

// Crypto Fear & Greed index (alternative.me, free, no key). Updated once a day.
const FG_NAMES = { 'Extreme Fear': 'Miedo extremo', Fear: 'Miedo', Neutral: 'Neutral', Greed: 'Codicia', 'Extreme Greed': 'Codicia extrema' };
let fgHit = null; // { t, fg }
const fgPoint = d => {
  const value = Math.round(Number(d && d.value));
  return Number.isFinite(value) && value >= 0 && value <= 100 ? { value, label: FG_NAMES[d.value_classification] || fgName(value) } : null;
};
/** { value 0–100, label, past: [{ ago, value, label }] } or null. Never throws. */
export async function loadFearGreed() {
  if (fgHit && Date.now() - fgHit.t < 30 * 60e3) return fgHit.fg;
  try {
    const data = (await json(FNG)).data || [];
    const now = fgPoint(data[0]);
    if (now) {
      const past = [[1, 'Ayer'], [7, 'Hace 7 días'], [30, 'Hace 30 días']]
        .map(([i, ago]) => { const p = fgPoint(data[i]); return p && { ago, ...p }; }).filter(Boolean);
      fgHit = { t: Date.now(), fg: { ...now, past } };
    }
  } catch { /* keep whatever was cached */ }
  return fgHit ? fgHit.fg : null;
}

let rankHit = null; // { t, data }
async function loadRanking() {
  if (rankHit && Date.now() - rankHit.t < 60 * 60e3) return rankHit.data;
  try {
    const d = await json(RANKING);
    if (d && Array.isArray(d.assets) && d.assets.length) rankHit = { t: Date.now(), data: d };
  } catch { /* no snapshot yet */ }
  return rankHit ? rankHit.data : null;
}
const ASSET_ES = { Gold: 'Oro', Silver: 'Plata', Platinum: 'Platino', Palladium: 'Paladio', Copper: 'Cobre' };
const assetName = n => ASSET_ES[n] || n;
/** Where a live market cap would sit in the snapshot (the asset itself left out). */
export function rankOf(cap, ranking, self = 'Bitcoin') {
  const list = ranking.assets.filter(a => a.name !== self).sort((a, b) => b.cap - a.cap);
  const i = list.findIndex(a => a.cap < cap);
  const pos = i < 0 ? list.length : i;
  return { rank: pos + 1, above: list[pos - 1] || null, below: list[pos] || null, updated: Date.parse(ranking.updated) || null };
}

// Bitcoin's supply grows by a fixed amount per block: 3.125 BTC × ~144 blocks a
// day since the April 2024 halving. The cap at the price high is that price
// times the supply on that day, not today's.
const BTC_DAILY = 450, HALVING_2024 = Date.UTC(2024, 3, 20);
function athCap(cg, ath, athDate, supply) {
  if (!ath || !athDate || !supply) return null;
  if (cg !== 'bitcoin' || athDate < HALVING_2024) return null; // other coins: supply history unknown
  const days = Math.max(0, (Date.now() - athDate) / 86400e3);
  return ath * (supply - BTC_DAILY * days);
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
    if (d) {
      const athDate = Date.parse(d.ath_date) || null;
      return { dayLabel: '24 h', high: num(d.high_24h), low: num(d.low_24h), peak: num(d.ath), peakLabel: 'Máximo histórico', cap: num(d.market_cap),
        athCap: athCap(a.cg, num(d.ath), athDate, num(d.circulating_supply)), athDate };
    }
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
  const btc = a.kind === 'crypto' && a.cg === 'bitcoin';
  const fgP = btc ? loadFearGreed() : null;
  const rankP = btc ? loadRanking() : null;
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
  if (s.cap) {
    const row = { label: 'Capitalización', value: F.compactMoney(s.cap * rate, ccy) };
    if (btc) {
      const ranking = await rankP;
      const r = ranking && rankOf(s.cap, ranking);
      const cap = {
        ath: s.athCap ? F.compactMoney(s.athCap * rate, ccy) : null,
        athDate: s.athCap && s.athDate ? F.date(s.athDate) : null,
        rank: r && r.rank,
        above: r && r.above && { name: assetName(r.above.name), cap: F.compactMoney(r.above.cap * rate, ccy) },
        below: r && r.below && { name: assetName(r.below.name), cap: F.compactMoney(r.below.cap * rate, ccy) },
        updated: r && r.updated ? F.date(r.updated) : null,
      };
      if (cap.ath || cap.rank) row.cap = cap;
    }
    rows.push(row);
  }
  const fg = fgP && await fgP;
  if (fg) rows.push({ label: 'Miedo y codicia', value: `${fg.value} · ${fg.label}`, fg });
  return rows;
}
