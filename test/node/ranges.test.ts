import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import { buildTimeline } from '../../src/script/timeline.js';
import { planSteps } from '../../src/player/plan.js';
import { resolveOptions } from '../../src/script/options.js';
import type { Options } from '../../src/script/types.js';

const flow = (...lines: string[]) => ['flowchart LR', '  x --> y', ...lines].join('\n');

/** The line number of the last line of `flow(...lines)`. */
const lastLine = (lines: string[]) => lines.length + 2;

function errorsOf(...lines: string[]) {
  return parse(flow(...lines)).errors.map((e) => [e.kind, e.line]);
}

describe('value ranges', () => {
  const cases: { what: string; write: (v: string) => string[]; ok: string[]; bad: string[]; check: (v: string) => unknown; expected: (v: string) => unknown }[] = [
    {
      what: 'tone in @item',
      write: (v) => [`%% @item A tone=${v}`],
      ok: ['1', '6'], bad: ['0', '7', 'red', '2.5'],
      check: (v) => parse(flow(`%% @item A tone=${v}`)).script?.items[0]?.tone, expected: Number,
    },
    {
      what: 'tone in "A tone n"',
      write: (v) => ['%% @step s', '%% @do A at x', `%% @do A tone ${v}`],
      ok: ['1', '6'], bad: ['0', '7', 'red'],
      check: (v) => parse(flow('%% @step s', '%% @do A at x', `%% @do A tone ${v}`)).script?.steps[0]?.events.length, expected: () => 2,
    },
    {
      what: 'the count of @cap',
      write: (v) => [`%% @cap x ${v}`],
      ok: ['1', '50'], bad: ['0', '51', 'many', '1.5'],
      check: (v) => parse(flow(`%% @cap x ${v}`)).script?.caps[0]?.value, expected: Number,
    },
    {
      what: 'w in @item',
      write: (v) => [`%% @item A w=${v}`],
      ok: ['24', '240'], bad: ['23', '241', 'wide'],
      check: (v) => parse(flow(`%% @item A w=${v}`)).script?.items[0]?.width, expected: Number,
    },
    {
      what: 'the factor of @dur',
      write: (v) => ['%% @step s', `%% @dur ${v}`],
      ok: ['0.01', '20'], bad: ['0', '20.5', '-1', 'long'],
      check: (v) => parse(flow('%% @step s', `%% @dur ${v}`)).script?.steps[0]?.dur, expected: Number,
    },
  ];

  for (const c of cases) {
    test(`when ${c.what} is at its lower or upper bound, it is accepted`, () => {
      for (const v of c.ok) {
        expect(errorsOf(...c.write(v)), v).toEqual([]);
        expect(c.check(v), v).toEqual(c.expected(v));
      }
    });
    test(`when ${c.what} is outside its range or not a number, it is bad-value on its line and the directive is dropped`, () => {
      for (const v of c.bad) {
        const lines = c.write(v);
        expect(errorsOf(...lines), v).toEqual([['bad-value', lastLine(lines)]]);
      }
    });
  }

  test('when a dropped @item tone is outside its range, the item is not declared', () => {
    expect(parse(flow('%% @item A tone=9')).script?.items).toEqual([]);
  });

  test('when the number of busy steps is 0 or not an integer, it is bad-value', () => {
    expect(errorsOf('%% @step s', '%% @do busy x 0')).toEqual([['bad-value', 4]]);
    expect(errorsOf('%% @step s', '%% @do busy x 1.5')).toEqual([['bad-value', 4]]);
  });

  test('when the number of busy steps is more than the steps left, it is not an error', () => {
    expect(errorsOf('%% @step s', '%% @do busy x 99', '%% @step t')).toEqual([]);
  });

  test('when the number of busy steps is more than the steps left, the bar runs to the last step and stops there', () => {
    const lines = ['%% @step one', '%% @step two', '%% @do busy x 99 working', '%% @step three'];
    const { script } = parse(flow(...lines));
    const timeline = buildTimeline(script!);
    const { busy } = planSteps(timeline.script, timeline.worlds);
    // Started at step 2 of 3, so it covers steps 2 and 3, not 99.
    expect(busy).toEqual([expect.objectContaining({ node: 'x', start: 2, count: 2 })]);
  });

  test('when the number of busy steps is exactly the steps left, the bar covers them all; when it is fewer, it covers that many', () => {
    const steps = (n: number) => {
      const { script } = parse(flow('%% @step one', `%% @do busy x ${n}`, '%% @step two', '%% @step three'));
      const timeline = buildTimeline(script!);
      return planSteps(timeline.script, timeline.worlds).busy.map((b) => b.count);
    };
    expect(steps(3)).toEqual([3]);
    expect(steps(2)).toEqual([2]);
    expect(steps(4)).toEqual([3]);
  });
});

describe('option ranges', () => {
  const numeric: [keyof Options, string[], string[]][] = [
    ['step', ['0', '7'], ['-1', '1.5', 'first']],
    ['t', ['0', '1'], ['-0.1', '1.1', 'half']],
    ['group', ['1', '9'], ['0', '1.5']],
    ['speed', ['0.5', '1', '2'], ['3', '1.5', 'fast']],
    ['stepMs', ['200', '20000'], ['199', '20001']],
    ['holdMs', ['0', '20000'], ['-1', '20001']],
    ['item', ['24', '240'], ['23', '241']],
  ];
  for (const [name, ok, bad] of numeric) {
    test(`when option ${name} is at its bounds it is used; outside them it is bad-value and the default is used`, () => {
      for (const v of ok) expect(parse(flow(`%% @option ${name} ${v}`)).script?.options[name], v).toBe(Number(v));
      for (const v of bad) {
        const { script, errors } = parse(flow(`%% @option ${name} ${v}`));
        expect(errors.map((e) => [e.kind, e.line]), v).toEqual([['bad-value', 3]]);
        expect(resolveOptions(script!.options)[name], v).toBe(resolveOptions({})[name]);
      }
    });
  }

  const choices: [keyof Options, string[]][] = [
    ['mode', ['step', 'play', 'static']],
    ['loop', ['on', 'off']],
    ['view', ['anim', 'mermaid', 'overview']],
    ['legend', ['closed', 'open', 'none']],
    ['controls', ['on', 'off']],
    ['spacing', ['keep', 'wide']],
  ];
  for (const [name, values] of choices) {
    test(`when option ${name} is one of its choices it is used; any other word is bad-value`, () => {
      for (const v of values) expect(parse(flow(`%% @option ${name} ${v}`)).script?.options[name]).toBe(v);
      expect(errorsOf(`%% @option ${name} maybe`)).toEqual([['bad-value', 3]]);
      expect(errorsOf(`%% @option ${name}`)).toEqual([['bad-value', 3]]);
    });
  }
});
