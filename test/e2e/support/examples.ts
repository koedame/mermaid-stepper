import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './fixtures';

export const EXAMPLE_NAMES = ['queue', 'approval', 'cpu', 'cache'] as const;
export type ExampleName = (typeof EXAMPLE_NAMES)[number];

export function example(name: ExampleName): string {
  return readFileSync(path.join(ROOT, 'examples', `${name}.mmd`), 'utf8').trimEnd();
}

/** The two examples most browser tests use: a flowchart and a state diagram. */
export const QUEUE = example('queue');
export const APPROVAL = example('approval');
export const PAIR: [string, string][] = [
  ['queue (flowchart)', QUEUE],
  ['approval (stateDiagram-v2)', APPROVAL],
];

/** Removes every script line, leaving plain Mermaid. */
export function withoutScript(source: string): string {
  return source.split('\n').filter((l) => !/^\s*%%\s*@/.test(l)).join('\n');
}

/** Adds lines at the end of a source. */
export function withLines(source: string, ...lines: string[]): string {
  return [source, ...lines].join('\n');
}

/** The node IDs written in each example's source. */
export const EXAMPLE_NODES: Record<ExampleName, string[]> = {
  queue: ['src', 'q', 'w', 'done', 'lost'],
  approval: ['draft', 'mgr', 'acc', 'ok'],
  cpu: ['mem', 'fetch', 'decode', 'exec', 'next', 'regA', 'out', 'pc'],
  cache: ['ui', 'app', 'cache', 'db'],
};

/** Adds lines right after the first line, so the other line numbers move by the same amount. */
export function afterFirstLine(source: string, ...lines: string[]): string {
  const [head, ...rest] = source.split('\n');
  return [head, ...lines, ...rest].join('\n');
}

/** Adds option lines right after the first line. */
export function withOptions(source: string, ...options: string[]): string {
  return afterFirstLine(source, ...options.map((o) => `  %% @option ${o}`));
}

/** The examples with short steps, for tests that wait for playback. */
export const FAST: [string, string][] = PAIR.map(([name, s]) => [name, withOptions(s, 'stepMs 200', 'holdMs 100')]);

/**
 * A state diagram that starts and ends with `[*]`: Mermaid draws the start as a filled circle in
 * the ink colour and lists it first. Where its item is after each step, written out.
 */
export const ORDER = [
  'stateDiagram-v2',
  '  direction LR',
  '  [*] --> Created',
  '  Created --> Paid: pay',
  '  Paid --> Shipped: ship',
  '  Shipped --> [*]',
  '  %% @title An order',
  '  %% @item ord Order',
  '  %% @step Created: placed',
  '  %% @do ord at Created',
  '  %% @step Paid: paid',
  '  %% @do ord -> Paid',
  '  %% @step Shipped: on its way',
  '  %% @do ord -> Shipped',
].join('\n');
export const ORDER_PLACES: Record<string, string>[] = [{}, { ord: 'Created' }, { ord: 'Paid' }, { ord: 'Shipped' }];

/** Where each item of the queue example is once each step has finished (index 0 is before the first step), written out. */
export const QUEUE_PLACES: Record<string, string>[] = [
  {},
  { A: 'q' },
  { A: 'w' },
  { A: 'w', B: 'q' },
  { A: 'w', B: 'q', C: 'q' },
  { A: 'w', B: 'q', C: 'q', D: 'q' },
  { A: 'w', B: 'q', C: 'q', D: 'q', E: 'lost' },
  { A: 'done', B: 'w', C: 'q', D: 'q', E: 'lost' },
  { A: 'done', B: 'w', C: 'q', D: 'q', E: 'lost', F: 'q' },
];
/** The same for the approval example. */
export const APPROVAL_PLACES: Record<string, string>[] = ['draft', 'mgr', 'mgr', 'draft', 'draft', 'mgr', 'mgr', 'acc', 'acc', 'ok'].map((r) => ({ r }));

/** The places written out above, by the names PAIR and FAST give the examples. */
export const PLACES: Record<string, Record<string, string>[]> = {
  'queue (flowchart)': QUEUE_PLACES,
  'approval (stateDiagram-v2)': APPROVAL_PLACES,
};

/** The examples most browser tests use, and the state diagram that starts and ends with `[*]`. */
export const SHAPES: [string, string][] = [...PAIR, ['order (stateDiagram-v2 from [*] to [*])', ORDER]];

/** The examples of the kinds other than flowcharts and state diagrams: the nodes and the lines (as "a|b") their drawing has. */
export const KIND_EXAMPLES: { name: string; file: string; since: 11 | 12; nodes: string[]; edges: string[] }[] = [
  { name: 'class diagram', file: 'class', since: 11, nodes: ['OrderController', 'OrderService', 'OrderRepository', 'Database'], edges: ['OrderController|OrderService', 'OrderRepository|OrderService', 'Database|OrderRepository'] },
  { name: 'ER diagram', file: 'er', since: 11, nodes: ['CUSTOMER', 'ORDER', 'LINE_ITEM'], edges: ['CUSTOMER|ORDER', 'LINE_ITEM|ORDER'] },
  { name: 'requirement diagram', file: 'requirement', since: 11, nodes: ['fast_load', 'cache', 'load_test'], edges: ['cache|fast_load', 'fast_load|load_test'] },
  { name: 'block diagram', file: 'block', since: 11, nodes: ['browser', 'lb', 'app', 'db'], edges: ['browser|lb', 'app|lb', 'app|db'] },
  { name: 'swimlane diagram', file: 'swimlane', since: 11, nodes: ['order', 'receive', 'pay', 'pack', 'ship'], edges: ['order|pay', 'pack|pay', 'pack|ship', 'receive|ship'] },
  { name: 'use case diagram', file: 'usecase', since: 12, nodes: ['customer', 'clerk', 'browse', 'checkout', 'refund'], edges: ['browse|customer', 'checkout|customer', 'clerk|refund'] },
  { name: 'agentflow', file: 'agentflow', since: 12, nodes: ['brief', 'draft', 'check', 'publish'], edges: ['brief|draft', 'check|draft', 'check|draft', 'check|publish'] },
];

export function kindExample(file: string): string {
  return readFileSync(path.join(ROOT, 'examples', `${file}.mmd`), 'utf8').trimEnd();
}
