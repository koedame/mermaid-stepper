// Serves the built site the way the host does: the headers of _headers, /page from page.html,
// /folder/ from folder/index.html, and 404.html with status 404 for an address with no file. (The
// host also redirects /page.html to /page and /folder to /folder/; the pages never link there, so
// this server answers those with the same files.)
// Used by the page checks; `node scripts/serve.mjs [port]` serves it by hand.
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DIST = fileURLToPath(new URL('../.vitepress/dist/', import.meta.url));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.txt': 'text/plain',
  '.md': 'text/markdown; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
};

/** The rules of a _headers file: a path pattern (`/*` or an exact path) and its headers. A line `! Name` takes off the header an earlier rule set. */
export function readHeaders(text) {
  const rules = [];
  for (const line of text.split('\n')) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) rules.push({ pattern: line.trim(), headers: [] });
    else {
      if (line.trim().startsWith('!')) {
        rules.at(-1)?.headers.push([line.trim().slice(1).trim(), null]);
        continue;
      }
      const at = line.indexOf(':');
      rules.at(-1)?.headers.push([line.slice(0, at).trim(), line.slice(at + 1).trim()]);
    }
  }
  return rules;
}

/** A pattern of _headers: `*` stands for any text, in any place of the path. */
function matches(pattern, url) {
  const expression = pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp(`^${expression}$`).test(url);
}

/** The file for an address, or null. */
function fileFor(url) {
  const clean = decodeURIComponent(url.split('?')[0]);
  const candidates = clean.endsWith('/') ? [`${clean}index.html`] : [clean, `${clean}.html`, `${clean}/index.html`];
  for (const c of candidates) {
    const file = path.join(DIST, c);
    if (!file.startsWith(DIST)) return null;
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}

export function serve(port = 0) {
  const rules = readHeaders(readFileSync(path.join(DIST, '_headers'), 'utf8'));
  const server = createServer((req, res) => {
    const url = (req.url ?? '/').split('?')[0];
    let file = fileFor(url);
    let status = 200;
    if (!file) {
      file = path.join(DIST, '404.html');
      status = 404;
    }
    const headers = { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' };
    for (const rule of rules) if (matches(rule.pattern, url)) for (const [k, v] of rule.headers) {
      if (v === null) for (const name of Object.keys(headers)) { if (name.toLowerCase() === k.toLowerCase()) delete headers[name]; }
      else headers[k] = v;
    }
    res.writeHead(status, headers);
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = await serve(Number(process.argv[2] ?? 4173));
  console.log(`Serving ${DIST} at http://127.0.0.1:${server.address().port}/`);
}
