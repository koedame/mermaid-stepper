// What the MCP endpoint (worker/) knows about the site: every page and every file of the skills, written by the build
// as /mcp-data/manifest.json (what each is) and /mcp-data/pages.json (the text of each page), with the skill files
// copied to /skills/<name>/. The skills are the repository's own skills/ folder: the one copy that the Claude Code
// plugin loads too.
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, SITE_URL } from './site.js';

export interface McpPage {
  /** The page's Markdown file without `.md`: `guide/getting-started`, `syntax/index`, `index`. */
  path: string;
  title: string;
  description: string;
  url: string;
  markdownUrl: string;
  text: string;
}

export interface McpSkillFile {
  path: string;
  mimeType: string;
  size: number;
  sha256: string;
}

export interface McpSkill {
  name: string;
  frontmatter: { name: string; description: string };
  files: McpSkillFile[];
}

const MIME: Record<string, string> = { '.md': 'text/markdown', '.json': 'application/json', '.txt': 'text/plain' };
const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');

/** The `name` and `description` of a SKILL.md (each on one line, as the skill format has them). */
function frontmatterOf(text: string, file: string): { name: string; description: string } {
  const front = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? '';
  const field = (key: string) => new RegExp(`^${key}:[ \\t]*(.+)$`, 'm').exec(front)?.[1]?.trim();
  const name = field('name');
  const description = field('description');
  if (!name || !description) throw new Error(`${file}: the front matter has no name and description`);
  return { name, description };
}

/** The skills under `dir` (one folder each, with a SKILL.md), and the files of each. */
export function readSkills(dir: string): McpSkill[] {
  const skills: McpSkill[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const root = path.join(dir, entry.name);
    const files = readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => path.relative(root, path.join(e.parentPath, e.name)).split(path.sep).join('/'))
      .sort();
    if (!files.includes('SKILL.md')) throw new Error(`skills/${entry.name} has no SKILL.md`);
    const frontmatter = frontmatterOf(readFileSync(path.join(root, 'SKILL.md'), 'utf8'), `skills/${entry.name}/SKILL.md`);
    if (frontmatter.name !== entry.name) throw new Error(`skills/${entry.name}/SKILL.md names the skill "${frontmatter.name}"`);
    skills.push({
      name: entry.name,
      frontmatter,
      files: files.map((f) => {
        const bytes = readFileSync(path.join(root, f));
        return { path: f, mimeType: MIME[path.extname(f)] ?? 'text/plain', size: bytes.length, sha256: sha256(bytes) };
      }),
    });
  }
  return skills;
}

/** The two JSON files the endpoint reads, from the pages (in the order they are listed) and the skills. */
export function mcpData(pages: McpPage[], skills: McpSkill[]): { manifest: unknown; pages: Record<string, string> } {
  const manifest = {
    formatVersion: 1,
    site: SITE_URL,
    pages: pages.map((p) => ({
      path: p.path,
      title: p.title,
      description: p.description,
      url: p.url,
      markdownUrl: p.markdownUrl,
      size: Buffer.byteLength(p.text, 'utf8'),
      sha256: sha256(p.text),
    })),
    skills,
  };
  return { manifest, pages: Object.fromEntries(pages.map((p) => [p.path, p.text])) };
}

/** Writes the endpoint's files and the skill files into the built site `out`. */
export function writeMcpData(out: string, pages: McpPage[], skillsDir = path.join(ROOT, 'skills')): void {
  const skills = readSkills(skillsDir);
  const data = mcpData(pages, skills);
  mkdirSync(path.join(out, 'mcp-data'), { recursive: true });
  writeFileSync(path.join(out, 'mcp-data', 'manifest.json'), JSON.stringify(data.manifest));
  writeFileSync(path.join(out, 'mcp-data', 'pages.json'), JSON.stringify(data.pages));
  for (const skill of skills) for (const file of skill.files) {
    const to = path.join(out, 'skills', skill.name, file.path);
    mkdirSync(path.dirname(to), { recursive: true });
    cpSync(path.join(skillsDir, skill.name, file.path), to);
  }
}
