// The goal's projection from real price history. Pure functions, no browser
// needed (tested in tests/plan.test.mjs).
//
// Each simulated future is built from pieces of the past: runs of six
// consecutive months, picked at random from the chosen window and glued
// together. Every asset takes the same months, so they rise and fall together
// as they really did. The contribution is added at the end of each month,
// split as the user says, and nothing is ever rebalanced.
//
// It answers "if the coming years look like a shuffle of these past ones".
// It cannot know anything that did not happen inside that window.

import { priceLevel, paidIn } from './goal-math.js';

export const YEARS = [3, 5, 10];
export const MIN_MONTHS = 24;
export const LIMIT = 60 * 12; // stop looking after 60 years
const BLOCK = 6;
const RUNS = 1000;

/** Yearly growth over the last `years`, from month-end closes; null if too short. */
export function cagr(closes, years) {
  const n = years * 12;
  if (!closes || closes.length <= n) return null;
  return Math.pow(closes[closes.length - 1] / closes[closes.length - 1 - n], 1 / years) - 1;
}

/** The deepest fall from a previous high inside the last `years` (≤ 0). */
export function worstFall(closes, years) {
  const p = (closes || []).slice(-(years * 12 + 1));
  let top = 0, worst = 0;
  for (const v of p) { top = Math.max(top, v); worst = Math.min(worst, v / top - 1); }
  return worst;
}

function random(seed) { // mulberry32: same inputs, same answer
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];

/**
 * parts: [{ value, monthly, closes }] or [{ value, monthly, rate }] (a fixed
 * yearly rate for what has no market history).
 * Returns the month the goal is reached in the bad, middle and good case
 * (9, 5 and 1 of every 10 futures are there by then; null = not in 60 years),
 * and the band of values for the chart, in today's money. With inflation the
 * amount to reach grows, so the goal keeps today's buying power.
 */
export function simulate(parts, goal, years, inflation = 0) {
  const moving = parts.filter(p => p.closes);
  const months = Math.min(years * 12, ...moving.map(p => p.closes.length - 1));
  const steps = parts.map(p => {
    if (!p.closes) return null;
    const c = p.closes.slice(-(months + 1));
    return c.slice(1).map((v, i) => v / c[i]);
  });
  const fixed = parts.map(p => Math.pow(1 + (p.rate || 0), 1 / 12));
  const k = parts.length;
  const start = parts.reduce((n, p) => n + p.value, 0);
  const paid = parts.reduce((n, p) => n + p.monthly, 0);

  const run = (limit, seen) => {
    const next = random(20261230);
    for (let r = 0; r < RUNS; r++) {
      const v = parts.map(p => p.value);
      let at = 0;
      for (let m = 1; m <= limit; m++) {
        if (months > 0) at = (m - 1) % BLOCK === 0 ? Math.floor(next() * months) : (at + 1) % months;
        let sum = 0;
        for (let i = 0; i < k; i++) {
          v[i] = v[i] * (steps[i] ? steps[i][at] : fixed[i]) + parts[i].monthly;
          sum += v[i];
        }
        if (seen(r, m, sum) === false) break;
      }
    }
  };

  const level = Array.from({ length: LIMIT + 1 }, (_, m) => priceLevel(inflation, m));
  const hits = new Array(RUNS).fill(Infinity);
  if (start >= goal) hits.fill(0);
  else run(LIMIT, (r, m, sum) => { if (sum < goal * level[m]) return true; hits[r] = m; return false; });
  hits.sort((a, b) => a - b);
  const when = q => { const m = quantile(hits, q); return Number.isFinite(m) ? m : null; };
  const good = when(0.1), mid = when(0.5), bad = when(0.9);

  // The chart runs to the middle date with some room after it.
  const span = Math.min(LIMIT, Math.max(12, Math.ceil((mid ?? 360) * 1.25)));
  const gap = Math.max(1, Math.round(span / 40));
  const marks = [];
  for (let m = gap; m <= span; m += gap) marks.push(m);
  const at = new Map(marks.map(m => [m, new Array(RUNS)]));
  run(marks[marks.length - 1], (r, m, sum) => { const a = at.get(m); if (a) a[r] = sum / level[m]; });
  const band = [{ month: 0, contributed: start, low: start, value: start, high: start }];
  for (const m of marks) {
    const a = at.get(m).sort((x, y) => x - y);
    band.push({ month: m, contributed: start + paidIn(paid, inflation, m), low: quantile(a, 0.1), value: quantile(a, 0.5), high: quantile(a, 0.9) });
  }
  return { good, mid, bad, months, band };
}

/**
 * Monthly contribution with which half of the futures are at the goal after n
 * months. `monthly` in each part is its fraction of the contribution (0 to 1).
 * Each path is linear in the contribution, so one pass is enough.
 */
export function neededFor(parts, goal, years, n, inflation = 0) {
  goal *= priceLevel(inflation, n);
  const moving = parts.filter(p => p.closes);
  const months = Math.min(years * 12, ...moving.map(p => p.closes.length - 1));
  const next = random(20261230), need = [];
  for (let r = 0; r < RUNS; r++) {
    const own = parts.map(p => p.value), added = parts.map(() => 0);
    let at = 0;
    for (let m = 1; m <= n; m++) {
      if (moving.length) at = (m - 1) % BLOCK === 0 ? Math.floor(next() * months) : (at + 1) % months;
      parts.forEach((p, i) => {
        const c = p.closes, up = c ? c[c.length - months + at] / c[c.length - months + at - 1] : Math.pow(1 + (p.rate || 0), 1 / 12);
        own[i] *= up; added[i] = added[i] * up + p.monthly;
      });
    }
    const a = own.reduce((x, y) => x + y, 0), b = added.reduce((x, y) => x + y, 0);
    need.push(a >= goal ? 0 : b > 0 ? (goal - a) / b : Infinity);
  }
  return quantile(need.sort((x, y) => x - y), 0.5);
}

/** Whole-number split that adds up to 100, following the values given. */
export function splitBy(values) {
  const total = values.reduce((n, v) => n + v, 0);
  if (!values.length) return [];
  const raw = values.map(v => (total > 0 ? v / total : 1 / values.length) * 20);
  const out = raw.map(Math.floor);
  let left = 20 - out.reduce((n, v) => n + v, 0);
  raw.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
  return out.map(v => v * 5);
}
