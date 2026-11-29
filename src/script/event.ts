import type { Mark, ScriptError, ScriptEvent } from './types.js';
import { LIMITS } from './types.js';
import { toNumber } from './options.js';
import type { ItemEventWord, NodeEventWord } from './vocabulary.js';
import { isOneOf, ITEM_EVENT_WORDS, NODE_EVENT_WORDS } from './vocabulary.js';

/** First words that start a node event. They cannot be used as item IDs. */
export const RESERVED_ITEM_IDS: ReadonlySet<string> = new Set(NODE_EVENT_WORDS);

const MARKS: ReadonlySet<string> = new Set(['ok', 'ng', 'wait']);

type Parsed = ScriptEvent | ScriptError;

/** Said with a mistake in an event that quotes a name: a place whose name has a space cannot be named. */
const QUOTED = '; node IDs are never quoted, so a place whose name has a space cannot be named: give it a name without spaces';

function badDo(text: string, line: number | null, why: string): ScriptError {
  return { kind: 'bad-do', line, message: `@do ${text}: ${why}${/["`]/.test(text) ? QUOTED : ''}` };
}

function badValue(text: string, line: number | null, why: string): ScriptError {
  return { kind: 'bad-value', line, message: `@do ${text}: ${why}` };
}

/**
 * Reads the text after `@do` into one event, or into the mistake that stops it.
 * Words are separated by whitespace; see the event table in the README for the forms.
 */
export function parseEvent(text: string, line: number | null): Parsed {
  const words = text.trim().split(/\s+/).filter((w) => w !== '');
  const shown = words.join(' ');
  const [head, ...rest] = words;
  if (head === undefined) return badDo(shown, line, 'nothing to do');
  if (isOneOf(NODE_EVENT_WORDS, head)) return nodeEvent(head, rest, shown, line);

  const [op, ...args] = rest;
  if (op === undefined) return badDo(shown, line, 'nothing happens to the item');
  // A second word that is not an event word is the node the item appears at.
  if (!isOneOf(ITEM_EVENT_WORDS, op)) return route(head, op, args, shown, line);
  return itemEvent(head, op, args, shown, line);
}

/** Reads `busy x …`, `flag x …` and `note x …`. */
function nodeEvent(head: NodeEventWord, rest: string[], shown: string, line: number | null): Parsed {
  switch (head) {
    case 'busy': {
      const [node, count, ...label] = rest;
      if (node === undefined) return badDo(shown, line, 'write "busy <node> [steps] [label]"');
      if (count !== undefined && toNumber(count) !== null) {
        const n = toNumber(count) as number;
        if (!Number.isInteger(n) || n < 1) return badValue(shown, line, 'the number of steps must be an integer of 1 or more');
        return { type: 'busy', node, steps: n, label: label.join(' '), line };
      }
      return { type: 'busy', node, steps: 1, label: rest.slice(1).join(' '), line };
    }
    case 'flag': {
      const [node, mark, ...extra] = rest;
      if (node === undefined) return badDo(shown, line, 'write "flag <node> [ok|ng|wait]"');
      if (extra.length > 0 || (mark !== undefined && !MARKS.has(mark))) {
        return badDo(shown, line, 'write "flag <node> [ok|ng|wait]"');
      }
      return { type: 'flag', node, mark: (mark ?? 'ng') as Mark, line };
    }
    case 'note': {
      const [node, ...words] = rest;
      if (node === undefined || words.length === 0) return badDo(shown, line, 'write "note <node> <text>" or "note <node> -"');
      const value = words.join(' ');
      return { type: 'note', node, text: value === '-' ? null : value, line };
    }
  }
}

/** Reads what happens to `item` when the second word is an event word. */
function itemEvent(item: string, op: ItemEventWord, args: string[], shown: string, line: number | null): Parsed {
  switch (op) {
    case '=':
      if (args.length === 0) return badDo(shown, line, 'write "<item> = <text>"');
      return { type: 'label', item, text: args.join(' '), line };
    case 'ok':
    case 'ng':
    case 'wait':
    case 'clear':
      if (args.length > 0) return badDo(shown, line, `unexpected "${args.join(' ')}" after "${op}"`);
      return { type: 'mark', item, mark: op === 'clear' ? null : op, line };
    case 'tone': {
      if (args.length !== 1) return badDo(shown, line, 'write "<item> tone <1-6>"');
      const n = toNumber(args[0] as string);
      if (n === null || !Number.isInteger(n) || n < 1 || n > 6) return badValue(shown, line, 'tone must be an integer from 1 to 6');
      return { type: 'tone', item, tone: n, line };
    }
    case 'at':
      if (args.length !== 1) return badDo(shown, line, 'write "<item> at <node>"');
      return { type: 'at', item, node: args[0] as string, line };
    case 'end':
    case 'lost':
      if (args.length > 0) return badDo(shown, line, `unexpected "${args.join(' ')}" after "${op}"`);
      return { type: op, item, line };
    case 'copy': {
      const [as, arrow, to, ...extra] = args;
      if (as === undefined || arrow !== '->' || to === undefined || extra.length > 0) {
        return badDo(shown, line, 'write "<item> copy <new item> -> <node>"');
      }
      if (RESERVED_ITEM_IDS.has(as)) return badValue(shown, line, `"${as}" cannot be an item ID`);
      return { type: 'copy', item, as, to, line };
    }
    case '->':
    case '~>':
      return route(item, null, [op, ...args], shown, line);
  }
}

/** Reads `-> y [not z…]`, `~> y` and `~> y -> z`, after an optional start node. */
function route(item: string, from: string | null, words: string[], shown: string, line: number | null): Parsed {
  const [arrow, target, ...rest] = words;
  if (target === undefined || (arrow !== '->' && arrow !== '~>')) {
    return badDo(shown, line, 'write "<item> [<from>] -> <node>" or "<item> [<from>] ~> <node>"');
  }
  if (arrow === '->') {
    if (rest.length === 0) return { type: 'move', item, from, to: target, not: [], line };
    const [word, ...others] = rest;
    if (word === 'not' && others.length > 0) {
      const not = [...new Set(others)];
      if (not.length > LIMITS.untaken) {
        return { kind: 'over-limit', line, message: `A path choice can list at most ${LIMITS.untaken} different paths not taken` };
      }
      return { type: 'move', item, from, to: target, not, line };
    }
    return badDo(shown, line, `unexpected "${rest.join(' ')}"`);
  }
  if (rest.length === 0) return { type: 'bounce', item, from, via: target, to: null, line };
  const [next, to, ...extra] = rest;
  if (next === '->' && to !== undefined && extra.length === 0) return { type: 'bounce', item, from, via: target, to, line };
  return badDo(shown, line, `unexpected "${rest.join(' ')}"`);
}

export function isError(value: Parsed): value is ScriptError {
  return 'kind' in value;
}
