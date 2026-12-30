// The goal's plan: how the monthly contribution is split between the assets the
// user holds, and the projection that follows from their own price history
// (data/monthly.json, maths in plan-math.js). The app never picks the split.

import { state } from './store.js';
import { TRACKS } from './catalog.js';
import * as F from './format.js';
import { h, haptic } from './motion.js';
import { logo } from './logo.js';
import { segmented } from './ui.js';
import { YEARS, MIN_MONTHS, cagr, worstFall, simulate, neededFor, splitBy } from './plan-math.js';

// The owner left XRP out of the plan (12/2026); it can be put back on screen.
const OUT = ['crypto:ripple'];
const DEFAULT = { on: true, years: 5, out: OUT, split: null, rates: {} };

let data = null, asked = false;
const waiting = new Set();

/** Load the monthly closes once; fn runs when they arrive. */
export function loadMonthly(fn) {
  if (data) return true;
  if (fn) waiting.add(fn);
  if (!asked) {
    asked = true;
    fetch('data/monthly.json').then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(d => { data = d; waiting.forEach(f => f()); waiting.clear(); })
      .catch(() => { asked = false; });
  }
  return false;
}

/** Yearly inflation the goal is protected from (0.03), or 0 when switched off. */
export function inflationOf(g) {
  const i = g.inflation;
  return i && i.on === false ? 0 : (i?.rate ?? INFLATION) / 100;
}
export const INFLATION = 3; // % a year, about the long-run average in the US

export function planOf(g) { return { ...DEFAULT, ...(g.plan || {}) }; }

function closesOf(a) {
  if (!data) return null;
  const key = a.kind === 'retire' ? (a.track && TRACKS.some(t => t[0] === a.track) ? `stock:${a.track}` : null) : a.id;
  const c = key && data.closes[key];
  return c && c.length > MIN_MONTHS ? c : null;
}

/** The assets with their part of the plan. Values in the goal's currency. */
function lines(g, v, k) {
  const plan = planOf(g);
  const all = v.rows.filter(r => r.value > 0).map(r => ({ a: r.a, value: (r.value / v.rate) * k, closes: closesOf(r.a) }));
  const inside = all.filter(x => !plan.out.includes(x.a.id));
  const auto = plan.split ? null : splitBy(inside.map(x => x.value));
  inside.forEach((x, i) => {
    x.share = auto ? auto[i] : Number(plan.split[x.a.id]) || 0;
    x.rate = plan.rates[x.a.id] ?? (x.a.apy > 0 ? x.a.apy : 0);
  });
  const given = inside.reduce((n, x) => n + x.share, 0);
  return { plan, inside, outside: all.filter(x => plan.out.includes(x.a.id)), left: Math.max(0, 100 - given) };
}

function partsOf(g, L) {
  const parts = L.inside.map(x => ({ value: x.value, monthly: g.monthly * x.share / 100, closes: x.closes, rate: x.rate / 100 }));
  // What is out of the plan stays as it is today, and so does money not assigned.
  parts.push({ value: L.outside.reduce((n, x) => n + x.value, 0), monthly: g.monthly * L.left / 100, rate: 0 });
  return parts;
}

/** Whether the projection rests on history: wanted, loaded and at least one asset has it. */
export function usesHistory(g, v) {
  return planOf(g).on && !!data && v.rows.some(r => r.value > 0 && !planOf(g).out.includes(r.a.id) && closesOf(r.a));
}

const memo = new Map();
/** The projection, remembered until the plan changes or values move by about 0.5 %. */
export function projectPlan(g, v, k) {
  const L = lines(g, v, k), parts = partsOf(g, L);
  const key = JSON.stringify([g.amount, inflationOf(g), L.plan.years, parts.map((p, i) => [i, Math.round(Math.log(p.value + 1) * 200), Math.round(p.monthly * 100), p.rate, p.closes ? 1 : 0]), L.inside.map(x => x.a.id)]);
  let out = memo.get(key);
  if (!out) {
    if (memo.size > 12) memo.clear();
    memo.set(key, out = simulate(parts, g.amount, L.plan.years, inflationOf(g)));
  }
  return out;
}

export function neededPlan(g, v, k, months) {
  const L = lines(g, v, k);
  return neededFor(partsOf({ ...g, monthly: 100 }, L).map(p => ({ ...p, monthly: p.monthly / 100 })), g.amount, L.plan.years, months, inflationOf(g));
}

export function dataEnd() {
  if (!data) return '';
  const [y, m] = data.end.split('-');
  return `${m}/${y}`;
}

// ---------- the section inside the goal sheet ------------------------------------

/** draft is the goal being edited; change() repaints and saves. */
export function planSection(draft, getValuation, rateOf, change) {
  const box = h('div.plan');
  const yearsSeg = segmented(YEARS.map(y => [y, `${y} años`]), planOf(draft).years, y => { set({ years: y }); });
  const list = h('div.group'), left = h('div.target-status.off'), outTitle = h('div.group-title', { text: 'Fuera del plan' }), outList = h('div.group');
  box.append(h('div.group-title', { text: 'Años de historia que se usan' }), yearsSeg.el, h('div.group-title', { text: 'Reparto del aporte' }), list, left, outTitle, outList);

  const now = () => lines(draft, getValuation(), rateOf());
  function set(patch, redraw = true) {
    draft.plan = { ...planOf(draft), ...patch };
    if (redraw) draw(); else refresh();
    change();
  }
  // The first change freezes the suggested split so the rest stays put.
  const splitNow = L => Object.fromEntries(L.inside.map(x => [x.a.id, x.share]));

  let live = [];
  function refresh() {
    const L = now(), money = pct => (draft.monthly > 0 ? F.wholeMoney(draft.monthly * pct / 100, draft.ccy) : '');
    for (const r of live) {
      const x = L.inside.find(i => i.a.id === r.id);
      if (!x) continue;
      if (document.activeElement !== r.input) r.input.value = String(x.share);
      r.cash.textContent = draft.monthly > 0 ? `${money(x.share)} al mes` : '';
      r.more.disabled = L.left <= 0;
      r.less.disabled = x.share <= 0;
    }
    left.hidden = L.left <= 0 || !L.inside.length;
    left.textContent = `Sin repartir: ${L.left} %`;
  }

  function row(x, years) {
    const id = x.a.id, name = x.a.name || x.a.sym;
    const put = n => {
      const L = now(), s = splitNow(L);
      s[id] = Math.max(0, Math.min(n, (s[id] || 0) + L.left));
      set({ split: s }, false);
    };
    const share = () => now().inside.find(i => i.a.id === id).share;
    const input = h('input.stepper-input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', 'data-plan': id, 'aria-label': `Parte del aporte para ${name}` });
    input.addEventListener('input', () => { const n = parseInt(input.value.replace(/\D/g, ''), 10); put(Number.isFinite(n) ? n : 0); });
    input.addEventListener('blur', () => { input.value = String(share()); });
    const step = d => () => { haptic(5); put(d > 0 ? Math.floor(share() / 5) * 5 + 5 : Math.ceil(share() / 5) * 5 - 5); };
    const less = h('button', { type: 'button', 'aria-label': 'Menos', text: '−', onclick: step(-1) });
    const more = h('button', { type: 'button', 'aria-label': 'Más', text: '+', onclick: step(1) });
    const cash = h('span.plan-cash');
    live.push({ id, input, cash, less, more });

    let stats;
    if (x.closes) {
      const g = cagr(x.closes, years);
      stats = h('div.plan-stats', null,
        g == null ? h('span', { text: `Sin ${years} años de datos` }) : h('span', null, h('span', { text: 'CAGR' }), ' ', h('b' + (g >= 0 ? '.up' : '.down'), { text: F.pct(g) })),
        h('span', null, h('span', { text: 'Peor caída' }), ' ', h('b', { text: F.share(worstFall(x.closes, years)).replace('-', '−') })));
    } else {
      const rate = h('input.plan-rate', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: F.editable(x.rate), 'data-rate': id, 'aria-label': `Rendimiento anual de ${name}` });
      rate.addEventListener('input', () => {
        const n = F.parseNumber(rate.value);
        set({ rates: { ...planOf(draft).rates, [id]: Number.isFinite(n) ? Math.min(50, Math.max(0, n)) : 0 } }, false);
      });
      stats = h('div.plan-stats', null, h('label', null, h('span', { text: 'Rinde' }), ' ', rate, ' ', h('span', { text: '% al año' })));
    }
    const drop = h('button.plan-link', { type: 'button', text: 'Quitar', 'aria-label': `Quitar ${name} del plan`, onclick: () => {
      haptic(6);
      const L = now(), s = splitNow(L);
      delete s[id];
      set({ out: [...planOf(draft).out, id], split: s });
    } });
    return h('div.field.plan-row', null,
      h('div.plan-top', null, logo(x.a), h('span.plan-name', { text: name }), drop, cash),
      h('div.plan-bottom', null, stats, h('div.stepper', null, less, input, h('span.stepper-pct', { text: '%' }), more)));
  }

  function draw() {
    const L = now();
    live = [];
    list.replaceChildren(...L.inside.map(x => row(x, L.plan.years)));
    outTitle.hidden = outList.hidden = !L.outside.length;
    outList.replaceChildren(...L.outside.map(x => h('div.field', null, logo(x.a), h('span.field-label', { text: x.a.name || x.a.sym }), h('span.field-value'),
      h('button.plan-link', { type: 'button', text: 'Incluir', 'aria-label': `Incluir ${x.a.name || x.a.sym} en el plan`, onclick: () => {
        haptic(6);
        const s = splitNow(now());
        set({ out: planOf(draft).out.filter(i => i !== x.a.id), split: { ...s, [x.a.id]: 0 } });
      } }))));
    refresh();
  }
  draw();
  return { el: box, refresh, draw };
}

/** Which assets the simulation shares, in words, for the note under the chart. */
export function planNote(res) {
  return `Son 1.000 simulaciones que mezclan tramos de 6 meses reales de tus activos (${res.months} meses, hasta ${dataEnd()}). No es una predicción ni un consejo: si el futuro no se parece a esos años, las fechas cambian. Lo que está fuera del plan se queda con su valor de hoy.`;
}
