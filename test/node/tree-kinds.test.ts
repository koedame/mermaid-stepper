import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import type { Script } from '../../src/script/types.js';
import { writtenNodes } from '../../src/diagram/kinds/mindmap.js';
import { writtenGroups } from '../../src/diagram/kinds/architecture.js';
import { c4Written } from '../../src/diagram/kinds/c4.js';
import { wardleyWritten } from '../../src/diagram/kinds/wardley.js';
import { slowGrowth } from '../support/long-lines.js';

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

  test('when the first line comes after a front matter, a settings line, a comment and a blank line, or has a space after it, the script is still read as that kind', () => {
    for (const [word, kind, body] of WORDS) {
      const framed = ['---', 'title: Chart', '---', '%%{init: {"theme": "default"}}%%', '%% a comment', '', word, body, STEP].join('\n');
      expect(read(framed).kind, `${word} after a front matter`).toBe(kind);
      expect(read([`${word} `, body, STEP].join('\n')).kind, `${word} with a space`).toBe(kind);
      expect(read([`${word}\t`, body, STEP].join('\n')).kind, `${word} with a tab`).toBe(kind);
    }
  });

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

describe('the elements of a C4 diagram', () => {
  test('when a C4 diagram has a title and a description for assistive technology, on one line or in a block over several, nothing in them is read as an element', () => {
    const source = ['C4Context', '  accTitle: Person(t, "T")', '  accDescr: Person(d, "D")', '  accDescr {', '    Person(x, "X")', '    Boundary("", "B") {', '  }', '  Person(a, "A")', '  accDescr { System(y, "Y") } System(b, "B")', '  Rel(a, b, "uses")'].join('\n');
    expect(c4Written(source)?.things.map((t) => t.alias)).toEqual(['a', 'b']);
    expect(c4Written(source)?.relations).toEqual([['a', 'b']]);
  });

  test('when a C4 diagram has a boundary with no alias at the top, it is left out (it would hold itself), and what it holds is read as at the top', () => {
    const source = ['C4Context', '  Boundary("", "B") {', '    Person(a, "A")', '  }', '  System(s, "S")'].join('\n');
    expect(c4Written(source)?.things.map((t) => t.alias)).toEqual(['a', 's']);
  });
});

describe('the links of a Wardley map', () => {
  test('when a link has a label in its arrow, it is labelled unless the label is empty (Mermaid draws no text for it, even with one after a semicolon); a link without one is labelled by a label after a semicolon', () => {
    const source = ['wardley-beta', 'component A [0.2, 0.2]', 'component B [0.3, 0.8]', "A+''>B", "A+'x'>B", "A+' '>B", "A+''>B; after", 'A -> B; after', '"A" -> "B"; after', 'A -> B'].join('\n');
    expect(wardleyWritten(source)?.links.map((l) => l.labelled)).toEqual([false, true, true, false, true, true, false]);
  });
});

describe('lines that break Mermaid', () => {
  test('when a script line is inside a data block of an event model, it is script-in-data, and the diagram stays static; outside the block, it is read', () => {
    expect(kinds(['eventmodeling', 'tf 01 cmd A [[D]]', 'data D {', '  %% @step s', '  id: string', '}', '%% @step t'].join('\n'))).toEqual([['script-in-data', 4]]);
    expect(read(['eventmodeling', 'tf 01 cmd A [[D]]', 'data D {', '  id: string', '}', '%% @step t', '%% @do focus #1'].join('\n')).kind).toBe('eventmodeling');
  });
});

describe('long lines', () => {
  /*
   * The lines the tests of every kind read, after the words each of these readers looks for at the
   * start of a line (the test of every kind puts them after the words most grammars start with).
   */
  const READERS: [string, string, (source: string) => unknown, string[]][] = [
    ['a mindmap', 'mindmap\n  root', writtenNodes, ['    ', '    a', '    a[', '    a((', '    ::icon(']],
    ['an architecture diagram', 'architecture-beta\n  service a(server)[A]', writtenGroups, ['  service ', '  service a ', '  service a in ', '  group g(cloud)[', '  junction j ']],
    ['a C4 diagram', 'C4Context\n  Person(a, "A")', c4Written, ['  ', '  Rel(', '  Rel(a)', '  Person(a, "', '  System_Boundary(b, "B") ']],
    ['a Wardley map', 'wardley-beta\nanchor U [0.9, 0.5]', wardleyWritten, ['anchor ', 'component ', 'pipeline ', 'a', 'a -> ', 'a +\'', '"a" -> ']],
  ];

  for (const [name, head, read, heads] of READERS) {
    test(`when the source of ${name} has a long line of hostile characters after each word its reader looks for at the start of a line, the time to read it grows no faster than the line`, () => {
      expect(slowGrowth((line) => read(`${head}\n${line}`), heads)).toEqual([]);
    }, 60_000);
  }
});
