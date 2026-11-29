// Opens every page of the built site in Chromium, served with the headers of _headers, and fails when
// a page logs an error, breaks the Content-Security-Policy, asks for anything from another site, or has
// a diagram that is not drawn or lists a mistake it should not. Then uses the playground and the
// switch between light and dark. With --screenshots <folder>, also saves pictures of the main pages
// at a desktop and a phone width, light and dark; with --base <address>, checks that server instead.
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { DIST, serve } from './serve.mjs';

const SITE = 'https://mermaid-stepper.koeda.me';
const MAIN_PAGES = ['/', '/guide/getting-started', '/syntax/', '/syntax/events', '/examples/', '/examples/queue', '/playground', '/no-such-page'];
const option = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
const shots = option('--screenshots');

// --base <address> checks a server that is already running (wrangler dev, say) instead of serving the build here.
const server = option('--base') ? null : await serve(0);
const base = option('--base')?.replace(/\/$/, '') ?? `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const problems = [];
let requests = 0;

/** A page that records what goes wrong on it. */
async function open(context, address, { missing = false } = {}) {
  const page = await context.newPage();
  const where = address;
  page.on('console', (m) => {
    // The address with no page is answered with status 404, which the browser logs.
    if (missing && /status of 404/.test(m.text()) && m.location().url === base + address) return;
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${where}: console ${m.type()}: ${m.text().slice(0, 300)}`);
  });
  page.on('pageerror', (e) => problems.push(`${where}: ${e.message}`));
  page.on('request', (r) => {
    requests++;
    if (!r.url().startsWith(base) && !r.url().startsWith('data:')) problems.push(`${where}: a request to another site: ${r.url()}`);
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => console.error(`Content-Security-Policy: ${e.violatedDirective} blocked ${e.blockedURI}`));
  });
  const response = await page.goto(base + address, { waitUntil: 'networkidle' });
  return { page, response };
}

/**
 * For each element matching `selector`, the labels of its drawing that are larger where they are drawn
 * than the box Mermaid made for them. Mermaid sizes a box from its label measured outside the page, so a
 * style of the page that changes the label (the line height of a paragraph, say) makes it stick out of
 * the box. Runs in the page.
 */
const spillOf = (selector) => [...document.querySelectorAll(selector)].map((root) => [...root.querySelectorAll('svg foreignObject')].flatMap((fo) => {
  const label = fo.firstElementChild;
  if (!label) return [];
  const height = Number(fo.getAttribute('height'));
  const width = Number(fo.getAttribute('width'));
  return label.offsetHeight > height + 0.5 || label.offsetWidth > width + 0.5
    ? [`"${(label.textContent ?? '').trim()}" is ${label.offsetWidth}x${label.offsetHeight} in a ${width}x${height} box`]
    : [];
}));

/** Waits until every diagram of the page is drawn or has failed, and checks what it shows. */
async function checkDiagrams(page, where) {
  await page.waitForFunction(() => document.querySelectorAll('.ms-figure.is-drawing').length === 0, null, { timeout: 30_000 }).catch(() => {
    problems.push(`${where}: a diagram was still being drawn after 30 seconds`);
  });
  // A player lists mistakes found when the diagram is laid out, a moment after it is drawn.
  await page.waitForTimeout(300);
  const found = await page.evaluate(() => [...document.querySelectorAll('.ms-figure')].map((f) => ({
    failed: f.classList.contains('is-failed') ? (f.querySelector('.ms-figure-problem')?.textContent ?? '') : null,
    expected: f.hasAttribute('data-expect-mistakes'),
    mistakes: [...f.querySelectorAll('[data-ms-part="errors"] li')].map((li) => li.textContent),
    player: f.querySelector('[data-ms-part="stage"]') !== null,
  })));
  const spills = await page.evaluate(spillOf, '.ms-figure');
  found.forEach((f, i) => {
    const which = `${where}: diagram ${i + 1}`;
    if (f.failed !== null) problems.push(`${which} was not drawn: ${f.failed}`);
    else if (f.expected && f.mistakes.length === 0) problems.push(`${which} is an example of a mistake, but none is listed`);
    else if (!f.expected && f.mistakes.length > 0) problems.push(`${which} lists mistakes: ${f.mistakes.join(' / ')}`);
    if (spills[i].length > 0) problems.push(`${which} has a label that does not fit its box: ${spills[i].join('; ')}`);
  });
  return found;
}

// Every page in the sitemap, and an address with no page.
const sitemap = readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
const pages = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].slice(SITE.length) || '/');
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
let diagrams = 0;
for (const address of pages) {
  const { page, response } = await open(context, address);
  if (response?.status() !== 200) problems.push(`${address}: status ${response?.status()}`);
  diagrams += (await checkDiagrams(page, address)).length;
  // The Markdown version the page names in its <head> is there, is Markdown, and opens with the page's heading.
  const alternate = await page.locator('link[rel="alternate"][type="text/markdown"]').first().getAttribute('href');
  if (alternate === null) problems.push(`${address}: no link to a Markdown version`);
  else {
    const md = await context.request.get(base + alternate.slice(SITE.length));
    const text = await md.text();
    if (md.status() !== 200) problems.push(`${address}: the Markdown version ${alternate} answers status ${md.status()}`);
    else if (!(md.headers()['content-type'] ?? '').startsWith('text/markdown')) problems.push(`${address}: ${alternate} is sent as ${md.headers()['content-type']}`);
    else if (!/^# \S/.test(text) || /<!--|<<<|@include|<(Example|Mermaid|ClientOnly)/.test(text.replace(/```[\s\S]*?```/g, ''))) problems.push(`${address}: ${alternate} is not clean Markdown`);
  }
  await page.close();
}
{
  const { page, response } = await open(context, '/no-such-page', { missing: true });
  if (response?.status() !== 404) problems.push(`/no-such-page: status ${response?.status()}, not 404`);
  if ((await page.locator('meta[name="robots"][content="noindex"]').count()) === 0) problems.push('/no-such-page: no noindex');
  await page.close();
}

// The playground: typing, the list of mistakes, the address, the examples and the view without the script.
{
  const where = '/playground';
  const { page } = await open(context, where);
  await page.locator('.ms-playground-diagram [data-ms-part="stage"]').waitFor({ timeout: 30_000 });
  const source = 'flowchart LR\n  a[Start] --> b[End]\n  %% @step Go\n  %% @do A a -> c\n';
  if (await page.evaluate(() => location.hash !== '')) problems.push(`${where}: the address changed before anything was typed`);
  await page.locator('textarea').fill(source);
  await page.waitForFunction(() => document.querySelector('.ms-playground-mistakes')?.textContent?.includes('unknown-node'), null, { timeout: 10_000 }).catch(() => {
    problems.push(`${where}: a node the diagram does not have is not listed as a mistake`);
  });
  await page.waitForFunction(() => location.hash.startsWith('#code='), null, { timeout: 5_000 }).catch(() => problems.push(`${where}: the address does not hold the source`));
  const shared = page.url();
  const again = await context.newPage();
  again.on('pageerror', (e) => problems.push(`${where} (shared link): ${e.message}`));
  await again.goto(shared, { waitUntil: 'networkidle' });
  await again.locator('textarea:not([disabled])').waitFor();
  if ((await again.locator('textarea').inputValue()) !== source) problems.push(`${where}: a shared link does not open the same source`);
  await again.close();
  await page.getByLabel('Mermaid alone').check();
  await page.waitForTimeout(1500);
  if ((await page.locator('.ms-playground-diagram svg').count()) === 0) problems.push(`${where}: nothing is drawn without the script`);
  if ((await page.locator('.ms-playground-diagram [data-ms-part="stage"]').count()) > 0) problems.push(`${where}: the view without the script still has a player`);
  await page.getByLabel('With the script').check();
  await page.getByLabel('Example').selectOption('cache');
  await page.locator('.ms-playground-diagram [data-ms-part="title"]', { hasText: 'How a cache works' }).waitFor({ timeout: 10_000 }).catch(() => {
    problems.push(`${where}: choosing an example does not draw it`);
  });
  for (const label of (await page.evaluate(spillOf, '.ms-playground-diagram')).flat()) problems.push(`${where}: a label does not fit its box: ${label}`);
  await page.close();
}

// Switching to dark draws the diagrams again, and they keep their players.
{
  const where = '/syntax/directives (dark)';
  const { page } = await open(context, '/syntax/directives');
  const before = (await checkDiagrams(page, where)).filter((f) => f.player).length;
  await page.locator('.VPNavBar .VPSwitchAppearance').click();
  await page.waitForTimeout(2500);
  const after = (await checkDiagrams(page, where)).filter((f) => f.player).length;
  if (!(await page.evaluate(() => document.documentElement.classList.contains('dark')))) problems.push(`${where}: the switch did not turn the page dark`);
  if (after !== before) problems.push(`${where}: ${before} diagrams had a player before the switch, ${after} after`);
  await page.close();
}
await context.close();

if (shots) {
  mkdirSync(shots, { recursive: true });
  for (const [device, viewport] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
    for (const scheme of ['light', 'dark']) {
      const ctx = await browser.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: device === 'phone' ? 2 : 1, isMobile: device === 'phone', hasTouch: device === 'phone' });
      for (const address of MAIN_PAGES) {
        const { page } = await open(ctx, address, { missing: address === '/no-such-page' });
        await checkDiagrams(page, `${address} (${device}, ${scheme})`);
        if (address === '/playground') await page.waitForTimeout(1000);
        const name = `${address.replace(/^\/|\/$/g, '').replace(/\//g, '-') || 'home'}-${device}-${scheme}.png`;
        await page.screenshot({ path: path.join(shots, name), fullPage: true });
        await page.close();
      }
      await ctx.close();
    }
  }
}

await browser.close();
server?.close();
console.log(`${pages.length} pages and ${diagrams} diagrams checked; ${requests} requests, all to the site itself unless listed below.`);
if (problems.length > 0) {
  console.error([...new Set(problems)].join('\n'));
  process.exit(1);
}
