// An old copy of a 24/7 series (its refresh has not landed) must not hold the
// asset at an old price: the 1D chart would end in a cliff to the live balance.
const test = require('node:test');
const assert = require('node:assert/strict');
const { start, phone, BTC, GOLD } = require('./harness.cjs');

let env;
test.before(async () => { env = await start(); });
test.after(() => env.close());

test('a crypto series that stops days ago is not drawn as today', async () => {
  const h = await phone(env, {
    seed: { holdings: [BTC, GOLD], settings: {} },
    // Fetched "just now", but its points end three days ago, 20 % above today.
    extra: () => {
      const now = Date.now(), pts = [];
      for (let i = 0; i < 50; i++) pts.push([now - 4 * 86400e3 + i * 1800e3, 120000]);
      localStorage.setItem('portfolio.hist.v1', JSON.stringify({ 'crypto:bitcoin:1D': { t: now, pts } }));
    },
  });
  const { p } = h;
  await h.wait(2500);
  // Bitcoin has no usable history: the chart says so instead of inventing a drop.
  assert.equal(await p.isVisible('#chart-note'), true);
  assert.match(await p.textContent('#chart-note'), /Bitcoin/);
  assert.deepEqual(h.errors, []);
});
