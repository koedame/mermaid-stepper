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

/** The kinds and lines of the mistakes in a source. */
const mistakes = (source: string) => parse(source).errors.map((e) => [e.kind, e.line]);

/** A source of exactly `n` characters: a script, then comment lines that fill it up. */
function sourceOf(n: number): string {
  const lines = [flow('%% @step s')];
  let length = lines[0]!.length;
  while (length < n) {
    const room = n - length - 1;
    const line = `%% ${'x'.repeat(Math.max(0, Math.min(200, room - 3)))}`.slice(0, room);
    lines.push(line);
    length += line.length + 1;
  }
  return lines.join('\n');
}

describe('ST-0026: limits', () => {
  test('ST-0026: when the source has exactly 50,000 characters, it is read; with one more, it is over-limit', () => {
    expect(sourceOf(50_000)).toHaveLength(50_000);
    expect(mistakes(sourceOf(50_000))).toEqual([]);
    expect(mistakes(sourceOf(50_001))).toEqual([['over-limit', null]]);
  });

  test('ST-0026: when a script line has exactly 2,000 characters, it is read; with one more, it is over-limit on that line', () => {
    const line = (n: number) => `%% @title ${'t'.repeat(n - 10)}`;
    expect(line(2_000)).toHaveLength(2_000);
    expect(mistakes(flow('%% @step s', line(2_000)))).toEqual([]);
    expect(mistakes(flow('%% @step s', line(2_001)))).toEqual([['over-limit', 4]]);
  });

  test('ST-0026: when 200 nodes have a note from @note or a note event, it is read; a 201st node is over-limit on its line', () => {
    const notes = (n: number) => Array.from({ length: n }, (_, i) => (i % 2 === 0 ? `%% @note n${i} text` : `%% @do note n${i} text`));
    const at = flow('%% @step s', ...notes(200));
    expect(mistakes(at)).toEqual([]);
    expect(mistakes(flow('%% @step s', ...notes(201)))).toEqual([['over-limit', 204]]);
  });

  test('ST-0026: when the same nodes get notes again, they are counted once', () => {
    const again = Array.from({ length: 300 }, (_, i) => [...(i % 100 === 0 ? [`%% @step s${i}`] : []), `%% @do note n${i % 200} text ${i}`]).flat();
    expect(mistakes(flow(...again))).toEqual([]);
  });

  test('ST-0026: when the free places of @cap add up to 1,000 over the nodes, it is read; one more is over-limit on that line', () => {
    const caps = (n: number) => Array.from({ length: Math.ceil(n / 50) }, (_, i) => `%% @cap n${i} ${Math.min(50, n - i * 50)}`);
    expect(mistakes(flow('%% @step s', ...caps(1_000)))).toEqual([]);
    expect(mistakes(flow('%% @step s', ...caps(1_001)))).toEqual([['over-limit', 24]]);
  });

  test('ST-0026: when @cap is given again for the same node, only its latest count is added up: 21 lines of 50 for one node are read', () => {
    expect(mistakes(flow('%% @step s', ...Array.from({ length: 21 }, () => '%% @cap a 50')))).toEqual([]);
    // Raising a node's count again adds only the difference.
    const caps = [...Array.from({ length: 19 }, (_, i) => `%% @cap n${i} 50`), '%% @cap last 40', '%% @cap last 50', '%% @cap last 1'];
    expect(mistakes(flow('%% @step s', ...caps))).toEqual([]);
    expect(mistakes(flow('%% @step s', ...caps.slice(0, -1), '%% @cap last 50', '%% @cap other 1'))).toEqual([['over-limit', 26]]);
  });

  test('ST-0026: when a path choice lists 20 different paths not taken, repeats counted once, it is read with each path once; 21 is over-limit', () => {
    const not = (n: number, repeat = 1) => Array.from({ length: n * repeat }, (_, i) => `n${i % n}`).join(' ');
    const { script, errors } = parse(flow('%% @step s', `%% @do A a -> b not ${not(20, 2)}`));
    expect(errors).toEqual([]);
    const event = script?.steps[0]?.events[0];
    expect(event?.type === 'move' ? event.not : null).toEqual(Array.from({ length: 20 }, (_, i) => `n${i}`));
    expect(mistakes(flow('%% @step s', `%% @do A a -> b not ${not(21)}`))).toEqual([['over-limit', 4]]);
  });
});

describe('ST-0026: reading long sources', () => {
  test('ST-0026: when an element holds 200,000 indented lines, reading its source as Mermaid does neither throws nor takes long', async () => {
    const { dedent } = await import('../../src/intercept/source.js');
    const text = `flowchart LR\n${'  a --> b\n'.repeat(200_000)}`;
    let out = '';
    expect(cpuTime(() => { out = dedent(text); })).toBeLessThan(2000);
    expect(out.split('\n')[1]).toBe('a --> b');
  });
});
