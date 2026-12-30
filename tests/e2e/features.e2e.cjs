// Goal, retirement plans, Cash, performance card, demo mode.
const test = require('node:test');
const assert = require('node:assert/strict');
const { start, phone, BTC, ETH, GOLD, CASH } = require('./harness.cjs');

let env;
test.before(async () => { env = await start(); });
test.after(() => env.close());

test('goal: create, projection reacts, saved, removed', async () => {
  const h = await phone(env, { seed: { holdings: [BTC, GOLD, CASH], settings: {} } });
  const { p } = h;
  await h.wait(2500);
  await p.tap('#goal'); await h.wait(1000);
  const before = await p.textContent('.goal-when-sub');
  await p.fill('#goal-monthly', '1000'); await h.wait(400);
  assert.notEqual(await p.textContent('.goal-when-sub'), before, 'saving monthly changes the projection');
  await p.tap('.sheet-foot .btn-primary'); await h.wait(1200);
  const g = (await h.stored()).settings.goal;
  assert.equal(g.amount, 1000000);
  assert.equal(g.monthly, 1000);
  assert.match(await p.textContent('#goal'), /15%|15 %/, '150k of 1M');
  await p.tap('#goal'); await h.wait(900);
  await p.tap('.sheet-foot .btn-text.danger'); await h.wait(1000);
  assert.equal((await h.stored()).settings.goal, null);
  assert.deepEqual(h.errors, []);
  await h.close();
});

test('retirement plan follows its index; a fixed plan stays put', async () => {
  const h = await phone(env, { seed: { holdings: [CASH], settings: { finnhubKey: 'test' } } });
  const { p } = h;
  await h.wait(2000);
  await p.tap('#btn-add'); await h.wait(600);
  await p.tap('.seg button:has-text("Retiro")'); await h.wait(300);
  const providers = await p.$$eval('.pick-list .pick-name', e => e.map(x => x.textContent));
  assert.ok(providers.includes('Vanguard') && providers.includes('Fidelity'));
  await p.tap('.pick:has-text("Vanguard")'); await h.wait(800);
  await p.fill('#amt-qty', '85.000'); await p.fill('#amt-cost', '60.000');
  await p.tap('.sheet-foot .btn-primary'); await h.wait(2500);
  const plan = (await h.stored()).holdings.find(x => x.kind === 'retire');
  assert.equal(plan.balance, 85000);
  assert.equal(plan.track, 'VOO');
  assert.equal(plan.ref, 610, 'anchored to the index price when saved');

  await p.tap('#btn-add'); await h.wait(600);
  await p.tap('.seg button:has-text("Retiro")'); await h.wait(300);
  await p.tap('.pick:has-text("Fidelity")'); await h.wait(800);
  await p.tap('.sheet .seg button:has-text("Roth IRA")'); await h.wait(200);
  await p.tap('.sheet .seg button:has-text("Nada")'); await h.wait(200);
  await p.fill('#amt-qty', '12.500');
  assert.match(await p.inputValue('#amt-name'), /Roth IRA/);
  await p.tap('.sheet-foot .btn-primary'); await h.wait(1500);
  assert.equal(await h.balance(), '$107.500,00');
  assert.deepEqual(h.errors, []);
  await h.close();
});

test('one Cash item, found by its aliases; old "Dólar" is renamed', async () => {
  const h = await phone(env, { seed: { holdings: [{ ...CASH, name: 'Dólar', flag: 'us' }], settings: {} } });
  const { p } = h;
  await h.wait(2000);
  assert.deepEqual(await h.names(), ['Cash']);
  await p.tap('#btn-add'); await h.wait(600);
  await p.tap('.seg button:has-text("Efectivo")'); await h.wait(300);
  assert.deepEqual(await p.$$eval('.pick-list .pick-name', e => e.filter(x => x.offsetParent).map(x => x.textContent)), ['Cash']);
  await p.tap('.seg button:has-text("Todo")'); await h.wait(300);
  for (const q of ['cash', 'efectivo', 'dólar']) {
    await p.fill('#add-search', q); await h.wait(400);
    assert.equal(await p.$eval('.pick-list .pick-name', e => e.textContent), 'Cash', `search "${q}"`);
  }
  await h.close();
});

test('performance card: tabs show best and worst, numbers fit', async () => {
  const h = await phone(env, { seed: { holdings: [BTC, ETH, GOLD, CASH], settings: {} } });
  const { p } = h;
  await h.wait(4000);
  const tiles = await p.$$eval('.perf-tile', t => t.map(x => x.textContent));
  assert.equal(tiles.length, 4);
  assert.match(tiles[0], /Hoy/);
  // Hoy: BTC +2,04 % is best, ETH −1,96 % worst; cash never counts
  const hoy = await p.textContent('#perf-line');
  assert.match(hoy, /Bitcoin/); assert.match(hoy, /Ethereum/); assert.doesNotMatch(hoy, /Cash/);
  await p.tap('.perf-tile:has-text("1 año")'); await h.wait(800);
  assert.ok((await p.textContent('#perf-line')).length > 0);
  const overflow = await p.$$eval('.perf-tile', t => t.some(x => x.scrollWidth > x.clientWidth + 1));
  assert.equal(overflow, false, 'no tile overflows');
  assert.deepEqual(h.errors, []);
  await h.close();
});

test('example mode never saves anything', async () => {
  const h = await phone(env);
  const { p } = h;
  await h.wait(1000);
  await p.tap('#empty-demo'); await h.wait(2500);
  assert.ok((await h.names()).length > 3);
  assert.ok(await p.isVisible('#demo-bar'));
  await p.tap('#demo-exit'); await h.wait(600);
  assert.ok(await p.isVisible('#empty'));
  assert.equal(((await h.stored()).holdings || []).length, 0);
  await h.close();
});

test('with the keyboard up, entry screens fit and the typed field stays in view', async () => {
  const h = await phone(env, { seed: { holdings: [BTC, GOLD, CASH], settings: {} } });
  const { p } = h;
  await h.wait(2500);
  // what sheet.js does when iOS reports the keyboard (~381 pt on a 6.3" iPhone)
  const keyboard = () => p.evaluate(() => { const l = document.getElementById('sheets'); l.style.bottom = '381px'; l.classList.add('kb'); });
  const fits = () => p.evaluate(() => {
    const v = [...document.querySelectorAll('.sheet-view')].pop(), sc = v.querySelector('.sheet-scroll').getBoundingClientRect();
    return [...v.querySelectorAll('.amt-input, .field-input')].filter(e => e.offsetParent)
      .filter(e => { const b = e.getBoundingClientRect(); return b.top < sc.top - 1 || b.bottom > sc.bottom + 1; }).map(e => e.id);
  });
  await p.tap('.row:has-text("Oro") .row-main'); await h.wait(1200);
  await p.tap('.op-add:has-text("Registrar compra")'); await h.wait(900);
  await keyboard(); await h.wait(300);
  assert.deepEqual(await fits(), [], 'trade screen');
  await p.evaluate(() => { const l = document.getElementById('sheets'); l.style.bottom = '0px'; l.classList.remove('kb'); });
  await p.tap('.sheet-view:last-child .back'); await h.wait(800);
  await p.tap('.sheet .btn-secondary:has-text("Editar")'); await h.wait(900);
  await keyboard(); await h.wait(300);
  assert.deepEqual(await fits(), [], 'edit screen');
  await h.close();

  const g = await phone(env, { seed: { holdings: [BTC], settings: {} } });
  await g.wait(2500);
  await g.p.tap('#goal'); await g.wait(1200);
  await g.p.evaluate(() => { const l = document.getElementById('sheets'); l.style.bottom = '381px'; l.classList.add('kb'); });
  await g.p.focus('#goal-amount'); await g.wait(400);
  assert.ok(await g.p.evaluate(() => { const e = document.getElementById('goal-amount'), sc = e.closest('.sheet-scroll').getBoundingClientRect(), b = e.getBoundingClientRect(); return b.top >= sc.top - 1 && b.bottom <= sc.bottom + 1; }), 'focused goal field scrolled into view');
  await g.close();
});

test('goal plan: split of the contribution, history dates, XRP out, name in the title', async () => {
  const XRP = { ...ETH, id: 'crypto:ripple', sym: 'XRP', name: 'XRP', cg: 'ripple', cb: 'XRP-USD', qty: 10000 };
  const goal = { name: 'Road to 1M', amount: 1e6, monthly: 300, rate: 0.1, ccy: 'USD' };
  const h = await phone(env, { size: [382, 678], seed: { holdings: [{ ...CASH, qty: 30000 }, { ...BTC, qty: 0.35 }, XRP, { ...GOLD, qty: 8 }], settings: { goal } } });
  const { p } = h; await h.wait(2000);
  assert.match(await p.textContent('#goal'), /Caso medio: /);
  await p.tap('#goal'); await h.wait(1200);
  const years = () => p.$$eval('.goal-cases b', e => e.map(x => Number(x.textContent)));
  const [good, mid, bad] = await years();
  assert.ok(good < mid && mid < bad, `${good} ${mid} ${bad}`);
  assert.equal(await p.$('[data-plan="crypto:ripple"]'), null, 'XRP starts out of the plan');
  const pcts = await p.$$eval('[data-plan]', e => e.map(x => Number(x.value)));
  assert.equal(pcts.reduce((a, b) => a + b, 0), 100);
  // money follows the percentages, and what is taken away is shown as not assigned
  await p.fill('[data-plan="cash:USD"]', '0'); await h.wait(300);
  assert.match(await p.textContent('.plan .target-status'), /Sin repartir: \d+ %/);
  await p.fill('[data-plan="metal:XAU"]', '100'); await h.wait(300);
  const s = await p.$$eval('[data-plan]', e => e.map(x => [x.dataset.plan, x.closest('.plan-row').querySelector('.plan-cash').textContent]));
  assert.match(Object.fromEntries(s)['cash:USD'], /^\$0 al mes/);
  await p.tap('.plan .seg button:has-text("10 años")'); await h.wait(500);
  assert.ok((await years())[1] < mid, 'ten years of history are kinder than five');
  assert.equal(await p.evaluate(() => [...document.querySelectorAll('.sheet-scroll *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('svg')).length), 0, 'nothing wider than the screen');
  const dear = (await years())[2];
  assert.match(await p.textContent('.sheet'), /Para comprar lo que hoy compras con \$1\sM, en 20\d\d necesitarás \$1,\d/);
  await p.tap('.switch[aria-label="En dinero de hoy"]'); await h.wait(500);
  assert.ok((await years())[2] < dear, 'without inflation it is sooner');
  assert.equal(await p.locator('#goal-inflation').isVisible(), false);
  await p.fill('#goal-name', 'Mi casa'); await h.wait(700);
  await p.tap('.sheet .close'); await h.wait(900);
  const g = (await h.stored()).settings.goal;
  assert.equal(g.name, 'Mi casa'); assert.equal(g.plan.years, 10); assert.equal(g.inflation.on, false); assert.equal(g.plan.split['cash:USD'], 0);
  assert.match(await p.textContent('#goal'), /Mi casa/);
  assert.deepEqual(h.errors, []);
  await h.close();
});
