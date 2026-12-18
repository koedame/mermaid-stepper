// The Markdown version of each page, written at /<page>.md beside the page and named in its <head>
// (<link rel="alternate" type="text/markdown">), for readers that take Markdown, such as AI agents.
//
// It is the Markdown the page was rendered from, after the parts put in with @include and the rows
// put in with @row, with what only the browser makes of a page taken out or written out: the
// components (the gallery, the tiles of the diagram types, the example's header, the key to the colours of the code), the code files put in with <<<, VitePress's
// comments and the fence flags. A page that cannot be written as Markdown is not given one.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadTiles } from './diagram-tiles.ts';
import { loadExamples } from './examples.ts';
import { MCP_ADD, PLUGIN_ADD, PLUGIN_INSTALL } from './llms-text.ts';
import { SITE_URL } from './site.ts';

/** The Markdown each page was rendered from, by the page's file (`guide/getting-started.md`). Filled while the pages are rendered. */
export const renderedSources = new Map<string, string>();

const FENCE = /^( {0,3})(`{3,}|~{3,})([^\n]*)\n[\s\S]*?^\1\2[ \t]*$/gm;
const LANGUAGES: Record<string, string> = { '.ts': 'ts', '.css': 'css', '.js': 'js', '.mjs': 'js', '.vue': 'vue', '.json': 'json' };

/** `<<< file` and `<<< file#region`: the file's text, or the region of it, as a code block. */
function codeFile(spec: string, pageDir: string): string {
  const [file = '', region] = spec.trim().split('#');
  const text = readFileSync(path.resolve(pageDir, file), 'utf8');
  let body = text;
  if (region) {
    const start = new RegExp(`^.*#region ${region}\\b.*\\n`, 'm').exec(text);
    const end = new RegExp(`^.*#endregion ${region}\\b`, 'm').exec(text);
    if (!start || !end) throw new Error(`${file}: no region "${region}"`);
    body = text.slice(start.index + start[0].length, end.index);
  }
  return `\`\`\`${LANGUAGES[path.extname(file)] ?? ''}\n${body.replace(/\n+$/, '')}\n\`\`\``;
}

/** The way in for AI agents of the home page (components/AgentEntry.vue), as Markdown. */
function agentEntryMarkdown(): string {
  return [
    '## For AI agents',
    '',
    `Read the documentation and check a script from your agent: a read-only MCP server at ${SITE_URL}/mcp (no sign-in), and the skill.`,
    '',
    `- MCP server: \`${MCP_ADD}\``,
    `- Skill for Claude Code: \`${PLUGIN_ADD}\` then \`${PLUGIN_INSTALL}\``,
    `- [More for AI agents](${SITE_URL}/reference/ai-agents)`,
    '',
  ].join('\n');
}

/** The text between code blocks, written as Markdown. */
function proseToMarkdown(text: string, pageDir: string): string {
  const examples = loadExamples();
  let out = text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^<<<\s+(.+)$/gm, (_, spec: string) => codeFile(spec, pageDir))
    .replace(/<ExampleGallery\s*\/>/g, () => examples.map((e) => `- [${e.title}](/examples/${e.id}): ${e.claim} (${e.kind}, ${e.steps} steps)`).join('\n'))
    .replace(/<DiagramTiles\s*\/>/g, () => `## Not only flowcharts: 31 kinds of diagram\n\nThe same comment lines animate every type Mermaid draws, apart from info, ZenUML and railroad diagrams. Twelve of them, each with its page:\n\n${loadTiles().map((t) => `- [${t.name}](${t.page}): ${t.title} (${t.steps} steps)`).join('\n')}\n\n[All 31 diagram types](/diagrams/other)`)
    .replace(/<ExamplePage\s+id="([^"]+)"\s*\/>/g, (_, id: string) => {
      const e = examples.find((x) => x.id === id);
      if (!e) throw new Error(`no example "${id}"`);
      return `${e.kind} · ${e.shape} · ${e.steps} steps. The source is in [${e.file}](https://github.com/koedame/mermaid-stepper/blob/main/${e.file}).`;
    })
    // The hero is a picture and buttons; what it holds for an agent (the way in for AI agents) stays, as text.
    .replace(/<section class="ms-hero"[\s\S]*?<\/section>/g, (hero) => (/<AgentEntry\s*\/>/.test(hero) ? agentEntryMarkdown() : ''))
    // The key to the colours of the code, which the Markdown version does not have.
    .replace(/<ScriptColours\s*\/>/g, '')
    .replace(/<ClientOnly>[\s\S]*?<\/ClientOnly>/g, `The playground is an editor that runs in a browser. Open it at [the playground](${SITE_URL}/playground).`)
    .replace(/<noscript>[\s\S]*?<\/noscript>/g, '')
    .replace(/<h1 class="ms-visually-hidden">([^<]*)<\/h1>/g, '# $1')
    .replace(/^<\/?(main|div)\b[^>]*>[ \t]*$/gm, '');
  // Links inside the site, and heading ids ({#id}).
  out = out.replace(/\]\((\/[^)\s]*)\)/g, (_, href: string) => `](${SITE_URL}${href})`).replace(/^(#{1,6} .*?)\s*\{#[\w-]+\}\s*$/gm, '$1');
  // What is left of the page that only a browser makes something of. (Code blocks and code spans may hold any tag.)
  const left = [...out.replace(FENCE, '').replace(/`[^`\n]*`/g, '').matchAll(/<\/?(?:[A-Z][A-Za-z]*|main|section|script|template)\b[^>]*>/g)].map((m) => m[0]);
  if (left.length > 0) throw new Error(`the Markdown version still has ${[...new Set(left)].join(' ')}`);
  return out;
}

/**
 * The Markdown of one page. `title` and `description` are the page's own; they open a page whose
 * Markdown has no top heading. Throws on what is left in the text that is not Markdown.
 */
export function pageMarkdown(rendered: string, pageFile: string, htmlTitle: string, description: string): string {
  // The page's own title, when its front matter has one (the title of the HTML page has the site's name after it).
  const front = /^---\n([\s\S]*?)\n---\n/.exec(rendered);
  const title = /^title:\s*(.+)$/m.exec(front?.[1] ?? '')?.[1] ?? htmlTitle;
  // The markers VitePress leaves where it put a file in (they are in code blocks too).
  const source = (front ? rendered.slice(front[0].length) : rendered).replace(/^<!-- @include-(?:start: .*|end) -->\n/gm, '');
  const pageDir = path.resolve(import.meta.dirname, '..', path.dirname(pageFile));
  const parts: string[] = [];
  let last = 0;
  for (const m of source.matchAll(FENCE)) {
    parts.push(proseToMarkdown(source.slice(last, m.index), pageDir));
    // The fence as written, with its flags (`closed`, `live`, `{2,3}`) taken off the language.
    const lang = (m[3] ?? '').trim().split(/[\s{[]/)[0] ?? '';
    const block = m[0].replace(/^([^\n]*)/, `${m[1]}${m[2]}${lang}`);
    parts.push(block);
    last = (m.index ?? 0) + m[0].length;
  }
  parts.push(proseToMarkdown(source.slice(last), pageDir));
  let body = parts.join('').replace(/\n{3,}/g, '\n\n').trim();
  if (!/^# /.test(body)) body = `# ${title}\n\n${body}`;
  // The description follows the top heading, as a quotation (llms.txt does the same).
  body = `${body}\n`.replace(/^(# .*)\n/, `$1\n\n> ${description}\n`).replace(/\n{3,}/g, '\n\n').trim();
  return `${body}\n`;
}
