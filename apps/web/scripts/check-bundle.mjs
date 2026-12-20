// Fails the build when the code every page loads first grows past the budget.
// Donors are often on slow mobile data, so the entry chunk (React, the router and i18n) and the
// CSS must stay small. Pages and translations are separate lazy chunks and are not counted here.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const BUDGET_KB = { entryJs: 105, css: 10 };

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const entry = html.match(/<script type="module"[^>]*src="\/([^"]+\.js)"/)?.[1];
if (!entry) {
  console.error('Could not find the entry script in dist/index.html');
  process.exit(1);
}

const gzipKb = (file) => gzipSync(readFileSync(join(dist, file))).length / 1024;
const entryKb = gzipKb(entry);
const cssKb = readdirSync(join(dist, 'assets'))
  .filter((name) => name.endsWith('.css'))
  .reduce((sum, name) => sum + gzipKb(join('assets', name)), 0);

const rows = [
  ['entry JS', entryKb, BUDGET_KB.entryJs],
  ['CSS', cssKb, BUDGET_KB.css],
];
let failed = false;
for (const [label, size, budget] of rows) {
  const ok = size <= budget;
  failed ||= !ok;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label.padEnd(9)} ${size.toFixed(1).padStart(6)} KB gzipped (budget ${budget} KB)`);
}
if (failed) process.exit(1);
