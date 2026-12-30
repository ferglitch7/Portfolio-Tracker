// Writes data/monthly.json: month-end closes in USD for the last ten years, used
// by the goal's projection (js/plan-math.js). Source: Yahoo Finance, which the
// app cannot read from the browser. Stocks and ETFs are adjusted for splits and
// dividends. Only finished months are kept. Yahoo has most coins only from 11/2017;
// the months before that come from tools/older-closes.json (Coin Metrics).
//
//   node tools/make-monthly.mjs            does nothing if already up to date
//   node tools/make-monthly.mjs --force    fetches again
//
// Runs once a month on GitHub (.github/workflows/monthly.yml). If any series that
// was there before cannot be read, nothing is written: the old file stays good.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { STOCKS, CRYPTO as COINS } from '../js/catalog.js';

const CRYPTO = { BTC: 'BTC-USD', ETH: 'ETH-USD', XRP: 'XRP-USD', BNB: 'BNB-USD', SOL: 'SOL-USD', DOGE: 'DOGE-USD', ADA: 'ADA-USD', LTC: 'LTC-USD', LINK: 'LINK-USD', BCH: 'BCH-USD', XLM: 'XLM-USD', TRX: 'TRX-USD' };
const METALS = { XAU: 'GC=F', XAG: 'SI=F', XPT: 'PL=F', XPD: 'PA=F' };
const list = [
  ...Object.entries(CRYPTO).map(([s, y]) => [COINS.find(a => a.sym === s).id, y]),
  ...Object.entries(METALS).map(([s, y]) => [`metal:${s}`, y]),
  ...STOCKS.map(a => [`stock:${a.sym}`, a.sym.replace('.', '-')]),
];
const now = new Date();
const thisMonth = now.getUTCFullYear() * 12 + now.getUTCMonth();
const last = thisMonth - 1, first = last - 120;
const stamp = m => `${Math.floor(m / 12)}-${String(m % 12 + 1).padStart(2, '0')}`;
const file = new URL('../data/monthly.json', import.meta.url);
let before = null;
try { before = JSON.parse(readFileSync(file)); } catch { /* first run */ }
if (before && before.end === stamp(last) && !process.argv.includes('--force')) { console.log('Already up to', before.end); process.exit(0); }
const older = JSON.parse(readFileSync(new URL('older-closes.json', import.meta.url))).closes;
const out = {}, failed = [];

function closes(id, sym) {
  const p1 = Date.UTC(Math.floor(first / 12), first % 12, 1) / 1000;
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?period1=${p1}&period2=${Math.floor(now / 1000)}&interval=1d`;
  const body = execFileSync('curl', ['-sS', '--fail', '--max-time', '25', '-A', 'Mozilla/5.0', url], { encoding: 'utf8', maxBuffer: 64e6 });
  const r = JSON.parse(body).chart.result[0];
  const v = r.indicators.adjclose?.[0]?.adjclose ?? r.indicators.quote[0].close;
  const by = new Map();
  r.timestamp.forEach((t, i) => { if (v[i] > 0) { const d = new Date(t * 1000); by.set(d.getUTCFullYear() * 12 + d.getUTCMonth(), v[i]); } });
  // From the newest finished month back, without holes.
  const pts = [];
  const at = m => by.get(m) ?? older[id]?.[stamp(m)];
  for (let m = last; m >= first && at(m); m--) pts.unshift(Number(at(m).toPrecision(5)));
  return pts;
}

for (const [id, sym] of list) {
  try { const p = closes(id, sym); if (p.length >= 25) out[id] = p; else failed.push(`${id} (${p.length})`); } catch (e) { failed.push(`${id} ${String(e.message).slice(0, 60)}`); }
}
const lost = before ? Object.keys(before.closes).filter(id => !out[id]) : [];
if (lost.length || !out['crypto:bitcoin'] || !out['metal:XAU']) throw new Error('nothing written, missing: ' + failed.join(', '));
// The months both files share must agree, or a source changed units or currency.
if (before && before.end !== stamp(last)) {
  const [y, m] = before.end.split('-').map(Number), shift = last - (y * 12 + m - 1);
  for (const id of ['crypto:bitcoin', 'crypto:ripple', 'metal:XAU']) {
    const now = out[id][out[id].length - 1 - shift], was = before.closes[id].at(-1);
    if (!(Math.abs(now / was - 1) < 0.1)) throw new Error(`nothing written, ${id} moved from ${was} to ${now} for ${before.end}`);
  }
}
writeFileSync(file, JSON.stringify({ end: stamp(last), source: 'Yahoo Finance; Coin Metrics before 12/2017', closes: out }) + '\n');
console.log(Object.keys(out).length, 'series up to', stamp(last), '· failed:', failed.join(', ') || 'none');
