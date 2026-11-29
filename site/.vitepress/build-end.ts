// After VitePress has written the pages: checks that every page has what a page needs (the basics here, the
// social cards, structured data and indexing in seo-check.ts), writes the
// Markdown version of each page (page-markdown.ts), writes the
// response headers with the hashes of the inline scripts the pages run, and writes llms.txt from
// the pages that were built.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { SiteConfig } from 'vitepress';
import { loadExamples } from './examples.ts';
import { pageMarkdown, renderedSources } from './page-markdown.ts';
import { OG_IMAGE_PATH } from './seo.js';
import { seoProblems } from './seo-check.js';
import { REPO_URL, SITE_URL, TAGLINE } from './site.ts';
import { NOTICES_FILE } from './third-party.ts';

const HEADERS_TEMPLATE = new URL('../_headers', import.meta.url);

/** Every .html file under `dir`, as paths relative to it. */
function htmlFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.html')).map((f) => f.split(path.sep).join('/')).sort();
}

const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script>/g;

/** The inline scripts of a page that the browser runs: no `src`, and a JavaScript type or none. */
export function inlineScripts(html: string): string[] {
  const out: string[] = [];
  for (const [, attrs = '', body = ''] of html.matchAll(SCRIPT)) {
    if (/\bsrc=/.test(attrs)) continue;
    const type = /\btype="([^"]*)"/.exec(attrs)?.[1];
    if (type !== undefined && type !== 'module' && type !== 'text/javascript') continue;
    out.push(body);
  }
  return out;
}

export function sha256(text: string): string {
  return `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;
}

/** What a page must have; returns what is missing. */
export function missingBasics(html: string): string[] {
  const missing: string[] = [];
  if (!/<html[^>]*\blang="[a-z]/.test(html)) missing.push('<html lang>');
  if (!/<meta charset="utf-8">/i.test(html)) missing.push('<meta charset>');
  if (!/<meta name="viewport" content="[^"]+">/.test(html)) missing.push('<meta name=viewport>');
  if (!/<title>[^<]+<\/title>/.test(html)) missing.push('<title>');
  if (!/<meta name="description" content="[^"]+">/.test(html)) missing.push('<meta name=description>');
  return missing;
}

function decode(text: string): string {
  return text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

/** The address of the page a built file is served at (cleanUrls: /guide/getting-started, /syntax/). */
function pageUrl(file: string): string {
  return `${SITE_URL}/${file.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '')}`;
}

interface Page {
  url: string;
  title: string;
  description: string;
}

const SECTIONS: [prefix: string, heading: string][] = [
  ['guide/', 'Guide'],
  ['syntax/', 'Syntax'],
  ['diagrams/', 'Diagrams'],
  ['examples/', 'Examples'],
  ['playground', 'Playground'],
  ['reference/', 'Reference'],
];

/** /llms.txt (llmstxt.org): what the library is, and every page of the site, by section. */
export function llmsText(pages: Page[]): string {
  const out = [
    '# mermaid-stepper',
    '',
    `> ${TAGLINE}`,
    '',
    'mermaid-stepper is a JavaScript library. You write an ordinary Mermaid diagram (31 types can be animated, every type Mermaid draws but info, ZenUML and railroad diagrams; the Diagram types page lists them), then a script for the animation in comment lines that start with `%% @`; Mermaid still draws the same source as a static diagram anywhere else. The whole script syntax on one Markdown page, a skill for AI agents and the example sources are in the repository and the npm package.',
    'Every page below is also a Markdown file: add `.md` to its address (a page whose address ends in `/` is its `index.md`).',
    '',
  ];
  for (const [prefix, heading] of SECTIONS) {
    const inSection = pages.filter((p) => p.url.slice(SITE_URL.length + 1).startsWith(prefix));
    if (inSection.length === 0) continue;
    out.push(`## ${heading}`, '');
    for (const p of inSection) out.push(`- [${p.title}](${p.url}): ${p.description}`);
    out.push('');
  }
  out.push(
    '## Source files',
    '',
    `- [Script syntax](${REPO_URL}/blob/main/docs/syntax.md): every directive, event, option, value range, reserved word and mistake, on one Markdown page`,
    `- [Skill for AI agents](${REPO_URL}/blob/main/skills/mermaid-stepper/SKILL.md): how to design a diagram, write its script, put it on a page and check it`,
    `- [README](${REPO_URL}/blob/main/README.md): what it does, how to load it, the script in tables, the controls and the JavaScript API`,
    '',
  );
  return out.join('\n');
}

export async function finishBuild(config: SiteConfig): Promise<void> {
  const out = config.outDir;
  const problems: string[] = [];
  const hashes = new Set<string>();
  const pages: Page[] = [];
  for (const file of htmlFiles(out)) {
    const html = readFileSync(path.join(out, file), 'utf8');
    for (const m of missingBasics(html)) problems.push(`${file}: no ${m}`);
    for (const script of inlineScripts(html)) hashes.add(sha256(script));
    if (file === '404.html') continue;
    const title = decode(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '').replace(/ \| mermaid-stepper$/, '');
    const description = decode(/<meta name="description" content="([^"]*)">/.exec(html)?.[1] ?? '');
    pages.push({ url: pageUrl(file), title, description });
    const mdFile = file.replace(/\.html$/, '.md');
    const source = renderedSources.get(mdFile);
    if (source === undefined) problems.push(`${file}: no Markdown source to make ${mdFile} from`);
    else {
      try {
        writeFileSync(path.join(out, mdFile), pageMarkdown(source, mdFile, title, description));
      } catch (error) {
        problems.push(`${mdFile}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  if (!htmlFiles(out).includes('404.html')) problems.push('no 404.html');
  // The licence texts of the packages in the scripts (third-party.ts), which the Third-party notices page links to.
  if (!existsSync(path.join(out, NOTICES_FILE))) problems.push(`no ${NOTICES_FILE}`);
  else if (!/^mermaid \d/m.test(readFileSync(path.join(out, NOTICES_FILE), 'utf8'))) problems.push(`${NOTICES_FILE} does not list Mermaid`);
  const imageFile = path.join(out, OG_IMAGE_PATH);
  problems.push(...seoProblems(htmlFiles(out).map((file) => ({ file, html: readFileSync(path.join(out, file), 'utf8') })), existsSync(imageFile) ? readFileSync(imageFile) : null));
  if (problems.length > 0) throw new Error(`The built pages are missing parts:\n${problems.join('\n')}`);

  // In the order of the sidebar; the pages of the examples follow the gallery, in its order.
  const flatten = (items: { link?: string; items?: unknown[] }[]): string[] =>
    items.flatMap((i) => [...(i.link ? [i.link] : []), ...flatten((i.items ?? []) as { link?: string; items?: unknown[] }[])]);
  const sidebar = flatten(config.site.themeConfig.sidebar ?? []);
  const examples = loadExamples().map((e) => `/examples/${e.id}`);
  const order = (url: string) => {
    const address = url.slice(SITE_URL.length);
    const listed = sidebar.indexOf(address);
    if (listed >= 0) return listed;
    if (examples.includes(address)) return sidebar.indexOf('/examples/') + (examples.indexOf(address) + 1) / 1000;
    return sidebar.length;
  };
  pages.sort((a, b) => order(a.url) - order(b.url));
  writeFileSync(path.join(out, 'llms.txt'), llmsText(pages));

  const template = readFileSync(HEADERS_TEMPLATE, 'utf8');
  if (!template.includes('__SCRIPT_HASHES__')) throw new Error('site/_headers has no __SCRIPT_HASHES__ to fill in');
  writeFileSync(path.join(out, '_headers'), template.replace('__SCRIPT_HASHES__', [...hashes].sort().join(' ')));
}
