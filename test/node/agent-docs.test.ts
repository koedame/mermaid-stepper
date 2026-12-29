import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import type { Script } from '../../src/script/types.js';
import { LEGEND_TEXT } from '../../src/player/legend.js';
import { DIRECTIVES, EFFECTS, ERROR_KINDS, ITEM_EVENT_WORDS, NODE_EVENT_WORDS, OPTION_NAMES } from '../../src/script/vocabulary.js';
import { LIMITS } from '../../src/script/types.js';
import { DIAGRAM_POINTS, EDGE_POINTS } from '../../src/diagram/read.js';
import { KIND_WORDS } from '../../src/script/kinds.js';
import { MCP_ADD, PLUGIN_ADD, PLUGIN_INSTALL } from '../../site/.vitepress/llms-text.js';
import { SITE_URL } from '../../site/.vitepress/site.js';
import { TOOLS } from '../../site/worker/catalog.js';
import { codeBlocks, markedLists, markedTableRows, relativeLinks } from '../support/markdown.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SKILL = 'skills/mermaid-stepper/SKILL.md';
const SYNTAX = 'docs/syntax.md';
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');

/** The Markdown files under skills/, the syntax page and the README. */
function documents(): string[] {
  const skills = existsSync(path.join(ROOT, 'skills'))
    ? readdirSync(path.join(ROOT, 'skills'), { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.md'))
      .map((f) => path.posix.join('skills', f.split(path.sep).join('/')))
    : [];
  return [...skills.sort(), SYNTAX, 'README.md'];
}

/** The lists the parser accepts, by the name the documents mark them with. */
const ACCEPTED: Record<string, readonly string[]> = {
  directives: DIRECTIVES,
  options: OPTION_NAMES,
  'node-event-words': NODE_EVENT_WORDS,
  'item-event-words': ITEM_EVENT_WORDS,
  'error-kinds': ERROR_KINDS,
  effects: EFFECTS,
};

/** The lists each document must have. */
const REQUIRED: Record<string, string[]> = {
  [SKILL]: Object.keys(ACCEPTED),
  [SYNTAX]: Object.keys(ACCEPTED),
  'README.md': ['directives', 'options', 'node-event-words', 'error-kinds', 'effects'],
};

/** Every node ID a script names. */
function scriptNodes(script: Script): string[] {
  const nodes = [...script.caps.map((c) => c.node), ...script.notes.map((n) => n.node), ...script.items.flatMap((d) => (d.at === null ? [] : [d.at]))];
  for (const e of script.steps.flatMap((s) => s.events)) {
    if (e.type === 'move') nodes.push(...(e.from === null ? [] : [e.from]), e.to, ...e.not);
    else if (e.type === 'bounce') nodes.push(...(e.from === null ? [] : [e.from]), e.via, ...(e.to === null ? [] : [e.to]));
    else if (e.type === 'at') nodes.push(e.node);
    else if (e.type === 'copy') nodes.push(e.to);
    else if (e.type === 'busy' || e.type === 'flag' || e.type === 'note') nodes.push(e.node);
  }
  return nodes;
}

/** True when `id` is written as a whole word in the lines of the diagram that are not comments. */
function inDiagram(source: string, id: string): boolean {
  const code = source.split('\n').filter((l) => !/^\s*%%/.test(l)).join('\n');
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w])${escaped}(?![\\w])`).test(code);
}

/** Files that llms.txt must point to; a directory counts when a link points into it. */
const LLMS_TARGETS = ['README.md', SYNTAX, SKILL, 'examples/'];

describe('documents for AI agents', () => {
  test('when the mermaid blocks of the skill, the syntax page and the README are read by the library, none has a mistake, and every node their scripts name is in their diagram code', () => {
    expect(existsSync(path.join(ROOT, SKILL)), SKILL).toBe(true);
    expect(existsSync(path.join(ROOT, SYNTAX)), SYNTAX).toBe(true);
    let checked = 0;
    for (const file of documents()) {
      for (const block of codeBlocks(read(file))) {
        if (block.lang !== 'mermaid' || block.invalid) continue;
        const { script, errors } = parse(block.source);
        expect(errors, `${file}:${block.line}`).toEqual([]);
        // parse() cannot check node IDs (that needs the drawing), so look for each one in the diagram code.
        for (const id of script ? scriptNodes(script) : []) expect(inDiagram(block.source, id), `${file}:${block.line}: node "${id}"`).toBe(true);
        checked++;
      }
    }
    for (const file of [SKILL, SYNTAX]) {
      expect(codeBlocks(read(file)).some((b) => b.lang === 'mermaid' && !b.invalid), `${file} has a mermaid example`).toBe(true);
    }
    expect(checked).toBeGreaterThan(2);
  });

  test('when a mermaid block is marked as an invalid example, the library finds a mistake in it', () => {
    const invalid = documents().flatMap((file) => codeBlocks(read(file)).filter((b) => b.lang === 'mermaid' && b.invalid).map((b) => ({ file, ...b })));
    expect(invalid.length).toBeGreaterThan(0);
    for (const block of invalid) expect(parse(block.source).errors.length, `${block.file}:${block.line}`).toBeGreaterThan(0);
  });

  test('when the lists of directives, @do words, @option names, mistake kinds and legend effects in the documents are read, each has exactly what the parser accepts', () => {
    for (const [file, required] of Object.entries(REQUIRED)) {
      const lists = markedLists(read(file));
      for (const name of required) expect(lists.has(name), `${file} lists ${name}`).toBe(true);
      for (const [name, words] of lists) {
        // The table of limits is checked by its numbers, and the table of diagram types by its first words, below.
        if (name === 'limits' || name === 'diagram-types') continue;
        const accepted = ACCEPTED[name];
        expect(accepted, `${file}: unknown list "${name}"`).toBeDefined();
        expect([...words].sort(), `${file}: ${name}`).toEqual([...(accepted ?? [])].sort());
      }
    }
  });

  test('when the tables of diagram types in the README, the syntax page, the skill and llms.txt are read, they are the same, each says whether a type is animated, and the first words of the animated types are exactly those the parser reads', () => {
    const tables = ['README.md', SYNTAX, SKILL, 'llms.txt'].map((file) => ({ file, rows: markedTableRows(read(file), 'diagram-types') }));
    const [first] = tables;
    expect(first?.rows.length).toBeGreaterThan(9);
    for (const t of tables) expect(t.rows, t.file).toEqual(first?.rows);
    const STATUS = /^(Yes|Yes \(beta\)|Mermaid 12 only( \(beta\)| \(.+\))?|Not yet|Not yet \(beta\)|No: .+|No \(beta\): .+)$/;
    const animated: string[] = [];
    for (const cells of first?.rows ?? []) {
      expect(cells[2], cells[0]).toMatch(STATUS);
      const words = [...(cells[1] ?? '').matchAll(/`([^`]+)`/g)].map((m) => m[1] as string);
      expect(words.length, cells[0]).toBeGreaterThan(0);
      if (/^(Yes|Mermaid 12 only)/.test(cells[2] ?? '')) {
        animated.push(...words);
        expect(cells[3], `${cells[0]}: places`).not.toBe('—');
        expect(cells[4], `${cells[0]}: lines`).not.toBe('—');
      }
    }
    expect([...animated].sort()).toEqual([...KIND_WORDS].sort());
  });

  test('when the tables of limits in the syntax page and the README are read, they give every limit the library has, with its value, in its order', () => {
    const values = Object.values(LIMITS).map((n) => n.toLocaleString('en-US'));
    for (const file of [SYNTAX, 'README.md']) {
      const rows = markedTableRows(read(file), 'limits');
      expect(rows.map((cells) => cells[cells.length - 1]), file).toEqual(values);
    }
  });

  test('when the syntax page and the README say how many points along an edge items follow, they give the numbers the library uses', () => {
    for (const file of [SYNTAX, 'README.md']) {
      const line = read(file).split('\n').find((l) => l.includes('points along one edge')) ?? '';
      expect(line, file).toContain(`at most ${EDGE_POINTS.toLocaleString('en-US')} points along one edge`);
      expect(line, file).toContain(`${DIAGRAM_POINTS.toLocaleString('en-US')} along all the edges of a diagram`);
    }
  });

  test('when the skill, the syntax page and the README say how long a played step lasts, they divide its movement and its pause by the speed, as the player does', () => {
    const skill = read(SKILL).split('\n').find((l) => l.includes('`@option mode play`')) ?? '';
    expect(skill).toContain('`stepMs × @dur ÷ speed`');
    expect(skill).toContain('`holdMs ÷ speed`');
    for (const file of [SKILL, SYNTAX, 'README.md']) {
      const rows = markedTableRows(read(file), 'options');
      for (const name of ['stepMs', 'holdMs']) {
        const row = rows.find((cells) => cells[0] === `\`${name}\``) ?? [];
        expect(row.join(' | '), `${file}: ${name}`).toContain('divided by the speed');
      }
    }
  });

  test('when the skill describes over-limit, it names every limit with its value', () => {
    const row = read(SKILL).split('\n').find((l) => l.startsWith('| `over-limit`')) ?? '';
    for (const n of Object.values(LIMITS)) expect(row, String(n)).toContain(n.toLocaleString('en-US'));
  });

  test('when the legend effects table of the syntax page is read, each default wording is the one the legend shows', () => {
    const rows = markedTableRows(read(SYNTAX), 'effects');
    expect(rows.length).toBe(EFFECTS.length);
    for (const cells of rows) {
      const effect = /`([^`]+)`/.exec(cells[0] ?? '')?.[1] as keyof typeof LEGEND_TEXT;
      expect(cells[cells.length - 1], effect).toBe(LEGEND_TEXT[effect]);
    }
  });

  test('when the skill is read, it has the sections an agent needs: when to use it, how to design the diagram, the cheat sheet, what not to write, how to put it on a page, how to check, and an example', () => {
    const text = read(SKILL);
    const front = /^---\n([^]*?)\n---\n/.exec(text)?.[1] ?? '';
    expect(front, 'the front matter names the skill').toMatch(/^name: mermaid-stepper$/m);
    expect(front, 'the front matter says when to use it').toMatch(/^description: .*\bUse this skill when\b/m);
    expect(text, 'the body says when to use it and when not to').toMatch(/^\*\*Use it\*\* when/m);
    expect(text).toMatch(/^\*\*Do not use it\*\* when:$/m);
    const headings = text.split('\n').filter((l) => /^#{1,3} /.test(l)).map((l) => l.replace(/^#+ /, ''));
    // The sections, in the order an agent works through them.
    const wanted = ['Design the diagram', 'Cheat sheet', 'Writing tips', 'Put it on a page', 'Check the script', 'Example', 'Before you hand it over'];
    expect(headings.filter((h) => wanted.includes(h))).toEqual(wanted);
    // The design goes from the claim to the kind of subject, the items and places, and the steps.
    const design = text.slice(text.indexOf('## Design the diagram'), text.indexOf('## Cheat sheet'));
    const steps = design.split('\n').filter((l) => /^\d\. \*\*/.test(l)).map((l) => l.replace(/^\d\. \*\*/, ''));
    expect(steps.slice(0, 4).map((l) => l.split(/[.:*]/)[0])).toEqual(['Write the claim in one sentence', 'Pick the shape from the kind of subject', 'Choose the items and the places', 'Write the steps']);
  });

  test('when llms.txt is read, it points to the README, the syntax page, the skill and the examples, and every file it points to exists', () => {
    const links = relativeLinks(read('llms.txt'));
    for (const target of LLMS_TARGETS) expect(links.some((l) => l.startsWith(target)), `llms.txt points to ${target}`).toBe(true);
    for (const link of links) expect(existsSync(path.join(ROOT, link)), link).toBe(true);
  });

  test('when the skill and the syntax page are read, every link to a file points to one that exists', () => {
    for (const file of [SKILL, SYNTAX]) {
      for (const link of relativeLinks(read(file))) {
        expect(existsSync(path.join(ROOT, path.dirname(file), link)), `${file}: ${link}`).toBe(true);
      }
    }
  });

  test('when the README is read, every link to a file points to one that exists, and the licence, the changelog and the security policy are among them', () => {
    const links = relativeLinks(read('README.md'));
    for (const target of ['./LICENSE', './CHANGELOG.md', './SECURITY.md']) expect(links, `README.md links to ${target}`).toContain(target);
    for (const link of links) expect(existsSync(path.join(ROOT, link)), `README.md: ${link}`).toBe(true);
  });

  test('when the package is packed, it has the skill, the syntax page, llms.txt and every file they link to', { timeout: 60_000 }, () => {
    const out = execFileSync(npm, ['pack', '--dry-run', '--json'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const [info] = JSON.parse(out) as { files: { path: string }[] }[];
    const packed = new Set((info?.files ?? []).map((f) => f.path));
    for (const file of [SKILL, SYNTAX, 'llms.txt']) expect(packed.has(file), file).toBe(true);
    for (const file of ['llms.txt', SKILL, SYNTAX]) {
      for (const link of relativeLinks(read(file))) {
        const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), link));
        const found = packed.has(target) || [...packed].some((p) => p.startsWith(target.endsWith('/') ? target : `${target}/`));
        expect(found, `${file}: ${link} is in the package`).toBe(true);
      }
    }
  });
});

/** The way in for AI agents: the lines a reader copies must be what the server and the plugin really are. */
describe('the way in for AI agents', () => {
  const readme = read('README.md');
  const entry = read('site/.vitepress/theme/components/AgentEntry.vue');
  const marketplace = JSON.parse(read('.claude-plugin/marketplace.json')) as { name: string; plugins: { name: string; source: string }[] };
  const plugin = JSON.parse(read('.claude-plugin/plugin.json')) as { name: string };
  const wrangler = read('site/wrangler.jsonc');

  test('when the README is read, its second section is For AI agents, and the line of links at the top has it', () => {
    const headings = [...readme.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    expect(headings[1]).toBe('For AI agents');
    expect(readme.split('\n').find((l) => l.startsWith('[Website]'))).toContain('[For AI agents](#for-ai-agents)');
  });

  test('when the README, the home page and llms.txt give the lines to add the server and the skill, they are the same lines, and the server is the one the site runs at /mcp', () => {
    expect(MCP_ADD).toBe(`claude mcp add --transport http mermaid-stepper ${SITE_URL}/mcp`);
    for (const [name, text] of [['README.md', readme], ['llms.txt', read('llms.txt')]] as const) {
      for (const line of [MCP_ADD, PLUGIN_ADD, PLUGIN_INSTALL]) expect(text, `${name} has: ${line}`).toContain(line);
    }
    expect(entry).toContain(`const MCP_URL = '${SITE_URL}/mcp';`);
    expect(entry).toContain('claude mcp add --transport http mermaid-stepper ${MCP_URL}');
    expect(entry).toContain(PLUGIN_ADD);
    expect(entry).toContain(PLUGIN_INSTALL);
    expect(read('site/index.md')).toContain('<AgentEntry />');
    expect(entry).toContain('href="/reference/ai-agents"');
    expect(existsSync(path.join(ROOT, 'site/reference/ai-agents.md'))).toBe(true);
  });

  test('when the plugins are read, each is named koedame and its marketplace is named after the repository, so the skill shows as koedame:mermaid-stepper', () => {
    for (const dir of ['.claude-plugin', '.cursor-plugin']) {
      const p = JSON.parse(read(`${dir}/plugin.json`));
      const m = JSON.parse(read(`${dir}/marketplace.json`));
      expect(p.name, dir).toBe('koedame');
      expect(m.name, dir).toBe('mermaid-stepper');
      expect(m.plugins.map((x: { name: string }) => x.name), dir).toEqual(['koedame']);
    }
    expect(PLUGIN_INSTALL).toBe('claude plugin install koedame@mermaid-stepper');
  });

  test('when the plugin is read, the plugin install line names a plugin the marketplace has, in the repository root where the skills are', () => {
    expect(PLUGIN_INSTALL).toBe(`claude plugin install ${plugin.name}@${marketplace.name}`);
    expect(marketplace.plugins.map((p) => p.name)).toContain(plugin.name);
    expect(marketplace.plugins.find((p) => p.name === plugin.name)?.source).toBe('./');
    expect(existsSync(path.join(ROOT, SKILL))).toBe(true);
    expect(PLUGIN_ADD).toBe('claude plugin marketplace add koedame/mermaid-stepper');
  });

  test('when the README and llms.txt name the tools of the server, each is a tool the server has, and every tool is named', () => {
    const names = TOOLS.map((t) => t.name);
    expect(names).toEqual(['search', 'get_page', 'list_pages', 'check_script']);
    for (const text of [readme, read('llms.txt')]) for (const name of names) expect(text, name).toContain(name);
  });

  test('when the site is deployed, the Worker answers /mcp first and reaches the static files through the ASSETS binding', () => {
    expect(wrangler).toMatch(/"main"\s*:\s*"\.\/worker\/index\.js"/);
    expect(wrangler).toMatch(/"run_worker_first"\s*:\s*\["\/mcp"\]/);
    expect(wrangler).toMatch(/"binding"\s*:\s*"ASSETS"/);
    expect(wrangler).toMatch(/"workers_dev"\s*:\s*false/);
  });

  test('when the site configuration is read, it names no limit of the deployed server and gives the local environment stand-ins', () => {
    const config = JSON.parse(wrangler.replace(/^\s*\/\/.*$/gm, ''));
    expect(config.vars).toBeUndefined();
    expect(config.ratelimits).toBeUndefined();
    // The stand-in for the body still has to take what check_script takes: 50,000 characters, at most 4 bytes each.
    expect(Number(config.env.local.vars.MCP_MAX_BODY_BYTES)).toBeGreaterThanOrEqual(LIMITS.sourceLength * 4);
    expect(config.env.local.ratelimits.map((r: { name: string }) => r.name)).toEqual(['MCP_RATE_LIMITER']);
  });
});
