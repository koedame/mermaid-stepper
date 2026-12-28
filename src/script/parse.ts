import { LIMITS } from './types.js';
import type {
  DiagramKind,
  Direction,
  HiddenParts,
  ItemDecl,
  LegendText,
  NodeValue,
  Options,
  ParseResult,
  Script,
  ScriptError,
  ScriptEvent,
  Step,
} from './types.js';
import { isOptionName, optionRange, readOption, toNumber } from './options.js';
import { isError, noItems, parseEvent, partList, RESERVED_ITEM_IDS } from './event.js';
import { buildTimeline } from './timeline.js';
import { Budget, eventItems } from './budget.js';
import { DIRECTIVES, EFFECTS, isOneOf } from './vocabulary.js';
import { COLON_WORDS, KIND_WORDS, KINDS, kindOfWord, syntaxOf, type KindSyntax } from './kinds.js';
import { isMistake, Words, type NameMistake } from './parts.js';
import { dropBackground } from './background.js';
import { diagramLines, frontMatterEnd, frontMatterIndent, withoutDescriptions, type SourceLine } from './preprocess.js';

/**
 * A line that is a script directive: `%% @word rest`, indented or not. The `s` flag lets the rest
 * hold U+2028 and U+2029, which Mermaid keeps inside a comment line; without it the match fails
 * and backtracks over the whole line.
 */
const DIRECTIVE_LINE = /^\s*%%\s*@(\S*)(.*)$/s;
const COMMENT_LINE = /^\s*%%/;
const HAS_SCRIPT = /%%\s*@/;

/** Splits source text into lines the way Mermaid sees them (CRLF and CR become LF). */
export function splitLines(source: string): string[] {
  return source.replace(/\r\n?/g, '\n').split('\n');
}

/** True when the source has any `%% @`: it may be a scripted diagram, and `parse` tells. */
export function hasScript(source: string): boolean {
  return HAS_SCRIPT.test(source);
}

const TRAILING_WORD = /%%\s*@(\S*)/;

function unknownDirective(word: string, line: number): ScriptError {
  return { kind: 'unknown-directive', line, message: word === '' ? 'Write a directive name after "@"' : `Unknown directive "@${word}"` };
}

/**
 * A diagram is scripted when some `%% @word` (on a line of its own or after diagram code)
 * names a directive. Comments such as `%% @todo` alone leave it a plain diagram; their words
 * are returned so that `parse` can still list them.
 */
function scriptWords(lines: string[]): { scripted: boolean; unknown: ScriptError[] } {
  const unknown: ScriptError[] = [];
  let scripted = false;
  const frontMatter = frontMatterEnd(lines);
  const indent = frontMatterIndent(lines) ?? '';
  lines.forEach((text, i) => {
    // In the front matter, only a script line at the start of a line is taken as one (and listed as a mistake).
    if (i <= frontMatter && !breaksYaml(text, indent)) return;
    const word = (DIRECTIVE_LINE.exec(text) ?? (COMMENT_LINE.test(text) ? null : TRAILING_WORD.exec(text)))?.[1];
    if (word === undefined) return;
    if (isOneOf(DIRECTIVES, word)) scripted = true;
    else unknown.push(unknownDirective(word, i + 1));
  });
  return { scripted, unknown };
}

/**
 * Reads the script out of a Mermaid source. Never throws: anything it cannot read becomes
 * an entry in `errors`. Returns `{ script: null, errors: [] }` for a source without `%% @`,
 * and `script: null` with the unknown words for one whose `%% @` words are no directives.
 */
export function parse(source: string): ParseResult {
  if (typeof source !== 'string' || !hasScript(source)) return { script: null, errors: [] };
  if (source.length > LIMITS.sourceLength) {
    return {
      script: null,
      errors: [{
        kind: 'over-limit',
        line: null,
        message: `The source is ${source.length} characters long; at most ${LIMITS.sourceLength} can be animated`,
      }],
    };
  }
  const lines = splitLines(source);
  const words = scriptWords(lines);
  if (!words.scripted) return { script: null, errors: words.unknown };
  const errors = lint(lines);
  if (frontMatterIndent(lines) !== null && frontMatterEnd(lines) < 0) {
    errors.push({ kind: 'unsupported-diagram', line: 1, message: 'The front matter that starts here has no closing "---" line indented as the opening one, with the diagram after it, so Mermaid cannot read the diagram' });
    return { script: null, errors: sortErrors(errors) };
  }
  const header = readHeader(lines);
  if (header.kind === null) {
    errors.push({
      kind: 'unsupported-diagram',
      line: null,
      message: header.word === ''
        ? 'No diagram is left once the front matter, "%%{…}%%" directives and comments are taken out (a "%%{" with no "}%%" takes the rest of the source)'
        : `"${header.word}" diagrams cannot be animated; only ${KIND_NAMES} can`,
    });
    return { script: null, errors: sortErrors(errors) };
  }
  const reader = new Reader(syntaxOf(header.kind), header.direction, errors);
  const frontMatter = frontMatterEnd(lines);
  lines.forEach((text, i) => {
    if (i > frontMatter) reader.read(text, i + 1);
  });
  const finished = reader.finish();
  const doubt = numberDoubt(header.kind, lines, header.line + 1);
  const read = dropBackground(doubt === null ? finished : dropNumbers(finished, doubt, errors), lines.slice(header.line + 1), errors);
  const timeline = buildTimeline(read);
  errors.push(...timeline.errors);
  return { script: timeline.script, errors: sortErrors(errors) };
}

export function sortErrors(errors: ScriptError[]): ScriptError[] {
  return errors
    .map((e, i) => ({ e, i }))
    .sort((a, b) => (a.e.line ?? Infinity) - (b.e.line ?? Infinity) || a.i - b.i)
    .map(({ e }) => e);
}

/** A script line at the start of a line, which Mermaid cannot read as YAML. */
const FRONT_MATTER_SCRIPT = /^%%\s*@/;

/** Whether a line of the front matter is a script line in the YAML Mermaid reads: the indentation of the opening "---" is taken off each line that has it. */
function breaksYaml(text: string, indent: string): boolean {
  return FRONT_MATTER_SCRIPT.test(text.startsWith(indent) ? text.slice(indent.length) : text);
}

/**
 * Finds the ways of writing comments that break Mermaid or make it change the diagram without a
 * word. They are looked for on every line, not only on script lines.
 */
function lint(lines: string[]): ScriptError[] {
  const errors: ScriptError[] = [];
  const frontMatter = frontMatterEnd(lines);
  const indent = frontMatterIndent(lines) ?? '';
  const header = readHeader(lines);
  // An event modeling diagram: Mermaid 12 draws the lines inside a `data … { … }` block, comments too.
  const dataBlocks = header.word === 'eventmodeling';
  const agentflow = header.kind === 'agentflow';
  const inDirective = directiveLines(lines, frontMatter + 1);
  let inData = false;
  lines.forEach((text, i) => {
    if (dataBlocks && i > frontMatter) {
      if (!inData && !COMMENT_LINE.test(text) && DATA_BLOCK.test(text)) {
        inData = true;
        return;
      }
      if (inData && /^\s*\}/.test(text)) inData = false;
      else if (inData && DIRECTIVE_LINE.test(text)) {
        errors.push({ kind: 'script-in-data', line: i + 1, message: 'Mermaid 12 draws every line inside a "data { … }" block of an event modeling diagram, comments too, so this script line would show in the box; move it out of the block' });
        return;
      }
    }
    const line = i + 1;
    if (inDirective[i] && DIRECTIVE_LINE.test(text)) {
      errors.push({ kind: 'script-in-directive', line, message: 'Mermaid drops a directive that has several lines ("%%{" … "}%%") without a word when a script line is in it, and draws the diagram without its settings, or fails to draw it; move this script line out of the directive' });
    } else if (/^[^\S\n]*%%$/.test(text)) {
      errors.push({ kind: 'bare-comment', line, message: 'Mermaid reads a line with only "%%" as diagram code in some diagrams (a node called "%%" in a flowchart, a failure in an ER diagram); write some text after it or remove it' });
    } else if (i <= frontMatter) {
      // YAML, not script: "%% @" in a comment, a quoted value or an indented line is text Mermaid can read.
      if (breaksYaml(text, indent)) {
        errors.push({ kind: 'script-in-front-matter', line, message: 'Mermaid reads the front matter as YAML and cannot read a line that starts with "%%"; move the script line below the closing "---"' });
      }
    } else if (agentflow && AGENTFLOW_UNSPACED.test(text)) {
      errors.push({ kind: 'script-without-space', line, message: 'Mermaid 12 cannot read a line that starts with "%%@" in an agentflow, and does not draw the diagram; write "%% @", with a space after "%%"' });
    } else if (DIRECTIVE_LINE.test(text)) {
      if (text.includes('%%{')) {
        errors.push({ kind: 'directive-in-script', line, message: 'Mermaid reads "%%{" as a directive even inside a comment; remove it from the script line' });
      }
    } else if (!COMMENT_LINE.test(text) && HAS_SCRIPT.test(text)) {
      errors.push({ kind: 'trailing-script', line, message: 'A script must be on a line of its own; move "%% @…" to a new line' });
    }
  });
  return errors;
}

/** A line that starts with `%%@`, with no space or indentation before it, which Mermaid 12 cannot read in an agentflow. */
const AGENTFLOW_UNSPACED = /^%%@/;

/**
 * For each line, whether it is inside a directive that has several lines, as Mermaid reads it: after
 * the line that has `%%{` and before the first line after it that has `}%%`, which must exist
 * (a directive that nothing closes is not looked into). Mermaid drops such a directive when a script
 * line is in it. The line that opens it and the line that closes it are not inside.
 */
function directiveLines(lines: string[], from: number): boolean[] {
  const inside = lines.map(() => false);
  for (let i = from; i < lines.length; i++) {
    const open = (lines[i] ?? '').indexOf('%%{');
    if (open < 0 || (lines[i] ?? '').indexOf('}%%', open) >= 0) continue;
    // From the next line on, not from the top: a search from the top for each directive takes time with the square of the source.
    let close = -1;
    for (let k = i + 1; k < lines.length && close < 0; k++) if ((lines[k] ?? '').includes('}%%')) close = k;
    if (close < 0) break;
    for (let k = i + 1; k < close; k++) inside[k] = true;
    i = close;
  }
  return inside;
}

/** A line that opens a `data … {` block of an event modeling diagram, its lines on the lines after it. */
const DATA_BLOCK = /^\s*data\b[^{]*\{\s*$/;

interface Header {
  kind: DiagramKind | null;
  direction: Direction;
  word: string;
  /** The index of the line with the first word. */
  line: number;
}

/** A first word as a pattern: each letter in both cases where Mermaid takes the word in any case. */
function wordPattern(word: string): string {
  return kindOfWord(word)?.anyCase ? word.replace(/[a-z]/gi, (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`) : word;
}

/** The first words of the kinds that can be animated, longest first, so that `stateDiagram-v2` is not read as `stateDiagram`. They are letters, digits and "-", which a pattern takes as they are. */
const KIND = new RegExp(`^(${[...KIND_WORDS].sort((a, b) => b.length - a.length).map((w) => (COLON_WORDS.includes(w) ? `${wordPattern(w)}(?=[\\s;:]|$)` : `${wordPattern(w)}(?=[\\s;]|$)`)).join('|')})[^\\S\\n]*(TB|TD|BT|LR|RL)?`);
const DIRECTION = /^direction\s+(TB|TD|BT|LR|RL)\b/;
/** The kinds named in the mistake for a diagram that cannot be animated. */
const KIND_NAMES = KINDS.map((k) => k.words.join(' / ')).join(', ');

function toDirection(word: string | undefined): Direction | null {
  if (word === undefined) return null;
  return word === 'TD' ? 'TB' : (word as Direction);
}

/** The first word of the diagram's first line (after any front matter, directives and comments). */
export function diagramWord(source: string): string {
  return readHeader(splitLines(source)).word;
}

/**
 * Reads the diagram type and direction from the first line Mermaid reads as the diagram: what is
 * left after the front matter, the directives (`%%{…}%%`, which may share a line with it), comments
 * and blank lines.
 */
function readHeader(lines: string[]): Header {
  const body = diagramLines(lines);
  let at = 0;
  for (; at < body.length; at++) {
    const t = (body[at] as SourceLine).text.trim();
    // A "%%{" with no word after it is no directive to Mermaid, which cannot draw what follows; the
    // lines up to "}%%" are passed over, so that the mistake listed is the one about that line.
    if (t.startsWith('%%{') && !t.includes('}%%')) {
      while (at < body.length && !(body[at] as SourceLine).text.includes('}%%')) at++;
      continue;
    }
    if (t !== '' && !t.startsWith('%%')) break;
  }
  const head = body[at];
  const first = head?.text.trim() ?? '';
  const i = head ? head.line - 1 : lines.length;
  const m = KIND.exec(first);
  const syntax = m ? kindOfWord(m[1] as string) : undefined;
  if (!m || !syntax) return { kind: null, direction: 'TB', word: first.split(/\s+/)[0] ?? '', line: i };
  let direction = syntax.direction === 'none' ? null : toDirection(m[2]);
  if (direction === null && syntax.direction === 'lines') direction = topLevelDirection(syntax.kind, body.slice(at + 1));
  return { kind: syntax.kind, direction: direction ?? syntax.fallback, word: m[1] as string, line: i };
}

/**
 * Why the numbers of a drawing will not be those of the order its source writes its parts in,
 * read from the source, with what to name the parts by instead, or `null`: a timeline with time
 * points written before its first section, which Mermaid does not draw. (A Gantt chart is told by
 * its drawing: its tasks are matched with the source by their IDs, and `#n` cannot be used where
 * tasks share rows or the drawing does not match the source.)
 */
function numberDoubt(kind: DiagramKind, lines: string[], from: number): string | null {
  if (kind !== 'timeline') return null;
  const body = lines.slice(from).map((l) => l.trim()).filter((t) => t !== '' && !t.startsWith('%%'));
  let points = 0;
  for (const t of body) {
    if (t.startsWith(':') || /^(title|accTitle|accDescr)\b/.test(t)) continue;
    if (/^section\b/.test(t)) return points > 0 ? 'Mermaid does not draw the time points written before the first section, so the numbers would not match the order they are written in; name it by its text in quotes' : null;
    points++;
  }
  return null;
}

/**
 * Leaves out of `script` (a step pushed onto a diagram already drawn) the directives and events that
 * name a part by number, with a mistake for each, where the source of the diagram says the numbers
 * cannot be trusted: as `parse` does for the script written in the source.
 */
export function dropUnavailableNumbers(source: string, script: Script, errors: ScriptError[]): Script {
  const lines = splitLines(source);
  const header = readHeader(lines);
  const doubt = header.kind === null ? null : numberDoubt(header.kind, lines, header.line + 1);
  return doubt === null ? script : dropNumbers(script, doubt, errors);
}

/** Leaves out the directives and events that name a part by number, with a mistake for each, when the numbers cannot be trusted. */
function dropNumbers(script: Script, why: string, errors: ScriptError[]): Script {
  const numbered = (name: string) => /^#\d/.test(name);
  const fail = (line: number | null, what: string, name: string) => {
    errors.push({ kind: 'number-unavailable', line, message: `${what} "${name}" cannot be used: ${why}` });
  };
  const names = (e: ScriptEvent): string[] => {
    switch (e.type) {
      case 'move': return [...(e.from === null ? [] : [e.from]), e.to, ...e.not];
      case 'bounce': return [...(e.from === null ? [] : [e.from]), e.via, ...(e.to === null ? [] : [e.to])];
      case 'at': case 'busy': case 'flag': case 'note': return [e.node];
      case 'copy': return [e.to];
      case 'focus': case 'spotlight': case 'zoom': case 'show': case 'hide': return e.parts;
      case 'value': return e.axis === null ? [e.node] : [e.node, e.axis];
      default: return [];
    }
  };
  const keep = <T>(list: T[], of: (x: T) => string[], line: (x: T) => number | null, what: string): T[] => list.filter((x) => {
    const bad = of(x).find(numbered);
    if (bad !== undefined) fail(line(x), what, bad);
    return bad === undefined;
  });
  return {
    ...script,
    caps: keep(script.caps, (c) => [c.node], (c) => c.line, '@cap'),
    notes: keep(script.notes, (n) => [n.node], (n) => n.line, '@note'),
    hidden: keep(script.hidden, (h) => h.parts, (h) => h.line, '@hide'),
    items: script.items.map((d) => {
      if (d.at === null || !numbered(d.at)) return d;
      fail(d.line, `"at" of @item ${d.id}:`, d.at);
      return { ...d, at: null };
    }),
    steps: script.steps.map((s) => ({ ...s, events: keep(s.events, names, (e) => e.line, '@do') })),
  };
}

/**
 * The last `direction` line outside `{` … `}` blocks (composite states, classes, entities), which
 * Mermaid lays the whole diagram out by. Inside a composite state, a direction turns only that
 * state. Diagrams whose direction is written after their first word are not read this way:
 * Mermaid ignores such a line at the top of a flowchart and applies it only to the subgraph it is in.
 */
function topLevelDirection(kind: DiagramKind, body: SourceLine[]): Direction | null {
  const blocks: Blocks = { open: [], quote: '' };
  let found: Direction | null = null;
  let note = false;
  for (const line of withoutDescriptions(body)) {
    const t = line.text.trim();
    if (note) {
      note = !END_NOTE.test(t);
      continue;
    }
    if (blocks.quote === '') {
      if (t.startsWith('%%') || ACCESSIBLE_TEXT.test(t)) continue;
      if (kind === 'stateDiagram' && NOTE_BLOCK.test(t)) {
        note = true;
        continue;
      }
      if ((kind === 'stateDiagram' || kind === 'classDiagram') && !blocks.open.at(-1) && INTERACTION.test(t)) continue;
      if (blocks.open.length === 0) found = toDirection(DIRECTION.exec(t)?.[1]) ?? found;
    }
    readBlocks(kind, t, blocks);
  }
  return found;
}

/** A line whose text, braces too, is read out to those who cannot see the diagram. */
const ACCESSIBLE_TEXT = /^acc(?:Title|Descr)\s*:/;
/** The first and last lines of a note written over several lines in a state diagram. */
const NOTE_BLOCK = /^note\s+(?:left|right)\s+of\s+[^:\n\s-]+(?![^:\n\s-])(?!\s*:[^:])/i;
const END_NOTE = /^end note\b/i;
/** A line that gives a node a link or a callback: what it holds opens no block. */
const INTERACTION = /^(?:click|callback|link)\s/;
/** The ends of an ER relationship that are written with a brace (`}o--`, `||--o{`): they open no block. */
const ER_BRACE_END = /\}[o|](?=\s*(?:--|\.\.|\.-|-\.|to\b|optionally to\b))|(--|\.\.|\.-|-\.|\bto\s)(\s*)[o|]\{/gi;
const CLASS_BLOCK = /^\s*class\s/;

/** Where a line starts: the blocks it is in (for each, whether it is the body of a class) and the quote still open. */
interface Blocks {
  open: boolean[];
  quote: string;
}

/**
 * Follows the `{` and `}` of a line that open and close blocks. Braces are text in quotes and, in a
 * class diagram, backquotes, which may close on a later line (not in the body of a class), in a
 * comment, and in the label after ":" of a state diagram or, outside its body, of a class diagram.
 */
function readBlocks(kind: DiagramKind, text: string, blocks: Blocks): void {
  const { open } = blocks;
  const line = kind === 'erDiagram' ? text.replace(ER_BRACE_END, '$1$2') : text;
  let quote = blocks.quote;
  blocks.quote = '';
  let statement = 0;
  for (let k = 0; k < line.length; k++) {
    const c = line[k];
    if (quote !== '') {
      if (c === quote) quote = '';
    } else if (c === '"' || (c === '`' && kind === 'classDiagram')) quote = c;
    else if ((c === '%' && line[k + 1] === '%') || (c === '#' && kind === 'stateDiagram')) return;
    else if (c === '{' || c === '}') {
      if (c === '{') open.push(CLASS_BLOCK.test(line.slice(statement, k)));
      else open.pop();
      statement = k + 1;
    } else if (c === ';') statement = k + 1;
    else if (c === ':' && (kind === 'stateDiagram' || (kind === 'classDiagram' && !open[open.length - 1]))) {
      if (line[k + 1] === ':') {
        while (line[k + 1] === ':') k++;
      } else {
        const end = line.indexOf(';', k);
        if (end < 0) return;
        k = end;
        statement = end + 1;
      }
    }
  }
  if (!open.at(-1)) blocks.quote = quote;
}

/** Reads directive lines one at a time and keeps count of the size limits. */
class Reader {
  private title: string | null = null;
  private claim: string | null = null;
  private readonly items: ItemDecl[] = [];
  private readonly caps: NodeValue<number>[] = [];
  private readonly notes: NodeValue<string>[] = [];
  private readonly hidden: HiddenParts[] = [];
  private readonly legend: LegendText[] = [];
  private readonly options: Partial<Options> = {};
  private readonly steps: Step[] = [];
  private readonly budget = new Budget();
  private current: Step | null = null;
  private beat: string | null = null;
  private group = 0;
  private stopped = false;
  /** Free places from `@cap` so far. */
  private places = 0;
  /** The steps that give a part a value so far. */
  private readonly valueSteps = new Set<Step>();

  constructor(
    private readonly syntax: KindSyntax,
    private readonly direction: Direction,
    private readonly errors: ScriptError[],
  ) {}

  finish(): Script {
    return {
      kind: this.syntax.kind,
      direction: this.direction,
      title: this.title,
      claim: this.claim,
      items: this.items,
      caps: this.caps,
      notes: this.notes,
      hidden: this.hidden,
      legend: this.legend,
      options: this.options,
      steps: this.steps,
    };
  }

  read(text: string, line: number): void {
    if (this.stopped) return;
    const m = DIRECTIVE_LINE.exec(text);
    if (!m) return;
    if (text.length > LIMITS.lineLength) {
      return this.overLimit(line, `A script line can have at most ${LIMITS.lineLength} characters; the diagram is left static`);
    }
    const word = m[1] as string;
    const body = (m[2] as string).trim();
    if (!isOneOf(DIRECTIVES, word)) {
      this.errors.push(unknownDirective(word, line));
      return;
    }
    switch (word) {
      case 'title': this.title = body; break;
      case 'claim': this.claim = body; break;
      case 'item': this.readItem(body, line); break;
      case 'cap': this.readCap(body, line); break;
      case 'note': this.readNote(body, line); break;
      case 'hide': this.readHide(body, line); break;
      case 'legend': this.readLegend(body, line); break;
      case 'option': this.readOption(body, line); break;
      case 'beat': this.beat = body; break;
      case 'step': this.readStep(body, line); break;
      case 'dur': this.readDur(body, line); break;
      case 'do': this.readDo(body, line); break;
      default: {
        // Every word in DIRECTIVES needs a case above.
        const _unhandled: never = word;
      }
    }
  }

  private error(kind: ScriptError['kind'], line: number | null, message: string): void {
    this.errors.push({ kind, line, message });
  }

  private overLimit(line: number, message: string): void {
    this.error('over-limit', line, message);
    this.stopped = true;
  }

  /** Counts what a directive uses. Returns `false` (and stops reading) when it goes over a limit. */
  private count(over: string | null, line: number): boolean {
    if (over === null) return true;
    this.overLimit(line, `The script has ${over}; the diagram is left static`);
    return false;
  }

  /** A mistake in a part name of a directive. Directives give `bad-value` where events give `bad-do`. */
  private nameError(directive: string, line: number, m: NameMistake): void {
    this.error(m.kind === 'bad-do' ? 'bad-value' : m.kind, line, `${directive}: ${m.why}`);
  }

  private readItem(body: string, line: number): void {
    if (!this.syntax.items) return void this.errors.push(noItems(this.syntax, line, '@item'));
    const words = new Words(body, this.syntax);
    const id = words.word();
    if (id === undefined) return this.error('bad-value', line, 'Write an item ID after "@item"');
    if (RESERVED_ITEM_IDS.has(id)) return this.error('bad-value', line, `"${id}" cannot be an item ID`);
    const decl: ItemDecl = { id, label: null, tone: null, at: null, width: null, line };
    const label: string[] = [];
    for (let w = words.peek(); w !== undefined; w = words.peek()) {
      const kv = /^(tone|at|w)=(.*)$/s.exec(w);
      if (!kv) {
        label.push(words.word() as string);
        continue;
      }
      const value = kv[2] as string;
      if (kv[1] === 'at') {
        if (value === '') return this.error('bad-value', line, 'Write a node ID after "at="');
        const at = words.part(false, 'at=');
        if (isMistake(at)) return this.nameError(`@item ${id}`, line, at);
        decl.at = at as string;
        continue;
      }
      words.word();
      if (kv[1] === 'tone') {
        const n = toNumber(value);
        if (n === null || !Number.isInteger(n) || n < 1 || n > 6) return this.error('bad-value', line, 'tone must be an integer from 1 to 6');
        decl.tone = n;
      } else {
        const n = toNumber(value);
        if (n === null || n < 24 || n > 240) return this.error('bad-value', line, 'w must be a number from 24 to 240');
        decl.width = n;
      }
    }
    if (label.length > 0) decl.label = label.join(' ');
    if (!this.count(this.budget.take([id], []), line)) return;
    this.items.push(decl);
  }

  private readCap(body: string, line: number): void {
    if (!this.syntax.items) return void this.errors.push(noItems(this.syntax, line, '@cap'));
    if (this.syntax.without?.cap) return this.error('unsupported-event', line, `@cap cannot be used in ${this.syntax.name}: ${this.syntax.without.cap}`);
    const words = new Words(body, this.syntax);
    const node = words.part(false);
    if (node === undefined) return this.error('bad-value', line, 'Write "@cap <node> <count>"');
    if (isMistake(node)) return this.nameError('@cap', line, node);
    const [count, ...extra] = words.rest();
    const n = count === undefined ? 1 : toNumber(count);
    if (extra.length > 0 || n === null || !Number.isInteger(n) || n < 1 || n > 50) {
      return this.error('bad-value', line, 'The count after "@cap <node>" must be an integer from 1 to 50');
    }
    // Given again for the same node, the later line replaces the earlier one, and only its count is added up.
    const earlier = this.caps.findIndex((c) => c.node === node);
    const before = earlier < 0 ? 0 : (this.caps[earlier] as NodeValue<number>).value;
    if (this.places - before + n > LIMITS.places) {
      return this.overLimit(line, `More than ${LIMITS.places} free places from "@cap" in all; the diagram is left static`);
    }
    this.places += n - before;
    if (earlier >= 0) this.caps.splice(earlier, 1);
    this.caps.push({ node, value: n, line });
  }

  private readNote(body: string, line: number): void {
    const words = new Words(body, this.syntax);
    const node = words.part(false);
    if (node === undefined) return this.error('bad-value', line, 'Write "@note <node> <text>"');
    if (isMistake(node)) return this.nameError('@note', line, node);
    if (!this.count(this.budget.take([], [node]), line)) return;
    this.notes.push({ node, value: words.remainder(), line });
  }

  private readHide(body: string, line: number): void {
    const parts = partList(
      new Words(body, this.syntax),
      (m) => ({ kind: m.kind === 'bad-do' ? 'bad-value' : m.kind, line, message: `@hide: ${m.why}` }),
      () => ({ kind: 'over-limit', line, message: `At most ${LIMITS.partsPerLine} parts can be named in one focus, spotlight, zoom, show, hide or @hide line` }),
    );
    if (!Array.isArray(parts)) {
      if (parts.kind === 'over-limit') return this.overLimit(line, `${parts.message}; the diagram is left static`);
      return void this.errors.push(parts);
    }
    if (parts.length === 0) return this.error('bad-value', line, 'Write the parts to hide from the start after "@hide"');
    this.hidden.push({ parts, line });
  }

  private readLegend(body: string, line: number): void {
    const m = /^(\S+)\s*(.*)$/s.exec(body);
    const effect = m?.[1];
    const text = m?.[2] ?? '';
    if (!isOneOf(EFFECTS, effect)) {
      return this.error('bad-value', line, `"@legend" takes one of: ${EFFECTS.join(', ')}`);
    }
    if (text === '') return this.error('bad-value', line, `Write the text for "${effect}", or "off" to hide it`);
    this.legend.push({ effect, text: text === 'off' ? null : text, line });
  }

  private readOption(body: string, line: number): void {
    const [name, value, ...extra] = body.split(/\s+/).filter((w) => w !== '');
    if (name === undefined || !isOptionName(name)) {
      return this.error('bad-value', line, `Unknown option "${name ?? ''}"`);
    }
    const read = value === undefined || extra.length > 0 ? undefined : readOption(name, value);
    if (read === undefined) {
      return this.error('bad-value', line, `Option "${name}" takes ${optionRange(name)}; the default is used`);
    }
    (this.options as Record<string, unknown>)[name] = read;
  }

  private readStep(body: string, line: number): void {
    if (this.steps.length >= LIMITS.steps) {
      return this.overLimit(line, `More than ${LIMITS.steps} steps; the diagram is left static`);
    }
    const cut = body.search(/[:：]/);
    const name = (cut < 0 ? body : body.slice(0, cut)).trim();
    const caption = cut < 0 ? '' : body.slice(cut + 1).trim();
    if (this.group === 0 || (this.beat !== null && this.steps.length > 0)) this.group++;
    const step: Step = { name, caption, dur: 1, beat: this.beat, group: this.group, line, events: [] };
    this.beat = null;
    this.steps.push(step);
    this.current = step;
  }

  private readDur(body: string, line: number): void {
    if (!this.current) return this.error('do-before-step', line, '"@dur" must come after a "@step"');
    const n = toNumber(body);
    if (n === null || n <= 0 || n > 20) return this.error('bad-value', line, '"@dur" takes a number greater than 0 and up to 20');
    this.current.dur = n;
  }

  private readDo(body: string, line: number): void {
    if (!this.current) return this.error('do-before-step', line, '"@do" must come after a "@step"');
    const event = parseEvent(body, line, this.syntax);
    if (isError(event)) {
      if (event.kind === 'over-limit') return this.overLimit(line, `${event.message}; the diagram is left static`);
      this.errors.push(event);
      return;
    }
    if (this.current.events.length >= LIMITS.eventsPerStep) {
      return this.overLimit(line, `More than ${LIMITS.eventsPerStep} "@do" lines in one step; the diagram is left static`);
    }
    if (!this.count(this.budget.takeEvents([event]), line)) return;
    if (event.type === 'value' && !this.valueSteps.has(this.current)) {
      if (this.valueSteps.size >= LIMITS.valueSteps) return this.overLimit(line, `More than ${LIMITS.valueSteps} steps give a value; the diagram is left static`);
      this.valueSteps.add(this.current);
    }
    this.current.events.push(event);
  }
}

export { eventItems };
