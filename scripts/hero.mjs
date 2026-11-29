// Takes the frames of the animated picture at the top of the README: examples/queue.mmd stepped
// through from start to end, on a light page with Mermaid's default theme and on a dark page with its dark theme.
// Usage: npm run build && node scripts/hero.mjs   (PNG frames and frames.json go to screenshots/hero/<light|dark>/)
// docs/images/hero-<light|dark>.gif are those frames joined into a looping GIF, each shown for the
// milliseconds frames.json gives it, with one 256-colour palette for all frames that keeps every flat
// colour exactly (the page, the nodes, the items and the marks on them), and no dithering.
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = path.join(root, 'screenshots', 'hero');
const source = readFileSync(path.join(root, 'examples', 'queue.mmd'), 'utf8');

const SCHEMES = {
  light: { background: '#ffffff', color: '#1f2328', theme: 'default' },
  dark: { background: '#0d1117', color: '#e6edf3', theme: 'dark' },
};
/** Width of the picture in CSS pixels, and pixels per CSS pixel. */
const WIDTH = 960;
const SCALE = 1.5;
/** Frames of movement in each step, and how long each is shown (ms). */
const MOVE_FRAMES = 12;
const MOVE_MS = 50;
/** How long the start, the end of each step and the end of the last step are shown (ms). */
const START_MS = 900;
const HOLD_MS = 350;
const END_MS = 1800;

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function page(scheme, { background, color, theme }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<style>
  :root { color-scheme: ${scheme}; }
  html, body { margin: 0; background: ${background}; color: ${color}; font-family: system-ui, sans-serif; font-size: 16px; }
  #frame { width: ${WIDTH}px; box-sizing: border-box; padding: 20px 32px 24px; background: ${background}; }
  #frame pre { margin: 0; }
</style></head><body>
<div id="frame"><pre class="mermaid" id="d1">${escape(source)}</pre></div>
<script src="/mermaid.min.js"></script>
<script>mermaid.initialize({ startOnLoad: true, theme: '${theme}' });</script>
<script src="/mermaid-stepper.min.js"></script></body></html>`;
}

if (!existsSync(path.join(root, 'dist/mermaid-stepper.min.js'))) {
  console.error('Run "npm run build" first.');
  process.exit(1);
}

const browser = await chromium.launch();
for (const [scheme, colors] of Object.entries(SCHEMES)) {
  const dir = path.join(out, scheme);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const context = await browser.newContext({ viewport: { width: WIDTH, height: 900 }, deviceScaleFactor: SCALE, colorScheme: scheme });
  const tab = await context.newPage();
  await tab.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: page(scheme, colors) });
    if (pathname === '/mermaid.min.js') return route.fulfill({ contentType: 'text/javascript', body: readFileSync(path.join(root, 'node_modules/mermaid-12/dist/mermaid.min.js')) });
    if (pathname === '/mermaid-stepper.min.js') return route.fulfill({ contentType: 'text/javascript', body: readFileSync(path.join(root, 'dist/mermaid-stepper.min.js')) });
    return route.abort();
  });
  await tab.goto('http://hero.test/');
  await tab.waitForFunction(() => window.mermaidStepper?.players.length === 1);
  const errors = await tab.evaluate(() => window.mermaidStepper.players[0].errors);
  if (errors.length > 0) throw new Error(`The example has mistakes: ${JSON.stringify(errors)}`);
  const total = await tab.evaluate(() => window.mermaidStepper.players[0].state.total);

  // Step 0, then each step from its start to its end, as pressing Next shows it.
  const shots = [{ step: 0, t: 1, ms: START_MS }];
  for (let step = 1; step <= total; step++) {
    for (let i = 1; i <= MOVE_FRAMES; i++) {
      const last = i === MOVE_FRAMES;
      shots.push({ step, t: i / MOVE_FRAMES, ms: last ? (step === total ? END_MS : HOLD_MS) : MOVE_MS });
    }
  }
  const frames = [];
  for (const [n, { step, t, ms }] of shots.entries()) {
    await tab.evaluate(([k, t]) => window.mermaidStepper.players[0].goto(k, t), [step, t]);
    await tab.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const file = `frame-${String(n).padStart(3, '0')}.png`;
    await tab.locator('#frame').screenshot({ path: path.join(dir, file) });
    frames.push({ file, ms });
  }
  writeFileSync(path.join(dir, 'frames.json'), `${JSON.stringify(frames, null, 1)}\n`);
  const length = frames.reduce((sum, f) => sum + f.ms, 0);
  console.log(`${path.relative(root, dir)}: ${frames.length} frames, ${length} ms`);
  await context.close();
}
await browser.close();
