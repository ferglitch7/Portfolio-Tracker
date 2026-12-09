// Daily snapshot of companiesmarketcap.com's "All assets by market cap" top 100
// into data/ranking.json. Runs on GitHub Actions (never on the owner's PC); the
// site sends no CORS headers, so the app cannot read it directly.
// Usage: node tools/ranking.mjs [saved-page.html]
import { readFile, writeFile } from 'node:fs/promises';

const URL_ = 'https://companiesmarketcap.com/assets-by-market-cap/';
const html = process.argv[2]
  ? await readFile(process.argv[2], 'utf8')
  : await (await fetch(URL_, { headers: { 'user-agent': 'Mozilla/5.0 (portfolio-tracker ranking snapshot)' } })).text();

const assets = [];
const re = /rank-td[^>]*data-sort="(\d+)"[\s\S]*?company-name">([^<]+)<[\s\S]*?td-right" data-sort="(\d+)"/g;
for (let m; (m = re.exec(html));) {
  const rank = Number(m[1]), name = m[2].trim().replace(/&amp;/g, '&'), cap = Number(m[3]);
  if (rank > 0 && name && cap > 0) assets.push({ rank, name, cap });
}
// Sanity: a page change must not wipe the last good file.
if (assets.length < 50 || !assets.some(a => a.name === 'Bitcoin')) {
  console.error(`ranking: parsed ${assets.length} rows, keeping the previous file`);
  process.exit(0);
}
await writeFile(new URL('../data/ranking.json', import.meta.url),
  JSON.stringify({ updated: new Date().toISOString(), source: URL_, assets }) + '\n');
console.log(`ranking: ${assets.length} assets, Bitcoin #${assets.find(a => a.name === 'Bitcoin').rank}`);
