// Writes data/monthly.json: month-end closes in USD for the last ten years, used
// by the goal's projection (js/plan-math.js). Source: Yahoo Finance, which the
// app cannot read from the browser. Stocks and ETFs are adjusted for splits and
// dividends. Only finished months are kept. Run: node tools/make-monthly.mjs
import { writeFileSync } from 'node:fs';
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
const out = {}, failed = [];

async function closes(sym) {
  const p1 = Date.UTC(Math.floor(first / 12), first % 12, 1) / 1000;
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?period1=${p1}&period2=${Math.floor(now / 1000)}&interval=1d`;
  const body = execFileSync('curl', ['-sS', '--fail', '--max-time', '25', '-A', 'Mozilla/5.0', url], { encoding: 'utf8', maxBuffer: 64e6 });
  const r = JSON.parse(body).chart.result[0];
  const v = r.indicators.adjclose?.[0]?.adjclose ?? r.indicators.quote[0].close;
  const by = new Map();
  r.timestamp.forEach((t, i) => { if (v[i] > 0) { const d = new Date(t * 1000); by.set(d.getUTCFullYear() * 12 + d.getUTCMonth(), v[i]); } });
  // From the newest finished month back, without holes.
  const pts = [];
  for (let m = last; m >= first && by.has(m); m--) pts.unshift(Number(by.get(m).toPrecision(5)));
  return pts;
}

for (const [id, sym] of list) {
  try { const p = await closes(sym); if (p.length >= 25) out[id] = p; else failed.push(`${id} (${p.length})`); } catch (e) { failed.push(`${id} ${String(e.message).slice(0, 60)}`); }
}
if (!out['crypto:bitcoin'] || !out['metal:XAU']) throw new Error('missing the essentials: ' + failed.join(', '));
writeFileSync(new URL('../data/monthly.json', import.meta.url), JSON.stringify({ end: `${Math.floor(last / 12)}-${String(last % 12 + 1).padStart(2, '0')}`, source: 'Yahoo Finance', closes: out }) + '\n');
console.log(Object.keys(out).length, 'series to', last, 'failed:', failed.join(', ') || 'none');
