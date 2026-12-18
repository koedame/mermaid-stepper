import type { Mark, PartName, ScriptError, ScriptEvent } from './types.js';
import { LIMITS } from './types.js';
import { toNumber } from './options.js';
import type { ItemEventWord, NodeEventWord } from './vocabulary.js';
import { isOneOf, ITEM_EVENT_WORDS, NODE_EVENT_WORDS } from './vocabulary.js';
import { KINDS, type KindSyntax } from './kinds.js';
import { isMistake, Words, type NameMistake } from './parts.js';

/** First words that start an event about parts. They cannot be used as item IDs. */
export const RESERVED_ITEM_IDS: ReadonlySet<string> = new Set(NODE_EVENT_WORDS);

const MARKS: ReadonlySet<string> = new Set(['ok', 'ng', 'wait']);

type Parsed = ScriptEvent | ScriptError;

/** The syntax events are read with when none is given: a flowchart's. */
const FLOWCHART = KINDS[0] as KindSyntax;

function badDo(text: string, line: number | null, why: string): ScriptError {
  return { kind: 'bad-do', line, message: `@do ${text}: ${why}` };
}

function badValue(text: string, line: number | null, why: string): ScriptError {
  return { kind: 'bad-value', line, message: `@do ${text}: ${why}` };
}

function nameMistake(text: string, line: number | null, m: NameMistake): ScriptError {
  return { kind: m.kind, line, message: `@do ${text}: ${m.why}` };
}

/** The mistake for an event that uses items, in a kind of diagram where items cannot be used. */
export function noItems(kind: KindSyntax, line: number | null, what: string): ScriptError {
  return { kind: 'unsupported-event', line, message: `${what}: items cannot be used in ${kind.name}${kind.without?.later ? ' yet' : ''}; light its ${kind.numbered?.many ?? 'parts'} with focus, or bring them in with show` };
}

/**
 * Reads the text after `@do` into one event, or into the mistake that stops it. Words are
 * separated by whitespace; see the event table in the README for the forms. Parts are read as the
 * kind of diagram names them (`kind`, a flowchart's when left out).
 */
export function parseEvent(text: string, line: number | null, kind: KindSyntax = FLOWCHART): Parsed {
  const shown = text.trim().split(/\s+/).filter((w) => w !== '').join(' ');
  const words = new Words(text, kind);
  const head = words.word();
  if (head === undefined) return badDo(shown, line, 'nothing to do');
  if (isOneOf(NODE_EVENT_WORDS, head)) return nodeEvent(head, words, shown, line, kind);
  if (!kind.items) return noItems(kind, line, `@do ${shown}`);
  if (words.done()) return badDo(shown, line, 'nothing happens to the item');
  // A second word that is not an event word is the part the item appears at.
  const op = words.quoted() ? undefined : words.peek();
  if (!isOneOf(ITEM_EVENT_WORDS, op)) {
    const from = words.part(false);
    if (isMistake(from)) return nameMistake(shown, line, from);
    return route(head, from as PartName, words, shown, line);
  }
  words.word();
  return itemEvent(head, op, words, shown, line);
}

/** Reads one part name, or gives the mistake to return. */
function onePart(words: Words, shown: string, line: number | null, missing: string): PartName | ScriptError {
  const part = words.part(false);
  if (part === undefined) return badDo(shown, line, missing);
  if (isMistake(part)) return nameMistake(shown, line, part);
  return part;
}

const isErr = (v: PartName | ScriptError): v is ScriptError => typeof v === 'object';

/**
 * Reads the parts listed after `focus`, `spotlight`, `zoom`, `show`, `hide` or `@hide`. Each is named once, however
 * often it is written. Returns the mistake for the line instead when one cannot be read.
 */
export function partList(words: Words, report: (m: NameMistake) => ScriptError, tooMany: () => ScriptError): PartName[] | ScriptError {
  const parts: PartName[] = [];
  const seen = new Set<string>();
  for (let part = words.part(true); part !== undefined; part = words.part(true)) {
    if (isMistake(part)) return report(part);
    if (seen.has(part)) continue;
    seen.add(part);
    parts.push(part);
    if (parts.length > LIMITS.partsPerLine) return tooMany();
  }
  return parts;
}

/** The largest number `value` takes: written out in full, a number this large still has no exponent. */
export const MAX_VALUE = 1e15;

const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

/** The kinds `value` can be used in, as a sentence: "a pie chart, an XY chart and a radar chart". */
function valueKinds(): string {
  const names = KINDS.filter((k) => k.values).map((k) => k.name);
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Reads `value <part> <number> [series <n> | axis <axis>]`. */
function valueEvent(words: Words, shown: string, line: number | null, kind: KindSyntax): Parsed {
  const usage = `write "value <part> <number>${kind.values?.series ? ' [series <n>]' : kind.values?.axis ? ' axis <axis>' : ''}"`;
  const node = onePart(words, shown, line, usage);
  if (isErr(node)) return node;
  const number = words.word();
  if (number === undefined || !DECIMAL.test(number)) return badDo(shown, line, usage);
  const value = toNumber(number);
  let series = 1;
  let named: string | undefined;
  let axis: PartName | null = null;
  if (!words.done()) {
    const option = words.peek();
    if (option === 'axis' && kind.values?.axis) {
      words.word();
      const found = onePart(words, shown, line, usage);
      if (isErr(found)) return found;
      if (!words.done()) return badDo(shown, line, usage);
      axis = found;
    } else {
      if (option !== 'series') return badDo(shown, line, usage);
      words.word();
      named = words.word();
      if (named === undefined || !DECIMAL.test(named) || !words.done()) return badDo(shown, line, usage);
    }
  }
  if (!kind.values) {
    const why = kind.noValue ? `${kind.noValue}; only ${valueKinds()} can have a value changed` : `only ${valueKinds()} have values written in their source to change`;
    return { kind: 'unsupported-event', line, message: `@do ${shown}: "value" cannot be used in ${kind.name}: ${why}` };
  }
  if (kind.values.axis && axis === null) return badDo(shown, line, `${kind.name} gives a curve one value on each axis: write "value <curve> <number> axis <axis>"`);
  if (value === null || !Number.isFinite(value) || Math.abs(value) > MAX_VALUE) {
    return badValue(shown, line, `"${number}" is not a number from -${MAX_VALUE} to ${MAX_VALUE} (write it in full, without an exponent)`);
  }
  if (named !== undefined) {
    if (!kind.values.series) return badValue(shown, line, `${kind.name} has one series: leave "series" out`);
    const k = toNumber(named);
    if (k === null || !Number.isInteger(k) || k < 1 || k > LIMITS.series) return badValue(shown, line, `the series must be an integer from 1 to ${LIMITS.series}`);
    series = k;
  }
  return { type: 'value', node, value, series, axis, line };
}

/** Reads `busy x …`, `flag x …`, `note x …`, `focus x…`, `zoom x…`, `show x…`, `hide x…` and `value x …`. */
function nodeEvent(head: NodeEventWord, words: Words, shown: string, line: number | null, kind: KindSyntax): Parsed {
  switch (head) {
    case 'busy': {
      if (kind.without) return { kind: 'unsupported-event', line, message: `@do ${shown}: "busy" cannot be used in ${kind.name}: ${kind.without?.busy ?? ''}` };
      const node = onePart(words, shown, line, 'write "busy <node> [steps] [label]"');
      if (isErr(node)) return node;
      const [count, ...label] = words.rest();
      if (count !== undefined && toNumber(count) !== null) {
        const n = toNumber(count) as number;
        if (!Number.isInteger(n) || n < 1) return badValue(shown, line, 'the number of steps must be an integer of 1 or more');
        return { type: 'busy', node, steps: n, label: label.join(' '), line };
      }
      return { type: 'busy', node, steps: 1, label: [count, ...label].filter((w) => w !== undefined).join(' '), line };
    }
    case 'flag': {
      const node = onePart(words, shown, line, 'write "flag <node> [ok|ng|wait]"');
      if (isErr(node)) return node;
      const [mark, ...extra] = words.rest();
      if (extra.length > 0 || (mark !== undefined && !MARKS.has(mark))) {
        return badDo(shown, line, 'write "flag <node> [ok|ng|wait]"');
      }
      return { type: 'flag', node, mark: (mark ?? 'ng') as Mark, line };
    }
    case 'note': {
      const node = onePart(words, shown, line, 'write "note <node> <text>" or "note <node> -"');
      if (isErr(node)) return node;
      const rest = words.rest();
      if (rest.length === 0) return badDo(shown, line, 'write "note <node> <text>" or "note <node> -"');
      const value = rest.join(' ');
      return { type: 'note', node, text: value === '-' ? null : value, line };
    }
    case 'value':
      return valueEvent(words, shown, line, kind);
    case 'focus':
    case 'spotlight':
    case 'zoom':
    case 'show':
    case 'hide': {
      // `zoom -` goes back to the whole diagram; `-` is not a part name there, and nothing may follow it.
      if (head === 'zoom' && words.peek() === '-') {
        words.word();
        return words.done() ? { type: 'zoom', parts: [], line } : badDo(shown, line, 'write "zoom -" with nothing after the "-", or "zoom <part> [<part>…]"');
      }
      const parts = partList(words, (m) => nameMistake(shown, line, m), () => ({ kind: 'over-limit', line, message: `At most ${LIMITS.partsPerLine} parts can be named in one focus, spotlight, zoom, show, hide or @hide line` }));
      if (!Array.isArray(parts)) return parts;
      if (parts.includes('->') || parts.includes('~>')) {
        return badDo(shown, line, `"${head}" is the name of an event, so an item cannot be called "${head}": rename the item`);
      }
      const verb = head === 'focus' || head === 'spotlight' ? 'light' : head === 'zoom' ? 'zoom to (or write - to go back to the whole diagram)' : head;
      if (parts.length === 0) return badDo(shown, line, `"${head}" needs at least one part to ${verb}`);
      return { type: head, parts, line };
    }
  }
}

/** Reads what happens to `item` when the second word is an event word. */
function itemEvent(item: string, op: ItemEventWord, words: Words, shown: string, line: number | null): Parsed {
  switch (op) {
    case '=': {
      const args = words.rest();
      if (args.length === 0) return badDo(shown, line, 'write "<item> = <text>"');
      return { type: 'label', item, text: args.join(' '), line };
    }
    case 'ok':
    case 'ng':
    case 'wait':
    case 'clear': {
      const args = words.rest();
      if (args.length > 0) return badDo(shown, line, `unexpected "${args.join(' ')}" after "${op}"`);
      return { type: 'mark', item, mark: op === 'clear' ? null : op, line };
    }
    case 'tone': {
      const args = words.rest();
      if (args.length !== 1) return badDo(shown, line, 'write "<item> tone <1-6>"');
      const n = toNumber(args[0] as string);
      if (n === null || !Number.isInteger(n) || n < 1 || n > 6) return badValue(shown, line, 'tone must be an integer from 1 to 6');
      return { type: 'tone', item, tone: n, line };
    }
    case 'at': {
      const node = onePart(words, shown, line, 'write "<item> at <node>"');
      if (isErr(node)) return node;
      if (!words.done()) return badDo(shown, line, 'write "<item> at <node>"');
      return { type: 'at', item, node, line };
    }
    case 'end':
    case 'lost': {
      const args = words.rest();
      if (args.length > 0) return badDo(shown, line, `unexpected "${args.join(' ')}" after "${op}"`);
      return { type: op, item, line };
    }
    case 'copy': {
      const as = words.word();
      const arrow = words.word();
      const usage = 'write "<item> copy <new item> -> <node>"';
      if (as === undefined || arrow !== '->') return badDo(shown, line, usage);
      const to = onePart(words, shown, line, usage);
      if (isErr(to)) return to;
      if (!words.done()) return badDo(shown, line, usage);
      if (RESERVED_ITEM_IDS.has(as)) return badValue(shown, line, `"${as}" cannot be an item ID`);
      return { type: 'copy', item, as, to, line };
    }
    case '->':
    case '~>':
      return route(item, null, words, shown, line, op);
  }
}

/** Reads `-> y [not z…]`, `~> y` and `~> y -> z`, after an optional start node. */
function route(item: string, from: PartName | null, words: Words, shown: string, line: number | null, read?: '->' | '~>'): Parsed {
  const usage = 'write "<item> [<from>] -> <node>" or "<item> [<from>] ~> <node>"';
  const arrow = read ?? (words.quoted() ? undefined : words.word());
  if (arrow !== '->' && arrow !== '~>') return badDo(shown, line, usage);
  const target = words.part(false);
  if (target === undefined) return badDo(shown, line, usage);
  if (isMistake(target)) return nameMistake(shown, line, target);
  if (arrow === '->') {
    if (words.done()) return { type: 'move', item, from, to: target, not: [], line };
    if (words.peek() === 'not') {
      words.word();
      const not: PartName[] = [];
      for (let x = words.part(false); x !== undefined; x = words.part(false)) {
        if (isMistake(x)) return nameMistake(shown, line, x);
        if (!not.includes(x)) not.push(x);
      }
      if (not.length > 0) {
        if (not.length > LIMITS.untaken) {
          return { kind: 'over-limit', line, message: `A path choice can list at most ${LIMITS.untaken} different paths not taken` };
        }
        return { type: 'move', item, from, to: target, not, line };
      }
      return badDo(shown, line, 'unexpected "not"');
    }
    return badDo(shown, line, `unexpected "${words.rest().join(' ')}"`);
  }
  if (words.done()) return { type: 'bounce', item, from, via: target, to: null, line };
  if (words.peek() === '->') {
    words.word();
    const to = words.part(false);
    if (to !== undefined && isMistake(to)) return nameMistake(shown, line, to);
    if (to !== undefined && words.done()) return { type: 'bounce', item, from, via: target, to, line };
    return badDo(shown, line, `unexpected "-> ${[to ?? '', ...words.rest()].join(' ').trim()}"`);
  }
  return badDo(shown, line, `unexpected "${words.rest().join(' ')}"`);
}

export function isError(value: Parsed): value is ScriptError {
  return 'kind' in value;
}
