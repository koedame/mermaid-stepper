import type { Effect, ErrorKind } from './vocabulary.js';

export type { Effect, ErrorKind } from './vocabulary.js';

/** One mistake. `line` counts from 1 at the first line of the source Mermaid reads. */
export interface ScriptError {
  kind: ErrorKind;
  line: number | null;
  message: string;
}

/** Mistakes that keep a diagram static: it is left exactly as Mermaid drew it. */
export const FATAL_KINDS: ReadonlySet<ErrorKind> = new Set<ErrorKind>([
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
]);

/**
 * The kinds of diagrams that can be animated, by the name of their Mermaid syntax. The words that
 * start each kind are in `script/kinds.ts`, and the shape of its drawing in `diagram/kinds/`.
 */
export type DiagramKind =
  | 'pie' | 'xychart' | 'quadrantChart' | 'radar' | 'packet' | 'venn' | 'cynefin' | 'sankey' | 'treemap'
  | 'flowchart' | 'stateDiagram' | 'classDiagram' | 'erDiagram' | 'requirementDiagram' | 'block' | 'swimlane' | 'usecase' | 'agentflow'
  | 'sequenceDiagram' | 'gantt' | 'journey' | 'timeline' | 'gitGraph' | 'kanban'
  | 'mindmap' | 'treeView' | 'ishikawa' | 'architecture' | 'c4' | 'eventmodeling' | 'wardley';
export type Direction = 'TB' | 'BT' | 'LR' | 'RL';
export type Mark = 'ok' | 'ng' | 'wait';

/** Display settings, written as `%% @option <name> <value>` or passed to `install`. */
export interface Options {
  mode: 'step' | 'play' | 'static';
  step: number;
  t: number;
  group: number;
  speed: 0.5 | 1 | 2;
  loop: 'on' | 'off';
  view: 'anim' | 'mermaid' | 'overview';
  legend: 'closed' | 'open' | 'none';
  controls: 'on' | 'off';
  stepMs: number;
  holdMs: number;
  item: number;
  spacing: 'keep' | 'wide';
}

export interface ItemDecl {
  id: string;
  label: string | null;
  tone: number | null;
  at: string | null;
  width: number | null;
  line: number | null;
}

/**
 * A part of the diagram as a script names it, as written: an ID (`cache`), a text in quotes
 * (`"Make tea"`, with `\"` and `\\` inside), or, in the kinds whose parts are numbered, a number
 * (`#3`) or, where several parts can be named, a range (`#3..#5`, `#3..`).
 */
export type PartName = string;

export interface NodeValue<T> {
  /** The part, as written (see `PartName`). */
  node: PartName;
  value: T;
  line: number | null;
}

/** The parts one `@hide` line keeps hidden from the start. */
export interface HiddenParts {
  parts: PartName[];
  line: number | null;
}

export interface LegendText {
  effect: Effect;
  /** `null` hides the row (`@legend <effect> off`). */
  text: string | null;
  line: number | null;
}

interface EventBase {
  line: number | null;
}
export interface MoveEvent extends EventBase {
  type: 'move';
  item: string;
  from: string | null;
  to: string;
  not: string[];
}
export interface BounceEvent extends EventBase {
  type: 'bounce';
  item: string;
  from: string | null;
  via: string;
  to: string | null;
}
export interface AtEvent extends EventBase {
  type: 'at';
  item: string;
  node: string;
}
export interface CopyEvent extends EventBase {
  type: 'copy';
  item: string;
  as: string;
  to: string;
}
export interface EndEvent extends EventBase {
  type: 'end' | 'lost';
  item: string;
}
export interface LabelEvent extends EventBase {
  type: 'label';
  item: string;
  text: string;
}
export interface ToneEvent extends EventBase {
  type: 'tone';
  item: string;
  tone: number;
}
export interface MarkEvent extends EventBase {
  type: 'mark';
  item: string;
  mark: Mark | null;
}
export interface BusyEvent extends EventBase {
  type: 'busy';
  node: string;
  steps: number;
  label: string;
}
export interface FlagEvent extends EventBase {
  type: 'flag';
  node: string;
  mark: Mark;
}
export interface NoteEvent extends EventBase {
  type: 'note';
  node: string;
  /** `null` clears the note (`note x -`). */
  text: string | null;
}
/**
 * `focus`, `spotlight`, `zoom`, `show` and `hide`: parts lit for one step (`spotlight` also dims
 * every part that is not lit), the parts the view moves to from this step on (`zoom`; none for
 * `zoom -`, which goes back to the whole diagram), or parts shown or hidden from this step on.
 */
export interface PartsEvent extends EventBase {
  type: 'focus' | 'spotlight' | 'zoom' | 'show' | 'hide';
  parts: PartName[];
}

/**
 * `value <part> <number> [series <n> | axis <axis>]`: the part (a slice of a pie chart, a column of an XY chart, a flow of a Sankey diagram, a leaf of a treemap, a curve of a radar chart)
 * has this value from this step on. The value is absolute, and stays until another `value` sets it.
 */
export interface ValueEvent extends EventBase {
  type: 'value';
  node: PartName;
  value: number;
  /** The series of an XY chart, counted from 1 over its `bar` and `line` lines together; 1 for the other charts. */
  series: number;
  /** The axis a radar chart's value is on, as named in the script; `null` for the other charts. Resolved into `series` (the axis's place, from 1) before the event is played. */
  axis: PartName | null;
}

export type ItemEvent =
  | MoveEvent
  | BounceEvent
  | AtEvent
  | CopyEvent
  | EndEvent
  | LabelEvent
  | ToneEvent
  | MarkEvent;
export type NodeEvent = BusyEvent | FlagEvent | NoteEvent | PartsEvent | ValueEvent;
export type ScriptEvent = ItemEvent | NodeEvent;

export interface Step {
  name: string;
  caption: string;
  dur: number;
  /** The name given by `@beat` when a new group starts at this step. */
  beat: string | null;
  /** 1-based group number. */
  group: number;
  line: number | null;
  events: ScriptEvent[];
}

export interface Script {
  kind: DiagramKind;
  direction: Direction;
  title: string | null;
  claim: string | null;
  items: ItemDecl[];
  caps: NodeValue<number>[];
  notes: NodeValue<string>[];
  /** The parts hidden from the start (`@hide`). */
  hidden: HiddenParts[];
  legend: LegendText[];
  options: Partial<Options>;
  steps: Step[];
}

export interface ParseResult {
  script: Script | null;
  errors: ScriptError[];
}

/**
 * Size limits that keep a large script from freezing the page. They are checked before the
 * script is played through or drawn, for sources and for steps added with `push` alike.
 */
export const LIMITS = {
  steps: 500,
  items: 200,
  eventsPerStep: 100,
  /** The same as Mermaid's default `maxTextSize`: Mermaid itself does not draw a longer source. */
  sourceLength: 50_000,
  /** Nodes that get a note from `@note` or a `note` event. */
  notedNodes: 200,
  /** Different paths not taken in one `-> y not …`. */
  untaken: 20,
  /**
   * Steps that give a part a value (`value`). Each different set of values is a drawing Mermaid makes
   * again, so these are limited more tightly than steps.
   */
  valueSteps: 50,
  /** The series an XY chart can have that `value` names: more than a chart is drawn with. */
  series: 20,
  /** Characters in one script line, or in one event given to `push`. */
  lineLength: 2_000,
  /** Characters of all the text given to `push`, added up over every call. */
  pushedText: 50_000,
  /** Free places from `@cap`, added up over every node. */
  places: 1_000,
  /** Parts named in one `focus`, `spotlight`, `zoom`, `show`, `hide` or `@hide` line (a range counts as one). */
  partsPerLine: 100,
  /**
   * Parts named in all the `focus`, `spotlight`, `zoom`, `show`, `hide` and `@hide` lines of a script and the steps given
   * to `push`, a range counting the parts it reaches: told once the diagram is drawn. Each costs
   * about a microsecond to attach at most (showing and hiding them by ranges): this many keep it to
   * about a second, and are more than a source can name in a diagram of 100 parts.
   */
  namedParts: 1_000_000,
} as const;
