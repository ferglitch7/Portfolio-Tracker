// The goal's projection from history (js/plan-math.js) and its data file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cagr, worstFall, simulate, neededFor, splitBy } from '../js/plan-math.js';
import { monthsToGoal, monthlyNeeded, priceLevel, projection } from '../js/goal-math.js';

const steady = (rate, n = 121) => Array.from({ length: n }, (_, i) => 100 * Math.pow(1 + rate, i / 12));

test('CAGR and worst fall', () => {
  assert.ok(Math.abs(cagr(steady(0.1), 5) - 0.1) < 1e-9);
  assert.equal(cagr(steady(0.1, 60), 5), null, 'five years need 61 closes');
  assert.equal(worstFall([100, 200, 50, 80], 10), -0.75);
  assert.equal(worstFall(steady(0.1), 10), 0);
});

test('with steady growth it matches the compound-interest formulas', () => {
  const months = monthsToGoal(100000, 1e6, 300, 0.1);
  for (const part of [{ closes: steady(0.1) }, { rate: 0.1 }]) {
    const r = simulate([{ value: 100000, monthly: 300, ...part }], 1e6, 5);
    assert.deepEqual([r.good, r.mid, r.bad], [months, months, months]);
    const need = neededFor([{ value: 100000, monthly: 1, ...part }], 1e6, 5, 120);
    assert.ok(Math.abs(need - monthlyNeeded(100000, 1e6, 0.1, 120)) < 0.01);
  }
});

test('edges: already there, never there, same answer every time', () => {
  assert.equal(simulate([{ value: 2e6, monthly: 0, rate: 0 }], 1e6, 5).mid, 0);
  assert.equal(simulate([{ value: 1000, monthly: 0, rate: 0 }], 1e6, 5).mid, null);
  const { closes } = JSON.parse(readFileSync(new URL('../data/monthly.json', import.meta.url)));
  const parts = [{ value: 40000, monthly: 150, closes: closes['crypto:bitcoin'] }, { value: 40000, monthly: 150, closes: closes['metal:XAU'] }];
  const a = simulate(parts, 1e6, 5);
  assert.deepEqual(a, simulate(parts, 1e6, 5));
  assert.ok(a.good < a.mid && a.mid < a.bad);
  for (const b of a.band) assert.ok(b.low <= b.value && b.value <= b.high);
});

test('the suggested split adds up to 100', () => {
  for (const v of [[1, 1, 1], [97, 2, 1], [0, 0], [5]]) assert.equal(splitBy(v).reduce((a, b) => a + b, 0), 100, String(v));
});

test('data file: finished months only, no holes or broken prices', () => {
  const d = JSON.parse(readFileSync(new URL('../data/monthly.json', import.meta.url)));
  assert.match(d.end, /^20\d\d-\d\d$/);
  assert.equal(d.closes['crypto:bitcoin'].length, 121);
  assert.equal(d.closes['metal:XAU'].length, 121);
  assert.equal(d.closes['crypto:ripple'].length, 121, 'XRP has its ten years');
  for (const [k, c] of Object.entries(d.closes)) assert.ok(c.length > 24 && c.length <= 121 && c.every(v => v > 0), k);
});

test('inflation: the goal grows with prices, both ways of projecting agree', () => {
  const inf = 0.03, months = monthsToGoal(100000, 1e6, 300, 0.1, inf);
  assert.ok(months > monthsToGoal(100000, 1e6, 300, 0.1));
  // money at that date covers the dearer goal, a month before it does not
  const { band, mid } = simulate([{ value: 100000, monthly: 300, closes: steady(0.1) }], 1e6, 5, inf);
  assert.equal(mid, months);
  // charts are in today's money, so the line crosses the plain goal at that date
  const line = projection(100000, 1e6, 300, 0.1, months, inf).at(-1);
  assert.ok(line.value >= 1e6 && line.value < 1.01e6);
  assert.ok(band.at(-1).contributed < 100000 + 300 * band.at(-1).month);
  const need = neededFor([{ value: 100000, monthly: 1, closes: steady(0.1) }], 1e6, 5, 120, inf);
  assert.ok(Math.abs(need - monthlyNeeded(100000, 1e6 * priceLevel(inf, 120), 0.1, 120)) < 0.01);
  // growth equal to inflation and nothing added never gets there
  assert.equal(monthsToGoal(100000, 1e6, 0, 0.03, 0.03), null);
  assert.ok(Math.abs(1e6 / priceLevel(0.03, 18 * 12) - 587395) < 1);
});
