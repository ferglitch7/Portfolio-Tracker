// Fear & Greed index in the Bitcoin detail, next to the market cap.
const test = require('node:test');
const assert = require('node:assert/strict');
const { start, phone, BTC, ETH } = require('./harness.cjs');

let env;
test.before(async () => { env = await start(); });
test.after(() => env.close());

test('Bitcoin shows Fear & Greed after the market cap; other coins do not', async () => {
  const h = await phone(env, { seed: { holdings: [BTC, ETH], settings: {} } });
  const { p } = h;
  await h.wait(2500);
  await p.tap('.row:has-text("Bitcoin") .row-main');
  await p.waitForSelector('.sheet .field-value.fg', { timeout: 5000 });
  const labels = await p.$$eval('.sheet .field-label', e => e.map(x => x.textContent));
  const i = labels.indexOf('Miedo y codicia');
  assert.ok(i > 0 && labels[i - 1] === 'Capitalización', `after the market cap: ${labels.join(' | ')}`);
  assert.equal(await p.textContent('.sheet .fg-num'), '72');
  assert.equal(await p.textContent('.sheet .fg-name'), 'Codicia');
  assert.ok(await p.$('.sheet .field-value.fg.greed'));
  assert.equal(await p.$eval('.sheet .fg-meter i', e => e.style.left), '72%');
  await p.screenshot({ path: process.env.FG_SHOT || '/dev/null' }).catch(() => {});
  await h.close();

  const e = await phone(env, { seed: { holdings: [BTC, ETH], settings: {} } });
  await e.wait(2500);
  await e.p.tap('.row:has-text("Ethereum") .row-main');
  await e.p.waitForSelector('.sheet .field-label:has-text("Capitalización")', { timeout: 5000 });
  assert.equal(await e.p.$('.sheet .field-value.fg'), null);
  assert.deepEqual([...h.errors, ...e.errors], []);
  await e.close();
});

test('in English it reads Fear & Greed / Greed', async () => {
  const h = await phone(env, { seed: { holdings: [BTC], settings: { lang: 'en' } } });
  await h.wait(2500);
  await h.p.tap('.row:has-text("Bitcoin") .row-main');
  await h.p.waitForSelector('.sheet .field-value.fg', { timeout: 5000 });
  await h.wait(300);
  const labels = await h.p.$$eval('.sheet .field-label', e => e.map(x => x.textContent));
  assert.ok(labels.includes('Fear & Greed'), labels.join(' | '));
  assert.equal(await h.p.textContent('.sheet .fg-name'), 'Greed');
  assert.deepEqual(h.errors, []);
  await h.close();
});

test('tapping Fear & Greed opens the gauge; tapping the market cap shows its high and world rank', async () => {
  const fs = require('node:fs'), path = require('node:path');
  const h = await phone(env, { seed: { holdings: [BTC], settings: {} } });
  const { p } = h;
  await h.wait(2500);
  await p.tap('.row:has-text("Bitcoin") .row-main');
  await p.waitForSelector('.sheet .field-value.fg', { timeout: 5000 });
  assert.equal(await p.isVisible('.sheet .fg-panel'), false, 'closed at first');

  await p.tap('.sheet .field.tap:has-text("Miedo y codicia")');
  await h.wait(1500);
  assert.ok(await p.isVisible('.sheet .fg-panel .fg-gauge'));
  assert.equal(await p.textContent('.sheet .fg-big'), '72', 'counted up to today');
  assert.equal(await p.$eval('.sheet .fg-needle', e => e.style.transform), 'rotate(129.6deg)');
  const past = await p.$$eval('.sheet .fg-past-item', e => e.map(x => x.textContent));
  assert.deepEqual(past, ['Ayer65Codicia', 'Hace 7 días40Miedo', 'Hace 30 días20Miedo extremo']);

  await p.tap('.sheet .field.tap:has-text("Capitalización")');
  await h.wait(500);
  // Live cap 100 000 × 19.9 M; the high was 125 000 × (19.9 M − 450 × 100 days).
  assert.match(await p.textContent('.sheet .cap-panel'), /Máximo de capitalización\$2,48\sB/);
  const ranking = JSON.parse(fs.readFileSync(path.join(__dirname, '../../data/ranking.json'), 'utf8'));
  const others = ranking.assets.filter(a => a.name !== 'Bitcoin');
  const rank = others.filter(a => a.cap > 100000 * 19.9e6).length + 1;
  assert.equal(await p.textContent('.sheet .cap-rank-num b'), `#${rank}`);
  assert.deepEqual(h.errors, []);
  await h.close();
});
