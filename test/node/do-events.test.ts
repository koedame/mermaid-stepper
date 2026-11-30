import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import { buildTimeline, type World } from '../../src/script/timeline.js';
import type { ScriptError } from '../../src/script/types.js';
import { cpuMs, growth } from '../support/growth.js';

/** Reads a script on a small flowchart and returns the world after its last step. */
function run(...lines: string[]): { end: World; errors: ScriptError[]; before: World } {
  const { script, errors } = parse(['flowchart LR', '  x --> y --> z', ...lines].join('\n'));
  if (!script) throw new Error('no script');
  const { worlds } = buildTimeline(script);
  return { end: worlds[worlds.length - 1] as World, before: worlds[worlds.length - 2] as World, errors };
}

const where = (w: World, id: string) => w.items.get(id)?.node;
const queue = (w: World, node: string) => w.queues.get(node) ?? [];

describe('events of @do', () => {
  test('when "A x -> y" is applied and A is not there, A appears at x and moves to y', () => {
    const { end, errors } = run('%% @step s', '%% @do A x -> y');
    expect(errors).toEqual([]);
    expect(where(end, 'A')).toBe('y');
  });

  test('when "A x -> y" is applied and A is already there, x is skipped and A moves from where it is', () => {
    const { end } = run('%% @step s', '%% @do A at z', '%% @step t', '%% @do A x -> y');
    expect(where(end, 'A')).toBe('y');
    expect(queue(end, 'x')).toEqual([]);
    expect(queue(end, 'z')).toEqual([]);
  });

  test('when "A -> y" is applied, A moves from its node to y', () => {
    const { end } = run('%% @item A at=x', '%% @step s', '%% @do A -> y');
    expect(where(end, 'A')).toBe('y');
  });

  test('when "A -> y not z" is applied, with or without a start node, A ends at y and the untaken path is recorded', () => {
    const { script } = parse('flowchart LR\n x --> y\n %% @step s\n %% @do A x -> y not z w\n %% @step t\n %% @do A -> x not z');
    expect(script?.steps.map((s) => s.events[0])).toEqual([
      { type: 'move', item: 'A', from: 'x', to: 'y', not: ['z', 'w'], line: 4 },
      { type: 'move', item: 'A', from: null, to: 'x', not: ['z'], line: 6 },
    ]);
    const { end } = run('%% @step s', '%% @do A x -> y not z');
    expect(where(end, 'A')).toBe('y');
  });

  test('when "A ~> y" is applied, A goes to y and comes back to the same place in its queue', () => {
    const { end } = run('%% @item A at=x', '%% @item B at=x', '%% @step s', '%% @do A ~> y');
    expect(where(end, 'A')).toBe('x');
    expect(queue(end, 'x')).toEqual(['A', 'B']);
  });

  test('when "A x ~> y" is applied and A is not there, A appears at x, goes to y and comes back to x', () => {
    const { end } = run('%% @step s', '%% @do A x ~> y');
    expect(where(end, 'A')).toBe('x');
  });

  test('when "A ~> y -> z" is applied, with or without a start node, A turns back at y and ends at z', () => {
    expect(where(run('%% @item A at=x', '%% @step s', '%% @do A ~> y -> z').end, 'A')).toBe('z');
    expect(where(run('%% @step s', '%% @do A x ~> y -> z').end, 'A')).toBe('z');
  });

  test('when "A at x" is applied, A appears at x', () => {
    expect(where(run('%% @step s', '%% @do A at x').end, 'A')).toBe('x');
  });

  test('when "A copy B -> y" is applied and B is not declared, B is placed at y with A’s label and tone but no mark; A stays', () => {
    const { end } = run('%% @item A Price tone=3 at=x', '%% @step s', '%% @do A ok', '%% @do A copy B -> y');
    expect(where(end, 'A')).toBe('x');
    expect(end.items.get('B')).toEqual({ node: 'y', label: 'Price', tone: 3, mark: null, width: null });
    expect(end.items.get('A')?.mark).toBe('ok');
  });

  test('when "A copy B -> y" is applied and B is declared, B takes the declared label and tone', () => {
    const { end } = run('%% @item A Price tone=3 at=x', '%% @item B Cached tone=5', '%% @step s', '%% @do A copy B -> y');
    expect(end.items.get('B')).toMatchObject({ node: 'y', label: 'Cached', tone: 5 });
  });

  test('when "A end" or "A lost" is applied, A leaves the diagram', () => {
    const { end, before } = run('%% @item A at=x', '%% @item B at=y', '%% @step s', '%% @do A end', '%% @do B lost');
    expect(before.items.has('A')).toBe(true);
    expect(end.items.has('A')).toBe(false);
    expect(end.items.has('B')).toBe(false);
    expect(queue(end, 'x')).toEqual([]);
  });

  test('when "A = text" and "A tone n" are applied, A’s label and tone change', () => {
    const { end } = run('%% @item A at=x', '%% @step s', '%% @do A = Price 980', '%% @do A tone 4');
    expect(end.items.get('A')).toMatchObject({ label: 'Price 980', tone: 4 });
  });

  test('when ok, ng, wait and clear are applied, the mark on A changes in that order', () => {
    const marks = ['ok', 'ng', 'wait', 'clear'].map((m) => run('%% @item A at=x', '%% @step s', `%% @do A ${m}`).end.items.get('A')?.mark);
    expect(marks).toEqual(['ok', 'ng', 'wait', null]);
  });

  test('when busy, flag and note are written, they are read with their defaults', () => {
    const { script } = parse([
      'flowchart LR', ' x --> y', ' %% @step s',
      ' %% @do busy x', ' %% @do busy y 3 working hard', ' %% @do busy x checking',
      ' %% @do flag x', ' %% @do flag y ok', ' %% @do note x searched 1 time', ' %% @do note y -',
    ].join('\n'));
    expect(script?.steps[0]?.events.map(({ line: _line, ...e }) => e)).toEqual([
      { type: 'busy', node: 'x', steps: 1, label: '' },
      { type: 'busy', node: 'y', steps: 3, label: 'working hard' },
      { type: 'busy', node: 'x', steps: 1, label: 'checking' },
      { type: 'flag', node: 'x', mark: 'ng' },
      { type: 'flag', node: 'y', mark: 'ok' },
      { type: 'note', node: 'x', text: 'searched 1 time' },
      { type: 'note', node: 'y', text: null },
    ]);
  });

  test('when "note x text" and "note x -" are applied, the note under x is set and then removed', () => {
    const notes = (...lines: string[]) => buildTimeline(parse(['flowchart LR', '  x --> y --> z', ...lines].join('\n')).script!).notes;
    const set = notes('%% @note x zero', '%% @step s', '%% @do note x one');
    expect([set.at('x', 0), set.at('x', 1)]).toEqual(['zero', 'one']);
    const cleared = notes('%% @note x zero', '%% @step s', '%% @do note x -', '%% @step t', '%% @do note x two');
    expect([cleared.at('x', 0), cleared.at('x', 1), cleared.at('x', 2)]).toEqual(['zero', undefined, 'two']);
  });

  test('when two events in one step touch the same item, they apply in the written order', () => {
    const { end } = run('%% @item A at=x', '%% @step s', '%% @do A -> y', '%% @do A -> z', '%% @do A = second', '%% @do A = third');
    expect(end.items.get('A')).toMatchObject({ node: 'z', label: 'third' });
  });
});

describe('hidden parts over many steps', () => {
  test('when parts are hidden from the start and most steps do not show or hide any, those steps share one set of hidden parts, and a step that shows one has its own', () => {
    const { script } = parse(['flowchart LR', '  x --> y --> z', '  %% @hide y z', '  %% @step a', '  %% @do focus x', '  %% @step b', '  %% @do show y', '  %% @step c', '  %% @do focus x'].join('\n'));
    const { worlds } = buildTimeline(script!);
    expect(worlds.map((w) => [...w.hidden])).toEqual([['y', 'z'], ['y', 'z'], ['z'], ['z']]);
    expect([worlds[1]?.hidden === worlds[0]?.hidden, worlds[2]?.hidden === worlds[1]?.hidden, worlds[3]?.hidden === worlds[2]?.hidden]).toEqual([true, false, true]);
  });

  test('when one step shows and hides a part many times while thousands of parts are hidden, the time grows with the events, not with the events times the parts hidden', () => {
    const played = (events: number) => {
      const { script } = parse(['flowchart LR', '  x --> y', '  %% @hide y', '  %% @step a', ...Array.from({ length: events }, (_, k) => `  %% @do ${k % 2 ? 'hide' : 'show'} y`)].join('\n'));
      // Twenty thousand more parts hidden from the start, more than a source can write, so that copying them shows.
      (script!.hidden[0] as { parts: string[] }).parts.push(...Array.from({ length: 20_000 }, (_, k) => `p${k}`));
      const { worlds, errors } = buildTimeline(script!);
      expect(errors).toEqual([]);
      expect(worlds[1]?.hidden.size).toBe(20_001);
      return script!;
    };
    // Ten times the events may cost at most three times as much: copying the hidden parts for each event cost ten times.
    const g = growth((n) => { const s = played(n); return cpuMs(() => buildTimeline(s)); }, 10, 100, 5);
    expect(g.ratio, `${g.small.toFixed(1)} ms with 10 events, ${g.large.toFixed(1)} ms with 100`).toBeLessThanOrEqual(3);
  });
});

describe('quoted names', () => {
  test('when an event quotes a name with a space (a quoted entity or requirement name), the name is the text in quotes, which the drawing matches', () => {
    const { script, errors } = parse(['erDiagram', '  "DELIVERY ADDRESS" ||--o{ ORDER : has', '  %% @step s', '  %% @do x ORDER -> "DELIVERY ADDRESS"'].join('\n'));
    expect(errors).toEqual([]);
    expect(script?.steps[0]?.events).toEqual([{ type: 'move', item: 'x', from: 'ORDER', to: '"DELIVERY ADDRESS"', not: [], line: 4 }]);
  });
});

describe('reserved words', () => {
  test('when a node is named ok, "X ok -> mgr" is bad-do because words are left over', () => {
    const { errors } = parse('flowchart LR\n ok --> mgr\n %% @step s\n %% @do X ok -> mgr');
    expect(errors).toEqual([expect.objectContaining({ kind: 'bad-do', line: 4 })]);
  });

  test('when a node is named ok, "X at ok" and "X -> mgr" on two lines move X from ok', () => {
    const { script, errors } = parse('flowchart LR\n ok --> mgr\n %% @step s\n %% @do X at ok\n %% @do X -> mgr');
    expect(errors).toEqual([]);
    const { worlds } = buildTimeline(script!);
    expect(worlds[1]?.items.get('X')?.node).toBe('mgr');
  });

  test('when busy, flag or note is used as an item ID in @item or as a copy target, it is bad-value', () => {
    const { errors } = parse('flowchart LR\n x --> y\n %% @item busy\n %% @item flag Label\n %% @step s\n %% @do A at x\n %% @do A copy note -> y');
    expect(errors.map((e) => [e.kind, e.line])).toEqual([['bad-value', 3], ['bad-value', 4], ['bad-value', 7]]);
  });

  test('when an event names an item that is not there yet or has left, it is unknown-item and only that event is dropped', () => {
    const { script, errors } = parse('flowchart LR\n x --> y\n %% @step s\n %% @do A -> y\n %% @do B at x\n %% @do B end\n %% @do B = gone');
    expect(errors.map((e) => [e.kind, e.line])).toEqual([['unknown-item', 4], ['unknown-item', 7]]);
    expect(script?.steps[0]?.events.map((e) => e.type)).toEqual(['at', 'end']);
  });

  test('when "A at x" names an item already on the diagram, or "A copy B -> y" names a copy already there, it is bad-do on its line and only that event is dropped', () => {
    const { script, errors } = parse('flowchart LR\n x --> y\n %% @step s\n %% @do A at x\n %% @do A at y\n %% @do A copy B -> y\n %% @do A copy B -> x\n %% @do A -> y');
    expect(errors.map((e) => [e.kind, e.line])).toEqual([['bad-do', 5], ['bad-do', 7]]);
    expect(script?.steps[0]?.events.map((e) => e.type)).toEqual(['at', 'copy', 'move']);
    const { worlds } = buildTimeline(script!);
    expect(where(worlds[1] as World, 'A')).toBe('y');
    expect(where(worlds[1] as World, 'B')).toBe('y');
  });

  test('when an @do does not match any form, it is bad-do', () => {
    const cases = ['', 'A', 'A =>', 'A -> y not', 'A ~> y not z', 'A copy B y', 'A ok extra', 'A x', 'flag', 'flag x maybe', 'note x', 'A tone'];
    for (const text of cases) {
      const { errors } = parse(`flowchart LR\n x --> y\n %% @step s\n %% @do ${text}`);
      expect(errors, text).toEqual([expect.objectContaining({ kind: 'bad-do', line: 4 })]);
    }
  });
});
