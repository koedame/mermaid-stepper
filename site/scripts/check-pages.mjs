// Opens every page of the built site in Chromium, served with the headers of _headers, and fails when
// a page logs an error, breaks the Content-Security-Policy, asks for anything from another site, or has
// a diagram that is not drawn or lists a mistake it should not, or has no card for a shared link (title,
// description, a 1200x630 picture that is served), or has no footer link to the Third-party notices page and no link on that page
// to the file of notices. Then uses the playground and the switch between light and dark. With --screenshots <folder>, also saves pictures of the main pages
// at a desktop and a phone width, light and dark; with --base <address>, checks that server instead.
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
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

/** A page that records what goes wrong on it. With `setup`, runs that in the page before its own scripts. */
async function open(context, address, { missing = false, setup, until = 'networkidle' } = {}) {
  const page = await context.newPage();
  if (setup) await page.addInitScript(setup);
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
  const response = await page.goto(base + address, { waitUntil: until });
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

/** How far the room kept for a diagram may be from the room it takes, in px. Mermaid measures labels in the fonts of the machine, so the same diagram is some 50 px taller or shorter on another one (the sizes are measured on one, the check runs on another); an entry that is stale is further off than that. */
const FIGURE_ROOM_ERROR = 120;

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
    // The room kept for the drawing until it is drawn (the rule of .ms-figure.is-drawing in style.css), and the room it took.
    kept: (() => {
      const [w1, h1, w2, h2] = ['--ms-w1', '--ms-h1', '--ms-w2', '--ms-h2'].map((name) => Number(f.style.getPropertyValue(name)));
      if (!(w1 > 0)) return null;
      const width = Math.min(Math.max(f.getBoundingClientRect().width, w1), w2);
      return h1 + ((width - w1) * (h2 - h1)) / Math.max(w2 - w1, 1);
    })(),
    took: f.querySelector('.ms-figure-diagram').getBoundingClientRect().height,
  })));
  const spills = await page.evaluate(spillOf, '.ms-figure');
  found.forEach((f, i) => {
    const which = `${where}: diagram ${i + 1}`;
    if (f.failed !== null) problems.push(`${which} was not drawn: ${f.failed}`);
    else if (f.expected && f.mistakes.length === 0) problems.push(`${which} is an example of a mistake, but none is listed`);
    else if (!f.expected && f.mistakes.length > 0) problems.push(`${which} lists mistakes: ${f.mistakes.join(' / ')}`);
    if (spills[i].length > 0) problems.push(`${which} has a label that does not fit its box: ${spills[i].join('; ')}`);
    // Room is kept for a drawing, as much as it takes (within FIGURE_ROOM_ERROR), so the text under it does not jump when it is drawn.
    if (f.failed === null) {
      if (f.kept === null) problems.push(`${which} has no entry in .vitepress/figure-sizes.json: run \`npm run measure:figures\` and build again`);
      else if (Math.abs(f.kept - f.took) > FIGURE_ROOM_ERROR) problems.push(`${which} takes ${Math.round(f.took)}px but ${Math.round(f.kept)}px is kept for it: run \`npm run measure:figures\` and build again`);
    }
  });
  return found;
}

// Every page in the sitemap, and an address with no page.
const sitemap = readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
const pages = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].slice(SITE.length) || '/');
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
let diagrams = 0;
const cards = new Map();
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
  // The footer of every page points to the Third-party notices page, and that page points to the file of notices, which is served.
  if ((await page.locator('footer a[href="/reference/third-party"]', { hasText: 'Third-party notices' }).count()) === 0) problems.push(`${address}: the footer has no link to the Third-party notices page`);
  if (address === '/reference/third-party') {
    if ((await page.locator('a[href="/third-party-notices.txt"]').count()) === 0) problems.push(`${address}: no link to /third-party-notices.txt`);
    const notices = await context.request.get(`${base}/third-party-notices.txt`);
    const list = await notices.text();
    if (notices.status() !== 200) problems.push(`/third-party-notices.txt: status ${notices.status()}`);
    else if (!/^mermaid \d/m.test(list)) problems.push('/third-party-notices.txt does not list Mermaid');
  }
  // The card of the page: the picture og:image names is served, as a PNG of 1200x630, and the page's own tags agree with its address.
  const og = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('meta[property^="og:"], meta[name^="twitter:"]')].map((m) => [m.getAttribute('property') ?? m.getAttribute('name'), m.content])));
  const canonical = await page.locator('link[rel="canonical"]').first().getAttribute('href');
  if (!og['og:title'] || !og['og:description']) problems.push(`${address}: no og:title or og:description`);
  if (og['og:url'] !== canonical) problems.push(`${address}: og:url ${og['og:url']} is not the canonical address ${canonical}`);
  if (og['twitter:card'] !== 'summary_large_image') problems.push(`${address}: twitter:card is ${og['twitter:card']}`);
  // A page is sent with no-transform (so that Cloudflare adds no script of its own); the stylesheet and scripts of /assets are not,
  // or Cloudflare would not compress them and they would hold back the first paint on a slow connection.
  const cacheControl = (response?.headers()['cache-control'] ?? '');
  if (!/no-transform/.test(cacheControl)) problems.push(`${address}: Cache-Control is "${cacheControl}", with no no-transform`);
  const stylesheet = await page.locator('link[rel~="stylesheet"][href^="/assets/"]').first().getAttribute('href');
  if (stylesheet === null) problems.push(`${address}: no stylesheet from /assets`);
  else {
    const css = await context.request.get(base + stylesheet);
    if (/no-transform/.test(css.headers()['cache-control'] ?? '')) problems.push(`${stylesheet}: sent with no-transform, so it is not compressed`);
  }
  if (!cards.has(og['og:image'])) {
    const image = await context.request.get(base + new URL(og['og:image'] ?? SITE).pathname);
    const bytes = await image.body();
    // The width and height of a PNG are in its header, after the 8-byte signature and the 8 bytes that open the first chunk.
    const size = bytes.length >= 24 ? `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}` : 'not a PNG';
    cards.set(og['og:image'], true);
    if (image.status() !== 200) problems.push(`${address}: og:image ${og['og:image']} answers status ${image.status()}`);
    else if ((image.headers()['content-type'] ?? '') !== 'image/png') problems.push(`og:image is sent as ${image.headers()['content-type']}`);
    else if (size !== '1200x630') problems.push(`og:image is ${size}, not 1200x630`);
    else if (bytes.length >= 1_000_000) problems.push(`og:image is ${bytes.length} bytes, not under 1 MB`);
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
  // A link that cannot be read, and one that unpacks to far more than a source can be (20 MB from some
  // 20 kB): the example of a plain visit is shown, under one line that says the link could not be read.
  const example = await page.locator('textarea').inputValue();
  for (const [what, hash] of [
    ['a broken link', `#code=${Buffer.from('flowchart LR').toString('base64url')}`],
    ['a link that unpacks to too much', `#code=${deflateRawSync(Buffer.alloc(20_000_000, 'a')).toString('base64url')}`],
  ]) {
    const { page: other } = await open(context, `${where}${hash}`);
    await other.locator('textarea:not([disabled])').waitFor();
    const alert = (await other.locator('.ms-playground-alert[role="alert"]').allTextContents()).join('\n');
    if (!/^This link could not be read \(.*\), so an example is shown instead\.$/.test(alert)) problems.push(`${where}: ${what} does not say in one line that it could not be read (${alert.slice(0, 200)})`);
    if ((await other.locator('textarea').inputValue()) !== example) problems.push(`${where}: ${what} does not show the example`);
    await other.close();
  }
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

// The playground opened with a link: the source in it when it can be read, and no notice; for any other
// link, one notice on one line, and the example a plain visit shows, drawn. (What cannot be read is told
// in more detail by the Node tests of share.ts.)
{
  const where = '/playground (links)';
  const { page } = await open(context, '/playground');
  const area = page.locator('textarea:not([disabled])');
  await area.waitFor();
  const example = await area.inputValue();
  const notices = page.locator('.ms-playground-bar ~ [role="alert"]');
  if ((await notices.count()) > 0) problems.push(`${where}: a plain visit shows the notice about a link that could not be read`);
  await page.close();

  const link = (bytes) => `#code=${deflateRawSync(bytes).toString('base64url')}`;
  const source = 'flowchart LR\n  a[Start] --> b[End]\n  %% @step Go\n  %% @do A a -> b\n';
  const good = link(Buffer.from(source));
  const LINKS = {
    'a character that links do not have': `${good}.`,
    'nothing after "#code="': '#code=',
    'a length that base64url cannot have': '#code=abcde',
    'a part cut off': good.slice(0, -8),
    'a percent sign that starts no encoded character': `${good}%`,
    'a part of an encoded character': `${good}%E3%80`,
    'nothing but a percent sign': '#code=%',
    'more characters than a link can have': `#code=${'A'.repeat(300_000)}`,
    'bytes that are not deflate data': `#code=${Buffer.from(source).toString('base64url')}`,
    'text that is not UTF-8': link(Buffer.from([0xff, 0xfe, 0x41])),
    'one character more than Mermaid draws': link(Buffer.alloc(50_001, 'a')),
    'fifty million bytes': link(Buffer.alloc(50_000_000, 'a')),
  };
  for (const [what, hash] of Object.entries(LINKS)) {
    const { page: opened } = await open(context, `/playground${hash}`);
    await opened.locator('textarea:not([disabled])').waitFor();
    await opened.locator('.ms-playground-diagram [data-ms-part="stage"]').waitFor({ timeout: 30_000 }).catch(() => {
      problems.push(`${where}: with ${what}, the example is not drawn`);
    });
    const told = await opened.locator('.ms-playground-bar ~ [role="alert"]').allTextContents();
    if (told.length !== 1 || told[0].trim() === '' || told[0].trim().includes('\n')) problems.push(`${where}: with ${what}, there is not one notice on one line (${JSON.stringify(told)})`);
    if ((await opened.locator('textarea').inputValue()) !== example) problems.push(`${where}: with ${what}, the example of a plain visit is not shown`);
    await opened.close();
  }

  const { page: readable } = await open(context, `/playground${good}`);
  await readable.locator('textarea:not([disabled])').waitFor();
  if ((await readable.locator('textarea').inputValue()) !== source || (await readable.locator('.ms-playground-bar ~ [role="alert"]').count()) > 0) problems.push(`${where}: a link that can be read does not open its source without a notice`);
  await readable.close();
}

// The playground's address and its source: which of them follows the other, and when. Reading a link and
// making one take a moment, which is made longer here, so that what comes meanwhile comes meanwhile. What
// the page does in each order is also tried, order by order, by the Node tests of playground-state.ts.
{
  const where = '/playground (address and source)';
  const link = (text) => `#code=${deflateRawSync(Buffer.from(text)).toString('base64url')}`;
  const textOf = (hash) => {
    try {
      return inflateRawSync(Buffer.from(hash.slice('#code='.length), 'base64url')).toString('utf8');
    } catch {
      return null;
    }
  };
  const A = 'flowchart LR\n  a --> b\n';
  const MINE = 'flowchart LR\n  mine --> yours\n';
  const BROKEN = '#code=abcde';
  /** Makes reading a link (`read`) and making one (`write`) take as many milliseconds as `window.msSlow` says. */
  const SLOW = () => {
    window.msSlow = { read: 0, write: 0 };
    for (const [proto, what] of [[Blob.prototype, 'read'], [Response.prototype, 'write']]) {
      const own = proto.arrayBuffer;
      proto.arrayBuffer = async function arrayBuffer() {
        const bytes = await own.call(this);
        if (window.msSlow[what] > 0) await new Promise((done) => setTimeout(done, window.msSlow[what]));
        return bytes;
      };
    }
  };
  /** Opens the playground; with `until: 'load'`, while the page is still busy with its first drawing. */
  const start = async (hash = '', ctx = context, until = 'networkidle') => {
    const { page } = await open(ctx, `/playground${hash}`, { setup: SLOW, until });
    await page.locator('textarea:not([disabled])').waitFor({ timeout: 30_000 });
    return page;
  };
  const text = (page) => page.locator('textarea').inputValue();
  const notices = (page) => page.locator('.ms-playground-bar ~ [role="alert"]').count();
  const address = (page) => page.evaluate(() => location.hash);
  const slow = (page, times) => page.evaluate((t) => Object.assign(window.msSlow, t), times);
  const go = (page, hash) => page.evaluate((h) => { location.hash = h; }, hash);
  /**
   * Waits until `wanted` holds of the page, then a while longer (what was made slow comes after it) and looks again.
   * Says what was seen when it does not hold.
   */
  const settles = async (page, wanted, after = 1500) => {
    const seen = async () => ({ text: await text(page), notices: await notices(page), address: await address(page) });
    const holds = (v) => wanted(v);
    const until = Date.now() + 15_000;
    let v = await seen();
    while (!holds(v) && Date.now() < until) {
      await page.waitForTimeout(100);
      v = await seen();
    }
    if (holds(v)) {
      await page.waitForTimeout(after);
      v = await seen();
    }
    return holds(v) ? null : `${JSON.stringify(v.text.slice(0, 40))}, ${v.notices} notices, address ${v.address.slice(0, 30)}`;
  };
  const example = await (async () => {
    const page = await start();
    const shown = await text(page);
    await page.close();
    return shown;
  })();

  // A link that cannot be read, and a fragment that is no link: the example is shown, and the address stays
  // as it is (until a person changes the source), so that the page opened again says the same.
  for (const [what, hash, told] of [['a link that cannot be read', BROKEN, 1], ['a fragment that is no link', '#x%E3%81%82', 0]]) {
    const page = await start(hash);
    const problem = await settles(page, (v) => v.text === example && v.notices === told && v.address === hash, 1500);
    if (problem) problems.push(`${where}: with ${what}, the example is not shown with ${told} notices, or the address is written over (${problem})`);
    if (told === 1) {
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('textarea:not([disabled])').waitFor();
      if ((await notices(page)) !== 1) problems.push(`${where}: when the page is opened again with a link that cannot be read, it is not told again`);
      await page.locator('textarea').fill(MINE);
      if ((await notices(page)) !== 0) problems.push(`${where}: after a link that cannot be read, a source that is written does not take the notice away`);
      const written = await settles(page, (v) => textOf(v.address) === MINE, 0);
      if (written) problems.push(`${where}: after a link that cannot be read, the address is not given the source that is written (${written})`);
    }
    await page.close();
  }

  // Gone to a heading of the page, or to the page without a fragment: a source a person wrote, or that
  // came with a link, stays; the one a person wrote is in the address again.
  const GO = {
    'the link that skips to the content': async (page) => { await page.locator('.VPSkipLink').focus(); await page.keyboard.press('Enter'); },
    'the address of a heading': (page) => go(page, '#top'),
    'the address without a fragment': (page) => go(page, ''),
    'the link to the playground': (page) => page.locator('.VPNavBar a', { hasText: 'Playground' }).first().click(),
  };
  for (const [how, leave] of Object.entries(GO)) {
    for (const [what, hash, shown] of [['a source that is written', '', MINE], ['the source of a link', link(A), A]]) {
      const page = await start(hash);
      if (hash === '') {
        await page.locator('textarea').fill(MINE);
        await settles(page, (v) => textOf(v.address) === MINE, 0);
      }
      await leave(page);
      const problem = await settles(page, (v) => v.text === shown && (hash === '' ? textOf(v.address) === shown : true), 1000);
      if (problem) problems.push(`${where}: with ${what}, ${how} does not leave it as it is (${problem})`);
      await page.close();
    }
    const page = await start();
    await leave(page);
    const problem = await settles(page, (v) => v.text === example && !v.address.startsWith('#code='), 1000);
    if (problem) problems.push(`${where}: on a plain visit, ${how} changes the source or puts one into the address (${problem})`);
    await page.close();
  }

  // The notice goes with the address it is about.
  for (const [what, leave] of [
    ['a source is written', (page) => page.locator('textarea').fill(MINE)],
    ['an example is chosen', (page) => page.getByLabel('Example').selectOption('cache')],
    ['the address changes to a heading', (page) => go(page, '#top')],
    ['the address changes to a link that can be read', (page) => go(page, link(A))],
  ]) {
    const page = await start(BROKEN);
    if ((await notices(page)) !== 1) problems.push(`${where}: a link that cannot be read is not told`);
    await leave(page);
    await page.locator('.ms-playground-bar ~ [role="alert"]').waitFor({ state: 'detached', timeout: 10_000 }).catch(() => problems.push(`${where}: when ${what}, the notice about the link that cannot be read stays`));
    await page.close();
  }

  // Two changes of the address, the first of which takes longer to read: the page shows what the last says.
  for (const [what, first, second, shown, told] of [
    ['a link that can be read, then one that cannot', link(A), BROKEN, example, 1],
    ['a link that cannot be read, then one that can', BROKEN, link(A), A, 0],
    ['a link that can be read, then another', link(A), link(MINE), MINE, 0],
    ['a link that can be read, then a heading', link(A), '#top', example, 0],
  ]) {
    const page = await start();
    await slow(page, { read: 1000 });
    await go(page, first);
    await page.waitForTimeout(100);
    await slow(page, { read: 0 });
    await go(page, second);
    const problem = await settles(page, (v) => v.text === shown && v.notices === told, 1500);
    if (problem) problems.push(`${where}: after ${what}, the page does not show what the last says (${problem})`);
    await page.close();
  }

  // The address changes while the address the page was opened at is read.
  {
    const { page } = await open(context, `/playground${link(A)}`, { setup: `(${SLOW})(); window.msSlow.read = 1500;` });
    await page.waitForFunction(() => document.querySelector('textarea') !== null);
    await slow(page, { read: 0 });
    await go(page, link(MINE));
    await page.locator('textarea:not([disabled])').waitFor({ timeout: 30_000 });
    const problem = await settles(page, (v) => v.text === MINE, 2000);
    if (problem) problems.push(`${where}: when the address changes while the first is read, the page does not show what it then says (${problem})`);
    await page.close();
  }

  // The address changes while a link is made for what a person wrote: the link made is not put over it.
  {
    const page = await start();
    await slow(page, { write: 1500 });
    await page.locator('textarea').fill(MINE);
    await page.waitForTimeout(800);
    await slow(page, { write: 0 });
    await go(page, link(A));
    const problem = await settles(page, (v) => v.text === A && textOf(v.address) === A, 2500);
    if (problem) problems.push(`${where}: when the address changes while a link is made, the link of the source before is put over it (${problem})`);
    await page.close();
  }

  // A link is made, and the page is left: nothing is put into the address of the page that is now shown.
  {
    const page = await start();
    await slow(page, { write: 1500 });
    await page.locator('textarea').fill(MINE);
    await page.waitForTimeout(800);
    await page.locator('.VPNavBar a', { hasText: 'Guide' }).first().click();
    await page.waitForFunction(() => location.pathname.includes('/guide/'), null, { timeout: 15_000 });
    await page.waitForTimeout(2500);
    if ((await address(page)).startsWith('#code=')) problems.push(`${where}: a link made before the page was left is put into the address of the page that is shown`);
    await page.close();
  }

  // A source is written, and the address changes to a link that can be read a moment later: at the time the
  // link for the source is made (about half a second after the last key), while the page is still busy with
  // its first drawing. A slow machine is slower here.
  for (const [rate, times] of [[1, [490, 510]], [6, [470, 480, 490, 500, 510, 520]]]) {
    let differ = 0;
    for (const wait of times) {
      const page = await start('', context, 'load');
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      await page.evaluate(({ t, wait, hash }) => new Promise((done) => {
        const area = document.querySelector('textarea');
        area.value = t;
        area.dispatchEvent(new Event('input', { bubbles: true }));
        setTimeout(() => { location.hash = hash; done(); }, wait);
      }), { t: MINE, wait, hash: link(A) });
      const problem = await settles(page, (v) => textOf(v.address) === v.text, 1500);
      if (problem) differ++;
      await page.close();
    }
    if (differ > 0) problems.push(`${where}: with the processor ${rate} times slower, the source and the address differ in ${differ} of ${times.length} tries, when the address changes about when the link is made`);
  }

  // The link that is copied, and the address, are those of the source on show.
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await start('', ctx);
    const copied = () => page.evaluate(() => navigator.clipboard.readText());
    await page.getByRole('button', { name: 'Copy link' }).click();
    await page.getByText('Link copied').waitFor({ timeout: 10_000 }).catch(() => problems.push(`${where}: the link is not copied`));
    if (textOf(new URL(await copied()).hash) !== example || textOf(await address(page)) !== example) problems.push(`${where}: on a plain visit, the link that is copied, or the address, is not of the example`);
    await slow(page, { write: 600 });
    await page.locator('textarea').fill(MINE);
    await page.getByRole('button', { name: 'Copy link' }).click();
    await page.waitForTimeout(200);
    await page.locator('textarea').fill(A);
    const problem = await settles(page, (v) => textOf(v.address) === A, 1500);
    let copiedText = null;
    for (let k = 0; k < 100 && copiedText !== A; k++) {
      copiedText = textOf(new URL(await copied()).hash);
      if (copiedText !== A) await page.waitForTimeout(100);
    }
    if (problem || copiedText !== A) problems.push(`${where}: when the source changes while the link is made, the link that is copied, or the address, is not of the source then on show (${problem})`);
    await ctx.close();
  }
}

// Addresses whose fragment cannot be decoded: each page is shown as without it, at once and when the address changes to one.
for (const address of ['/', '/syntax/', '/examples/', '/playground', '/no-such-page']) {
  const missing = address === '/no-such-page';
  const heading = async (page) => (await page.locator('h1').first().textContent({ timeout: 10_000 }).catch(() => null))?.trim() ?? null;
  const { page: plain } = await open(context, address, { missing });
  const usual = await heading(plain);
  await plain.evaluate(() => { location.hash = '#%'; });
  await plain.waitForTimeout(300);
  if (usual === null || (await heading(plain)) !== usual) problems.push(`${address}: when its address changes to one that ends in "#%", the page is not shown as before`);
  await plain.close();
  for (const hash of ['#%', '#%E3%80', '#100%&more']) {
    const { page } = await open(context, `${address}${hash}`, { missing });
    if ((await heading(page)) !== usual) problems.push(`${address}${hash}: the page is not shown`);
    await page.close();
  }
}
{
  // An entry of the history with such a fragment, gone back to.
  const { page: back } = await open(context, '/syntax/');
  await back.evaluate(() => {
    history.pushState({}, '', '/syntax/#%');
    history.pushState({}, '', '/syntax/');
  });
  await back.goBack();
  await back.waitForTimeout(500);
  if (!(await back.locator('h1').first().textContent())?.includes('Script lines')) problems.push('/syntax/: gone back to an address with a fragment that cannot be decoded, the page is not shown');
  await back.close();
}
{
  // Such a fragment after a path that starts with "//", which written as an address is another site's. (The
  // theme does not know the path, with the fragment or without, and says so on the console.)
  const started = async (address) => {
    const page = await context.newPage();
    const thrown = [];
    page.on('pageerror', (e) => thrown.push(e.message));
    await page.goto(base + address, { waitUntil: 'networkidle' });
    const app = await page.evaluate(() => Boolean(document.querySelector('#app')?.__vue_app__));
    const at = await page.evaluate(() => location.pathname + location.hash);
    await page.close();
    return { app, at, thrown };
  };
  const usual = await started('//syntax/');
  const odd = await started('//syntax/#%');
  if (!usual.app || !odd.app || odd.thrown.length > 0 || odd.at !== '//syntax/#%25') problems.push(`//syntax/#%: the page does not start as without the fragment (${JSON.stringify(odd)})`);
}
{
  // A link of the page that goes to another page, with such a fragment.
  const { page } = await open(context, '/syntax/');
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<a id="odd" href="/examples/#%">odd</a>'));
  await page.evaluate(() => document.getElementById('odd').click());
  await page.waitForFunction(() => location.pathname === '/examples/' && document.querySelector('h1')?.textContent.includes('Examples'), null, { timeout: 10_000 }).catch(() => problems.push('/syntax/: a link to another page with a fragment that cannot be decoded does not open it'));
  await page.close();
}

// The playground's editor: the coloured copy under the transparent textarea follows typing, pasting and
// undoing, is as wide and tall as the textarea's own text and moves with its scrolling, gives way to an
// input method while it composes, marks the lines with a mistake, makes the numbers and the copy only for
// the lines in view (and some on each side) and follows the scrolling, and draws again only the lines
// that changed in a source at the length limit. Tab leaves the editor.
{
  const where = '/playground (editor)';
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  const { page } = await open(ctx, '/playground');
  const area = page.locator('textarea:not([disabled])');
  await area.waitFor();
  const copy = '.ms-playground-paint > div';
  // The copy holds the lines from the first it makes to the last, as the source has them; the space above and below them makes it as tall as all of the lines; and the lines in view are among them.
  const shown = () => page.evaluate((c) => {
    const root = document.querySelector(c);
    const area = document.querySelector('textarea');
    const lines = area.value.split('\n');
    const line = parseFloat(getComputedStyle(area).lineHeight);
    const first = Math.round(parseFloat(root.style.paddingTop) / line);
    const last = first + root.children.length;
    const text = lines.slice(first, last).map((l) => `${l}\n`).join('');
    const whole = Math.round((parseFloat(root.style.paddingTop) + parseFloat(root.style.paddingBottom)) / line) + root.children.length === lines.length;
    const inView = first <= Math.max(0, Math.floor((area.scrollTop - 12) / line)) && (last >= lines.length || last >= Math.min(lines.length, Math.ceil((area.scrollTop + area.clientHeight - 12) / line)));
    return root.textContent === text && whole && inView;
  }, copy);
  const lastLine = () => page.evaluate((c) => [...document.querySelector(c).lastElementChild.children].map((p) => `${p.className}:${p.textContent}`).join(' '), copy);
  const paste = async (text) => {
    await page.evaluate((t) => navigator.clipboard.writeText(t), text);
    await page.keyboard.press('Control+V');
  };
  if ((await page.getByRole('textbox', { name: 'Source', exact: true }).count()) !== 1) problems.push(`${where}: the textarea is not named "Source"`);

  await area.focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('  %% @do F -> w');
  if (!(await shown()) || (await lastLine()) !== 'ms-hl-directive:%% ms-hl-directive:@do ms-hl-item:F ms-hl-word:-> ms-hl-node:w') {
    problems.push(`${where}: a typed script line is not shown with its colours (${await lastLine()})`);
  }
  const typed = await area.inputValue();
  await paste('\n  %% @step Pasted: from the clipboard');
  if (!(await shown()) || !(await lastLine()).startsWith('ms-hl-directive:%% ms-hl-directive:@step ms-hl-name:Pasted ms-hl-word::')) {
    problems.push(`${where}: a pasted script line is not shown with its colours (${await lastLine()})`);
  }
  await page.keyboard.press('Control+Z');
  if ((await area.inputValue()) !== typed || !(await shown())) problems.push(`${where}: undoing the paste does not bring back the text before it, with its colours`);

  // The data blocks of an event model: no line in one has a colour, and the lines that are in one change as it is opened and closed.
  {
    const block = ['eventmodeling', 'tf 01 cmd AddItem [[Item]]', 'data Item {', '  id: string', '  %% @step In the block', '}', '%% @step Out of it', '%% a memo'];
    /** The numbers of the lines (from 1) that have a coloured part. */
    const coloured = () => page.evaluate((c) => [...document.querySelector(c).children].flatMap((line, i) => (line.querySelector('[class^="ms-hl-"]') ? [i + 1] : [])).join(' '), copy);
    /** The same, when the whole text is put in anew: what the editor shows after a change is to be what it shows when it opens with the text. */
    const anew = async () => {
      const now = await area.inputValue();
      await area.fill('');
      await area.fill(now);
      return coloured();
    };
    const expect = async (what, lines, text) => {
      await area.fill(lines.join('\n'));
      const got = await coloured();
      if (got !== text || !(await shown())) problems.push(`${where}: ${what}, the lines with colours are ${got || 'none'}, not ${text}`);
      const again = await anew();
      if (again !== text) problems.push(`${where}: ${what}, the lines with colours are ${again || 'none'} when the text is put in anew, not ${text}`);
    };
    await expect('in an event model with a data block', block, '7 8');
    await expect('when the line that opens the block is taken out', block.filter((l) => l !== 'data Item {'), '4 6 7');
    await expect('when the block is put back', block, '7 8');
    await expect('when the line that closes the block is taken out', block.filter((l) => l !== '}'), '');
    await expect('when the block is closed again', block, '7 8');
    await expect('when the diagram becomes another type', ['flowchart LR', ...block.slice(1)], '5 7 8');
    await expect('when front matter is put before it', ['---', 'title: A model', '%% @title Not here', '---', ...block], '11 12');
    await expect('when the front matter is taken away', block, '7 8');
  }
  await area.fill(typed);
  await page.keyboard.press('Control+End');

  // A line that cannot be read: its number is marked once the diagram is drawn again.
  await page.keyboard.type('\n  %% @do F');
  const line = typed.split('\n').length + 1;
  await page.waitForFunction((n) => document.querySelector('.ms-playground-gutter .is-mistake')?.textContent === String(n), line, { timeout: 10_000 }).catch(() => {
    problems.push(`${where}: the number of line ${line}, which has a mistake, is not marked`);
  });

  // A long line: the copy's letters are as wide as the textarea's, its lines as tall, and it moves with the scrolling.
  await page.keyboard.type(`\n  %% @step Long: ${'a caption that goes on, '.repeat(6)}end`);
  const fit = await page.evaluate((c) => {
    const t = document.querySelector('textarea');
    const root = document.querySelector(c);
    const style = getComputedStyle(t);
    const range = document.createRange();
    let widest = 0;
    for (const l of root.children) {
      range.selectNodeContents(l);
      const rects = [...range.getClientRects()];
      if (rects.length > 0) widest = Math.max(widest, Math.max(...rects.map((r) => r.right)) - Math.min(...rects.map((r) => r.left)));
    }
    // Chromium counts the left padding of a textarea in its scroll width, and both paddings in its scroll height.
    return {
      width: [t.scrollWidth - parseFloat(style.paddingLeft), widest],
      height: [t.scrollHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom), root.getBoundingClientRect().height],
    };
  }, copy);
  for (const [what, [own, copied]] of Object.entries(fit)) {
    if (Math.abs(own - copied) > 1) problems.push(`${where}: the textarea's text is ${own}px in ${what}, its coloured copy ${copied}px`);
  }
  await area.evaluate((t) => {
    t.scrollLeft = t.scrollWidth;
    t.scrollTop = t.scrollHeight;
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  // Where the textarea's first letter is: its content box, less what it is scrolled by.
  const moved = await page.evaluate((c) => {
    const t = document.querySelector('textarea');
    const style = getComputedStyle(t);
    const box = t.getBoundingClientRect();
    const at = document.querySelector(c).getBoundingClientRect();
    return {
      copy: [at.left, at.top],
      textarea: [box.left + t.clientLeft + parseFloat(style.paddingLeft) - t.scrollLeft, box.top + t.clientTop + parseFloat(style.paddingTop) - t.scrollTop],
    };
  }, copy);
  if (moved.copy.some((v, i) => Math.abs(v - moved.textarea[i]) > 0.5)) {
    problems.push(`${where}: scrolled to the end, the coloured copy starts at ${moved.copy}, the textarea's text at ${moved.textarea}`);
  }

  // An input method (Chromium's, through the DevTools protocol): while it composes, the textarea shows its own text.
  const cdp = await ctx.newCDPSession(page);
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n  %% @step ');
  await cdp.send('Input.imeSetComposition', { text: 'とうちゃく', selectionStart: 5, selectionEnd: 5 });
  const during = await page.evaluate(() => ({
    composing: document.querySelector('.ms-playground-code').classList.contains('is-composing'),
    fill: getComputedStyle(document.querySelector('textarea')).webkitTextFillColor,
  }));
  if (!during.composing || during.fill === 'rgba(0, 0, 0, 0)') problems.push(`${where}: while an input method composes, the textarea does not show its own text`);
  await cdp.send('Input.insertText', { text: '到着' });
  await page.keyboard.type(': A が並ぶ');
  if (!(await shown()) || !(await lastLine()).includes('ms-hl-name:到着') || (await page.locator('.ms-playground-code.is-composing').count()) > 0) {
    problems.push(`${where}: after an input method, the text is not shown with its colours (${await lastLine()})`);
  }

  // Tab leaves the editor, and types nothing.
  const before = await area.inputValue();
  await page.keyboard.press('Tab');
  if ((await page.evaluate(() => document.activeElement?.id)) === 'ms-playground-source' || (await area.inputValue()) !== before) problems.push(`${where}: Tab does not leave the editor`);

  // A source of 50,000 characters, the most Mermaid draws: a key draws one line again.
  let long = `${before}\n`;
  for (let i = 0; long.length < 50_000; i++) long += i % 2 ? `  %% a comment that Mermaid skips, line ${i}\n` : `  %% @note w line ${i}\n`;
  long = long.slice(0, 50_000);
  await area.focus();
  await page.keyboard.press('Control+A');
  await paste(long);
  if ((await area.inputValue()).length !== 50_000 || !(await shown())) problems.push(`${where}: a source of 50,000 characters is not shown whole`);
  await page.waitForTimeout(2000);
  // Only the lines in view (and some on each side) have a number and a coloured copy, not the 1,500 or so of the source.
  const made = await page.evaluate((c) => ({ copy: document.querySelector(c).children.length, numbers: document.querySelectorAll('.ms-playground-gutter span').length, lines: document.querySelector('textarea').value.split('\n').length }), copy);
  if (made.lines < 1000 || made.copy > 200 || made.numbers > 200) problems.push(`${where}: in a source of ${made.lines} lines, ${made.copy} lines of the copy and ${made.numbers} numbers are made, not only those in view`);
  // Scrolled to the middle, the copy and the numbers are of the lines there, and each number is level with its line.
  await area.evaluate((t) => { t.scrollTop = (t.value.split('\n').length / 2) * 20; });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const level = await page.evaluate((c) => {
    const root = document.querySelector(c);
    const t = document.querySelector('textarea');
    const first = Math.round(parseFloat(root.style.paddingTop) / 20);
    const middle = Math.floor((t.scrollTop + t.clientHeight / 2 - 12) / 20);
    const line = root.children[middle - first];
    const number = [...document.querySelectorAll('.ms-playground-gutter span')].find((n) => n.textContent === String(middle + 1));
    return { has: Boolean(line && number), apart: line && number ? Math.abs(line.getBoundingClientRect().top - number.getBoundingClientRect().top) : null, text: line ? line.textContent : null, expected: `${t.value.split('\n')[middle]}\n` };
  }, copy);
  if (!level.has || level.apart > 0.5 || level.text !== level.expected) problems.push(`${where}: scrolled to the middle of a long source, its line ${level.has ? `and number are ${level.apart}px apart` : 'or number is not made'}`);
  if (!(await shown())) problems.push(`${where}: scrolled to the middle of a long source, the copy does not hold the lines in view`);
  await area.evaluate((t) => { t.scrollTop = 0; });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.evaluate((c) => {
    window.msDrawn = 0;
    window.msKeys = [];
    new MutationObserver((records) => records.forEach((r) => (window.msDrawn += r.addedNodes.length))).observe(document.querySelector(c), { childList: true });
    document.querySelector('textarea').addEventListener('keydown', () => {
      const start = performance.now();
      requestAnimationFrame(() => window.msKeys.push(performance.now() - start));
    });
  }, copy);
  // The caret in the middle, in view (a key scrolls to the caret, which would make the lines there).
  await area.evaluate((t) => {
    t.setSelectionRange(25_000, 25_000);
    t.scrollTop = Math.max(0, (t.value.slice(0, 25_000).split('\n').length - 10) * 20);
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.evaluate(() => { window.msDrawn = 0; });
  await page.keyboard.type('abcdefghij', { delay: 30 });
  const keys = await page.evaluate(() => ({ drawn: window.msDrawn, times: window.msKeys }));
  if (keys.drawn !== 10 || !(await shown())) problems.push(`${where}: 10 keys in a source of 50,000 characters drew ${keys.drawn} lines again, not 10`);
  console.log(`Playground: in a source of 50,000 characters, a key is shown in ${Math.round(keys.times.reduce((a, b) => a + b, 0) / keys.times.length)} ms on average (the longest ${Math.round(Math.max(...keys.times))} ms).`);
  // A script line inside a data block of an event model is not coloured, the same line after the block
  // is, and the line in the block takes its colours when the block is no longer opened above it.
  const coloured = () => page.evaluate((c) => [...document.querySelector(c).children].map((l) => l.querySelectorAll('[class^="ms-hl-"]').length > 0), copy);
  const model = ['eventmodeling', 'tf 01 cmd A [[D]]', 'data D {', '  %% @step In the block', '}', '%% @step Outside it'];
  await area.evaluate((t) => { t.scrollTop = 0; });
  await area.fill(model.join('\n'));
  if ((await coloured()).join() !== 'false,false,false,false,false,true') problems.push(`${where}: in an event model, the script lines in and after a data block are coloured as ${(await coloured()).join()}`);
  await area.fill(model.with(1, 'tf 01 cmd A').with(2, '').with(4, '').join('\n'));
  if (!(await coloured())[3]) problems.push(`${where}: a script line is not coloured once the data block above it is gone`);
  await ctx.close();
}

// The tiles under the hero of the home page: the kinds of diagram they show are drawn within the first two
// screens of a desktop, each leads to a page of the site, and they play as they should: one of them by
// itself once it is on the screen, the one the pointer is on, and none of them with reduced motion.
{
  const where = '/ (the tiles of the diagram types)';
  /** How many step events the tiles' diagrams fire in `ms` once the tiles are on the screen, and from how many tiles. */
  const playedIn = async (page, ms) => {
    await page.evaluate(() => {
      window.__tileSteps = [];
      document.querySelectorAll('.ms-tile').forEach((t, i) => t.querySelector('.ms-tile-diagram').addEventListener('mermaid-stepper:step', () => window.__tileSteps.push(i)));
    });
    await page.waitForTimeout(ms);
    return page.evaluate(() => window.__tileSteps);
  };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const { page } = await open(ctx, '/');
  await page.waitForFunction(() => document.querySelectorAll('.ms-tile.is-waiting').length === 0, null, { timeout: 30_000 }).catch(() => {});
  const tiles = await page.evaluate(() => [...document.querySelectorAll('.ms-tile')].map((t) => ({
    name: t.querySelector('.ms-tile-name')?.textContent ?? '',
    state: [...t.classList].find((c) => c.startsWith('is-')) ?? '',
    reaches: t.getBoundingClientRect().bottom + scrollY,
    href: t.querySelector('a.ms-tile-link')?.getAttribute('href') ?? '',
    drawing: t.querySelector('.ms-tile-diagram svg') !== null,
  })));
  const seen = tiles.filter((t) => t.state === 'is-drawn' && t.drawing && t.reaches <= 2 * 800);
  if (seen.length < 8) problems.push(`${where}: ${seen.length} kinds of diagram are drawn within two screens of 1280x800, not 8 or more`);
  for (const t of tiles) {
    if (t.state === 'is-failed') problems.push(`${where}: the tile "${t.name}" could not be drawn`);
    if (!pages.includes(t.href)) problems.push(`${where}: the tile "${t.name}" leads to ${t.href}, which is not a page of the site`);
  }
  if (new Set(tiles.map((t) => t.href)).size !== tiles.length) problems.push(`${where}: two tiles lead to the same page`);
  // Scrolled onto the screen, one tile plays by itself.
  await page.locator('.ms-types').scrollIntoViewIfNeeded();
  const byItself = await playedIn(page, 7000);
  if (byItself.length < 3) problems.push(`${where}: with the tiles on the screen, their diagrams fired ${byItself.length} step events in 7 seconds, so none plays by itself`);
  // Pointing at a tile plays it.
  const target = page.locator('.ms-tile').nth(6);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(500);
  await target.hover();
  const pointed = await playedIn(page, 4000);
  if (!pointed.includes(6)) problems.push(`${where}: pointing at the tile "${tiles[6]?.name}" did not play it`);
  await page.close();
  await ctx.close();
  const still = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const { page: stillPage } = await open(still, '/');
  // (Drawing a tile shows its first frame, which fires a step event: wait until all are drawn.)
  await stillPage.waitForFunction(() => document.querySelectorAll('.ms-tile.is-waiting').length === 0, null, { timeout: 30_000 }).catch(() => {});
  await stillPage.locator('.ms-types').scrollIntoViewIfNeeded();
  const moved = await playedIn(stillPage, 4000);
  await stillPage.locator('.ms-tile').nth(6).hover();
  const movedByPointer = await playedIn(stillPage, 2500);
  if (moved.length > 0 || movedByPointer.length > 0) problems.push(`${where}: with reduced motion, the tiles' diagrams still fired step events (${moved.length} by themselves, ${movedByPointer.length} under the pointer)`);
  await stillPage.close();
  await still.close();
}

// The way in for AI agents in the first screen of the home page: on a 1280x800 screen the address of the MCP server, the
// line that adds it, the lines that install the skill and the link to the page for AI agents are all in view, the buttons
// copy the lines, and the page that the link leads to is a page of the site.
{
  const where = '/ (the way in for AI agents)';
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const { page } = await open(ctx, '/');
  const entry = page.locator('.ms-agents');
  if ((await entry.count()) !== 1) problems.push(`${where}: the home page has ${await entry.count()} entries for AI agents, not 1`);
  else {
    const seen = await page.evaluate(() => {
      const inView = (el) => {
        const r = el.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth;
      };
      const rows = [...document.querySelectorAll('.ms-agents-code')];
      const more = document.querySelector('a.ms-agents-more');
      return {
        whole: inView(document.querySelector('.ms-agents')),
        rows: rows.map((r) => ({ text: r.textContent, inView: inView(r) })),
        address: document.querySelector('.ms-agents-label code')?.textContent ?? '',
        href: more?.getAttribute('href') ?? '',
        moreInView: more ? inView(more) : false,
        overflow: document.documentElement.scrollWidth > window.innerWidth,
      };
    });
    if (!seen.whole) problems.push(`${where}: the entry for AI agents is not wholly in view in the first screen of 1280x800`);
    if (seen.overflow) problems.push(`${where}: the home page is wider than the screen`);
    if (seen.address !== 'https://mermaid-stepper.koeda.me/mcp') problems.push(`${where}: the entry shows "${seen.address}" as the address of the MCP server`);
    if (seen.rows[0]?.text !== 'claude mcp add --transport http mermaid-stepper https://mermaid-stepper.koeda.me/mcp') problems.push(`${where}: the first line is "${seen.rows[0]?.text}", not the line that adds the MCP server`);
    if (!seen.rows[1]?.text.includes('claude plugin marketplace add koedame/mermaid-stepper') || !seen.rows[1]?.text.includes('claude plugin install mermaid-stepper@mermaid-stepper')) problems.push(`${where}: the second block is "${seen.rows[1]?.text}", not the lines that install the skill`);
    if (!seen.moreInView) problems.push(`${where}: the link to the page for AI agents is not in view`);
    if (!pages.includes(seen.href)) problems.push(`${where}: the link leads to ${seen.href}, which is not a page of the site`);
    const buttons = page.locator('.ms-agents-copy');
    for (let i = 0; i < (await buttons.count()); i++) {
      await buttons.nth(i).click();
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      if (copied !== seen.rows[i]?.text) problems.push(`${where}: button ${i + 1} copied "${copied}", not the text beside it`);
    }
  }
  await page.close();
  await ctx.close();
  // On a phone the entry does not widen the page, and its link can be reached.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const { page: small } = await open(phone, '/');
  const fit = await small.evaluate(() => {
    const more = document.querySelector('a.ms-agents-more')?.getBoundingClientRect();
    return { overflow: document.documentElement.scrollWidth > window.innerWidth, linkWidth: more?.width ?? 0, linkRight: more?.right ?? 0 };
  });
  if (fit.overflow) problems.push(`${where}: on a 390 px screen the home page is wider than the screen`);
  if (fit.linkWidth === 0 || fit.linkRight > 390) problems.push(`${where}: on a 390 px screen the link to the page for AI agents is not on the screen`);
  await small.close();
  await phone.close();
}

// The pointer moved onto a node of each diagram and off it again: Mermaid's own handlers for that (its
// tooltips) run, and nothing may fail in them.
{
  let pointed = 0;
  for (const address of MAIN_PAGES.filter((a) => a !== '/no-such-page')) {
    const where = `${address} (pointer on a node and off)`;
    const { page } = await open(context, address);
    await checkDiagrams(page, where);
    if (address === '/playground') await page.locator('.ms-playground-diagram svg g.node').first().waitFor({ timeout: 30_000 }).catch(() => {});
    const drawings = page.locator('.ms-figure-diagram, .ms-playground-diagram');
    for (let i = 0; i < (await drawings.count()); i++) {
      const node = drawings.nth(i).locator('svg g.node').filter({ visible: true }).first();
      if ((await node.count()) === 0) continue;
      await node.hover();
      await page.mouse.move(0, 0);
      pointed++;
    }
    await page.waitForTimeout(300);
    await page.close();
  }
  if (pointed === 0) problems.push('no node of any diagram on the main pages could be pointed at');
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
