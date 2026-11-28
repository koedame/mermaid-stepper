import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';

const flow = (...lines: string[]) => ['flowchart LR', '  a --> b --> c', ...lines].join('\n');

/** The processor time `fn` takes, in milliseconds (not wall-clock time, which other work on the machine stretches). */
function cpuTime(fn: () => void): number {
  const t0 = process.cpuUsage();
  fn();
  const d = process.cpuUsage(t0);
  return (d.user + d.system) / 1000;
}

describe('ST-0026: reading script lines', () => {
  for (const [name, separator] of [['U+2028', '\u2028'], ['U+2029', '\u2029']] as const) {
    test(`ST-0026: when a script line contains ${name}, the whole line is read as one directive`, () => {
      const { script, errors } = parse(flow(`%% @title one${separator}two`, '%% @step s', `%% @do note a left${separator}right`));
      expect(errors).toEqual([]);
      expect(script?.title).toBe(`one${separator}two`);
      expect(script?.steps[0]?.events).toHaveLength(1);
    });

    test(`ST-0026: when a 40,000-character script line contains ${name}, reading the source takes well under a second`, () => {
      const source = flow(`%% @${'a'.repeat(40_000)}${separator}x`, '%% @step s');
      expect(cpuTime(() => parse(source))).toBeLessThan(1000);
    });
  }
});
