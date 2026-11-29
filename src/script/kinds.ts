import type { DiagramKind, Direction } from './types.js';

/**
 * How a kind of diagram is written: the first words Mermaid takes for it, and where its direction
 * is written.
 *
 * - `header`: after the first word (`flowchart LR`). A `direction` line at the top is ignored by
 *   Mermaid, and one in a subgraph turns only that subgraph.
 * - `lines`: on `direction` lines outside any `{ … }` block; the last one wins.
 * - `none`: the diagram has no direction (a block diagram fills its rows from left to right).
 */
export interface KindSyntax {
  kind: DiagramKind;
  words: readonly string[];
  direction: 'header' | 'lines' | 'none';
  /** The direction when none is written. */
  fallback: Direction;
}

export const KINDS: readonly KindSyntax[] = [
  { kind: 'flowchart', words: ['flowchart', 'graph', 'flowchart-elk'], direction: 'header', fallback: 'TB' },
  { kind: 'stateDiagram', words: ['stateDiagram-v2', 'stateDiagram'], direction: 'lines', fallback: 'TB' },
  { kind: 'classDiagram', words: ['classDiagram', 'classDiagram-v2'], direction: 'lines', fallback: 'TB' },
  { kind: 'erDiagram', words: ['erDiagram'], direction: 'lines', fallback: 'TB' },
  { kind: 'requirementDiagram', words: ['requirementDiagram'], direction: 'lines', fallback: 'TB' },
  { kind: 'block', words: ['block-beta', 'block'], direction: 'none', fallback: 'LR' },
  { kind: 'swimlane', words: ['swimlane-beta'], direction: 'header', fallback: 'TB' },
  { kind: 'usecase', words: ['usecase-beta'], direction: 'lines', fallback: 'LR' },
  { kind: 'agentflow', words: ['agentflow-beta', 'agentflow'], direction: 'header', fallback: 'TB' },
];

/** The first Mermaid release that takes a first word, for the words that Mermaid 11 does not take. */
export const WORD_SINCE: Readonly<Record<string, string>> = { 'usecase-beta': '12.0', 'agentflow-beta': '12.0', agentflow: '12.4' };

/** Every first word of a diagram that can be animated. */
export const KIND_WORDS: readonly string[] = KINDS.flatMap((k) => k.words);

/** The syntax of the kind a first word starts, or `undefined`. */
export function kindOfWord(word: string): KindSyntax | undefined {
  return KINDS.find((k) => k.words.includes(word));
}
