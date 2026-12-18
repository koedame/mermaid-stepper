import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import { parseEvent } from '../../src/script/event.js';
import { syntaxOf } from '../../src/script/kinds.js';
import { quote, readName } from '../../src/script/parts.js';
import { LIMITS, type Script } from '../../src/script/types.js';

const flow = (...lines: string[]) => ['flowchart LR', '  a[Make tea] --> b --> c', ...lines].join('\n');
const gantt = (...lines: string[]) => ['gantt', '  dateFormat YYYY-MM-DD', '  section Plan', '    Design :t1, 2026-03-02, 3d', '    Build :t2, after t1, 4d', ...lines].join('\n');
const journey = (...lines: string[]) => ['journey', '  section Choose', '    Browse: 5: Me', '    Pay: 3: Me', ...lines].join('\n');
const sequence = (...lines: string[]) => ['sequenceDiagram', '  A->>B: hello', '  B-->>A: hi', ...lines].join('\n');

function read(source: string): Script {
  const { script, errors } = parse(source);
  expect(errors).toEqual([]);
  if (!script) throw new Error('no script');
  return script;
}
const events = (source: string) => read(source).steps.flatMap((s) => s.events);
const kinds = (source: string) => parse(source).errors.map((e) => [e.kind, e.line]);
const event = (text: string, kind = 'flowchart' as Parameters<typeof syntaxOf>[0]) => parseEvent(text, 1, syntaxOf(kind));

describe('focus, show, hide and @hide', () => {
  test('when focus, show and hide name parts, each event lists them as written, each once, in the written order', () => {
    expect(events(flow('%% @hide c', '%% @step s', '%% @do focus a b a', '%% @do show c', '%% @do hide "Make tea" b'))).toEqual([
      { type: 'focus', parts: ['a', 'b'], line: 5 },
      { type: 'show', parts: ['c'], line: 6 },
      { type: 'hide', parts: ['"Make tea"', 'b'], line: 7 },
    ]);
  });

  test('when spotlight names parts, it lists them as focus does: as written, each once, and a spotlight with none is bad-do', () => {
    expect(events(flow('%% @step s', '%% @do spotlight a b a'))).toEqual([{ type: 'spotlight', parts: ['a', 'b'], line: 4 }]);
    expect(kinds(flow('%% @step s', '%% @do spotlight'))).toEqual([['bad-do', 4]]);
    expect(event('spotlight x -> y')).toMatchObject({ kind: 'bad-do' });
  });

  test('when spotlight is the first word of an item event, it is bad-do, as focus is', () => {
    expect(kinds(flow('%% @step s', '%% @do spotlight -> b'))).toEqual([['bad-do', 4]]);
    expect(kinds(flow('%% @item spotlight', '%% @step s'))).toEqual([['bad-value', 3]]);
  });

  test('when zoom names parts, it lists them as written, each once; "zoom -" is the whole diagram, with no parts', () => {
    expect(events(flow('%% @step s', '%% @do zoom a b a', '%% @step t', '%% @do zoom -'))).toEqual([
      { type: 'zoom', parts: ['a', 'b'], line: 4 },
      { type: 'zoom', parts: [], line: 6 },
    ]);
  });

  test('when zoom names no part, or a "-" has something after it, or an arrow follows, it is bad-do', () => {
    expect(kinds(flow('%% @step s', '%% @do zoom'))).toEqual([['bad-do', 4]]);
    expect(kinds(flow('%% @step s', '%% @do zoom - a'))).toEqual([['bad-do', 4]]);
    expect(kinds(flow('%% @step s', '%% @do zoom -> b'))).toEqual([['bad-do', 4]]);
    expect(event('zoom x -> y')).toMatchObject({ kind: 'bad-do' });
  });

  test('when zoom is the name of an item, it is bad-value, as focus is', () => {
    expect(kinds(flow('%% @item zoom', '%% @step s'))).toEqual([['bad-value', 3]]);
  });

  test('when zoom names a part that is hidden, it is hidden-part and is dropped', () => {
    const { errors, script } = parse(flow('%% @hide b', '%% @step s', '%% @do zoom b'));
    expect(errors.map((e) => [e.kind, e.line])).toEqual([['hidden-part', 5]]);
    expect(script?.steps.map((s) => s.events.length)).toEqual([0]);
  });

  test('when @hide is written on several lines, each line is kept, with its parts', () => {
    expect(read(flow('%% @hide b', '%% @hide c "Make tea"', '%% @step s')).hidden).toEqual([
      { parts: ['b'], line: 3 },
      { parts: ['c', '"Make tea"'], line: 4 },
    ]);
  });

  test('when focus, show or hide names no part, it is bad-do; when @hide names none, it is bad-value', () => {
    expect(kinds(flow('%% @step s', '%% @do focus', '%% @do show', '%% @do hide'))).toEqual([['bad-do', 4], ['bad-do', 5], ['bad-do', 6]]);
    expect(parse(flow('%% @step s', '%% @do focus')).errors[0]?.message).toBe('@do focus: "focus" needs at least one part to light');
    expect(kinds(flow('%% @hide', '%% @step s'))).toEqual([['bad-value', 3]]);
  });

  test('when focus, show or hide is the first word of an item event (an item called focus), it is bad-do, and says the word cannot name an item', () => {
    for (const word of ['focus', 'show', 'hide']) {
      const { errors } = parse(flow('%% @step s', `%% @do ${word} a -> b`));
      expect(errors).toEqual([{ kind: 'bad-do', line: 4, message: `@do ${word} a -> b: "${word}" is the name of an event, so an item cannot be called "${word}": rename the item` }]);
    }
  });

  test('when focus, show or hide is an item ID in @item or after copy, it is bad-value', () => {
    for (const word of ['focus', 'show', 'hide']) {
      expect(kinds(flow(`%% @item ${word}`, '%% @step s', `%% @do A a -> b`, `%% @do A copy ${word} -> c`))).toEqual([['bad-value', 3], ['bad-value', 6]]);
    }
  });

  test(`when one line names ${LIMITS.partsPerLine} parts it is read; with one more it is over-limit, and the diagram stays static`, () => {
    const names = (n: number) => Array.from({ length: n }, (_, k) => `p${k}`).join(' ');
    expect(parse(flow('%% @step s', `%% @do focus ${names(LIMITS.partsPerLine)}`)).errors).toEqual([]);
    expect(kinds(flow('%% @step s', `%% @do focus ${names(LIMITS.partsPerLine + 1)}`))).toEqual([['over-limit', 4]]);
    expect(kinds(flow(`%% @hide ${names(LIMITS.partsPerLine + 1)}`, '%% @step s'))).toEqual([['over-limit', 3]]);
  });

  test('when a line writes a part twice or names a range, the repeat is not counted and a range counts as one, so 100 counted parts are read and a 101st is over-limit', () => {
    const names = (n: number) => Array.from({ length: n }, (_, k) => `p${k}`);
    // 99 parts, the first written again, and a range that reaches 999,999 parts: 100 counted.
    const hundred = [...names(99), 'p0', '#1..#999999'].join(' ');
    expect(parse(flow('%% @step s', `%% @do focus ${hundred}`)).errors).toEqual([]);
    expect(parse(flow(`%% @hide ${hundred}`, '%% @step s')).errors).toEqual([]);
    // 100 parts and a range is the 101st counted.
    const more = [...names(LIMITS.partsPerLine), '#1..#999999'].join(' ');
    expect(kinds(flow('%% @step s', `%% @do show ${more}`))).toEqual([['over-limit', 4]]);
    expect(kinds(flow(`%% @hide ${more}`, '%% @step s'))).toEqual([['over-limit', 3]]);
  });

  test('when a line goes over the limit, reading stops there: the mistakes of the lines after it are not given', () => {
    const names = Array.from({ length: LIMITS.partsPerLine + 1 }, (_, k) => `p${k}`).join(' ');
    const { errors } = parse(flow('%% @step s', `%% @do focus ${names}`, '%% @do focus nowhere', '%% @do focus', '%% @step t'));
    expect(errors.map((e) => [e.kind, e.line])).toEqual([['over-limit', 4]]);
  });

  test('when a source has no directive but @hide, it is a scripted diagram', () => {
    expect(read(flow('%% @hide b')).hidden).toEqual([{ parts: ['b'], line: 3 }]);
  });
});

describe('names in quotes', () => {
  test('when a part is named in quotes where a node is written, the name is the text in quotes, in every event and directive that names a node', () => {
    const s = read(flow('%% @item A Big order at="Make tea"', '%% @cap "Make tea" 2', '%% @note "Make tea" boiling', '%% @step s',
      '%% @do B "Make tea" -> "b c" not "d e" f', '%% @do A ~> "x y" -> b', '%% @do C at "Make tea"', '%% @do A copy D -> "Make tea"',
      '%% @do busy "Make tea" 2 boiling', '%% @do flag "Make tea" ok', '%% @do note "Make tea" boiling now'));
    expect(s.items).toEqual([{ id: 'A', label: 'Big order', tone: null, at: '"Make tea"', width: null, line: 3 }]);
    expect(s.caps).toEqual([{ node: '"Make tea"', value: 2, line: 4 }]);
    expect(s.notes).toEqual([{ node: '"Make tea"', value: 'boiling', line: 5 }]);
    expect(s.steps[0]?.events).toEqual([
      { type: 'move', item: 'B', from: '"Make tea"', to: '"b c"', not: ['"d e"', 'f'], line: 7 },
      { type: 'bounce', item: 'A', from: null, via: '"x y"', to: 'b', line: 8 },
      { type: 'at', item: 'C', node: '"Make tea"', line: 9 },
      { type: 'copy', item: 'A', as: 'D', to: '"Make tea"', line: 10 },
      { type: 'busy', node: '"Make tea"', steps: 2, label: 'boiling', line: 11 },
      { type: 'flag', node: '"Make tea"', mark: 'ok', line: 12 },
      { type: 'note', node: '"Make tea"', text: 'boiling now', line: 13 },
    ]);
  });

  test('when a quote holds \\" and \\\\, they are a quote mark and a backslash; any other backslash is kept', () => {
    const e = event('focus "say \\"hi\\"" "a\\\\b" "c\\d"');
    expect(e).toEqual({ type: 'focus', parts: ['"say \\"hi\\""', '"a\\\\b"', '"c\\\\d"'], line: 1 });
    expect(readName('"say \\"hi\\""', false)).toEqual({ by: 'text', text: 'say "hi"' });
    expect(readName(quote('c\\d'), false)).toEqual({ by: 'text', text: 'c\\d' });
  });

  test('when a quote is not closed, is empty, or has no space after it, the event is bad-do and the directive bad-value, each saying what to write', () => {
    expect(event('focus "Make tea')).toEqual({ kind: 'bad-do', line: 1, message: '@do focus "Make tea: the quote that starts at "Make is not closed' });
    expect(event('focus ""')).toEqual({ kind: 'bad-do', line: 1, message: '@do focus "": "" names nothing: write the text between the quotes' });
    expect(event('focus "Make"tea')).toEqual({ kind: 'bad-do', line: 1, message: '@do focus "Make"tea: write a space after the closing quote of "Make"' });
    expect(kinds(flow('%% @cap "Make 2', '%% @note "" x', '%% @item A at="b', '%% @step s'))).toEqual([['bad-value', 3], ['bad-value', 4], ['bad-value', 5]]);
  });

  test('when text in quotes is written where no part is named (a label, a note, the text of busy, an item ID), it stays text, as before', () => {
    const s = read(flow('%% @item "A" Big "order" at=a', '%% @note b "a  b"', '%% @step s', '%% @do "A" = "Hello  world"', '%% @do note b "a  b"', '%% @do busy b 2 "slow"'));
    expect(s.items[0]).toMatchObject({ id: '"A"', label: 'Big "order"' });
    expect(s.notes[0]?.value).toBe('"a  b"');
    expect(s.steps[0]?.events).toEqual([
      { type: 'label', item: '"A"', text: '"Hello world"', line: 6 },
      { type: 'note', node: 'b', text: '"a b"', line: 7 },
      { type: 'busy', node: 'b', steps: 2, label: '"slow"', line: 8 },
    ]);
  });

  test('when curly quotes are written, they are not quotes: the word is an ID', () => {
    expect(event('focus “Make tea”')).toEqual({ type: 'focus', parts: ['“Make', 'tea”'], line: 1 });
  });

  test('when quoted text holds HTML, it is kept as text', () => {
    expect(event('focus "<img src=x onerror=alert(1)>"')).toEqual({ type: 'focus', parts: ['"<img src=x onerror=alert(1)>"'], line: 1 });
  });
});

describe('numbers', () => {
  test('when a kind numbers its parts, #n names one and #a..#b or #a.. several, where parts are listed', () => {
    expect(events(gantt('%% @step s', '%% @do focus #1 #2..#3 #4..', '%% @do note #2 late'))).toEqual([
      { type: 'focus', parts: ['#1', '#2..#3', '#4..'], line: 7 },
      { type: 'note', node: '#2', text: 'late', line: 8 },
    ]);
    expect(readName('#2..#3', true)).toEqual({ by: 'range', from: 2, to: 3 });
    expect(readName('#4..', true)).toEqual({ by: 'range', from: 4, to: null });
    expect(readName('#2', true)).toEqual({ by: 'number', n: 2 });
  });

  test('when a number starts with 0, or a range goes down, it is bad-value; when # is not followed by a number, it is bad-do', () => {
    expect(event('focus #0', 'gantt')).toMatchObject({ kind: 'bad-value', message: '@do focus #0: "#0": tasks are numbered from 1' });
    expect(event('focus #03', 'gantt')).toMatchObject({ kind: 'bad-value', message: '@do focus #03: "#03": write the number without a leading 0, as #3' });
    expect(event('focus #5..#2', 'gantt')).toMatchObject({ kind: 'bad-value', message: '@do focus #5..#2: "#5..#2": a range goes from the smaller number to the larger' });
    for (const word of ['#a', '#', '#3a', '#msg3']) expect(event(`focus ${word}`, 'gantt')).toMatchObject({ kind: 'bad-do', message: `@do focus ${word}: "${word}" is not a number: write # and a whole number from 1, as in #3` });
  });

  test('when a range is written where one part is named, it is bad-do', () => {
    expect(event('note #2..#3 late', 'gantt')).toMatchObject({ kind: 'bad-do', message: '@do note #2..#3 late: #2..#3 names several tasks; only one can be named here' });
  });

  test('when a kind does not number its parts (every kind 0.2.0 animates), #3 and #3..#5 are IDs, as before', () => {
    expect(events(flow('%% @cap #2 2', '%% @step s', '%% @do A a -> #3', '%% @do focus #3..#5'))).toEqual([
      { type: 'move', item: 'A', from: 'a', to: '#3', not: [], line: 5 },
      { type: 'focus', parts: ['#3..#5'], line: 6 },
    ]);
    expect(readName('#3', false)).toEqual({ by: 'id', id: '#3' });
  });

  test('when a huge range is written, it is read as written: the drawing says how many parts there are', () => {
    expect(event('focus #1..#999999', 'gantt')).toEqual({ type: 'focus', parts: ['#1..#999999'], line: 1 });
  });

  test('when a timeline has time points before its first section (which Mermaid does not draw), naming one by number is number-unavailable', () => {
    const { errors, script } = parse(['timeline', '  2019 : Before', '  section A', '    2020 : One', '  %% @step s', '  %% @do focus #1', '  %% @do focus "2020"'].join('\n'));
    expect(errors).toEqual([{ kind: 'number-unavailable', line: 6, message: expect.stringContaining('Mermaid does not draw the time points written before the first section') }]);
    expect(script?.steps[0]?.events).toEqual([{ type: 'focus', parts: ['"2020"'], line: 7 }]);
    expect(parse(['timeline', '  section A', '    2020 : One', '  %% @step s', '  %% @do focus #1'].join('\n')).errors).toEqual([]);
  });

  test('when a Gantt chart is drawn with displayMode compact or has a section with no task, #n is kept: the drawing tells whether its tasks keep the order written', () => {
    const compact = parse(['---', 'displayMode: compact', '---', 'gantt', '  dateFormat YYYY-MM-DD', '  One :a, 2024-01-01, 2d', '  %% @hide #1', '  %% @step s', '  %% @do show #1', '  %% @do focus a'].join('\n'));
    expect(compact.errors).toEqual([]);
    expect(compact.script?.hidden).toEqual([{ parts: ['#1'], line: 7 }]);
    expect(parse(['%%{init: {"gantt": {"displayMode": "compact"}}}%%', 'gantt', '  One :a, 2024-01-01, 2d', '  %% @step s', '  %% @do focus #1'].join('\n')).errors).toEqual([]);
    expect(parse(['gantt', '  dateFormat YYYY-MM-DD', '  section Empty', '  section Full', '    One :a, 2024-01-01, 1d', '  %% @step s', '  %% @do focus #1'].join('\n')).errors).toEqual([]);
  });

  test('when a git graph puts its branches in another order with order:, numbers are read: they count commits, which keep the order written', () => {
    expect(parse(['gitGraph', '  commit id: "a"', '  branch zz order: 1', '  checkout zz', '  commit id: "b"', '  %% @step s', '  %% @do focus #2'].join('\n')).errors).toEqual([]);
  });
});

describe('the kinds of 0.3.0', () => {
  test('when a part of a user journey or a timeline is named by a word without quotes, it is unsupported-name: their parts have no IDs', () => {
    expect(parse(journey('%% @step s', '%% @do focus Browse')).errors).toEqual([{ kind: 'unsupported-name', line: 6, message: '@do focus Browse: "Browse" is read as an ID, and the parts of a user journey have none: write it in quotes ("Browse") or by its number (#1)' }]);
    expect(parse(journey('%% @step s', '%% @do focus "Browse" #2')).errors).toEqual([]);
  });

  test('when a sequence diagram has @cap or busy, they are unsupported-event; items, focus, show, hide, @hide, note and flag are read', () => {
    expect(kinds(sequence('%% @item P', '%% @cap A', '%% @step s', '%% @do P -> #1', '%% @do busy A', '%% @do X A -> B'))).toEqual([
      ['unsupported-event', 5], ['unsupported-event', 8],
    ]);
    expect(parse(sequence('%% @cap A', '%% @step s')).errors[0]?.message).toBe('@cap cannot be used in a sequence diagram: items wait at the end of a message, and a participant\'s box is at the top and bottom of the diagram, away from where things happen');
    expect(parse(sequence('%% @hide #2', '%% @step s', '%% @do focus #1 A', '%% @do show #2', '%% @do note #1 sent', '%% @do flag #2 ok')).errors).toEqual([]);
  });

  test('when a git graph says its direction after its first word, with or without a colon, it is read', () => {
    expect(read(['gitGraph TB:', '  commit', '  %% @step s'].join('\n')).direction).toBe('TB');
    expect(read(['gitGraph BT:', '  commit', '  %% @step s'].join('\n')).direction).toBe('BT');
    expect(read(['gitGraph:', '  commit', '  %% @step s'].join('\n'))).toMatchObject({ kind: 'gitGraph', direction: 'LR' });
  });
});

describe('hidden parts, read without the drawing', () => {
  test('when an event touches a part hidden under the same name, it is hidden-part and is dropped', () => {
    const { errors, script } = parse(flow('%% @hide b', '%% @step s', '%% @do A a -> b', '%% @do focus b', '%% @do note b x', '%% @step t', '%% @do show b', '%% @do A a -> b'));
    expect(errors.map((e) => [e.kind, e.line])).toEqual([['hidden-part', 5], ['hidden-part', 6], ['hidden-part', 7]]);
    expect(errors[0]?.message).toBe('"b" is hidden at this step: show it first, in this step or an earlier one');
    expect(script?.steps.map((s) => s.events.map((e) => e.type))).toEqual([[], ['show', 'move']]);
  });

  test('when a part that is shown is shown, or one that is hidden is hidden, under the same name, it is bad-do', () => {
    expect(parse(flow('%% @step s', '%% @do show b')).errors).toEqual([{ kind: 'bad-do', line: 4, message: '"b" is already shown at this step' }]);
    expect(parse(flow('%% @hide b', '%% @step s', '%% @do hide b')).errors).toEqual([{ kind: 'bad-do', line: 5, message: '"b" is already hidden at this step' }]);
  });

  test('when a part is shown while another name is hidden, it is left to the drawing to tell, since both names may name one part', () => {
    expect(parse(flow('%% @hide b', '%% @step s', '%% @do show "B label"')).errors).toEqual([]);
  });

  test('when a part an item is on is hidden, it is hidden-part', () => {
    expect(parse(flow('%% @step s', '%% @do A at b', '%% @do hide b')).errors).toEqual([{ kind: 'hidden-part', line: 5, message: '"b" cannot be hidden while items are on it: move them away or end them first' }]);
  });

  test('when @item puts an item on a part hidden from the start, only its place is dropped, with hidden-part', () => {
    const { errors, script } = parse(flow('%% @hide b', '%% @item A at=b', '%% @step s'));
    expect(errors).toEqual([{ kind: 'hidden-part', line: 4, message: '"at" of @item A: "b" is hidden at this step: show it first, in this step or an earlier one' }]);
    expect(script?.items[0]?.at).toBeNull();
  });
});

describe('lines that break Mermaid', () => {
  test('when a script line is inside a data block of an event modeling diagram, it is script-in-data, and the diagram stays static', () => {
    const { errors } = parse(['eventmodeling', 'data ItemData {', '  %% @step s', '  name: string', '}', '%% @step t'].join('\n'));
    expect(errors.map((e) => [e.kind, e.line])).toEqual([['script-in-data', 3]]);
  });
});
