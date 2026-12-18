// Checks the Slidev example (examples/slidev): puts the mermaid-stepper built in this repository
// into it (dist/ must be built: `npm run build`), builds the slides with Slidev, serves them and
// uses them in Chromium. Fails when a diagram does not get its controls, when the steps do not follow
// the controls and the clicks of the slides, or when the page logs an error or a warning.
//
//   node scripts/check-slidev.mjs                 the example, with the mermaid-stepper of this repository
//   node scripts/check-slidev.mjs --published     the example as it is written (the version of its package-lock.json)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = fileURLToPath(new URL('..', import.meta.url));
const example = path.join(root, 'examples/slidev');
const work = mkdtempSync(path.join(tmpdir(), 'slidev-example-'));
const published = process.argv.includes('--published');

/** Runs an npm command with the npm that runs this script, started with Node itself (which works on every platform). */
function npm(cwd, ...args) {
  const cli = process.env.npm_execpath;
  if (cli) execFileSync(process.execPath, [cli, ...args], { cwd, stdio: 'inherit' });
  else execFileSync('npm', args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };

/** Serves a folder; an address with no file in it gets index.html, as a single-page app on a static host does. */
function serve(folder) {
  const server = createServer((req, res) => {
    const file = path.join(folder, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    const target = file.startsWith(folder + path.sep) && existsSync(file) && statSync(file).isFile() ? file : path.join(folder, 'index.html');
    res.writeHead(200, { 'content-type': MIME[path.extname(target)] ?? 'application/octet-stream' });
    res.end(readFileSync(target));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const problems = [];
let server;
let browser;
try {
  if (!published) {
    if (!existsSync(path.join(root, 'dist/index.js'))) throw new Error('dist/ is not built: run `npm run build` first.');
    npm(root, 'pack', '--pack-destination', work);
  }
  if (!existsSync(path.join(example, 'node_modules'))) npm(example, 'ci', '--ignore-scripts');
  const packed = readdirSync(work).find((f) => f.endsWith('.tgz'));
  // --no-save: the package-lock.json of the example keeps the published version.
  if (packed) npm(example, 'install', '--no-save', '--ignore-scripts', path.join(work, packed));
  npm(example, 'run', 'build', '--', '--out', path.join(work, 'dist'));

  server = await serve(path.join(work, 'dist'));
  const base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  page.on('console', (m) => {
    // Chromium refuses the wake lock Slidev asks for in a page nobody is looking at.
    if (/Wake Lock/i.test(m.text())) return;
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`console ${m.type()}: ${m.text().slice(0, 300)}`);
  });
  page.on('pageerror', (e) => {
    if (!/Wake Lock/i.test(e.message)) problems.push(`page error: ${e.message}`);
  });
  await page.addInitScript(() => {
    window.__steps = [];
    document.addEventListener('mermaid-stepper:step', (e) => window.__steps.push(`${e.detail.step}/${e.detail.total}`), true);
  });
  const steps = () => page.evaluate(() => window.__steps);
  const expectSteps = async (label, wanted) => {
    // The page draws and steps in animation frames: wait for the events, not a fixed time.
    await page.waitForFunction((w) => JSON.stringify(window.__steps) === JSON.stringify(w), wanted, { timeout: 15000 }).catch(() => {});
    const got = await steps();
    if (JSON.stringify(got) !== JSON.stringify(wanted)) problems.push(`${label}: steps ${JSON.stringify(got)}, wanted ${JSON.stringify(wanted)}`);
  };

  // Slide 1: a diagram with the controls of mermaid-stepper; Next steps it.
  await page.goto(`${base}/1`, { waitUntil: 'networkidle' });
  const next = page.getByRole('button', { name: 'Next', exact: true });
  await next.waitFor({ timeout: 15000 }).catch(() => problems.push('slide 1: the diagram has no controls (it stayed static)'));
  if (await next.count()) {
    await next.click();
    await next.click();
    await expectSteps('slide 1, Next twice', ['1/8', '2/8']);
  }

  // Slide 2: {clicks: true}; the arrow keys of the slide step the diagram, forward and back.
  await page.goto(`${base}/2`, { waitUntil: 'networkidle' });
  await page.locator('.mermaid-stepper-host .ms-overlay').first().waitFor({ state: 'attached', timeout: 15000 }).catch(() => problems.push('slide 2: the diagram is not drawn, or has no player'));
  await page.evaluate(() => { window.__steps.length = 0; });
  const forward = [];
  for (let n = 1; n <= 7; n++) {
    await page.keyboard.press('ArrowRight');
    forward.push(`${n}/7`);
    await expectSteps(`slide 2, click ${n}`, forward);
  }
  await page.keyboard.press('ArrowLeft');
  await expectSteps('slide 2, back', [...forward, '6/7']);
  if (!/clicks=6\b/.test(page.url())) problems.push(`slide 2: the address does not say click 6: ${page.url()}`);
} catch (error) {
  problems.push(`the check could not run: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  await browser?.close();
  server?.close();
  rmSync(work, { recursive: true, force: true });
}

for (const p of problems) console.error(`FAIL ${p}`);
if (problems.length === 0) console.log(`PASS the Slidev example (${published ? 'published mermaid-stepper' : 'mermaid-stepper of this repository'}): controls, steps by Next, steps by the clicks of the slide, no console error or warning.`);
process.exit(problems.length === 0 ? 0 : 1);
