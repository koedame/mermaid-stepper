// The colours of the script lines in the code blocks: the grammar of theme/script-highlight.ts, added to
// the highlighter VitePress uses (Shiki), and a colour for each kind in the two themes of the code blocks
// (github-light and github-dark, VitePress's default). The colour itself is a variable of the site's style
// sheet (--ms-hl-<kind>), which the playground's editor uses too.
//
// The build stops when the code blocks and the playground would colour a line differently: for the
// lines of script-samples.ts, which must also come out as they are marked there, and for every line of
// every ```mermaid block of the site.
import type { MarkdownOptions } from 'vitepress';
import { BOLD, highlightLines, KINDS, SCOPES, scriptGrammar, type Kind } from './theme/script-highlight.js';
import { marksOf, SAMPLES } from './script-samples.js';

type Highlighter = Parameters<NonNullable<MarkdownOptions['shikiSetup']>>[0];
type Transformer = NonNullable<MarkdownOptions['codeTransformers']>[number];
interface Token {
  content: string;
  htmlStyle?: Record<string, string>;
}

/** VitePress's themes for the code blocks, light and dark. */
const THEMES = { light: 'github-light', dark: 'github-dark' } as const;

/** Mermaid's grammar, with the script's on top of it. */
export const scriptLanguages = ['mermaid' as const, scriptGrammar()];

/** Gives each kind its colour in both themes, then checks the samples. */
export async function addScriptColours(highlighter: Highlighter): Promise<void> {
  const rules = KINDS.map((kind) => ({
    scope: SCOPES[kind],
    settings: { foreground: `var(--ms-hl-${kind})`, fontStyle: BOLD.has(kind) ? 'bold' : '' },
  }));
  for (const name of Object.values(THEMES)) {
    const { type, colors, fg, bg, settings, colorReplacements } = highlighter.getTheme(name);
    await highlighter.loadTheme({ name, type, colors, fg, bg, colorReplacements, settings: [...settings, ...rules] });
  }
  for (const sample of SAMPLES) {
    const source = sample.lines.map(([line]) => line);
    const { tokens } = highlighter.codeToTokens(source.join('\n'), { lang: 'mermaid', themes: THEMES, defaultColor: false });
    compare(source, tokens, `the sample "${sample.name}"`, sample.lines.map(([, marks]) => marks));
  }
}

/** The kind a token was coloured as, from its colour (`var(--ms-hl-<kind>)`), or null for a colour of Mermaid's grammar. */
function kindOf(token: Token, where: string): Kind | null {
  const light = /^var\(--ms-hl-([a-z]+)\)$/.exec(token.htmlStyle?.['--shiki-light'] ?? '')?.[1] ?? null;
  const dark = /^var\(--ms-hl-([a-z]+)\)$/.exec(token.htmlStyle?.['--shiki-dark'] ?? '')?.[1] ?? null;
  if (light !== dark) throw new Error(`${where}: "${token.content}" is coloured as ${light} in the light theme and ${dark} in the dark one`);
  return light as Kind | null;
}

/**
 * Throws when the highlighter's tokens of `source` mark a line differently from highlightLines(), or from
 * the marks given for it.
 */
function compare(source: string[], tokens: Token[][], where: string, expected?: string[]): void {
  if (tokens.length !== source.length) throw new Error(`${where}: ${source.length} lines, but ${tokens.length} lines of colours`);
  const playground = highlightLines(source);
  source.forEach((line, i) => {
    const kinds: (Kind | null)[] = [];
    for (const token of tokens[i] ?? []) {
      const kind = kindOf(token, `${where}, line ${i + 1}`);
      for (let c = 0; c < token.content.length; c++) kinds.push(kind);
    }
    const blocks = marksOf(line, (k) => kinds[k] ?? null);
    const editor = marksOf(line, (k) => playground[i]?.find((s) => s.start <= k && k < s.end)?.kind ?? null);
    const wanted = expected?.[i] ?? editor;
    if (blocks !== editor || blocks !== wanted) {
      throw new Error(
        `${where}, line ${i + 1}: the script colours differ\n  line:       ${line}\n  code block: ${blocks}\n  playground: ${editor}` +
          (expected ? `\n  expected:   ${wanted}` : ''),
      );
    }
  });
}

/** Checks every ```mermaid block as it is highlighted: its script lines must look as they do in the playground. */
export function scriptColourCheck(): Transformer {
  return {
    name: 'mermaid-stepper:script-colours',
    tokens(tokens) {
      if (this.options.lang !== 'mermaid') return;
      compare(this.source.split('\n'), tokens, 'a mermaid block');
    },
  };
}
