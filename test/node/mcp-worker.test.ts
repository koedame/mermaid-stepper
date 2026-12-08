// The MCP endpoint of the website (site/worker/): a read-only server for the documentation and the skill, and a checker
// of scripts that runs the library's own parse(). The files it reads are made here the way the build makes them
// (site/.vitepress/mcp-data.ts), from three pages and the repository's real skills/ folder.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { mcpData, readSkills, type McpPage } from '../../site/.vitepress/mcp-data.js';
import { SITE_URL } from '../../site/.vitepress/site.js';
import worker, { checkOrigin } from '../../site/worker/index.js';
import { LIMITS } from '../../src/script/types.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ENDPOINT = `${SITE_URL}/mcp`;
const MAX_BODY = 262144;

const page = (p: string, title: string, description: string, text: string): McpPage => ({
  path: p,
  title,
  description,
  url: `${SITE_URL}/${p}`,
  markdownUrl: `${SITE_URL}/${p}.md`,
  text,
});
const PAGES = [
  page('guide/getting-started', 'Getting started', 'Install the library and animate a first diagram.', '# Getting started\n\nInstall with npm, then call play().'),
  page('syntax/events', 'Events', 'The words that move an item or light a node.', '# Events\n\nUse @do to move an item along an edge. The spotlight follows it.'),
  page('reference/ai-agents', 'For AI agents', 'How an AI agent writes and checks a script.', '# For AI agents\n\nCall check_script before you hand a diagram over.'),
];
const SKILLS = readSkills(path.join(ROOT, 'skills'));
const DATA = mcpData(PAGES, SKILLS);

/** Serves what the build writes into /mcp-data, and the skill files from the real folder. */
const ASSETS = {
  async fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/mcp-data/manifest.json') return Response.json(DATA.manifest);
    if (pathname === '/mcp-data/pages.json') return Response.json(DATA.pages);
    const skill = /^\/skills\/([^/]+)\/(.+)$/.exec(pathname);
    if (skill) return new Response(readFileSync(path.join(ROOT, 'skills', skill[1]!, skill[2]!), 'utf8'));
    return new Response('not found', { status: 404 });
  },
};

const env = (extra: Record<string, unknown> = {}) => ({ ASSETS, MCP_MAX_BODY_BYTES: String(MAX_BODY), ...extra });

async function post(body: unknown, headers: Record<string, string> = {}, extraEnv: Record<string, unknown> = {}) {
  const request = new Request(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const response = await worker.fetch(request, env(extraEnv));
  const text = await response.text();
  return { response, text, json: text ? JSON.parse(text) : null };
}

const call = (name: string, args: unknown, id = 1) => post({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });

describe('the endpoint of the website at /mcp, on the plain HTTP side', () => {
  test('when a request is not a POST, it answers 405 and says POST is the way', async () => {
    const response = await worker.fetch(new Request(ENDPOINT, { method: 'GET' }), env());
    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('POST, OPTIONS');
  });

  test('when a browser asks what is allowed, it answers the preflight with the methods and headers MCP clients send', async () => {
    const response = await worker.fetch(new Request(ENDPOINT, { method: 'OPTIONS', headers: { Origin: 'https://example.com' } }), env());
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Access-Control-Allow-Headers')).toMatch(/MCP-Protocol-Version/i);
  });

  test('when the request carries no cookies or credentials, every answer is still marked not to be stored and sent with the security headers', async () => {
    const { response } = await post({ jsonrpc: '2.0', id: 1, method: 'ping' });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Content-Security-Policy')).toMatch(/default-src 'none'/);
    expect(response.headers.get('Strict-Transport-Security')).toMatch(/max-age=/);
  });

  test('when the Origin is a page on plain http at a public host, it is refused with 403', async () => {
    const { response } = await post({ jsonrpc: '2.0', id: 1, method: 'ping' }, { Origin: 'http://evil.example' });
    expect(response.status).toBe(403);
  });

  test.each([
    ['https://example.com', true],
    ['http://localhost:6274', true],
    ['http://127.0.0.1:8799', true],
    ['http://evil.example', false],
    ['file://', false],
    ['not a url', false],
    ['https://example.com/path', false],
  ])('when the Origin is %s, whether it is allowed is %s', (origin, allowed) => {
    expect(checkOrigin(origin)).toBe(allowed);
  });

  test('when the body is not JSON, it answers 400 with a parse error', async () => {
    const { response, json } = await post('{not json');
    expect(response.status).toBe(400);
    expect(json.error.code).toBe(-32700);
  });

  test('when the body is larger than the limit, it answers 413 without reading all of it', async () => {
    const { response } = await post('x'.repeat(MAX_BODY + 1));
    expect(response.status).toBe(413);
  });

  test('when the Content-Type is not JSON, it answers 415', async () => {
    const { response } = await post('{}', { 'Content-Type': 'text/plain' });
    expect(response.status).toBe(415);
  });

  test('when the client accepts only a stream of events, it answers 406 because every answer is JSON', async () => {
    const { response } = await post({ jsonrpc: '2.0', id: 1, method: 'ping' }, { Accept: 'text/event-stream' });
    expect(response.status).toBe(406);
  });

  test('when the rate limiter says no, it answers 429 and does not read the body', async () => {
    const limiter = { limit: async () => ({ success: false }) };
    const { response } = await post({ jsonrpc: '2.0', id: 1, method: 'ping' }, {}, { MCP_RATE_LIMITER: limiter });
    expect(response.status).toBe(429);
  });

  test('when the rate limiter says yes, it answers as usual', async () => {
    const limiter = { limit: async () => ({ success: true }) };
    const { response } = await post({ jsonrpc: '2.0', id: 1, method: 'ping' }, {}, { MCP_RATE_LIMITER: limiter });
    expect(response.status).toBe(200);
  });

  test('when a path other than /mcp reaches the Worker, it is handed to the static files unchanged', async () => {
    const seen: string[] = [];
    const assets = { fetch: async (r: Request) => (seen.push(new URL(r.url).pathname), new Response('page', { headers: { 'X-From': 'assets' } })) };
    const response = await worker.fetch(new Request(`${SITE_URL}/guide/getting-started`), { ASSETS: assets, MCP_MAX_BODY_BYTES: String(MAX_BODY) });
    expect(seen).toEqual(['/guide/getting-started']);
    expect(response.headers.get('X-From')).toBe('assets');
  });
});

describe('the endpoint of the website at /mcp, speaking MCP', () => {
  test('when a client opens with initialize, the server names itself, says it serves tools, resources and skills, and keeps no session', async () => {
    const { response, json } = await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
    expect(json.result.protocolVersion).toBe('2025-06-18');
    expect(json.result.serverInfo.name).toBe('mermaid-stepper');
    expect(Object.keys(json.result.capabilities)).toEqual(expect.arrayContaining(['tools', 'resources', 'extensions']));
    expect(json.result.capabilities.extensions).toHaveProperty('io.modelcontextprotocol/skills');
    expect(response.headers.get('Mcp-Session-Id')).toBeNull();
  });

  test('when tools are listed, they are search, get_page, list_pages and check_script, all marked read only', async () => {
    const { json } = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const tools = json.result.tools as { name: string; annotations: { readOnlyHint: boolean } }[];
    expect(tools.map((t) => t.name)).toEqual(['search', 'get_page', 'list_pages', 'check_script']);
    expect(tools.every((t) => t.annotations.readOnlyHint)).toBe(true);
  });

  test('when pages are listed, every page of the site is there and a section limits the list', async () => {
    const all = (await call('list_pages', {})).json.result.structuredContent.pages as { path: string }[];
    expect(all.map((p) => p.path)).toEqual(['guide/getting-started', 'reference/ai-agents', 'syntax/events']);
    const syntax = (await call('list_pages', { section: 'syntax' })).json.result.structuredContent.pages as { path: string }[];
    expect(syntax.map((p) => p.path)).toEqual(['syntax/events']);
  });

  test('when a page is read by its path, its URL or its Markdown address, the answer is the Markdown of the page', async () => {
    for (const path of ['syntax/events', '/syntax/events', 'syntax/events.md', `${SITE_URL}/syntax/events`]) {
      const { json } = await call('get_page', { path });
      expect(json.result.content[0].text).toContain('# Events');
    }
  });

  test('when a page does not exist, the tool answers an error to read instead of failing the request', async () => {
    const { response, json } = await call('get_page', { path: 'no/such/page' });
    expect(response.status).toBe(200);
    expect(json.result.isError).toBe(true);
  });

  test('when words are searched, the page with them in its title comes first and a snippet shows where they are', async () => {
    const { json } = await call('search', { query: 'events' });
    const results = json.result.structuredContent.results as { path: string; snippet: string }[];
    expect(results[0]!.path).toBe('syntax/events');
    expect(results[0]!.snippet.length).toBeGreaterThan(0);
  });

  test('when words match nothing, the search answers an empty list', async () => {
    const { json } = await call('search', { query: 'zzzzqqqq' });
    expect(json.result.structuredContent.results).toEqual([]);
  });

  test('when a tool gets an argument it does not have, it answers an error to read and does not run', async () => {
    const { json } = await call('search', { query: 'events', path: '../../etc/passwd' });
    expect(json.result.isError).toBe(true);
    expect(json.result.content[0].text).toMatch(/unknown argument/);
  });

  test('when a tool is unknown, the request fails with an invalid-params error', async () => {
    const { json } = await call('no_such_tool', {});
    expect(json.error.code).toBe(-32602);
  });

  test('when resources are listed, the skill is among them under a skill:// address, and reading it gives its SKILL.md', async () => {
    const list = (await post({ jsonrpc: '2.0', id: 1, method: 'resources/list' })).json.result.resources as { uri: string }[];
    expect(list.map((r) => r.uri)).toContain('skill://mermaid-stepper/SKILL.md');
    const read = (await post({ jsonrpc: '2.0', id: 2, method: 'resources/read', params: { uri: 'skill://mermaid-stepper/SKILL.md' } })).json.result.contents[0];
    expect(read.text).toBe(readFileSync(path.join(ROOT, 'skills/mermaid-stepper/SKILL.md'), 'utf8'));
  });

  test('when a resource does not exist, the request fails with a resource-not-found error', async () => {
    const { json } = await post({ jsonrpc: '2.0', id: 1, method: 'resources/read', params: { uri: 'skill://mermaid-stepper/../../secret' } });
    expect(json.error).toBeDefined();
    expect(json.error.message).toMatch(/not found/i);
  });

  test('when a method is unknown, the request fails with method not found', async () => {
    const { json } = await post({ jsonrpc: '2.0', id: 1, method: 'tools/delete' });
    expect(json.error.code).toBe(-32601);
  });

  test('when a notification arrives, it is accepted with 202 and no body', async () => {
    const { response, text } = await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    expect(response.status).toBe(202);
    expect(text).toBe('');
  });

  test('when a client of the 2026-07-28 protocol asks, the answer carries resultType and the server info', async () => {
    const { json } = await post(
      { jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} } } },
      { 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': 'tools/list' },
    );
    expect(json.result.resultType).toBe('complete');
    expect(json.result.tools).toHaveLength(4);
  });
});

describe('the check_script tool', () => {
  const GOOD = ['flowchart LR', '  a[Start] --> b[End]', '  %% @step Go', '  %% @do ball a -> a', '  %% @step Arrive', '  %% @do ball -> b'].join('\n');
  const BAD = ['flowchart LR', '  a --> b', '  %% @step one', '  %% @do A bogus b'].join('\n');

  test('when the script is right, it answers ok with the number of steps and no errors', async () => {
    const { json } = await call('check_script', { source: GOOD });
    const result = json.result.structuredContent;
    expect(json.result.isError).toBeUndefined();
    expect(result.errors).toEqual([]);
    expect(result.animated).toBe(true);
    expect(result.ok).toBe(true);
    expect(result.steps).toBe(2);
  });

  test('when a line of the script is wrong, the error names that line counted from 1 and the kind of mistake', async () => {
    const { json } = await call('check_script', { source: BAD });
    const result = json.result.structuredContent;
    expect(result.ok).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors.find((e: { kind: string }) => e.kind === 'bad-do')).toMatchObject({ line: 4 });
    expect(json.result.content[0].text).toMatch(/line 4: bad-do/);
  });

  test('when the source has no script, it says it is not animated and does not say ok', async () => {
    const { json } = await call('check_script', { source: 'flowchart LR\n  a --> b' });
    expect(json.result.structuredContent).toMatchObject({ ok: false, animated: false, steps: 0 });
  });

  test('when the answer is read, it says what parse() cannot see, whether or not there were mistakes', async () => {
    for (const source of [GOOD, BAD]) {
      const { json } = await call('check_script', { source });
      expect(json.result.content[0].text).toMatch(/unknown-node/);
      expect(json.result.content[0].text).toMatch(/nothing was drawn/);
    }
  });

  test('when the source is longer than the library accepts, the tool refuses it before parsing', async () => {
    const { json } = await call('check_script', { source: 'a'.repeat(LIMITS.sourceLength + 1) });
    expect(json.result.isError).toBe(true);
  });

  test('when a source of the largest size is checked, it is answered', async () => {
    const filler = '%% filler\n'.repeat(Math.floor((LIMITS.sourceLength - 80) / 10));
    const { response, json } = await call('check_script', { source: `flowchart LR\n  a --> b\n${filler}  %% @step one\n` });
    expect(response.status).toBe(200);
    expect(json.result.structuredContent).toBeDefined();
  });

  test('when source is missing, the tool answers an error to read', async () => {
    const { json } = await call('check_script', {});
    expect(json.result.isError).toBe(true);
  });
});
