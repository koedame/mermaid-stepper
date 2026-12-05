// What the site adds to VitePress's Markdown:
//
// - A ```mermaid block becomes a live diagram (the MermaidDiagram component) with its source under
//   it. The build reads each block's script with the library's parse() and stops on any mistake,
//   so every example on the site plays without one. A block whose previous line is
//   <!-- invalid-example --> is shown as code with the mistakes parse() finds in it, and must have one.
// - <!-- @row <table>: <key> --> is the row of that key from a table of docs/syntax.md, as a
//   one-row table, so a page that explains one directive, event or option at a time says the same
//   as the syntax page. <!-- @rows-covered <table> --> stops the build when the page leaves a row out.
// - Parts of the README, docs/syntax.md and CHANGELOG.md are put into pages with VitePress's
//   <!--@include: file#heading-->. In those parts, links to files of the repository go to the page
//   of the site that has the same content (or to the file on GitHub), and the headings are moved
//   to follow the heading of the page they are put under.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type MarkdownIt from 'markdown-it';
import type Token from 'markdown-it/lib/token.mjs';
import { parse } from '../../src/script/parse.js';
import { renderedSources } from './page-markdown.ts';
import { REPO_URL, ROOT } from './site.ts';
import { key, syntaxTables, type Table } from './syntax-tables.ts';

/**
 * How much room each diagram takes, by the key of its source: [width, height] of the figure at a phone and
 * [width, height] of it at a desktop. A diagram is drawn in the browser seconds after the page shows, so
 * the page keeps room for it; with a short stand-in the text under it jumps down when it is drawn.
 * `npm run measure:figures` writes the file; check-pages fails when a diagram has no entry or the entry is off.
 */
const FIGURE_SIZES: Record<string, [number, number, number, number]> = existsSync(new URL('./figure-sizes.json', import.meta.url))
  ? JSON.parse(readFileSync(new URL('./figure-sizes.json', import.meta.url), 'utf8'))
  : {};
const figureKey = (source: string): string => createHash('sha1').update(source).digest('hex').slice(0, 10);
/** The props of MermaidDiagram that say how much room to keep for the drawing. */
function figureProps(source: string): string {
  const k = figureKey(source);
  const size = FIGURE_SIZES[k];
  return `figure-key="${k}"${size ? ` :size="${JSON.stringify(size)}"` : ''}`;
}

const INVALID_MARK = '<!-- invalid-example -->';
const ROW = /<!--\s*@row\s+([a-z-]+):\s*(.+?)\s*-->/g;
const COVERED = /<!--\s*@rows-covered\s+([a-z-]+)\s*-->/g;
const INCLUDE_START = /<!-- @include-start: (.*) -->/;
const INCLUDE_END = /<!-- @include-end -->/;

/** The pages of the site that hold what a file of the repository says. Other files go to GitHub. */
const FILE_PAGES: Record<string, string> = {
  'README.md': '/guide/getting-started',
  'CHANGELOG.md': '/reference/changelog',
  'docs/syntax.md': '/syntax/',
  'examples/': '/examples/',
};

/** The pages of the site that hold the sections of docs/syntax.md, for links to `#<section>` in it. */
const SYNTAX_SECTIONS: Record<string, string> = {
  'legend-effects': '/syntax/legend',
  'naming-parts': '/syntax/naming',
  'diagram-types': '/diagrams/other',
};

/** Where a link written in a file of the repository goes on the site. */
export function siteLink(fromFile: string, href: string): string {
  const [target = '', hash = ''] = href.split('#');
  if (target === '') {
    if (fromFile === 'docs/syntax.md' && SYNTAX_SECTIONS[hash]) return `${SYNTAX_SECTIONS[hash]}#${hash}`;
    return href;
  }
  const file = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), target));
  if (!existsSync(path.join(ROOT, file))) throw new Error(`${fromFile}: the link to ${href} points to no file`);
  const example = /^examples\/([^/]+)\.mmd$/.exec(file);
  if (example) return `/examples/${example[1]}`;
  const page = FILE_PAGES[file];
  if (page) return page;
  return `${REPO_URL}/${file.endsWith('/') ? 'tree' : 'blob'}/main/${file}${hash ? `#${hash}` : ''}`;
}

function tableText(header: string[], rows: string[][]): string {
  const line = (c: string[]) => `| ${c.join(' | ')} |`;
  return [line(header), line(header.map(() => '---')), ...rows.map(line)].join('\n');
}

/** Replaces the @row and @rows-covered markers of one page. */
export function expandRows(src: string, file: string, tables: Record<string, Table[]> = syntaxTables()): string {
  const used = new Map<string, Set<string>>();
  const find = (name: string, wanted: string) => {
    const group = tables[name];
    if (!group) throw new Error(`${file}: there is no table "${name}" to take rows from`);
    for (const table of group) {
      const row = table.rows.find((r) => key(r[0] ?? '') === wanted || r[0] === wanted);
      if (row) return { table, row };
    }
    throw new Error(`${file}: the "${name}" table of docs/syntax.md has no row "${wanted}"`);
  };
  let out = src.replace(ROW, (_, name: string, wanted: string) => {
    const { table, row } = find(name, wanted);
    if (!used.has(name)) used.set(name, new Set());
    used.get(name)!.add(key(row[0] ?? ''));
    const cellsWithLinks = row.map((cell) => cell.replace(/\]\(([^)\s]+)\)/g, (_m, href: string) => `](${siteLink('docs/syntax.md', href)})`));
    return tableText(table.header, [cellsWithLinks]);
  });
  out = out.replace(COVERED, (_, name: string) => {
    const missing = (tables[name] ?? []).flatMap((t) => t.rows.map((r) => key(r[0] ?? ''))).filter((k) => !used.get(name)?.has(k));
    if (missing.length > 0) throw new Error(`${file}: rows of the "${name}" table that the page does not explain: ${missing.join(', ')}`);
    return '';
  });
  return out;
}

/** In the parts put in with @include: the links to files of the repository, and the heading levels. */
function includedParts(md: MarkdownIt): void {
  md.core.ruler.before('anchor', 'ms_included_parts', (state) => {
    const tokens: Token[] = state.tokens;
    let lastLevel = 1;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i]!;
      if (t.type === 'heading_open') lastLevel = Number(t.tag.slice(1));
      const start = t.type === 'html_block' ? INCLUDE_START.exec(t.content) : null;
      if (!start) continue;
      // The marker names the folder of the included file: the repository root (README.md,
      // CHANGELOG.md) or docs/ (syntax.md). Links are resolved from a file in that folder.
      const folder = path.relative(ROOT, start[1] as string).split(path.sep).join('/');
      const fromFile = folder === 'docs' ? 'docs/syntax.md' : path.posix.join(folder, 'README.md');
      let end = i + 1;
      for (let depth = 0; end < tokens.length; end++) {
        const c = tokens[end]!;
        if (c.type === 'html_block' && INCLUDE_START.test(c.content)) depth++;
        if (c.type === 'html_block' && INCLUDE_END.test(c.content) && depth-- === 0) break;
      }
      const part = tokens.slice(i + 1, end);
      const levels = part.filter((p) => p.type === 'heading_open').map((p) => Number(p.tag.slice(1)));
      const shift = levels.length > 0 ? lastLevel + 1 - Math.min(...levels) : 0;
      for (const p of part) {
        if ((p.type === 'heading_open' || p.type === 'heading_close') && shift !== 0) p.tag = `h${Number(p.tag.slice(1)) + shift}`;
        for (const c of p.children ?? []) {
          const href = c.type === 'link_open' ? c.attrGet('href') : null;
          if (href === null || /^[a-z][a-z0-9+.-]*:/i.test(href)) continue;
          if (href.startsWith('#') && fromFile !== 'docs/syntax.md') continue;
          c.attrSet('href', siteLink(fromFile, href));
        }
      }
      i = end;
    }
  });
}

/** Reads the fence's flags: `mermaid closed` shows the source folded; `mermaid live` draws an invalid example. */
function flags(info: string): Set<string> {
  return new Set(info.trim().split(/\s+/).slice(1));
}

export function siteMarkdown(md: MarkdownIt): void {
  const renderAsync = md.renderAsync.bind(md);
  md.renderAsync = async (src: string, env: { relativePath?: string; path?: string }) => {
    const expanded = expandRows(src, env?.relativePath ?? env?.path ?? 'a page');
    return renderAsync(expanded, env);
  };

  includedParts(md);

  // The Markdown version of the page (page-markdown.ts) is made from the text the parser gets: the page after
  // the @include parts and the @row rows are put in. VitePress also renders a page again with nothing, or a
  // part of it, for its own uses; the whole page is the longest.
  md.core.ruler.before('normalize', 'ms_rendered_source', (state) => {
    const file = (state.env as { relativePath?: string } | undefined)?.relativePath;
    if (file && state.src.length > (renderedSources.get(file)?.length ?? -1)) renderedSources.set(file, state.src);
  });

  const fence = md.renderer.rules.fence!;
  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx]!;
    const lang = token.info.trim().split(/\s+/)[0];
    if (lang !== 'mermaid') return fence(tokens, idx, options, env, self);
    const where = `${env?.relativePath ?? 'a page'}:${(token.map?.[0] ?? 0) + 1}`;
    const source = token.content.replace(/\n$/, '');
    const before = tokens[idx - 1];
    const invalid = before?.type === 'html_block' && before.content.trim() === INVALID_MARK;
    const { errors } = parse(source);
    const info = token.info;
    const closed = flags(info).has('closed');
    // The code block with VitePress's highlighting and copy button.
    token.info = 'mermaid';
    const code = fence(tokens, idx, options, env, self);
    if (invalid) {
      if (errors.length === 0) throw new Error(`${where}: an example marked as invalid has no mistake`);
      // `mermaid live`: drawn too, so the page shows how the library lists the mistakes under it.
      if (flags(info).has('live')) {
        return `<MermaidDiagram code="${encodeURIComponent(source)}" ${figureProps(source)} :source-open="${!closed}" :expect-mistakes="true">${code}</MermaidDiagram>\n`;
      }
      const list = errors.map((e) => `<li>${e.line === null ? '' : `Line ${e.line}: `}<code>${md.utils.escapeHtml(e.kind)}</code> ${md.utils.escapeHtml(e.message)}</li>`).join('');
      return `<div class="ms-invalid">${code}<div class="ms-reported" v-pre><p>mermaid-stepper lists:</p><ul>${list}</ul></div></div>\n`;
    }
    if (errors.length > 0) {
      throw new Error(`${where}: the example has mistakes:\n${errors.map((e) => `  line ${e.line ?? '-'}: ${e.kind}: ${e.message}`).join('\n')}`);
    }
    return `<MermaidDiagram code="${encodeURIComponent(source)}" ${figureProps(source)} :source-open="${!closed}">${code}</MermaidDiagram>\n`;
  };
}
