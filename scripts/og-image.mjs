// Makes the picture that shows when a link to the website is shared (Open Graph and X cards):
// site/public/images/og.png, 1200x630, on an opaque white page. It is one frame of examples/queue.mmd, taken
// the way scripts/hero.mjs takes the frames of the README's picture: a real Chromium running the built library.
// Usage: npm run build && node scripts/og-image.mjs
import { chromium } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const output = path.join(root, 'site/public/images/og.png');
const source = readFileSync(path.join(root, 'examples/queue.mmd'), 'utf8');
const WIDTH = 1200;
const HEIGHT = 630;
/** The step to show: the one where the queue is full and a request is turned away. */
const STEP = 6;

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const page = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<style>
  :root { color-scheme: light; }
  html, body { margin: 0; background: #ffffff; color: #1f2328; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif; }
  #card { position: relative; width: ${WIDTH}px; height: ${HEIGHT}px; box-sizing: border-box; padding: 52px 64px 0; overflow: hidden; background: #ffffff; }
  #card::before { content: ''; position: absolute; left: 0; top: 0; width: 100%; height: 12px; background: #2c6cb0; }
  h1 { margin: 0; font-size: 76px; line-height: 1.05; font-weight: 700; letter-spacing: -0.02em; color: #2c6cb0; }
  p { margin: 14px 0 0; font-size: 34px; line-height: 1.25; color: #1f2328; }
  #figure { position: absolute; left: 64px; right: 64px; top: 200px; bottom: 30px; display: flex; justify-content: center; align-items: center; }
  #figure pre { margin: 0; width: 100%; }
  #figure svg { width: 100% !important; max-width: none !important; height: auto; max-height: 410px; }
</style></head><body>
<div id="card"><h1>mermaid-stepper</h1><p>Step-by-step animation for Mermaid diagrams</p>
<div id="figure"><pre class="mermaid">${escape(source)}</pre></div></div>
<script src="/mermaid.min.js"></script>
<script>mermaid.initialize({ startOnLoad: true, theme: 'default' });</script>
<script src="/mermaid-stepper.min.js"></script></body></html>`;

if (!existsSync(path.join(root, 'dist/mermaid-stepper.min.js'))) {
  console.error('Run "npm run build" first.');
  process.exit(1);
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1, colorScheme: 'light' });
const tab = await context.newPage();
await tab.route('**/*', (route) => {
  const { pathname } = new URL(route.request().url());
  if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: page });
  if (pathname === '/mermaid.min.js') return route.fulfill({ contentType: 'text/javascript', body: readFileSync(path.join(root, 'node_modules/mermaid-12/dist/mermaid.min.js')) });
  if (pathname === '/mermaid-stepper.min.js') return route.fulfill({ contentType: 'text/javascript', body: readFileSync(path.join(root, 'dist/mermaid-stepper.min.js')) });
  return route.abort();
});
await tab.goto('http://og.test/');
await tab.waitForFunction(() => window.mermaidStepper?.players.length === 1);
const errors = await tab.evaluate(() => window.mermaidStepper.players[0].errors);
if (errors.length > 0) throw new Error(`The example has mistakes: ${JSON.stringify(errors)}`);
await tab.evaluate((step) => window.mermaidStepper.players[0].goto(step, 1), STEP);
await tab.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
// The player's own controls are not part of the picture: only the drawing is shown.
await tab.addStyleTag({ content: '[data-ms-part="steps"], .ms-controls, [data-ms-part="caption"], [data-ms-part="title"], [data-ms-part="claim"], [data-ms-part="legend"] { display: none !important; }' });
await tab.locator('#card').screenshot({ path: output, omitBackground: false });
await browser.close();
console.log(`${path.relative(root, output)} written`);
