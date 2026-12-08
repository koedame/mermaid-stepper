// Checks every link of the built site that stays on the site: each page, file and #anchor it points
// to must exist. Links to other sites are listed by count, not opened. Also checks the addresses in
// sitemap.xml, llms.txt and robots.txt.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../.vitepress/dist/', import.meta.url));
const SITE = 'https://mermaid-stepper.koeda.me';

// Addresses the Worker answers instead of a file (assets.run_worker_first in wrangler.jsonc); a link to one is right.
const WORKER_ADDRESSES = new Set(
  [...readFileSync(fileURLToPath(new URL('../wrangler.jsonc', import.meta.url)), 'utf8').matchAll(/"run_worker_first"\s*:\s*\[([^\]]*)\]/g)]
    .flatMap((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((q) => q[1]))
    .filter((address) => !address.includes('*') && !address.startsWith('!')),
);

const html = readdirSync(DIST, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.html')).map((f) => f.split(path.sep).join('/'));
const ids = new Map();

/** The file an address is served from, as the host serves it (clean addresses). */
function fileFor(address) {
  const clean = decodeURIComponent(address);
  const candidates = clean.endsWith('/') ? [`${clean}index.html`] : [clean, `${clean}.html`];
  for (const c of candidates) {
    const file = path.join(DIST, c);
    if (existsSync(file) && statSync(file).isFile()) return path.relative(DIST, file).split(path.sep).join('/');
  }
  return null;
}

function idsOf(file) {
  if (!ids.has(file)) {
    const text = readFileSync(path.join(DIST, file), 'utf8');
    ids.set(file, new Set([...text.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  }
  return ids.get(file);
}

const problems = [];
let checked = 0;
const external = new Set();

function check(from, link) {
  const url = new URL(link, `${SITE}/${from}`);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
  if (url.origin !== SITE) {
    external.add(link);
    return;
  }
  const [address, hash] = [url.pathname, decodeURIComponent(url.hash.slice(1))];
  checked++;
  if (WORKER_ADDRESSES.has(address) && hash === '') return;
  const file = fileFor(address);
  if (!file) {
    problems.push(`${from}: ${link} points to no page or file`);
    return;
  }
  // The playground keeps its source in the fragment; it is not an anchor.
  if (hash && !hash.startsWith('code=') && file.endsWith('.html') && !idsOf(file).has(hash)) {
    problems.push(`${from}: ${link} points to #${hash}, which ${file} does not have`);
  }
}

for (const file of html) {
  const text = readFileSync(path.join(DIST, file), 'utf8');
  for (const m of text.matchAll(/\s(?:href|src)="([^"]+)"/g)) check(file, m[1].replace(/&amp;/g, '&'));
}
for (const m of readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)) check('sitemap.xml', m[1]);
for (const m of readFileSync(path.join(DIST, 'llms.txt'), 'utf8').matchAll(/\]\((https?:[^)\s]+)\)/g)) check('llms.txt', m[1]);
for (const m of readFileSync(path.join(DIST, 'robots.txt'), 'utf8').matchAll(/^Sitemap: (\S+)$/gm)) check('robots.txt', m[1]);

console.log(`${checked} links on the site checked in ${html.length} pages; ${external.size} links to other sites, not opened.`);
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
