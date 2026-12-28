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
  /** Mermaid takes the first words in any case. */
  anyCase?: boolean;
  direction: 'header' | 'lines' | 'none';
  /** The direction when none is written. */
  fallback: Direction;
  /** What the diagram is called in messages ("a flowchart", "a Gantt chart"). */
  name: string;
  /**
   * The parts `#n` counts, in the order they are written, as messages call one and several of them;
   * `null` when the parts of the kind are not numbered (there, `#3` is an ID, as Mermaid can draw a
   * node called `#3`).
   */
  numbered: { one: string; many: string } | null;
  /** Whether the source gives the parts IDs a script can name them by; without, they are named by their text or number. */
  ids: boolean;
  /** Whether items can be used. */
  items: boolean;
  /**
   * What cannot be used: where items cannot, whether a later version lets them and why `busy`
   * cannot be used; where items can (a sequence diagram), `busy` and `@cap` are the only things
   * left out, and `cap` says why `@cap` cannot be used.
   */
  without?: { later: boolean; busy: string; cap?: string };
  /**
   * Present where a part's value can be set with `value` (the source gives it a number Mermaid
   * draws from): `series` says whether the kind has several series to choose from, and `axis`
   * whether a part has one value on each of the kind's axes, so that the axis must be named.
   */
  values?: { series: boolean; axis?: boolean };
  noValue?: string;
}

const graph = (kind: DiagramKind, words: string[], direction: KindSyntax['direction'], fallback: Direction, name: string): KindSyntax => ({
  kind, words, direction, fallback, name, numbered: null, ids: true, items: true,
});

export const KINDS: readonly KindSyntax[] = [
  graph('flowchart', ['flowchart', 'graph', 'flowchart-elk'], 'header', 'TB', 'a flowchart'),
  graph('stateDiagram', ['stateDiagram-v2', 'stateDiagram'], 'lines', 'TB', 'a state diagram'),
  graph('classDiagram', ['classDiagram', 'classDiagram-v2'], 'lines', 'TB', 'a class diagram'),
  graph('erDiagram', ['erDiagram'], 'lines', 'TB', 'an ER diagram'),
  graph('requirementDiagram', ['requirementDiagram'], 'lines', 'TB', 'a requirement diagram'),
  graph('block', ['block-beta', 'block'], 'none', 'LR', 'a block diagram'),
  graph('swimlane', ['swimlane-beta'], 'header', 'TB', 'a swimlane'),
  graph('usecase', ['usecase-beta'], 'lines', 'LR', 'a use case diagram'),
  graph('agentflow', ['agentflow-beta', 'agentflow'], 'header', 'TB', 'an agentflow'),
  { kind: 'sequenceDiagram', words: ['sequenceDiagram'], direction: 'none', fallback: 'LR', name: 'a sequence diagram', numbered: { one: 'message', many: 'messages' }, ids: true, items: true, without: { later: false, busy: 'an activation bar shows that a participant is working', cap: 'items wait at the end of a message, and a participant\'s box is at the top and bottom of the diagram, away from where things happen' } },
  { kind: 'gantt', words: ['gantt'], direction: 'none', fallback: 'TB', name: 'a Gantt chart', numbered: { one: 'task', many: 'tasks' }, ids: true, items: true, noValue: 'the length of a task moves the dates drawn on its time axis, so two drawings of it are made of different parts and no step between them can be drawn' },
  { kind: 'journey', words: ['journey'], direction: 'none', fallback: 'LR', name: 'a user journey', numbered: { one: 'task', many: 'tasks' }, ids: false, items: true },
  { kind: 'timeline', words: ['timeline'], direction: 'none', fallback: 'LR', name: 'a timeline', numbered: { one: 'time point', many: 'time points' }, ids: false, items: true },
  { kind: 'gitGraph', words: ['gitGraph'], direction: 'header', fallback: 'LR', name: 'a git graph', numbered: { one: 'commit', many: 'commits' }, ids: true, items: true },
  { kind: 'pie', words: ['pie'], direction: 'none', fallback: 'LR', name: 'a pie chart', numbered: { one: 'slice', many: 'slices' }, ids: false, items: false, values: { series: false }, without: { later: false, busy: 'its slices are shares of a whole, where no work is done' } },
  { kind: 'xychart', words: ['xychart-beta', 'xychart'], direction: 'none', fallback: 'LR', name: 'an XY chart', numbered: { one: 'column', many: 'columns' }, ids: false, items: false, values: { series: true }, without: { later: false, busy: 'its columns are values, where no work is done' } },
  { kind: 'quadrantChart', words: ['quadrantChart'], direction: 'none', fallback: 'LR', name: 'a quadrant chart', numbered: { one: 'point', many: 'points' }, ids: false, items: true },
  { kind: 'radar', words: ['radar-beta'], direction: 'none', fallback: 'LR', name: 'a radar chart', numbered: { one: 'curve', many: 'curves' }, ids: true, items: false, values: { series: false, axis: true }, without: { later: false, busy: 'its curves are values, where no work is done' } },
  { kind: 'packet', words: ['packet-beta', 'packet'], direction: 'none', fallback: 'LR', name: 'a packet diagram', numbered: { one: 'field', many: 'fields' }, ids: false, items: false, without: { later: false, busy: 'its fields are bits of a packet, where no work is done' }, noValue: 'the width of a field changes how the rows are laid out, so two drawings of it are made of different parts and no step between them can be drawn' },
  { kind: 'venn', words: ['venn-beta'], direction: 'none', fallback: 'LR', name: 'a Venn diagram', numbered: null, ids: true, items: true },
  { kind: 'cynefin', words: ['cynefin-beta'], direction: 'none', fallback: 'LR', name: 'a Cynefin diagram', numbered: null, ids: false, items: true },
  { kind: 'sankey', words: ['sankey-beta', 'sankey'], direction: 'none', fallback: 'LR', name: 'a Sankey diagram', numbered: { one: 'flow', many: 'flows' }, ids: false, items: true, values: { series: false } },
  { kind: 'treemap', words: ['treemap-beta', 'treemap'], direction: 'none', fallback: 'LR', name: 'a treemap', numbered: null, ids: false, items: false, values: { series: false }, without: { later: false, busy: 'its sections are shares of a whole, where no work is done' } },
  { kind: 'kanban', words: ['kanban'], direction: 'none', fallback: 'TB', name: 'a kanban board', numbered: { one: 'card', many: 'cards' }, ids: true, items: true },
  { kind: 'mindmap', words: ['mindmap'], direction: 'none', fallback: 'LR', name: 'a mindmap', numbered: { one: 'node', many: 'nodes' }, ids: true, items: true },
  { kind: 'treeView', words: ['treeView-beta'], direction: 'none', fallback: 'TB', name: 'a tree view', numbered: { one: 'entry', many: 'entries' }, ids: false, items: true },
  { kind: 'ishikawa', words: ['ishikawa', 'ishikawa-beta'], anyCase: true, direction: 'none', fallback: 'LR', name: 'an Ishikawa diagram', numbered: { one: 'cause', many: 'causes' }, ids: false, items: false, without: { later: false, busy: 'it has no places where time is spent' } },
  { kind: 'architecture', words: ['architecture-beta'], direction: 'none', fallback: 'LR', name: 'an architecture diagram', numbered: null, ids: true, items: true },
  { kind: 'c4', words: ['C4Context', 'C4Container', 'C4Component', 'C4Dynamic', 'C4Deployment'], direction: 'none', fallback: 'TB', name: 'a C4 diagram', numbered: { one: 'relation', many: 'relations' }, ids: true, items: true },
  { kind: 'eventmodeling', words: ['eventmodeling'], direction: 'none', fallback: 'LR', name: 'an event model', numbered: { one: 'frame', many: 'frames' }, ids: false, items: true },
  { kind: 'wardley', words: ['wardley-beta'], direction: 'none', fallback: 'LR', name: 'a Wardley map', numbered: { one: 'component', many: 'components' }, ids: false, items: true },
];

/** The first Mermaid release that takes a first word, for the words that Mermaid 11 does not take. */
export const WORD_SINCE: Readonly<Record<string, string>> = { 'usecase-beta': '12.0', 'agentflow-beta': '12.0', agentflow: '12.4' };

/** First words after which Mermaid takes a ":" (`gitGraph:`, `gitGraph TB:`). */
export const COLON_WORDS: readonly string[] = ['gitGraph', 'cynefin-beta'];

/** Every first word of a diagram that can be animated. */
export const KIND_WORDS: readonly string[] = KINDS.flatMap((k) => k.words);

/** The syntax of the kind a first word starts, or `undefined`. */
export function kindOfWord(word: string): KindSyntax | undefined {
  return KINDS.find((k) => k.words.includes(k.anyCase ? word.toLowerCase() : word));
}

/** The syntax of a kind. */
export function syntaxOf(kind: DiagramKind): KindSyntax {
  return KINDS.find((k) => k.kind === kind) as KindSyntax;
}
