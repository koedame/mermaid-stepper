import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import type { Script } from '../../src/script/types.js';
import { writtenNodes } from '../../src/diagram/kinds/mindmap.js';
import { writtenGroups } from '../../src/diagram/kinds/architecture.js';
import { written as c4Written } from '../../src/diagram/kinds/c4.js';
import { written as wardleyWritten } from '../../src/diagram/kinds/wardley.js';

/*
 * The scripts of mindmaps, tree views, Ishikawa diagrams, architecture diagrams, C4 diagrams,
 * event models and Wardley maps, read without the drawing.
 */

const STEP = '  %% @step one';

function read(source: string): Script {
  const { script, errors } = parse(source);
  expect(errors).toEqual([]);
  if (!script) throw new Error('no script');
  return script;
}
const kinds = (source: string) => parse(source).errors.map((e) => [e.kind, e.line]);

describe('the first words of mindmaps, tree views, Ishikawa, architecture, C4, event models and Wardley maps', () => {
  const WORDS: [string, string, string][] = [
    ['mindmap', 'mindmap', '  root'],
    ['treeView-beta', 'treeView', '  src/'],
    ['ishikawa', 'ishikawa', '  Effect'],
    ['ishikawa-beta', 'ishikawa', '  Effect'],
    ['architecture-beta', 'architecture', '  service a(server)[A]'],
    ['C4Context', 'c4', '  Person(a, "A")'],
    ['C4Container', 'c4', '  Container(a, "A")'],
    ['C4Component', 'c4', '  Component(a, "A")'],
    ['C4Dynamic', 'c4', '  Container(a, "A")'],
    ['C4Deployment', 'c4', '  Container(a, "A")'],
    ['eventmodeling', 'eventmodeling', 'tf 01 ui A'],
    ['wardley-beta', 'wardley', 'component A [0.5, 0.5]'],
  ];

  for (const [word, kind, body] of WORDS) {
    test(`when the first line is "${word}", the script is read as a ${kind}`, () => {
      expect(read([word, body, STEP].join('\n')).kind).toBe(kind);
    });
  }

  test('when the first word is one Mermaid does not take ("treeView", "architecture", "wardley", "C4"), the diagram cannot be animated', () => {
    for (const word of ['treeView', 'architecture', 'wardley', 'C4', 'mindmap-beta', 'eventmodeling-beta']) {
      expect(parse([word, '  a', STEP].join('\n')).errors.map((e) => e.kind), word).toEqual(['unsupported-diagram']);
    }
  });
});

describe('naming parts', () => {
  test('when a mindmap, a tree view, an Ishikawa diagram, a C4 diagram, an event model or a Wardley map names a part #n, it is a number, and a range is read where parts are listed', () => {
    const sources = [
      ['mindmap', '  root', '    a'],
      ['treeView-beta', '  src/', '    a.ts'],
      ['ishikawa', '  Effect', '  Cause'],
      ['C4Context', '  Person(a, "A")', '  System(b, "B")', '  Rel(a, b, "Uses")'],
      ['eventmodeling', 'tf 01 ui A', 'tf 02 cmd B'],
      ['wardley-beta', 'component A [0.5, 0.5]', 'component B [0.4, 0.4]'],
    ];
    for (const lines of sources) {
      const script = read([...lines, '  %% @hide #2..', STEP, '  %% @do show #2', '  %% @do focus #1..#2'].join('\n'));
      expect(script.hidden, lines[0]).toEqual([{ parts: ['#2..'], line: lines.length + 1 }]);
    }
  });

  test('when an architecture diagram names a part #2, it is read as an ID: its parts are not numbered, and all have IDs', () => {
    expect(read(['architecture-beta', '  service a(server)[A]', STEP, '  %% @do focus #2 #2..#3'].join('\n')).steps[0]?.events).toEqual([{ type: 'focus', parts: ['#2', '#2..#3'], line: 4 }]);
  });

  test('when a tree view, an Ishikawa diagram, an event model or a Wardley map names a part by a word without quotes, it is unsupported-name: their parts have no IDs', () => {
    for (const [lines, word, name] of [
      [['treeView-beta', '  src/'], 'src', 'a tree view'],
      [['ishikawa', '  Effect', '  Cause'], 'Cause', 'an Ishikawa diagram'],
      [['eventmodeling', 'tf 01 ui A'], 'A', 'an event model'],
      [['wardley-beta', 'component Kettle [0.5, 0.5]'], 'Kettle', 'a Wardley map'],
    ] as const) {
      const { errors } = parse([...lines, STEP, `  %% @do focus ${word}`].join('\n'));
      expect(errors.map((e) => e.kind), name).toEqual(['unsupported-name']);
      expect(errors[0]?.message, name).toContain(`the parts of ${name} have none`);
    }
  });

  test('when a mindmap, an architecture diagram or a C4 diagram names a part by a word without quotes, it is an ID', () => {
    for (const lines of [['mindmap', '  root', '    eq[Equipment]'], ['architecture-beta', '  service eq(server)[Equipment]'], ['C4Context', '  Person(eq, "Equipment")']]) {
      expect(read([...lines, STEP, '  %% @do focus eq'].join('\n')).steps[0]?.events, lines[0]).toEqual([{ type: 'focus', parts: ['eq'], line: lines.length + 2 }]);
    }
  });
});

describe('items', () => {
  test('when an Ishikawa diagram has items, @cap or busy, they are unsupported-event, without "yet"; focus, show, hide, @hide, note and flag are read', () => {
    const ishikawa = (...lines: string[]) => ['ishikawa', '  Late', '  People', '    New drivers', ...lines].join('\n');
    expect(kinds(ishikawa('%% @item P', '%% @cap "People"', '%% @step s', '%% @do P "People" -> #2', '%% @do busy #1', '%% @do X -> #1'))).toEqual([
      ['unsupported-event', 5], ['unsupported-event', 6], ['unsupported-event', 8], ['unsupported-event', 9], ['unsupported-event', 10],
    ]);
    const messages = parse(ishikawa('%% @step s', '%% @do P -> #1', '%% @do busy #1')).errors.map((e) => e.message);
    expect(messages).toEqual([
      '@do P -> #1: items cannot be used in an Ishikawa diagram; light its causes with focus, or bring them in with show',
      '@do busy #1: "busy" cannot be used in an Ishikawa diagram: it has no places where time is spent',
    ]);
    expect(parse(ishikawa('%% @hide #2', '%% @step s', '%% @do focus #1 "Late"', '%% @do show #2', '%% @do note #1 people', '%% @do flag "Late" ng', '%% @do hide #1')).errors).toEqual([]);
  });

  test('when a mindmap, a tree view, an architecture diagram, a C4 diagram, an event model or a Wardley map has items, they are read', () => {
    for (const lines of [
      ['mindmap', '  root', '    a[A]', '  %% @item P at=a', STEP, '  %% @do P -> root'],
      ['treeView-beta', '  src/', '  %% @item P at="src"', STEP, '  %% @do P -> #1'],
      ['architecture-beta', '  service a(server)[A]', '  service b(server)[B]', '  a:R --> L:b', STEP, '  %% @do P a -> b'],
      ['C4Context', '  Person(a, "A")', '  System(b, "B")', '  Rel(a, b, "Uses")', STEP, '  %% @do P a ~> b'],
      ['eventmodeling', 'tf 01 ui A', 'tf 02 cmd B', '%% @step one', '%% @do P #1 -> #2'],
      ['wardley-beta', 'anchor U [0.9, 0.5]', 'component A [0.5, 0.5]', 'U -> A', '%% @cap "A" 2', '%% @step one', '%% @do P "U" -> "A"', '%% @do busy "A" 2'],
    ]) {
      expect(parse(lines.join('\n')).errors, lines[0]).toEqual([]);
    }
  });
});

describe('lines that break Mermaid', () => {
  test('when a script line is inside a data block of an event model, it is script-in-data, and the diagram stays static; outside the block, it is read', () => {
    expect(kinds(['eventmodeling', 'tf 01 cmd A [[D]]', 'data D {', '  %% @step s', '  id: string', '}', '%% @step t'].join('\n'))).toEqual([['script-in-data', 4]]);
    expect(read(['eventmodeling', 'tf 01 cmd A [[D]]', 'data D {', '  id: string', '}', '%% @step t', '%% @do focus #1'].join('\n')).kind).toBe('eventmodeling');
  });
});

describe('long lines', () => {
  const N = 40_000;
  /** Lines of 40,000 characters in the shapes the patterns of a reader could take long on. */
  const LONG = [
    ' '.repeat(N) + 'x',
    'a'.repeat(N) + '!',
    '('.repeat(N),
    ')'.repeat(N),
    '['.repeat(N),
    '"'.repeat(N),
    "'".repeat(N),
    '-'.repeat(N),
    ':'.repeat(N),
    '1'.repeat(N) + 'x',
    'a '.repeat(N / 2) + '!',
    'in '.repeat(N / 3) + '!',
    '_'.repeat(N),
    '-> '.repeat(N / 3) + '"',
    "+'".repeat(N / 2),
  ];
  /** Each line with each first word the reader looks for before it. */
  const lines = (...heads: string[]) => heads.flatMap((h) => LONG.map((l) => `${h}${l}`));
  const READERS: [string, string, (source: string) => unknown, string[]][] = [
    ['a mindmap', 'mindmap\n  root', writtenNodes, lines('    ', '    a', '    a[', '    a((', '    ::icon(')],
    ['an architecture diagram', 'architecture-beta\n  service a(server)[A]', writtenGroups, lines('  service ', '  service a ', '  service a in ', '  group g(cloud)[', '  junction j ')],
    ['a C4 diagram', 'C4Context\n  Person(a, "A")', c4Written, lines('  ', '  Rel(', '  Rel(a)', '  Person(a, "', '  System_Boundary(b, "B") ')],
    ['a Wardley map', 'wardley-beta\nanchor U [0.9, 0.5]', wardleyWritten, lines('anchor ', 'component ', 'pipeline ', 'a', 'a -> ', 'a +\'', '"a" -> ')],
  ];

  for (const [name, head, read, cases] of READERS) {
    test(`when the source of ${name} has a line of 40,000 characters (spaces, one letter, brackets, quotes, digits, dashes and the like after each of its words), the reader reads each in under half a second`, () => {
      const slow: string[] = [];
      for (const line of cases) {
        const t0 = performance.now();
        read(`${head}\n${line}`);
        const ms = performance.now() - t0;
        if (ms >= 500) slow.push(`${Math.round(ms)} ms: ${JSON.stringify(line.slice(0, 24))}…`);
      }
      expect(slow).toEqual([]);
    });
  }
});
