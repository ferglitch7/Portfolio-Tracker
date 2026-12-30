// iPhone Duo: closed, open upright, open sideways, and folding in the middle of things.
const test = require('node:test');
const assert = require('node:assert/strict');
const { start, phone, BTC, ETH, GOLD, CASH } = require('./harness.cjs');

let env;
test.before(async () => { env = await start(); });
test.after(() => env.close());

const seed = (alloc = 'ring') => ({ holdings: [BTC, ETH, GOLD, CASH], settings: { alloc } });
const box = (p, sel) => p.$eval(sel, e => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, h: r.height }; });
const overflow = p => p.evaluate(() => { const s = document.getElementById('scroll'); return s.scrollWidth - s.clientWidth; });
const cut = p => p.$$eval('#list .row-name, #list .row-sub, .perf-pct', els => els.filter(e => e.offsetWidth && e.scrollWidth > e.clientWidth + 1).map(e => e.textContent));

for (const alloc of ['bar', 'ring', 'rows']) {
  test(`every screen fits, nothing cut (${alloc})`, async () => {
    const h = await phone(env, { seed: seed(alloc), size: [466, 678] });
    await h.wait(2000);
    for (const [width, height] of [[466, 678], [382, 678], [669, 951], [951, 669], [678, 466]]) {
      await h.p.setViewportSize({ width, height }); await h.wait(500);
      assert.equal(await overflow(h.p), 0, `${width}: no sideways scroll`);
      assert.deepEqual(await cut(h.p), [], `${width}x${height}: no text cut`);
    }
    assert.deepEqual(h.errors, []);
    await h.close();
  });
}

test('trend lines: centred between name and amount, small, in one column, on every size', async () => {
  const h = await phone(env, { seed: seed(), size: [382, 678] });
  const { p } = h; await h.wait(2500);
  const sizes = [];
  for (const [width, height] of [[360, 740], [382, 678], [430, 932], [466, 678], [669, 951], [951, 669], [1280, 800]]) {
    await p.setViewportSize({ width, height }); await h.wait(500);
    const rows = await p.$$eval('#list .row', rs => rs.filter(r => r.querySelector('.spark.on')).map(r => { const q = s => r.querySelector(s).getBoundingClientRect(); return { l: q('.spark').left, w: q('.spark').width, before: q('.spark').left - q('.row-mid').right, after: q('.row-end').left - q('.spark').right }; }));
    assert.deepEqual(await cut(p), [], `${width}: no text cut`);
    if (width === 360) { assert.equal(await p.isVisible('#list .spark'), false, 'no room: the figures win'); continue; }
    assert.equal(rows.length, 3, `${width}: three lines`);
    assert.equal(new Set(rows.map(r => Math.round(r.l))).size, 1, `${width}: one column`);
    for (const r of rows) {
      assert.ok(Math.abs(r.before - r.after) <= 1.5, `${width}: centred, ${r.before} before and ${r.after} after`);
      assert.ok(r.w >= 42 && r.w <= 88, `${width}: ${r.w} wide`);
    }
    sizes.push(rows[0].w);
  }
  assert.ok(sizes[3] > sizes[0], `grows with the screen: ${sizes}`);
  await h.close();
});

test('figures stay whole when the browser rounds text widths down, as Safari does', async () => {
  const h = await phone(env, { seed: seed(), size: [466, 678], extra: () => {
    const d = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth');
    Object.defineProperty(Element.prototype, 'scrollWidth', { configurable: true, get() { return d.get.call(this) - 1; } });
  } });
  await h.wait(2500);
  const tight = await h.p.$$eval('#list .row-sub:not([hidden])', els => els.filter(e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width > e.getBoundingClientRect().width + 0.01; }).map(e => e.textContent));
  assert.deepEqual(tight, []);
  await h.close();
});

test('open upright: four ranges, and the ring fills its card', async () => {
  const h = await phone(env, { seed: { holdings: [BTC, ETH, GOLD, CASH], settings: { alloc: 'ring', range: 'real' } }, size: [669, 951] });
  const { p } = h; await h.wait(2500);
  assert.deepEqual(await p.$$eval('#prange button', e => e.map(x => x.textContent)), ['1D', '1S', '1M', '1A']);
  assert.equal(await p.textContent('#prange [aria-checked="true"], #prange [aria-selected="true"], #prange [aria-pressed="true"], #prange .on'), '1D', 'someone who had "Real" on gets 1D');
  for (const strip of [0, 84]) { // iOS sometimes keeps 84 pt for itself on the right
    await p.evaluate(s => document.documentElement.style.setProperty('--safe-r', s + 'px'), strip);
    await p.setViewportSize({ width: 669, height: 950 - strip / 84 }); await h.wait(400);
    const card = await box(p, '#alloc-ringcard'), ring = await box(p, '#alloc-ring');
    assert.ok(ring.t - card.t < 24 && card.b - ring.b < 24, `ring ${ring.t}–${ring.b} in card ${card.t}–${card.b}`);
    assert.deepEqual(await p.$$eval('#alloc-legend .chip', cs => cs.filter(c => c.scrollWidth > c.clientWidth || c.firstChild.getBoundingClientRect().width < 7).map(c => c.textContent)), [], 'legend whole');
  }
  await p.tap('#ring-value', { force: true }); await h.wait(900);
  assert.ok(await p.isVisible('.sheet'), 'the middle opens the target split');
  assert.deepEqual(h.errors, []);
  await h.close();
});

test('closed: the first assets show without scrolling', async () => {
  const h = await phone(env, { seed: seed(), size: [466, 678] });
  await h.wait(2000);
  assert.ok((await box(h.p, '#list .row:nth-child(3)')).b <= 678);
  await h.close();
});

test('open sideways: the fold falls between the panes, the summary stays while assets scroll', async () => {
  const h = await phone(env, { seed: seed(), size: [951, 669] });
  const { p } = h; await h.wait(2000);
  const fold = 951 / 2;
  for (const s of ['.top', '#pchart', '#alloc']) assert.ok((await box(p, s)).r < fold, s);
  for (const s of ['#list', '#perf']) assert.ok((await box(p, s)).l > fold, s);
  assert.ok((await box(p, '#alloc')).b <= 669);
  const before = await box(p, '#hero'), list = await box(p, '#list');
  await p.$eval('#list', e => { e.style.minHeight = '1500px'; });
  await p.$eval('#scroll', e => { e.scrollTop = 200; }); await h.wait(200);
  assert.equal((await box(p, '#hero')).t, before.t);
  assert.equal((await box(p, '#list')).t, list.t - 200);
  await h.close();
});

test('a sheet stays on the right half, and survives folding and opening', async () => {
  const h = await phone(env, { seed: seed(), size: [951, 669] });
  const { p } = h; await h.wait(2000);
  await p.tap('.row:has-text("Bitcoin") .row-main'); await h.wait(1200);
  assert.ok((await box(p, '.sheet')).l > 951 / 2, 'clear of the fold');
  await p.tap('.op-add:has-text("Registrar compra")'); await h.wait(900);
  await p.fill('#tr-qty', '0,5');
  await p.setViewportSize({ width: 466, height: 678 }); await h.wait(600);
  const s = await box(p, '.sheet');
  assert.equal(s.l, 0); assert.equal(s.r, 466); assert.equal(Math.round(s.b), 678);
  assert.equal(await p.inputValue('#tr-qty'), '0,5', 'what was typed is still there');
  assert.ok((await box(p, '.sheet-view:last-child .btn-primary')).b <= 678, 'button in reach');
  await p.setViewportSize({ width: 669, height: 951 }); await h.wait(600);
  assert.equal(await p.$eval('#page', e => e.style.transform), '', 'the page is not left shrunk');
  await p.keyboard.press('Escape'); await h.wait(900);
  await p.keyboard.press('Escape'); await h.wait(900);
  assert.equal(await h.sheets(), 0);
  assert.deepEqual(h.errors, []);
  await h.close();
});

test('installed: the app follows the window even if the screen size reported is the other display', async () => {
  const h = await phone(env, { seed: seed(), size: [951, 669], extra: () => {
    Object.defineProperty(navigator, 'standalone', { get: () => true });
    Object.defineProperty(screen, 'width', { get: () => 466 }); Object.defineProperty(screen, 'height', { get: () => 678 });
  } });
  await h.wait(1500);
  assert.equal((await box(h.p, '#app')).h, 669);
  await h.p.setViewportSize({ width: 466, height: 640 }); await h.wait(600);
  assert.equal((await box(h.p, '#app')).h, 678, 'the status bar gap is still filled');
  await h.close();
});

test('empty portfolio: one centred column on the open screen', async () => {
  const h = await phone(env, { size: [951, 669] });
  await h.wait(1500);
  const b = await box(h.p, '#empty');
  assert.ok(Math.abs((b.l + b.r) / 2 - 951 / 2) < 2);
  assert.equal(await overflow(h.p), 0);
  await h.close();
});

test('closed and installed: nothing to tap or read sits under the camera, clock and battery', async () => {
  const h = await phone(env, { seed: seed(), size: [466, 678], extra: () => {
    Object.defineProperty(navigator, 'standalone', { get: () => true });
    Object.defineProperty(screen, 'width', { get: () => 466 }); Object.defineProperty(screen, 'height', { get: () => 678 });
  } });
  const { p } = h; await h.wait(2000);
  // Whatever overlaps the strip (right 84 px, down to 152) among these is a fault.
  const under = sel => p.$$eval(sel, els => els.filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > 466 - 84 && r.top < 152 && r.bottom > 0; }).map(e => e.id || e.className));
  assert.deepEqual(await under('#btn-add, #btn-settings, #balance, #change, #pchart'), []);
  assert.equal(Math.round((await box(p, '#list')).r), 450, 'the list keeps the full width');
  assert.ok((await box(p, '#pchart')).r <= 466 - 84, 'the chart ends before the strip, which grows to 250 px with a call');
  assert.ok((await box(p, '#list .row:nth-child(4)')).b <= 678, 'four assets show without scrolling');
  await p.tap('#btn-add'); await h.wait(900);
  assert.deepEqual(await under('.sheet button, .sheet input'), [], 'add sheet');
  await p.keyboard.press('Escape'); await h.wait(900);
  await p.tap('.row:has-text("Bitcoin") .row-main'); await h.wait(1200);
  assert.deepEqual(await under('.sheet button, .sheet .chart'), [], 'detail');
  await p.tap('.sheet .close'); await h.wait(900);
  assert.equal(await h.sheets(), 0);
  // Opened, the strip is gone and so is the space kept for it.
  await p.setViewportSize({ width: 951, height: 669 }); await h.wait(700);
  assert.equal(await p.evaluate(() => document.documentElement.style.getPropertyValue('--safe-r')), '');
  assert.deepEqual(h.errors, []);
  await h.close();
});

test('closed, clock and battery on top: no space kept on the side, the balance goes into the band', async () => {
  const h = await phone(env, { seed: seed(), size: [466, 678], extra: () => {
    Object.defineProperty(navigator, 'standalone', { get: () => true });
    Object.defineProperty(screen, 'width', { get: () => 466 }); Object.defineProperty(screen, 'height', { get: () => 678 });
  } });
  const { p } = h; await h.wait(1500);
  await h.cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 82 } });
  await p.evaluate(() => dispatchEvent(new Event('resize'))); await h.wait(700);
  assert.equal(Math.round((await box(p, '#btn-add')).r), 450, 'the side is free');
  assert.ok((await box(p, '#btn-add')).t >= 82, 'buttons below the band');
  await p.$eval('#scroll', e => { e.scrollTop = 330; }); await h.wait(400);
  const t = await box(p, '#nav-title'), nav = await box(p, '#nav');
  assert.ok(t.b <= 82 && t.r <= 290, 'left of the clock');
  assert.ok(nav.h <= 96, 'no second bar underneath');
  await h.close();
});
