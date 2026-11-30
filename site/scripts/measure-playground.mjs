// How long a key takes in the playground's editor when the source has many lines. Opens the built site,
// pastes a source of `--lines` lines (10,000 by default; at most 50,000 characters, as the playground
// allows), then types letters and Enter keys in the middle of it, and prints the time from the key to the
// next frame (the median and the longest of each), and the time the page's main thread works for a key
// (from the browser's own counters, so the wait for the next frame is not in it). Run it before and after a change to the editor:
//   npm run build && node scripts/measure-playground.mjs [--lines 10000] [--keys 30]
import { deflateRawSync } from 'node:zlib';
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const option = (name, fallback) => (process.argv.includes(name) ? Number(process.argv[process.argv.indexOf(name) + 1]) : fallback);
const LINES = option('--lines', 10_000);
const KEYS = option('--keys', 30);

const server = await serve(0);
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
const page = await ctx.newPage();
await page.goto(`${base}/playground`, { waitUntil: 'networkidle' });
const area = page.locator('textarea:not([disabled])');
await area.waitFor();

// A comment line of 4 characters, with a blank line now and then: 10,000 lines fit in the 50,000 characters.
const source = Array.from({ length: LINES }, (_, i) => (i % 5 === 4 ? '' : `%% ${i % 10}`)).join('\n');
await area.focus();
await page.keyboard.press('Control+A');
await page.evaluate((t) => navigator.clipboard.writeText(t), source);
const pasteStart = Date.now();
await page.keyboard.press('Control+V');
await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const pasted = Date.now() - pasteStart;
await page.waitForTimeout(2500);
if ((await area.inputValue()).length !== source.length) throw new Error('the source was not pasted whole');

await page.evaluate(() => {
  window.msKeys = [];
  document.querySelector('textarea').addEventListener('keydown', () => {
    const start = performance.now();
    requestAnimationFrame(() => window.msKeys.push(performance.now() - start));
  });
});

const cdp = await ctx.newCDPSession(page);
await cdp.send('Performance.enable');
const counters = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
const stats = (times) => {
  const sorted = [...times].sort((a, b) => a - b);
  return `median ${sorted[Math.floor(sorted.length / 2)].toFixed(1)} ms, longest ${sorted.at(-1).toFixed(1)} ms (${times.length} keys)`;
};
async function type(label, key) {
  await area.evaluate((t, at) => t.setSelectionRange(at, at), Math.floor(source.length / 2));
  await page.evaluate(() => (window.msKeys = []));
  await page.waitForTimeout(500);
  const before = await counters();
  for (let i = 0; i < KEYS; i++) await page.keyboard.press(key, { delay: 20 });
  const after = await counters();
  const per = (name) => (((after[name] ?? 0) - (before[name] ?? 0)) * 1000) / KEYS;
  console.log(`${label}: main thread ${per('TaskDuration').toFixed(1)} ms a key (script ${per('ScriptDuration').toFixed(1)}, layout ${per('LayoutDuration').toFixed(1)}, style ${per('RecalcStyleDuration').toFixed(1)}); to the next frame ${stats(await page.evaluate(() => window.msKeys))}`);
  await page.waitForTimeout(500);
}
console.log(`${LINES} lines, ${source.length} characters; the paste is shown in ${pasted} ms`);
await type('a letter in the middle', 'x');
await type('Enter in the middle (a line is added)', 'Enter');
await type('Backspace in the middle (a line is removed)', 'Backspace');

await area.evaluate((t) => {
  t.scrollTop = 0;
});
const scroll = await page.evaluate(
  () =>
    new Promise((resolve) => {
      const t = document.querySelector('textarea');
      const times = [];
      let n = 0;
      const step = () => {
        const start = performance.now();
        t.scrollTop += 700;
        requestAnimationFrame(() => {
          times.push(performance.now() - start);
          if (++n < 30) step();
          else resolve(times);
        });
      };
      step();
    }),
);
console.log(`scrolling by 700 px: ${stats(scroll)}`);

// A link that opens with the source in it: how long the longest task is, and how long until the editor is on.
// Both a source of 10,000 lines and one of nothing but line breaks (49,999 of them, the most 50,000 characters hold).
for (const [label, text] of [[`${LINES} lines`, source], ['49,999 line breaks', '\n'.repeat(49_999)]]) {
  const link = `#code=${deflateRawSync(Buffer.from(text)).toString('base64url')}`;
  const fresh = await ctx.newPage();
  await fresh.addInitScript(() => {
    window.msTasks = [];
    new PerformanceObserver((l) => l.getEntries().forEach((e) => window.msTasks.push(e.duration))).observe({ entryTypes: ['longtask'] });
  });
  const start = Date.now();
  await fresh.goto(`${base}/playground${link}`, { waitUntil: 'load' });
  await fresh.locator('textarea:not([disabled])').waitFor({ timeout: 60_000 });
  const on = Date.now() - start;
  await fresh.waitForTimeout(4000);
  const tasks = await fresh.evaluate(() => window.msTasks);
  console.log(`opened with ${label}: the editor is on after ${on} ms; ${tasks.length} long tasks, the longest ${Math.round(Math.max(0, ...tasks))} ms`);
  await fresh.close();
}

await browser.close();
server.close();
