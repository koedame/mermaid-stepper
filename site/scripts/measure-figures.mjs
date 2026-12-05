// Writes .vitepress/figure-sizes.json: for each diagram of the built site, how much room it takes where it is
// drawn, at a phone and at a desktop width (see FIGURE_SIZES in .vitepress/markdown.ts). Run it after
// `npm run build` when a diagram, the player or Mermaid changes, then build again; `npm run check:pages`
// fails when an entry is missing or off.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { DIST, serve } from './serve.mjs';

const OUT = new URL('../.vitepress/figure-sizes.json', import.meta.url);
const VIEWPORTS = [{ width: 393, height: 851 }, { width: 1280, height: 900 }];
const server = await serve(0);
const base = `http://127.0.0.1:${server.address().port}`;
const pages = [...readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
const browser = await chromium.launch();
const sizes = {};
for (const [at, viewport] of VIEWPORTS.entries()) {
  const context = await browser.newContext({ viewport });
  for (const address of pages) {
    const page = await context.newPage();
    await page.goto(base + address, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.querySelectorAll('.ms-figure.is-drawing').length === 0, null, { timeout: 30_000 });
    const found = await page.evaluate(() => [...document.querySelectorAll('.ms-figure[data-figure-key]')].map((f) => [
      f.getAttribute('data-figure-key'),
      Math.round(f.getBoundingClientRect().width),
      Math.round(f.querySelector('.ms-figure-diagram').getBoundingClientRect().height),
    ]));
    for (const [key, width, height] of found) {
      sizes[key] ??= [];
      // The first page that has the diagram decides, as it does for the same diagram on another page.
      if (sizes[key].length === at * 2) sizes[key].push(width, height);
    }
    await page.close();
  }
  await context.close();
}
await browser.close();
server.close();
const sorted = Object.entries(sizes).sort(([a], [b]) => a.localeCompare(b));
writeFileSync(OUT, `{\n${sorted.map(([k, v]) => `  "${k}": ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
console.log(`${sorted.length} diagrams measured on ${pages.length} pages`);
