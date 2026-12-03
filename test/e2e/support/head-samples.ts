/*
 * Drawings whose lines have arrowheads (or other marks at their ends), each with a script that lights
 * the lines one at a time (an item goes along each), for the tests of how a lit line's ends are drawn.
 */

const lines = (...l: string[]) => l.join('\n');

export interface HeadCase {
  name: string;
  source: string;
  /** How many lines of the drawing have a mark at an end (at least; counted from what the browser draws). */
  heads: number;
  /** The lines have a head at both ends, and an item that goes one way along one lights only the head it goes to. */
  oneWay?: true;
}

/** Every kind of message arrow of a sequence diagram, both ways, and to itself. */
const OPERATORS = ['->', '-->', '->>', '-->>', '-x', '--x', '-)', '--)', '<<->>', '<<-->>'];

function sequence(activation: boolean, autonumber: boolean): string {
  const out = ['sequenceDiagram'];
  if (autonumber) out.push('  autonumber');
  out.push('  participant A', '  participant B');
  if (activation) out.push('  activate A', '  activate B');
  let n = 0;
  for (const op of OPERATORS) {
    out.push(`  A${op}B: right ${op}`, `  B${op}A: left ${op}`);
    n += 2;
  }
  for (const op of ['->>', '-->>', '-x', '-)']) {
    out.push(`  A${op}A: self ${op}`);
    n += 1;
  }
  if (activation) out.push('  deactivate B', '  deactivate A');
  out.push('  %% @item P p w=40');
  for (let i = 1; i <= n; i++) out.push(`  %% @step Message ${i}`, `  %% @do P -> #${i}`);
  return out.join('\n');
}

/**
 * Pairs of nodes (one pair for each line), declared by `node(name)` and joined by `link(from, to, n)`,
 * with an item going along each line. `name(id)` is what the diagram calls the node `a1`, `b1`, ….
 */
function pairs(head: string, count: number, link: (a: string, b: string, n: number) => string, options: { node?: (name: string) => string; name?: (id: string) => string; tail?: string[] } = {}): string {
  const name = options.name ?? ((id: string) => id);
  const out = [head];
  for (let i = 1; i <= count; i++) {
    if (options.node) out.push(`  ${options.node(name(`a${i}`))}`, `  ${options.node(name(`b${i}`))}`);
    out.push(`  ${link(name(`a${i}`), name(`b${i}`), i)}`);
  }
  out.push(...(options.tail ?? []));
  for (let i = 1; i <= count; i++) out.push(`  %% @item P${i} p w=40 at=${name(`a${i}`)}`);
  for (let i = 1; i <= count; i++) out.push(`  %% @step Line ${i}`, `  %% @do P${i} -> ${name(`b${i}`)}`);
  return out.join('\n');
}

const FLOW = ['-->', '---', '-.->', '-.-', '==>', '===', '--o', '--x'];
const FLOW_BOTH = ['<-->', 'o--o', 'x--x', '<-.->', '<==>'];
const CLASS = ['<|--', '*--', 'o--', '-->', '..>', '..|>', '--', '..', '<--', '--*', '--o', '--|>'];
const ER = ['||--o{', '|o--||', '}|..|{', '}o--o|', '||--||', 'o|--o{'];

export const HEAD_CASES: HeadCase[] = [
  ...[[false, false], [true, false], [false, true], [true, true]].map(([activation, autonumber]): HeadCase => ({
    name: `sequence diagram, ${activation ? 'with' : 'without'} activation bars, ${autonumber ? 'with' : 'without'} autonumber`,
    source: sequence(activation as boolean, autonumber as boolean),
    heads: 20,
  })),
  {
    name: 'flowchart, every kind of link',
    source: pairs('flowchart LR', FLOW.length, (a, b, n) => `${a} ${FLOW[n - 1]} ${b}`, { node: (id) => `${id}[${id}]` }),
    heads: 5,
  },
  {
    name: 'flowchart, links with a head at both ends',
    source: pairs('flowchart LR', FLOW_BOTH.length, (a, b, n) => `${a} ${FLOW_BOTH[n - 1]} ${b}`, { node: (id) => `${id}[${id}]` }),
    heads: 5,
    oneWay: true,
  },
  {
    name: 'flowchart, links with text, thick and dotted, top to bottom',
    source: pairs('flowchart TB', 4, (a, b, n) => `${a} ${['-->|yes|', '== no ==>', '-. maybe .->', '--> |two words|'][n - 1]} ${b}`, { node: (id) => `${id}([${id}])` }),
    heads: 4,
  },
  {
    name: 'state diagram',
    source: pairs('stateDiagram-v2', 3, (a, b) => `${a} --> ${b}: go`, { node: (id) => `${id}: ${id}`, tail: ['  [*] --> a1', '  b3 --> [*]'] }),
    heads: 3,
  },
  {
    name: 'class diagram, every kind of relation',
    source: pairs('classDiagram', CLASS.length, (a, b, n) => `${a} ${CLASS[n - 1]} ${b}`, { node: (id) => `class ${id}` }),
    heads: 8,
  },
  {
    name: 'ER diagram, every kind of end',
    source: pairs('erDiagram', ER.length, (a, b, n) => `${a} ${ER[n - 1]} ${b} : r${n}`, { name: (id) => id.toUpperCase() }),
    heads: 4,
  },
  {
    name: 'requirement diagram',
    source: lines(
      'requirementDiagram',
      '  requirement r1 {', '    id: 1', '    text: fast', '    risk: low', '    verifymethod: test', '  }',
      '  element e1 {', '    type: simulation', '  }',
      '  element e2 {', '    type: simulation', '  }',
      '  e1 - satisfies -> r1',
      '  e2 - verifies -> r1',
      '  %% @item P p w=40 at=e1', '  %% @item Q q w=40 at=e2',
      '  %% @step One', '  %% @do P -> r1', '  %% @step Two', '  %% @do Q -> r1',
    ),
    heads: 2,
  },
];
