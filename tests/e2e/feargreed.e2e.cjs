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
