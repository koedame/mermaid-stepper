// Checks every link of the built site that stays on the site: each page, file and #anchor it points
// to must exist. Links to other sites are listed by count, not opened. Also checks the addresses in
// sitemap.xml, llms.txt and robots.txt.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../.vitepress/dist/', import.meta.url));
const SITE = 'https://mermaid-stepper.koeda.me';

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
  if (/^(mailto|tel|data|javascript):/i.test(link)) return;
  if (/^https?:\/\//.test(link) && !link.startsWith(SITE)) {
    external.add(link);
    return;
  }
  const url = new URL(link, `${SITE}/${from}`);
  const [address, hash] = [url.pathname, decodeURIComponent(url.hash.slice(1))];
  const file = fileFor(address);
  checked++;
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
