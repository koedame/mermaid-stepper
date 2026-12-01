// The colours of a script line: which words of a `%% @` line are the directive, item IDs, node IDs,
// arrows and event words, values and text. One set of rules does it twice: as a TextMate grammar that
// the site's highlighter (Shiki) adds to its Mermaid grammar, for the code blocks of the pages
// (script-colours.ts), and through highlightLines() below, for the editor of the playground, which
// colours the source in the browser as it is typed. The build checks that the two colour every script
// line on the site, and the lines in script-samples.ts, the same way.
//
// The rules read a line as the parser does (src/script/parse.ts and event.ts): a script line is a whole
// line of its own, outside the front matter and the data blocks of an event model (whose lines Mermaid 12
// draws as text), without "%%{", and an `@do` line is coloured as an event
// exactly when the parser can read it as one. The rest of a directive the parser cannot read, an unknown
// directive and any other comment line are in the comment colour. The word lists come from the parser's
// own (vocabulary.ts); the tests check that the groups below cover them.
import { DATA_BLOCK, DATA_BLOCK_END, dataBlockLines } from '../../../src/script/parse.js';
import { LIMITS } from '../../../src/script/types.js';
import { DIRECTIVES, EFFECTS, ITEM_EVENT_WORDS, NODE_EVENT_WORDS, OPTION_NAMES, type Directive } from '../../../src/script/vocabulary.js';

/** What a part of a script line is. Each has a colour (`--ms-hl-<kind>` in style.css) and a class (`ms-hl-<kind>`). */
export const KINDS = ['directive', 'item', 'node', 'word', 'value', 'name', 'text', 'comment'] as const;
export type Kind = (typeof KINDS)[number];

/** The kinds written in bold, so that they do not rely on their colour alone. */
export const BOLD: ReadonlySet<Kind> = new Set<Kind>(['directive', 'name']);

/** A coloured part of one line, from `start` up to `end`. */
export interface Span {
  start: number;
  end: number;
  kind: Kind;
}

/** Rules applied again, from left to right, to what one group captured: each word of an `@item` label, each node after `not`. */
interface Part {
  match: string;
  captures: Record<number, Kind>;
}
type Capture = Kind | Part[];
interface Rule {
  match: string;
  captures: Record<number, Capture>;
}

/** The second words of an `@do` line that name what happens to the item, by the form of the event (as event.ts reads them). */
export const ITEM_EVENT_FORMS = {
  label: ['='],
  mark: ['ok', 'ng', 'wait', 'clear'],
  tone: ['tone'],
  at: ['at'],
  leave: ['end', 'lost'],
  copy: ['copy'],
  move: ['->'],
  bounce: ['~>'],
} as const;
/** The results `flag x` takes. */
export const FLAG_MARKS = ['ok', 'ng', 'wait'] as const;

/** A number as the parser reads one (toNumber in options.ts). */
const NUM = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)';
const WORD = '(\\S+)';
/** A text: from its first character that is not white space to its last, so that it takes none of the space before it. */
const TEXT = '(\\S(?:.*\\S)?)';
const oneOf = (words: readonly string[]) => words.map((w) => w.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')).join('|');
/**
 * A part where a script names one: a text in quotes (with \\" and \\\\ inside, and a space or the end
 * after it), or a word that does not start with a quote (an ID, or a number such as #3).
 */
const PART = '(?:"(?:[^"\\\\]|\\\\.)+"(?=\\s|$)|[^\\s"]\\S*)';
const NAME = `(${PART})`;
/** A part in the list after focus, show, hide and @hide; an arrow there makes the line a mistake. */
const LISTED = `(?!(?:->|~>)(?:\\s|$))${PART}`;
/** An item ID: any first word but those that start an event about parts. */
const ITEM = `(?!(?:${oneOf(NODE_EVENT_WORDS)})(?:\\s|$))(\\S+)`;
/** The node an item appears at: a second word that is not an event word. */
const FROM = `(?:\\s+(?!(?:${oneOf(ITEM_EVENT_WORDS)})(?:\\s|$))(${PART}))?`;
/** The first words of the events that light, show and hide parts. */
export const PART_EVENT_WORDS = ['focus', 'show', 'hide'] as const;

const ITEM_WORDS: Part[] = [
  { match: '(at)(=)("(?:[^"\\\\]|\\\\.)+"(?=\\s|$)|\\S*)', captures: { 1: 'word', 2: 'word', 3: 'node' } },
  { match: '(tone|w)(=)(\\S*)', captures: { 1: 'word', 2: 'word', 3: 'value' } },
  { match: '\\S+', captures: { 0: 'text' } },
];
const NODES: Part[] = [{ match: PART, captures: { 0: 'node' } }];

/** What may follow each directive, and what each group of it is. A directive with several forms (`@do`) lists each. */
export const FORMS: Record<Directive, [body: string, kinds: Capture[]][]> = {
  title: [[`(?:\\s+${TEXT})?`, ['text']]],
  claim: [[`(?:\\s+${TEXT})?`, ['text']]],
  item: [[`\\s+${WORD}(?:\\s+${TEXT})?`, ['item', ITEM_WORDS]]],
  cap: [[`\\s+${NAME}(?:\\s+${WORD})?`, ['node', 'value']]],
  note: [[`\\s+${NAME}(?:\\s+${TEXT})?`, ['node', 'text']]],
  hide: [[`((?:\\s+${LISTED})+)`, [NODES]]],
  legend: [[`\\s+(${oneOf(EFFECTS)})\\s+(?:(off)(?=\\s*$)|${TEXT})`, ['word', 'value', 'text']]],
  option: [[`\\s+(${oneOf(OPTION_NAMES)})\\s+${WORD}`, ['word', 'value']]],
  beat: [[`(?:\\s+${TEXT})?`, ['text']]],
  // The name, up to the first ":" or "：", and the caption after it. Neither takes the space before it.
  step: [[`(?:\\s+(?:([^:：\\s](?:[^:：]*[^:：\\s])?)\\s*)?(?:([:：])(?:\\s*${TEXT})?)?)?`, ['name', 'word', 'text']]],
  dur: [[`\\s+${WORD}`, ['value']]],
  do: [
    [`\\s+(busy)\\s+${NAME}(?:\\s+(${NUM})(?=\\s|$))?(?:\\s+${TEXT})?`, ['word', 'node', 'value', 'text']],
    [`\\s+(flag)\\s+${NAME}(?:\\s+(${oneOf(FLAG_MARKS)}))?`, ['word', 'node', 'word']],
    [`\\s+(note)\\s+${NAME}\\s+(?:(-)(?=\\s*$)|${TEXT})`, ['word', 'node', 'word', 'text']],
    [`\\s+(${oneOf(PART_EVENT_WORDS)})((?:\\s+${LISTED})+)`, ['word', NODES]],
    [`\\s+${ITEM}\\s+(${oneOf(ITEM_EVENT_FORMS.label)})\\s+${TEXT}`, ['item', 'word', 'text']],
    [`\\s+${ITEM}\\s+(${oneOf(ITEM_EVENT_FORMS.mark)})`, ['item', 'word']],
    [`\\s+${ITEM}\\s+(${oneOf(ITEM_EVENT_FORMS.tone)})\\s+${WORD}`, ['item', 'word', 'value']],
    [`\\s+${ITEM}\\s+(${oneOf(ITEM_EVENT_FORMS.at)})\\s+${NAME}`, ['item', 'word', 'node']],
    [`\\s+${ITEM}\\s+(${oneOf(ITEM_EVENT_FORMS.leave)})`, ['item', 'word']],
    [`\\s+${ITEM}\\s+(${oneOf(ITEM_EVENT_FORMS.copy)})\\s+${WORD}\\s+(->)\\s+${NAME}`, ['item', 'word', 'item', 'word', 'node']],
    [`\\s+${ITEM}${FROM}\\s+(${oneOf(ITEM_EVENT_FORMS.move)})\\s+${NAME}(?:\\s+(not)((?:\\s+${PART})+))?`, ['item', 'node', 'word', 'node', 'word', NODES]],
    [`\\s+${ITEM}${FROM}\\s+(${oneOf(ITEM_EVENT_FORMS.bounce)})\\s+${NAME}(?:\\s+(->)\\s+${NAME})?`, ['item', 'node', 'word', 'node', 'word', 'node']],
  ],
};

/** `%%` and `@name` at the start of a line, as the parser reads a script line, but not one with "%%{" (which keeps the diagram static). */
const start = (names: string) => `^(?!.*%%\\{)\\s*(%%)\\s*(@(?:${names}))(?=\\s|$)`;

/** The rules, tried in order on a line; the first that matches the whole line colours it. */
export const RULES: readonly Rule[] = [
  ...DIRECTIVES.flatMap((directive) =>
    FORMS[directive].map(([body, kinds]): Rule => ({
      match: `${start(directive)}${body}\\s*$`,
      captures: { 1: 'directive', 2: 'directive', ...Object.fromEntries(kinds.map((k, i) => [i + 3, k])) },
    })),
  ),
  // A directive followed by something the parser cannot read.
  { match: `${start(oneOf(DIRECTIVES))}(.*)$`, captures: { 1: 'directive', 2: 'directive', 3: 'comment' } },
  // Any other comment line, script-like or not (`%% memo`, `%% @todo`, `%%{init: …}%%`).
  { match: '^\\s*(%%.*)$', captures: { 1: 'comment' } },
];

const FRONT_MATTER = /^---\s*$/;

/** How many lines at the top are the front matter (`---` … `---`), which is YAML: none of them is a script line. */
export function frontMatterLines(lines: readonly string[]): number {
  if (!FRONT_MATTER.test(lines[0] ?? '')) return 0;
  const end = lines.findIndex((l, i) => i > 0 && FRONT_MATTER.test(l));
  return end < 0 ? lines.length : end + 1;
}

interface Compiled {
  re: RegExp;
  captures: Record<number, Kind | { re: RegExp; captures: Record<number, Kind> }[]>;
}

let compiled: Compiled[] | undefined;

function compile(): Compiled[] {
  compiled ??= RULES.map((rule) => ({
    re: new RegExp(rule.match, 'd'),
    captures: Object.fromEntries(Object.entries(rule.captures).map(([n, c]) => [n, typeof c === 'string' ? c : c.map((p) => ({ re: new RegExp(p.match, 'dg'), captures: p.captures }))])),
  }));
  return compiled;
}

function groupSpans(m: RegExpExecArray, captures: Record<number, Kind>, offset: number, out: Span[]): void {
  for (const [n, kind] of Object.entries(captures)) {
    const at = m.indices?.[Number(n)];
    if (at && at[1] > at[0]) out.push({ start: at[0] + offset, end: at[1] + offset, kind });
  }
}

/** The parts rules applied to `text`: at each place, the rule whose match starts first (the first listed on a tie), as TextMate applies them. */
function partSpans(text: string, offset: number, parts: { re: RegExp; captures: Record<number, Kind> }[], out: Span[]): void {
  let pos = 0;
  while (pos < text.length) {
    let best: { m: RegExpExecArray; captures: Record<number, Kind> } | null = null;
    for (const p of parts) {
      p.re.lastIndex = pos;
      const m = p.re.exec(text);
      if (m && (best === null || m.index < best.m.index)) best = { m, captures: p.captures };
    }
    if (!best) return;
    groupSpans(best.m, best.captures, offset, out);
    pos = best.m.index + Math.max(1, best.m[0].length);
  }
}

/**
 * The coloured parts of one line outside the front matter. A line that is not a comment line has none.
 * A script line longer than the parser reads is a mistake: only the last two rules, which colour the
 * directive and the rest as a comment, are tried on it.
 */
export function highlightLine(line: string): Span[] {
  if (!/^\s*%%/.test(line)) return [];
  const rules = compile();
  for (const rule of line.length > LIMITS.lineLength ? rules.slice(-2) : rules) {
    const m = rule.re.exec(line);
    if (!m) continue;
    const out: Span[] = [];
    for (const [n, capture] of Object.entries(rule.captures)) {
      if (typeof capture === 'string') {
        groupSpans(m, { [n]: capture }, 0, out);
        continue;
      }
      const at = m.indices?.[Number(n)];
      if (at) partSpans(line.slice(at[0], at[1]), at[0], capture, out);
    }
    return out.sort((a, b) => a.start - b.start);
  }
  return [];
}

/**
 * Which lines of a source are not coloured whatever they hold: those of the front matter, and those
 * inside a `data … { … }` block of an event model, which the parser does not read as script either.
 */
export function uncolouredLines(lines: readonly string[]): boolean[] {
  const front = frontMatterLines(lines);
  const data = dataBlockLines(lines);
  return lines.map((_, i) => i < front || data[i] === 'inside');
}

/** The coloured parts of each line of a source. */
export function highlightLines(lines: readonly string[]): Span[][] {
  const plain = uncolouredLines(lines);
  return lines.map((line, i) => (plain[i] ? [] : highlightLine(line)));
}

/** The scope of the front matter, inside which nothing is coloured. */
const FRONT_MATTER_SCOPE = 'meta.front-matter.mermaid-stepper';
/** The scope of a `data … { … }` block of an event model, inside which nothing is coloured. */
const DATA_BLOCK_SCOPE = 'meta.data-block.mermaid-stepper';

/** The TextMate scope of each kind. The site's highlighter themes give each the colour of its kind (script-colours.ts). */
export const SCOPES: Record<Kind, string> = {
  directive: 'keyword.control.directive.mermaid-stepper',
  item: 'variable.other.item.mermaid-stepper',
  node: 'variable.other.node.mermaid-stepper',
  word: 'keyword.operator.word.mermaid-stepper',
  value: 'constant.other.value.mermaid-stepper',
  name: 'entity.name.step.mermaid-stepper',
  text: 'string.unquoted.text.mermaid-stepper',
  comment: 'comment.line.mermaid-stepper',
};

interface TextMateCapture {
  name?: string;
  patterns?: { match: string; captures: Record<string, TextMateCapture> }[];
}

const tmCaptures = (captures: Record<number, Capture>): Record<string, TextMateCapture> =>
  Object.fromEntries(
    Object.entries(captures).map(([n, c]) => [
      n,
      typeof c === 'string' ? { name: SCOPES[c] } : { patterns: c.map((p) => ({ match: p.match, captures: tmCaptures(p.captures) })) },
    ]),
  );

/**
 * The rules as a TextMate grammar that Shiki injects into its Mermaid grammar (the scope of a ```mermaid
 * block), ahead of Mermaid's own rules: a script line takes these colours whatever the diagram type, and
 * the other lines keep Mermaid's. In the front matter, the rules do not apply, nor inside a `data … { … }`
 * block of an event model (from the line that starts with `eventmodeling` to the end of the block; the
 * highlighter of the code blocks has no grammar of its own for event models).
 */
export function scriptGrammar() {
  return {
    name: 'mermaid-stepper-script',
    scopeName: 'mermaid-stepper.script.injection',
    injectTo: ['markdown.mermaid.codeblock'],
    injectionSelector: `L:markdown.mermaid.codeblock -${FRONT_MATTER_SCOPE} -${DATA_BLOCK_SCOPE}`,
    repository: {},
    patterns: [
      { begin: '\\A---\\s*$', end: '^---\\s*$', name: FRONT_MATTER_SCOPE, patterns: [] },
      // The data blocks open and close as the parser reads them (dataBlockLines in src/script/parse.ts).
      {
        begin: '^\\s*eventmodeling(?=[\\s;]|$)',
        end: '(?!)',
        patterns: [{ begin: DATA_BLOCK.source, end: `(?=${DATA_BLOCK_END.source})`, name: DATA_BLOCK_SCOPE, patterns: [] }],
      },
      ...RULES.map((rule) => ({ match: rule.match, captures: tmCaptures(rule.captures) })),
    ],
  };
}

/** The rows of the key to the colours (ScriptColours.vue): samples of a kind, and what it is. */
export const KEY: { samples: [Kind, string][]; meaning: string }[] = [
  { samples: [['directive', '%% @step']], meaning: 'Directive, in bold' },
  { samples: [['item', 'A']], meaning: 'Item ID' },
  { samples: [['node', 'q'], ['node', '"Make tea"']], meaning: 'A node or another part: its ID, its text in quotes or its number' },
  { samples: [['word', '->'], ['word', 'not']], meaning: 'Arrow or event word' },
  { samples: [['value', '2'], ['value', 'play']], meaning: 'Number or other value' },
  { samples: [['name', 'Arrive'], ['text', 'joins the queue']], meaning: 'Text: the name of a step (in bold) and its caption, a title, a label' },
  { samples: [['comment', '%% memo']], meaning: 'A comment that is not part of the script, or what follows a directive when it cannot be read' },
];
