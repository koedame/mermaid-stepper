import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { AGENT_ROWS, CURSOR_LINK, MCP_URL, mcpTable, skillTable } from '../../site/.vitepress/agent-install.js';
import { llmsText } from '../../site/.vitepress/llms-text.js';
import { REPO_URL, SITE_URL } from '../../site/.vitepress/site.js';
import { relativeLinks } from '../support/markdown.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');
const json = <T>(file: string) => JSON.parse(read(file)) as T;

interface Manifest {
  name: string;
  version?: string;
  description: string;
  author?: { name: string };
  homepage?: string;
  repository?: string;
  license?: string;
  mcpServers?: Record<string, { url?: string; type?: string }>;
  displayName?: string;
  logo?: string;
  category?: string;
  skills?: string;
  keywords?: string[];
}
interface Marketplace {
  name: string;
  owner: { name: string };
  plugins: { name: string; source: string; description?: string }[];
}

const pkg = json<{ name: string; version: string; license: string; description: string }>('package.json');
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const skillFolders = readdirSync(path.join(ROOT, 'skills'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);

describe('the manifests that let other AI agents install the repository', () => {
  const claude = json<Manifest>('.claude-plugin/plugin.json');
  const cursor = json<Manifest>('.cursor-plugin/plugin.json');
  const gemini = json<Manifest>('gemini-extension.json');

  test('when the plugin manifests of Claude Code (also read by Codex, GitHub Copilot CLI and Windsurf), Cursor and the Gemini CLI extension are read, the plugins are named koedame and the extension names the package, they say the same thing about it, and are valid names', () => {
    for (const manifest of [claude, cursor]) expect(manifest.name).toBe('koedame');
    expect(gemini.name).toBe(pkg.name);
    for (const manifest of [claude, cursor, gemini]) expect(manifest.name).toMatch(KEBAB);
    expect(cursor.description).toBe(gemini.description);
    expect(gemini.description).toContain('MCP server');
    expect(claude.description).not.toContain('MCP');
    for (const manifest of [claude, cursor]) {
      expect(manifest.author).toEqual({ name: 'koedame' });
      expect(manifest.homepage).toBe(`${SITE_URL}/`);
      expect(manifest.repository).toBe(REPO_URL);
      expect(manifest.license).toBe(pkg.license);
    }
  });

  test('when the Gemini CLI extension is read, its version is the package version, so a release that moves one moves both', () => {
    expect(gemini.version).toBe(pkg.version);
  });

  test('when the marketplaces of Claude Code and Cursor are read, is named after the package and lists the koedame plugin at the repository root, where skills/ is', () => {
    for (const [file, plugin] of [['.claude-plugin/marketplace.json', claude], ['.cursor-plugin/marketplace.json', cursor]] as const) {
      const marketplace = json<Marketplace>(file);
      expect(marketplace.name, file).toBe(pkg.name);
      expect(marketplace.owner.name, file).toBe('koedame');
      expect(marketplace.plugins.map((p) => p.name), file).toEqual([plugin.name]);
      expect(marketplace.plugins[0]?.source, file).toBe('./');
      expect(marketplace.plugins[0]?.description, file).toBe(plugin.description);
    }
    expect(existsSync(path.join(ROOT, 'skills', pkg.name, 'SKILL.md'))).toBe(true);
  });

  test('when the MCP settings that the extension and the Cursor plugin carry are read, each points at the server the site runs', () => {
    expect(claude.mcpServers).toBeUndefined();
    expect(gemini.mcpServers).toEqual({ 'mermaid-stepper': { url: MCP_URL, type: 'http' } });
    expect(json<Manifest>('mcp.json').mcpServers).toEqual({ 'mermaid-stepper': { url: MCP_URL } });
    expect(MCP_URL).toBe(`${SITE_URL}/mcp`);
  });
});

describe('the entry of the MCP Registry (server.json)', () => {
  interface ServerJson {
    $schema: string;
    name: string;
    description: string;
    version: string;
    websiteUrl?: string;
    repository?: { url: string; source: string };
    remotes?: { type: string; url: string }[];
    packages?: unknown;
  }
  const server = json<ServerJson>('server.json');

  test('when server.json is read, its version is the package version, so a release that moves one moves both', () => {
    expect(server.version).toBe(pkg.version);
  });

  test('when server.json is read, it names the server the site runs: one Streamable HTTP remote at the MCP address, and nothing to install', () => {
    expect(server.remotes).toEqual([{ type: 'streamable-http', url: MCP_URL }]);
    expect(server.packages).toBeUndefined();
    expect(server.websiteUrl).toBe(SITE_URL);
    expect(server.repository).toEqual({ url: REPO_URL, source: 'github' });
  });

  test('when server.json is read, the name is in the namespace of the GitHub owner of the repository (the one the registry checks when GitHub proves it), and the fields fit what the schema allows', () => {
    expect(server.name).toBe(`io.github.koedame/${pkg.name}`);
    expect(server.description.length).toBeGreaterThan(0);
    expect(server.description.length).toBeLessThanOrEqual(100);
    expect(server.$schema).toMatch(/^https:\/\/static\.modelcontextprotocol\.io\/schemas\/[\d-]+\/server\.schema\.json$/);
    expect(server.version).toMatch(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/);
  });
});

describe('the name the entry of the MCP Registry is listed under', () => {
  test('when the README, llms.txt and the llms.txt the site builds are read, each gives the name in server.json', () => {
    const { name } = json<{ name: string }>('server.json');
    for (const [file, text] of [['README.md', read('README.md')], ['llms.txt', read('llms.txt')], ['the llms.txt of the site', llmsText([])]] as const) {
      expect(text, file).toContain(`\`${name}\``);
    }
  });
});

describe('what the Cursor Marketplace asks of the plugin in this repository', () => {
  const cursor = json<Manifest>('.cursor-plugin/plugin.json');

  test('when the Cursor plugin manifest is read, it has the fields the Marketplace shows (a display name, a version, a category and keywords), and the version is the package version, so a release that moves one moves both', () => {
    expect(cursor.displayName).toBe(pkg.name);
    expect(cursor.version).toBe(pkg.version);
    expect(cursor.category).toBe('developer-tools');
    expect(cursor.keywords?.length).toBeGreaterThan(0);
  });

  test('when the logo and the skills folder that the Cursor plugin manifest names are looked up, each is a path inside the repository that exists', () => {
    for (const field of [cursor.logo, cursor.skills] as const) {
      expect(field, 'the field is set').toBeTruthy();
      expect(field).not.toMatch(/^(\/|\.\.|[a-z]+:)/);
      expect(existsSync(path.join(ROOT, field as string)), field).toBe(true);
    }
    expect(cursor.logo).toMatch(/\.svg$/);
    expect(read(cursor.logo as string)).toMatch(/^<svg\b/);
    expect(path.resolve(ROOT, cursor.skills as string)).toBe(path.join(ROOT, 'skills'));
  });
});

describe('the skill folder, copied out on its own', () => {
  test('when each skill folder is read, its name is the folder name and its description fits what the Agent Skills format allows', () => {
    expect(skillFolders).toEqual([pkg.name]);
    for (const folder of skillFolders) {
      const front = /^---\n([^]*?)\n---\n/.exec(read(`skills/${folder}/SKILL.md`))?.[1] ?? '';
      expect(/^name: (.+)$/m.exec(front)?.[1], folder).toBe(folder);
      expect(folder).toMatch(KEBAB);
      expect(folder.length).toBeLessThanOrEqual(64);
      const description = /^description: (.+)$/m.exec(front)?.[1] ?? '';
      expect(description.length, `${folder}: description`).toBeGreaterThan(0);
      expect(description.length, `${folder}: description`).toBeLessThanOrEqual(1024);
      expect(read(`skills/${folder}/SKILL.md`).split('\n').length, `${folder}: lines`).toBeLessThan(500);
    }
  });

  test('when the skill is read, no link in it leaves its folder by a relative path, and each link into this repository names a file or folder that exists', () => {
    for (const folder of skillFolders) {
      const text = read(`skills/${folder}/SKILL.md`);
      expect(relativeLinks(text), `${folder}: relative links`).toEqual([]);
      const own = [...text.matchAll(/\]\((https:\/\/github\.com\/koedame\/mermaid-stepper\/(?:blob|tree)\/main\/([^)#\s]+))/g)].map((m) => m[2] as string);
      expect(own.length).toBeGreaterThan(0);
      for (const target of own) expect(existsSync(path.join(ROOT, target)), `${folder}: ${target}`).toBe(true);
    }
  });
});

describe('the table that says how each agent adds the server and installs the skill', () => {
  const tables = [mcpTable().join('\n'), skillTable().join('\n')];

  test('when the README, llms.txt and the llms.txt the site builds are read, each has the two tables, row by row, as the site writes them', () => {
    for (const [name, text] of [['README.md', read('README.md')], ['llms.txt', read('llms.txt')], ['the llms.txt of the site', llmsText([])]] as const) {
      for (const table of tables) expect(text, name).toContain(table);
    }
  });

  test('when the rows are read, each agent is named once, and each way to add the server gives the address of the server', () => {
    const agents = AGENT_ROWS.map((r) => r.agent);
    expect(new Set(agents).size).toBe(agents.length);
    for (const agent of ['Claude Code', 'Codex (CLI, IDE extension)', 'Gemini CLI', 'GitHub Copilot CLI', 'VS Code (GitHub Copilot)', 'Cursor', 'Windsurf (Devin Desktop)', 'OpenCode', 'Claude Desktop, claude.ai', 'ChatGPT']) {
      expect(agents, agent).toContain(agent);
    }
    for (const row of AGENT_ROWS) {
      expect(row.mcp, row.agent).toContain(MCP_URL);
      expect(row.skill.length, row.agent).toBeGreaterThan(0);
    }
  });

  test('when the link that adds the server to Cursor is decoded, it names the server and carries its settings', () => {
    const url = new URL(CURSOR_LINK);
    expect(`${url.protocol}//${url.host}${url.pathname}`).toBe('cursor://anysphere.cursor-deeplink/mcp/install');
    expect(url.searchParams.get('name')).toBe('mermaid-stepper');
    expect(JSON.parse(Buffer.from(url.searchParams.get('config') ?? '', 'base64').toString('utf8'))).toEqual({ url: MCP_URL });
  });

  test('when the commands that install the plugin are read, the marketplace and the plugin they name are the ones the repository has', () => {
    const marketplace = json<Marketplace>('.claude-plugin/marketplace.json');
    const install = `${json<Manifest>('.claude-plugin/plugin.json').name}@${marketplace.name}`;
    for (const agent of ['Claude Code', 'Codex (CLI, IDE extension)', 'GitHub Copilot CLI']) {
      const row = AGENT_ROWS.find((r) => r.agent === agent);
      expect(row?.skill, agent).toContain('koedame/mermaid-stepper');
      expect(row?.skill, agent).toContain(install);
    }
    expect(AGENT_ROWS.find((r) => r.agent === 'Gemini CLI')?.skill).toContain(`gemini extensions install ${REPO_URL}`);
  });
});
