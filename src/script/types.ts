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
  'unsupported-diagram',
  'over-limit',
  'unreadable-diagram',
  'sandboxed',
  'internal',
]);

/**
 * The kinds of diagrams that can be animated, by the name of their Mermaid syntax. The words that
 * start each kind are in `script/kinds.ts`, and the shape of its drawing in `diagram/read.ts`.
 */
export type DiagramKind = 'flowchart' | 'stateDiagram' | 'classDiagram' | 'erDiagram' | 'requirementDiagram' | 'block' | 'swimlane' | 'usecase' | 'agentflow';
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

export interface NodeValue<T> {
  node: string;
  value: T;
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

export type ItemEvent =
  | MoveEvent
  | BounceEvent
  | AtEvent
  | CopyEvent
  | EndEvent
  | LabelEvent
  | ToneEvent
  | MarkEvent;
export type NodeEvent = BusyEvent | FlagEvent | NoteEvent;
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
  /** Characters in one script line, or in one event given to `push`. */
  lineLength: 2_000,
  /** Characters of all the text given to `push`, added up over every call. */
  pushedText: 50_000,
  /** Free places from `@cap`, added up over every node. */
  places: 1_000,
} as const;
