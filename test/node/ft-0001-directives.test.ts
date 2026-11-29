import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import { resolveOptions } from '../../src/script/options.js';
import type { Script } from '../../src/script/types.js';

const flow = (...lines: string[]) => ['flowchart LR', '  a --> b --> c', ...lines].join('\n');

function read(source: string): Script {
  const { script, errors } = parse(source);
  expect(errors).toEqual([]);
  if (!script) throw new Error('no script');
  return script;
}

describe('FT-0001: whole-diagram directives', () => {
  test('FT-0001: when @title and @claim are written, the script holds their text; when omitted, they are null', () => {
    const s = read(flow('%% @title Requests in a queue', '%% @claim Arrivals faster than work fill the queue', '%% @step x'));
    expect(s.title).toBe('Requests in a queue');
    expect(s.claim).toBe('Arrivals faster than work fill the queue');
    const bare = read(flow('%% @step x'));
    expect(bare.title).toBeNull();
    expect(bare.claim).toBeNull();
  });

  test('FT-0001: when @item has a label, tone, at and w, each is read; words not starting with tone=, at= or w= form the label', () => {
    const s = read(flow('%% @item r Request #128 a=b tone=3 at=a w=80'));
    expect(s.items).toEqual([{ id: 'r', label: 'Request #128 a=b', tone: 3, at: 'a', width: 80, line: 3 }]);
  });

  test('FT-0001: when @item has only an ID, label, tone, place and width are left to the defaults', () => {
    const s = read(flow('%% @item r'));
    expect(s.items).toEqual([{ id: 'r', label: null, tone: null, at: null, width: null, line: 3 }]);
  });

  test('FT-0001: when @cap has a count it is used; when the count is left out, it is 1', () => {
    const s = read(flow('%% @cap b 3', '%% @cap c'));
    expect(s.caps).toEqual([
      { node: 'b', value: 3, line: 3 },
      { node: 'c', value: 1, line: 4 },
    ]);
    expect(read(flow('%% @step x')).caps).toEqual([]);
  });

  test('FT-0001: when @cap is given again for the same node, the later line replaces the earlier one', () => {
    const s = read(flow('%% @cap b 2', '%% @cap c', '%% @cap b 5'));
    expect(s.caps).toEqual([
      { node: 'c', value: 1, line: 4 },
      { node: 'b', value: 5, line: 5 },
    ]);
  });

  test('FT-0001: when @note is written, the node starts with that text', () => {
    const s = read(flow('%% @note c searched 0 times'));
    expect(s.notes).toEqual([{ node: 'c', value: 'searched 0 times', line: 3 }]);
  });

  test('FT-0001: when @legend gives a text it replaces the default; "off" hides the row', () => {
    const s = read(flow('%% @legend bounce Turning back means the queue was full', '%% @legend copy off'));
    expect(s.legend).toEqual([
      { effect: 'bounce', text: 'Turning back means the queue was full', line: 3 },
      { effect: 'copy', text: null, line: 4 },
    ]);
  });

  test('FT-0001: when every @option is written with a valid value, each value is read', () => {
    const s = read(flow(
      '%% @option mode static',
      '%% @option step 3',
      '%% @option t 0.25',
      '%% @option group 2',
      '%% @option speed 0.5',
      '%% @option loop on',
      '%% @option view overview',
      '%% @option legend open',
      '%% @option controls off',
      '%% @option stepMs 900',
      '%% @option holdMs 0',
      '%% @option item 80',
      '%% @option spacing wide',
    ));
    expect(s.options).toEqual({
      mode: 'static', step: 3, t: 0.25, group: 2, speed: 0.5, loop: 'on', view: 'overview',
      legend: 'open', controls: 'off', stepMs: 900, holdMs: 0, item: 80, spacing: 'wide',
    });
  });

  test('FT-0001: when no @option is written, the diagram opens with the defaults of the option table', () => {
    expect(resolveOptions(read(flow('%% @step x')).options)).toEqual({
      mode: 'step', step: 0, t: 1, group: 1, speed: 1, loop: 'off', view: 'anim',
      legend: 'closed', controls: 'on', stepMs: 1700, holdMs: 600, item: 60, spacing: 'keep',
    });
  });

  test('FT-0001: when mode is static and t is not written, the progress is 0.45', () => {
    expect(resolveOptions(read(flow('%% @option mode static')).options).t).toBe(0.45);
  });

  test('FT-0001: when install defaults are given, they apply to options the script does not write', () => {
    const o = resolveOptions(read(flow('%% @option loop on')).options, { speed: 2, loop: 'off' });
    expect(o.speed).toBe(2);
    expect(o.loop).toBe('on');
  });
});

describe('FT-0001: step directives', () => {
  test('FT-0001: when @step has a name and a caption, the text before the first colon is the name', () => {
    const s = read(flow('%% @step Arrive: request A joins: the queue', '%% @step Fullwidth：caption here', '%% @step Only name'));
    expect(s.steps.map((x) => [x.name, x.caption])).toEqual([
      ['Arrive', 'request A joins: the queue'],
      ['Fullwidth', 'caption here'],
      ['Only name', ''],
    ]);
  });

  test('FT-0001: when @dur follows a @step it sets that step’s length; when omitted, it is 1', () => {
    const s = read(flow('%% @step one', '%% @dur 2.5', '%% @step two'));
    expect(s.steps.map((x) => x.dur)).toEqual([2.5, 1]);
  });

  test('FT-0001: when @beat comes before a @step, a new group starts there and carries the name', () => {
    const s = read(flow('%% @step zero', '%% @beat Second run', '%% @step one', '%% @step two', '%% @beat Third', '%% @step three'));
    expect(s.steps.map((x) => [x.group, x.beat])).toEqual([[1, null], [2, 'Second run'], [2, null], [3, 'Third']]);
  });

  test('FT-0001: when @beat comes before the first step, it names the first group', () => {
    const s = read(flow('%% @beat First run', '%% @step one'));
    expect(s.steps.map((x) => [x.group, x.beat])).toEqual([[1, 'First run']]);
  });

  test('FT-0001: when several @do lines follow a @step, they all belong to that step in order', () => {
    const s = read(flow('%% @step one', '%% @do A a -> b', '%% @do busy b 2 working', '%% @step two', '%% @do A -> c'));
    expect(s.steps.map((x) => x.events.map((e) => e.type))).toEqual([['move', 'busy'], ['move']]);
    expect(s.steps[0]?.events[0]?.line).toBe(4);
  });
});

describe('FT-0001: how lines are written', () => {
  const base = read(flow('%% @title T', '%% @item A Item tone=2', '%% @step one: caption', '%% @do A a -> b'));
  const variants: [string, string][] = [
    ['indented', flow('    %% @title T', '\t%% @item A Item tone=2', '  %% @step one: caption', '  %% @do A a -> b')],
    ['without a space after %%', flow('%%@title T', '%%@item A Item tone=2', '%%@step one: caption', '%%@do A a -> b')],
    ['with trailing spaces', flow('%% @title T   ', '%% @item A Item tone=2  ', '%% @step one: caption \t', '%% @do A a -> b  ')],
    ['with CRLF line ends', flow('%% @title T', '%% @item A Item tone=2', '%% @step one: caption', '%% @do A a -> b').replace(/\n/g, '\r\n')],
  ];
  for (const [what, source] of variants) {
    test(`FT-0001: when the script lines are ${what}, the result is the same`, () => {
      expect(read(source)).toEqual(base);
    });
  }

  test('FT-0001: when the source starts with front matter, the kind and direction are read and lines count from the first line', () => {
    const s = parse(['---', 'title: Queue', 'config:', '  theme: base', '---', 'flowchart RL', '  a --> b', '  %% @step one', '  %% @do X a -> zz zz'].join('\n'));
    expect(s.script?.kind).toBe('flowchart');
    expect(s.script?.direction).toBe('RL');
    expect(s.script?.steps[0]?.line).toBe(8);
    expect(s.errors).toEqual([expect.objectContaining({ kind: 'bad-do', line: 9 })]);
  });

  test('FT-0001: when the source starts with a directive line, the kind and direction are read after it', () => {
    const s = parse(['%%{init: {"theme": "dark"}}%%', 'stateDiagram-v2', '  direction LR', '  a --> b', '  %% @step one'].join('\n'));
    expect(s.script?.kind).toBe('stateDiagram');
    expect(s.script?.direction).toBe('LR');
    expect(s.script?.steps[0]?.line).toBe(5);
  });

  test('FT-0001: when the header has no direction, it is TB, and TD is read as TB', () => {
    expect(read('graph\n a --> b\n %% @step x').direction).toBe('TB');
    expect(read('graph TD\n a --> b\n %% @step x').direction).toBe('TB');
    expect(read('stateDiagram\n a --> b\n %% @step x').kind).toBe('stateDiagram');
  });

  test('FT-0001: when a flowchart header has no direction, a direction line at the top (which Mermaid ignores) or in a subgraph (which turns only the subgraph) leaves it TB', () => {
    expect(read('flowchart\n direction LR\n a --> b\n %% @step x').direction).toBe('TB');
    expect(read('flowchart\n a --> b\n subgraph s\n  direction LR\n  x --> y\n end\n %% @step x').direction).toBe('TB');
  });

  test('FT-0001: when a state diagram has direction lines, only one outside composite states sets its direction', () => {
    expect(read('stateDiagram-v2\n state P {\n  direction LR\n  p1 --> p2\n }\n a --> b\n %% @step x').direction).toBe('TB');
    expect(read('stateDiagram-v2\n state P {\n  direction RL\n  p1 --> p2\n }\n direction LR\n a --> b\n %% @step x').direction).toBe('LR');
  });
});

describe('FT-0001: directives that are not in the table', () => {
  test('FT-0001: when an @option name or @legend effect is unknown, each is bad-value on its line', () => {
    const { errors } = parse(flow('%% @option colour red', '%% @legend sparkle Shiny'));
    expect(errors.map((e) => [e.kind, e.line])).toEqual([['bad-value', 3], ['bad-value', 4]]);
  });

  test('FT-0001: when @dur or @do comes before any @step, it is do-before-step and the line is dropped', () => {
    const { script, errors } = parse(flow('%% @dur 2', '%% @do A a -> b', '%% @step one'));
    expect(errors.map((e) => [e.kind, e.line])).toEqual([['do-before-step', 3], ['do-before-step', 4]]);
    expect(script?.steps[0]).toMatchObject({ dur: 1, events: [] });
  });

  test('FT-0001: when an @ word is not a directive, it is unknown-directive and the rest still reads', () => {
    const { script, errors } = parse(flow('%% @titel Typo', '%% @ nothing', '%% @step one'));
    expect(errors.map((e) => [e.kind, e.line])).toEqual([['unknown-directive', 3], ['unknown-directive', 4]]);
    expect(script?.steps).toHaveLength(1);
  });

  test('FT-0001: when no "%% @" word is a directive (an existing "%% @todo" comment), there is no script and only the unknown words are listed', () => {
    expect(parse(flow('%% @todo tidy this up', '%%', '%% @fixme'))).toEqual({
      script: null,
      errors: [
        { kind: 'unknown-directive', line: 3, message: 'Unknown directive "@todo"' },
        { kind: 'unknown-directive', line: 5, message: 'Unknown directive "@fixme"' },
      ],
    });
    expect(parse('pie\n  "a" : 1\n  %% @todo').script).toBeNull();
    expect(parse('pie\n  "a" : 1\n  %% @todo').errors.map((e) => e.kind)).toEqual(['unknown-directive']);
  });

  test('FT-0001: when parse is given null, a number or an object instead of a source, it returns no script and no error', () => {
    for (const value of [null, 42, { source: 'flowchart LR' }]) expect(parse(value as unknown as string)).toEqual({ script: null, errors: [] });
  });

  test('FT-0001: when a source has no "%% @" at all, there is no script and no error is looked for', () => {
    expect(parse('flowchart LR\n  a --> b\n%%\n  %% plain comment')).toEqual({ script: null, errors: [] });
  });
});
