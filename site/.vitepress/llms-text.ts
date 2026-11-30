// /llms.txt (llmstxt.org) of the website, made from the pages the build wrote (build-end.ts).
import { REPO_URL, SITE_URL, TAGLINE } from './site.js';

export interface Page {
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
