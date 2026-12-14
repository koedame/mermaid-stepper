/*
 * The words of the script language, and the kinds of mistakes. The parser reads the word lists, so
 * they are what it accepts, and the error kind type comes from ERROR_KINDS. The documentation tests
 * compare the lists written in the documents with these.
 */
export { OPTION_NAMES } from './options.js';

/** The words that may follow `%% @`. */
export const DIRECTIVES = ['title', 'claim', 'item', 'cap', 'note', 'hide', 'legend', 'option', 'beat', 'step', 'dur', 'do'] as const;
export type Directive = (typeof DIRECTIVES)[number];

/**
 * First words of an `@do` line that start an event about parts of the diagram (nodes and the
 * other parts a kind has). They cannot be used as item IDs.
 */
export const NODE_EVENT_WORDS = ['busy', 'flag', 'note', 'focus', 'spotlight', 'zoom', 'show', 'hide', 'value'] as const;
export type NodeEventWord = (typeof NODE_EVENT_WORDS)[number];

/**
 * Second words of an `@do` line that say what happens to the item named first. Any other
 * second word is the node the item appears at.
 */
export const ITEM_EVENT_WORDS = ['=', 'ok', 'ng', 'wait', 'clear', 'tone', 'at', 'end', 'lost', 'copy', '->', '~>'] as const;
export type ItemEventWord = (typeof ITEM_EVENT_WORDS)[number];

/** The effects the legend can list, in the order it lists them. `@legend` names them. */
export const EFFECTS = ['item', 'move', 'active', 'show', 'hide', 'slot', 'work', 'alt', 'bounce', 'flag', 'note', 'copy', 'gone', 'drop', 'value'] as const;
export type Effect = (typeof EFFECTS)[number];

/** The kinds of mistakes the library reports. */
export const ERROR_KINDS = [
  'unknown-directive',
  'do-before-step',
  'bad-do',
  'bad-value',
  'unknown-node',
  'unknown-text',
  'ambiguous-text',
  'ambiguous-id',
  'unknown-number',
  'number-unavailable',
  'unsupported-name',
  'unsupported-event',
  'hidden-part',
  'unknown-item',
  'wrong-sender',
  'trailing-script',
  'directive-in-script',
  'bare-comment',
  'script-in-front-matter',
  'script-in-data',
  'script-in-directive',
  'script-without-space',
  'unsupported-diagram',
  'over-limit',
  'unreadable-diagram',
  'sandboxed',
  'internal',
] as const;
export type ErrorKind = (typeof ERROR_KINDS)[number];

/** True when `word` is one of `list`. */
export function isOneOf<T extends string>(list: readonly T[], word: string | undefined): word is T {
  return word !== undefined && (list as readonly string[]).includes(word);
}
