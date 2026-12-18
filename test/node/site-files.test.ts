// The two files the website gives to crawlers and AI agents: robots.txt (written by hand in site/public)
// and llms.txt (written by the build from the pages it built).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { llmsText, MCP_ADD, PLUGIN_ADD, PLUGIN_INSTALL } from '../../site/.vitepress/llms-text.js';
import { REPO_URL, SITE_URL, TAGLINE } from '../../site/.vitepress/site.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

describe('robots.txt of the website', () => {
  const lines = readFileSync(path.join(ROOT, 'site/public/robots.txt'), 'utf8').split('\n').map((l) => l.trim());

  test('when robots.txt is read, it says what AI may do with the pages in a Content-Signal line, with each use answered yes or no', () => {
    const signals = lines.filter((l) => l.startsWith('Content-Signal:'));
    expect(signals).toHaveLength(1);
    const uses = Object.fromEntries(signals[0]!.slice('Content-Signal:'.length).split(',').map((u) => u.trim().split('=')));
    expect(Object.keys(uses).sort()).toEqual(['ai-input', 'ai-train', 'search']);
    for (const answer of Object.values(uses)) expect(['yes', 'no']).toContain(answer);
  });

  test('when robots.txt is read, it gives the address of the sitemap on the site', () => {
    expect(lines.filter((l) => l.startsWith('Sitemap:'))).toEqual([`Sitemap: ${SITE_URL}/sitemap.xml`]);
  });
});

describe('llms.txt of the website', () => {
  const page = (section: string, name: string) => ({ url: `${SITE_URL}/${section}${name}`, title: `Title of ${section}${name}`, description: `What ${section}${name} says.` });
  const pages = [
    page('guide/', 'getting-started'), page('guide/', 'design'), page('syntax/', ''), page('diagrams/', 'flowchart'),
    page('examples/', ''), page('examples/', 'queue'), page('playground', ''), page('reference/', 'api'),
  ];
  const text = llmsText(pages);
  const lines = text.split('\n');

  test('when llms.txt is made, it starts with the name, the one-line summary and a paragraph that says what the library is', () => {
    expect(lines.slice(0, 3)).toEqual(['# mermaid-stepper', '', `> ${TAGLINE}`]);
    const paragraph = lines[4] ?? '';
    expect(paragraph).toMatch(/^mermaid-stepper is a JavaScript library\./);
    expect(paragraph.length).toBeGreaterThan(200);
    expect(lines.slice(0, lines.findIndex((l) => l.startsWith('## ')))).toContain(paragraph);
  });

  test('when llms.txt is made from the pages of every section, it links each page, with its description, under the heading of its section, in the order of the sections', () => {
    const headings = lines.filter((l) => l.startsWith('## '));
    expect(headings).toEqual(['## For AI agents', '## Guide', '## Syntax', '## Diagrams', '## Examples', '## Playground', '## Reference', '## Source files']);
    for (const p of pages) expect(lines, p.url).toContain(`- [${p.title}](${p.url}): ${p.description}`);
    const under = (heading: string) => {
      const from = lines.indexOf(heading) + 1;
      const to = lines.findIndex((l, i) => i >= from && l.startsWith('## '));
      return lines.slice(from, to < 0 ? undefined : to).filter((l) => l.startsWith('- '));
    };
    expect(under('## Guide')).toHaveLength(2);
    expect(under('## Examples')).toHaveLength(2);
    expect(under('## Playground')).toHaveLength(1);
  });

  test('when llms.txt is made, it ends with links to the syntax page, the skill and the README in the repository', () => {
    const source = lines.slice(lines.indexOf('## Source files')).filter((l) => l.startsWith('- '));
    expect(source.map((l) => /\]\(([^)]+)\)/.exec(l)?.[1])).toEqual([
      `${REPO_URL}/blob/main/docs/syntax.md`,
      `${REPO_URL}/blob/main/skills/mermaid-stepper/SKILL.md`,
      `${REPO_URL}/blob/main/README.md`,
    ]);
  });

  test('when llms.txt is made, the paragraph that says what the library is is followed at once by the entry for AI agents: the MCP server, the plugin lines and the page that explains them', () => {
    const paragraph = lines.findIndex((l) => l.startsWith('mermaid-stepper is a JavaScript library.'));
    expect(lines.slice(paragraph + 1).find((l) => l.startsWith('## '))).toBe('## For AI agents');
    const entry = lines.slice(lines.indexOf('## For AI agents') + 1, lines.indexOf('## Guide')).filter((l) => l.startsWith('- '));
    expect(entry[0]).toContain(`](${SITE_URL}/mcp)`);
    expect(entry[0]).toContain(`\`${MCP_ADD}\``);
    expect(entry[1]).toContain(PLUGIN_ADD);
    expect(entry[1]).toContain(PLUGIN_INSTALL);
    expect(entry.some((l) => l.includes(`](${SITE_URL}/reference/ai-agents)`))).toBe(true);
  });

  test('when a section has no page, llms.txt has no heading for it', () => {
    expect(llmsText([page('guide/', 'design')]).split('\n').filter((l) => l.startsWith('## '))).toEqual(['## For AI agents', '## Guide', '## Source files']);
  });
});
