// Checks, on the built site (run by `npm run check:links` after the links, and alone by `npm run check:mcp`), that the MCP endpoint (worker/) has what it needs and answers with it: /mcp-data lists every
// page of the site with the text of its Markdown file, the skill files are those of skills/, and the Worker, bundled
// the way wrangler bundles it for deployment and given the built folder as its static assets, reads them, serves every
// page and skill file back unchanged, and finds no mistake in any example with its check_script tool.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SITE_DIR = fileURLToPath(new URL('..', import.meta.url));
const REPO = path.dirname(SITE_DIR);
const DIST = path.join(SITE_DIR, '.vitepress/dist');
const SITE = 'https://mermaid-stepper.koeda.me';
const problems = [];
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const read = (file) => readFileSync(file, 'utf8');

// What the build wrote.
const manifest = JSON.parse(read(path.join(DIST, 'mcp-data/manifest.json')));
const texts = JSON.parse(read(path.join(DIST, 'mcp-data/pages.json')));
const sitemap = [...read(path.join(DIST, 'sitemap.xml')).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const SAFE = /^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/;

if (manifest.formatVersion !== 1 || manifest.site !== SITE) problems.push(`manifest.json: formatVersion ${manifest.formatVersion}, site ${manifest.site}`);
const listed = new Set(manifest.pages.map((p) => p.path));
for (const url of sitemap) {
  const address = url.slice(SITE.length).replace(/^\/|\/$/g, '');
  const page = address === '' ? 'index' : listed.has(address) ? address : `${address}/index`;
  if (!listed.has(page)) problems.push(`${url} is in the sitemap but not in manifest.json`);
}
for (const page of manifest.pages) {
  if (!SAFE.test(page.path)) problems.push(`manifest.json: the path "${page.path}" is not of the form the Worker accepts`);
  const file = path.join(DIST, `${page.path}.md`);
  if (!existsSync(file)) problems.push(`${page.path}: the Markdown file ${page.path}.md is not in the build`);
  else if (read(file) !== texts[page.path]) problems.push(`${page.path}: the text in pages.json is not that of ${page.path}.md`);
  if (page.sha256 !== sha256(texts[page.path] ?? '')) problems.push(`${page.path}: sha256 in manifest.json is not that of its text`);
}
for (const key of Object.keys(texts)) if (!listed.has(key)) problems.push(`pages.json has "${key}", which manifest.json does not list`);

const skillFiles = (name) =>
  readdirSync(path.join(REPO, 'skills', name), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.relative(path.join(REPO, 'skills', name), path.join(e.parentPath, e.name)).split(path.sep).join('/'))
    .sort();
const skillNames = readdirSync(path.join(REPO, 'skills'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
if (JSON.stringify(manifest.skills.map((s) => s.name)) !== JSON.stringify(skillNames)) problems.push(`manifest.json lists the skills ${manifest.skills.map((s) => s.name)}, but skills/ has ${skillNames}`);
for (const skill of manifest.skills) {
  if (JSON.stringify(skill.files.map((f) => f.path)) !== JSON.stringify(skillFiles(skill.name))) problems.push(`skills/${skill.name}: the files in manifest.json are not those of the folder`);
  for (const file of skill.files) {
    const source = path.join(REPO, 'skills', skill.name, file.path);
    const served = path.join(DIST, 'skills', skill.name, file.path);
    if (!existsSync(source) || !existsSync(served)) problems.push(`skills/${skill.name}/${file.path} is missing from the repository or the build`);
    else if (file.sha256 !== sha256(readFileSync(source)) || file.size !== statSync(source).size || sha256(readFileSync(served)) !== file.sha256) problems.push(`skills/${skill.name}/${file.path}: sha256 or size differs between manifest.json, the build and the repository`);
  }
}

// The Worker as it is deployed, answering from the built folder.
const wrangler = read(path.join(SITE_DIR, 'wrangler.jsonc'));
if (!/"run_worker_first"\s*:\s*\["\/mcp"\]/.test(wrangler)) problems.push('wrangler.jsonc: run_worker_first is not exactly ["/mcp"]');
const work = mkdtempSync(path.join(os.tmpdir(), 'mcp-bundle-'));
try {
  execFileSync('npx', ['wrangler', 'deploy', '--dry-run', '--outdir', work], { cwd: SITE_DIR, stdio: 'pipe' });
  const worker = (await import(pathToFileURL(path.join(work, 'index.js')).href)).default;
  const ASSETS = {
    async fetch(request) {
      const { pathname } = new URL(request.url);
      const file = path.join(DIST, decodeURIComponent(pathname));
      if (!file.startsWith(DIST + path.sep) || !existsSync(file) || !statSync(file).isFile()) return new Response('not found', { status: 404 });
      return new Response(readFileSync(file));
    },
  };
  const env = { ASSETS, MCP_MAX_BODY_BYTES: '1000000', MCP_RATE_LIMITER: { limit: async () => ({ success: true }) } };
  const rpc = async (method, params) => {
    const response = await worker.fetch(
      new Request(`${SITE}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'MCP-Protocol-Version': '2025-06-18' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }),
      env,
    );
    return { status: response.status, body: await response.json() };
  };
  const tool = async (name, args) => (await rpc('tools/call', { name, arguments: args })).body.result;

  const names = (await rpc('tools/list')).body.result.tools.map((t) => t.name);
  if (names.join() !== 'search,get_page,list_pages,check_script') problems.push(`tools/list answers ${names}`);

  const pages = (await tool('list_pages', {})).structuredContent.pages;
  if (pages.length !== manifest.pages.length) problems.push(`list_pages answers ${pages.length} pages, the build has ${manifest.pages.length}`);
  for (const page of manifest.pages) {
    const got = await tool('get_page', { path: page.path });
    if (got.isError || got.content[0].text !== texts[page.path]) problems.push(`get_page ${page.path} does not answer the text of ${page.path}.md`);
  }
  const found = (await tool('search', { query: 'spotlight' })).structuredContent.results;
  if (!found.some((r) => r.path === 'syntax/events')) problems.push('search "spotlight" does not find syntax/events');

  // The list is given in pages: follow the cursor to the end, as a client does.
  const all = [];
  for (let cursor; ; ) {
    const { resources: some, nextCursor } = (await rpc('resources/list', cursor ? { cursor } : {})).body.result;
    all.push(...some);
    if (!nextCursor) break;
    cursor = nextCursor;
  }
  if (all.length < manifest.pages.length) problems.push(`resources/list gives ${all.length} resources, fewer than the ${manifest.pages.length} pages`);
  const resources = all.filter((r) => r.uri.startsWith('skill://'));
  for (const resource of resources) {
    const text = (await rpc('resources/read', { uri: resource.uri })).body.result.contents[0].text;
    if (text !== read(path.join(REPO, 'skills', resource.uri.slice('skill://'.length)))) problems.push(`resources/read ${resource.uri} is not the file of skills/`);
  }
  if (!resources.some((r) => r.uri === 'skill://mermaid-stepper/SKILL.md')) problems.push('resources/list has no skill://mermaid-stepper/SKILL.md');

  const examples = readdirSync(path.join(REPO, 'examples')).filter((f) => f.endsWith('.mmd'));
  for (const example of examples) {
    const result = (await tool('check_script', { source: read(path.join(REPO, 'examples', example)) })).structuredContent;
    if (!result.ok) problems.push(`check_script finds mistakes in examples/${example}: ${JSON.stringify(result.errors)}`);
  }
  console.log(`MCP data: ${manifest.pages.length} pages, ${resources.length} skill resources and ${examples.length} examples answered by the bundled Worker.`);
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
