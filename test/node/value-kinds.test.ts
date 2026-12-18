import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import { KIND_WORDS, KINDS } from '../../src/script/kinds.js';
import { sourceReaderOf } from '../../src/diagram/read.js';
import { slowGrowth } from '../support/long-lines.js';
import { cpuMs, growth } from '../support/growth.js';
import { withoutValue } from '../../src/diagram/kinds/pie.js';
import { matched } from '../../src/diagram/kinds/quadrant.js';
import { byRows } from '../../src/diagram/kinds/packet.js';
import type { DiagramKind } from '../../src/script/types.js';

/*
 * Scripts of the kinds that show values and regions, read before they are drawn: the first words
 * that start them, how their parts are named, and what cannot be used in them.
 */

const STEP = ['  %% @step s', '  %% @do focus #1'];

/** Each first word, with a diagram it starts. */
const WORDS: [string, DiagramKind, string[]][] = [
  ['pie', 'pie', ['  "A" : 1']],
  ['pie showData', 'pie', ['  "A" : 1']],
  ['xychart-beta', 'xychart', ['  x-axis [a]', '  bar [1]']],
  ['xychart horizontal', 'xychart', ['  x-axis [a]', '  bar [1]']],
  ['quadrantChart', 'quadrantChart', ['  A: [0.5, 0.5]']],
  ['radar-beta', 'radar', ['  axis a, b, c', '  curve x{1, 2, 3}']],
  ['packet-beta', 'packet', ['  0-7: "A"']],
  ['packet', 'packet', ['  0-7: "A"']],
  ['venn-beta', 'venn', ['  set A']],
  ['cynefin-beta', 'cynefin', ['  complex', '    "x"']],
  ['cynefin-beta:', 'cynefin', ['  complex', '    "x"']],
  ['sankey-beta', 'sankey', ['a,b,1']],
  ['sankey', 'sankey', ['a,b,1']],
  ['treemap-beta', 'treemap', ['"S"', '    "a": 1']],
  ['treemap', 'treemap', ['"S"', '    "a": 1']],
];

describe('the kinds that show values and regions', () => {
  test('when a diagram starts with one of their first words (after the words Mermaid takes there), it is read as that kind', () => {
    for (const [first, kind, body] of WORDS) {
      const target = kind === 'venn' ? 'A' : kind === 'cynefin' ? '"Complex"' : kind === 'treemap' ? '"S"' : '#1';
      const { script, errors } = parse([first, ...body, '  %% @step s', `  %% @do focus ${target}`].join('\n'));
      expect(errors, first).toEqual([]);
      expect(script?.kind, first).toBe(kind);
    }
    for (const word of ['pie', 'xychart', 'xychart-beta', 'quadrantChart', 'radar-beta', 'packet', 'packet-beta', 'venn-beta', 'cynefin-beta', 'sankey', 'sankey-beta', 'treemap', 'treemap-beta']) expect(KIND_WORDS, word).toContain(word);
  });

  test('when a diagram starts with one of their first words after a front matter, a settings line, a comment and a blank line, or the word has a space after it, it is still read as that kind', () => {
    for (const [first, kind, body] of WORDS) {
      const target = kind === 'venn' ? 'A' : kind === 'cynefin' ? '"Complex"' : kind === 'treemap' ? '"S"' : '#1';
      const tail = ['  %% @step s', `  %% @do focus ${target}`];
      const framed = parse(['---', 'title: Chart', '---', '%%{init: {"theme": "default"}}%%', '%% a comment', '', first, ...body, ...tail].join('\n'));
      expect(framed.errors, `${first} after a front matter`).toEqual([]);
      expect(framed.script?.kind, `${first} after a front matter`).toBe(kind);
      const spaced = parse([`${first} `, ...body, ...tail].join('\n'));
      expect(spaced.errors, `${first} with a space`).toEqual([]);
      expect(spaced.script?.kind, `${first} with a space`).toBe(kind);
    }
  });

  test('when a word only starts like one of their first words ("pies", "radar", "venn"), the diagram cannot be animated', () => {
    for (const word of ['pies', 'radar', 'venn', 'cynefin', 'quadrantCharts']) {
      expect(parse([word, '  %% @step s'].join('\n')).errors.map((e) => e.kind), word).toEqual(['unsupported-diagram']);
    }
  });

  test('when #n names a part of a kind whose parts are numbered, it is a number; in a Venn diagram it is an ID, and in a Cynefin diagram or a treemap, which have no IDs, it is unsupported-name', () => {
    for (const [first, , body] of WORDS.filter(([, k]) => !['venn', 'cynefin', 'treemap'].includes(k))) {
      const { script } = parse([first, ...body, ...STEP].join('\n'));
      expect(script?.steps[0]?.events[0], first).toEqual({ type: 'focus', parts: ['#1'], line: body.length + 3 });
    }
    expect(parse(['venn-beta', '  set A', ...STEP].join('\n')).errors).toEqual([]);
    for (const first of ['cynefin-beta', 'treemap-beta']) {
      expect(parse([first, ...STEP].join('\n')).errors.map((e) => [e.kind, e.message]), first).toEqual([
        ['unsupported-name', `@do focus #1: "#1" is read as an ID, and the parts of ${first === 'cynefin-beta' ? 'a Cynefin diagram' : 'a treemap'} have none: write it in quotes ("#1")`],
      ]);
    }
  });

  test('when a pie, XY, radar, packet or treemap script declares items, gives a place room, moves an item or makes a place busy, each line is unsupported-event, and the message says why', () => {
    const { errors } = parse(['radar-beta', '  axis a, b, c', '  curve x{1, 2, 3}', '  %% @item A', '  %% @cap x 2', '  %% @step s', '  %% @do A at x', '  %% @do busy x', '  %% @do note x high', '  %% @do flag x ok'].join('\n'));
    expect(errors.map((e) => [e.kind, e.line, e.message])).toEqual([
      ['unsupported-event', 4, '@item: items cannot be used in a radar chart; light its curves with focus, or bring them in with show'],
      ['unsupported-event', 5, '@cap: items cannot be used in a radar chart; light its curves with focus, or bring them in with show'],
      ['unsupported-event', 7, '@do A at x: items cannot be used in a radar chart; light its curves with focus, or bring them in with show'],
      ['unsupported-event', 8, '@do busy x: "busy" cannot be used in a radar chart: its curves are values, where no work is done'],
    ]);
    for (const [first, body] of [['pie', ['  "A" : 1']], ['xychart-beta', ['  x-axis [a]', '  bar [1]']], ['packet-beta', ['  0-7: "A"']], ['treemap-beta', ['"S"', '    "a": 1']]] as const) {
      expect(parse([first, ...body, '  %% @step s', '  %% @do A at #1'].join('\n')).errors.map((e) => e.kind), first).toEqual(['unsupported-event']);
    }
  });

  test('when a quadrant chart, a Venn diagram, a Cynefin diagram or a Sankey diagram moves items and makes a place busy, nothing is a mistake before it is drawn', () => {
    const sources = [
      ['quadrantChart', '  quadrant-1 Go', '  A: [0.2, 0.2]', '  %% @step s', '  %% @do X "A" -> "Go"', '  %% @do busy "Go" 1 checking'],
      ['venn-beta', '  set A', '  set B', '  %% @step s', '  %% @do X A -> B', '  %% @do busy B'],
      ['cynefin-beta', '  complex', '    "x"', '  %% @step s', '  %% @do X "Chaotic" -> "Complex"'],
      ['sankey-beta', 'a,b,1', '  %% @step s', '  %% @do X "a" -> "b"', '  %% @do busy "b"'],
    ];
    for (const lines of sources) expect(parse(lines.join('\n')).errors, lines[0]).toEqual([]);
  });

  test('when a script shows or hides a quadrant or a Cynefin domain (the background of the chart), the line is unsupported-event before the diagram is drawn, and later steps are read as though it were drawn', () => {
    const quadrant = parse(['quadrantChart', '  quadrant-2 "Do  now"', '  A: [0.2, 0.8]', '  %% @hide "Do now"', '  %% @step s', '  %% @do hide "A" "Do now"', '  %% @step t', '  %% @do X "A" -> "Do now"'].join('\n'));
    expect(quadrant.errors.map((e) => [e.kind, e.line, e.message])).toEqual([
      ['unsupported-event', 4, '@hide: "Do now" cannot be shown or hidden: the quadrants of a quadrant chart are its background'],
      ['unsupported-event', 6, '@do hide: "Do now" cannot be shown or hidden: the quadrants of a quadrant chart are its background'],
    ]);
    expect(quadrant.script?.steps[1]?.events).toEqual([{ type: 'move', item: 'X', from: '"A"', to: '"Do now"', not: [], line: 8 }]);
    const cynefin = parse(['cynefin-beta', '  complex', '    "Probe"', '  %% @step s', '  %% @do show "Clear"', '  %% @do hide "Probe"'].join('\n'));
    expect(cynefin.errors.map((e) => [e.kind, e.line])).toEqual([['unsupported-event', 5]]);
    expect(cynefin.script?.steps[0]?.events).toEqual([{ type: 'hide', parts: ['"Probe"'], line: 6 }]);
  });

  test('when the source of one of these kinds has a long line of hostile characters after each word its lines start with, the time to read its script and what its reader reads from the source grows no faster than the line', () => {
    const heads: Record<string, string[]> = {
      pie: ['  "a" : ', '  "a" :', '  title '],
      xychart: ['  x-axis [', '  x-axis "a" [', '  bar [', '  line "a" ['],
      quadrantChart: ['  quadrant-1 ', '  a: [', '  a:::b: [', '  "a": [0.5, '],
      radar: ['  axis ', '  axis a["', '  curve ', '  curve a["b"]{'],
      packet: ['  0-15: ', '  +16: ', '  0-', '  +'],
      venn: ['  set ', '  union ', '  text ', '  set a["', '  union a,'],
      cynefin: ['  complex', '  complex --> ', '    "', "    '"],
      sankey: ['', '"', 'a,', 'a,b,', '"a",'],
      treemap: ['"a"', '"a": ', '    "a"', "'a': ", '"a":::'],
    };
    for (const [kind, words] of Object.entries(heads)) {
      const syntax = KINDS.find((k) => k.kind === kind)!;
      // An XY chart is read from its drawing alone: nothing of its source is.
      const read = sourceReaderOf(syntax.kind);
      expect(read === null, `${kind}: has no reader of its source`).toBe(kind === 'xychart');
      const source = (line: string) => `${syntax.words[0]}\n${line}\n  %% @step s\n  %% @do focus "a"`;
      expect(slowGrowth((line) => parse(source(line)), words), `${kind}: the script`).toEqual([]);
      if (read) expect(slowGrowth((line) => read(source(line)), words), `${kind}: the source`).toEqual([]);
    }
  }, 120_000);
});

describe('the value Mermaid shows after a pie slice\'s label', () => {
  test('when a pie shows its values, the value in brackets is taken off the end of a label, a label keeps brackets of its own, and a label of many " [" takes time in proportion to its length', () => {
    expect(['Dogs [42]', 'A [b] [3]', 'a [b [c] [1]', 'No value', 'x]', 'a []'].map(withoutValue)).toEqual(['Dogs', 'A [b]', 'a [b [c]', 'No value', 'x]', 'a']);
    const g = growth((n) => cpuMs(() => withoutValue(`${' ['.repeat(n)}]x [5]`)), 5_000, 20_000);
    expect(g.ratio, g.said).toBeLessThanOrEqual(g.limit);
  });
});

describe('the points of a quadrant chart', () => {
  test('when many points have the same text, each written point goes with the nearest drawn one not yet taken, and many at one place take time in proportion to them', () => {
    const at = (x: number, y: number) => ({ text: 'p', at: [x, y] });
    expect(matched([{ text: 'p', x: 0.5, y: 0.5 }, { text: 'p', x: 0.2, y: 0.2 }, { text: 'p', x: 0.5, y: 0.5 }], [at(0.2, 0.2), at(0.5, 0.5), at(0.5, 0.5)])).toEqual([1, 0, 2]);
    expect(matched([{ text: 'p', x: 0.5, y: 0.5 }], [at(0.9, 0.9)])).toBeNull();
    const same = (n: number) => ({ written: Array.from({ length: n }, () => ({ text: 'p', x: 0.5, y: 0.5 })), drawn: Array.from({ length: n }, () => at(0.5, 0.5)) });
    const g = growth((n) => { const { written, drawn } = same(n); return cpuMs(() => matched(written, drawn)); }, 2_000, 16_000);
    expect(g.ratio, g.said).toBeLessThanOrEqual(g.limit);
  });
});

describe('the rows of a packet diagram drawn without bit numbers', () => {
  // A field of almost every bit, then one bit: any row of half the bits or more puts the big field's
  // first block alone in the first row, and the rest in the second.
  const bits = 1_000_000;
  const fields = [{ start: 0, end: bits - 2 }, { start: bits - 1, end: bits - 1 }];

  test('when the rows drawn can be made, the bits of a row are found with little work', () => {
    const r = byRows(fields, [1, 2]);
    expect(r.groups).toEqual([[0, 1], [2]]);
    expect(r.work).toBeLessThan(10);
  });

  test('when no number of bits in a row gives the rows drawn, the search stops at its budget of 200,000 blocks and the rows are not read', () => {
    const r = byRows(fields, [1, 3]);
    expect(r.groups).toBeNull();
    expect(r.work).toBeLessThanOrEqual(200_000);
    expect(r.work).toBeGreaterThan(190_000);
  });
});
