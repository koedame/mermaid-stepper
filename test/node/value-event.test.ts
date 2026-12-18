import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import { buildTimeline, valueKey } from '../../src/script/timeline.js';
import { resolveParts } from '../../src/player/resolve.js';
import { valueSourceOf } from '../../src/diagram/values.js';
import { LIMITS, type DiagramKind, type ScriptError } from '../../src/script/types.js';
import type { DiagramMap, Part } from '../../src/diagram/read.js';

const PIE = ['pie showData title Tickets', '  "Login" : 46', '  "Billing" : 21', '  "App" : 18'];
const XY = ['xychart-beta', '  title "Orders"', '  x-axis [jan, feb, mar]', '  y-axis "n" 0 --> 100', '  bar [40, 70, 55]', '  line [10, 20, 30]'];

const events = (source: string[]) => parse(source.join('\n')).script?.steps.flatMap((s) => s.events) ?? [];
const kinds = (source: string[]) => parse(source.join('\n')).errors.map((e) => e.kind);

const element = {} as SVGGraphicsElement;
const part = (key: string, role: string, number: number, text: string): Part => ({
  key, role, id: null, text, number, place: false, element, box: { x0: 0, y0: 0, x1: 1, y1: 1 }, outline: [], with: [], within: [],
});
const drawing = (parts: Part[]): DiagramMap => ({
  nodes: new Map(parts.map((p) => [p.key, { ...p.box, key: p.key }])) as unknown as DiagramMap['nodes'],
  edges: [], labels: [], titles: [], unmatched: 0, paint: { shapes: [], outlines: [] }, notation: false, parts, links: [], doubt: null,
});
const slices = drawing([part('@slice:1', 'slice', 1, 'Login'), part('@slice:2', 'slice', 2, 'Billing'), part('@slice:3', 'slice', 3, 'App')]);
const columns = drawing([part('@column:1', 'column', 1, 'jan'), part('@column:2', 'column', 2, 'feb'), part('@column:3', 'column', 3, 'mar')]);

function resolved(source: string[], map: DiagramMap, kind: DiagramKind) {
  const errors: ScriptError[] = [];
  const text = source.join('\n');
  const script = parse(text).script;
  if (!script) throw new Error('no script');
  const out = resolveParts(script, map, errors, valueSourceOf(kind, text));
  return { script: out, errors };
}

describe('the value event', () => {
  test('when a value is given to a slice by its label, the event has the part and the number', () => {
    expect(events([...PIE, '  %% @step s', '  %% @do value "Login" 12.5'])).toEqual([{ type: 'value', node: '"Login"', value: 12.5, series: 1, axis: null, line: 6 }]);
  });

  test('when a value is given to a column of the second series, the event has the series', () => {
    expect(events([...XY, '  %% @step s', '  %% @do value "feb" 60 series 2'])[0]).toMatchObject({ type: 'value', value: 60, series: 2 });
  });

  test('when a value is written by number (#2), the part is named by number', () => {
    expect(events([...PIE, '  %% @step s', '  %% @do value #2 30'])[0]).toMatchObject({ node: '#2', value: 30 });
  });

  test('when the number is missing or is not a number, the line is a bad-do', () => {
    for (const line of ['value "Login"', 'value "Login" many', 'value "Login" 3 series', 'value "Login" 3 series x', 'value "Login" 3 more']) {
      expect(kinds([...PIE, '  %% @step s', `  %% @do ${line}`]), line).toEqual(['bad-do']);
    }
  });

  test('when the number is larger than a script can write in full, the line is a bad-value', () => {
    expect(kinds([...PIE, '  %% @step s', '  %% @do value "Login" 1000000000000000000'])).toEqual(['bad-value']);
  });

  test('when series is written for a pie chart, or is 0, or is not whole, the line is a bad-value', () => {
    expect(kinds([...PIE, '  %% @step s', '  %% @do value "Login" 3 series 2'])).toEqual(['bad-value']);
    for (const series of ['0', '1.5', String(LIMITS.series + 1)]) {
      expect(kinds([...XY, '  %% @step s', `  %% @do value "feb" 3 series ${series}`]), series).toEqual(['bad-value']);
    }
  });

  test('when a value is given in a kind that has no values in its source, the line is unsupported-event', () => {
    expect(kinds(['flowchart LR', '  a --> b', '  %% @step s', '  %% @do value a 3'])).toEqual(['unsupported-event']);
  });

  test('when more steps than the limit give a value, the diagram stays static with over-limit', () => {
    const steps = Array.from({ length: LIMITS.valueSteps + 1 }, (_, k) => [`  %% @step s${k}`, `  %% @do value "Login" ${k}`]).flat();
    expect(kinds([...PIE, ...steps])).toEqual(['over-limit']);
    expect(kinds([...PIE, ...steps.slice(0, LIMITS.valueSteps * 2)])).toEqual([]);
  });

  test('when value is used as an item ID, it is read as the event word', () => {
    expect(kinds(['flowchart LR', '  a --> b', '  %% @step s', '  %% @do value -> b'])).toEqual(['bad-do']);
  });
});

describe('the values a script carries', () => {
  const worlds = (source: string[], map: DiagramMap, kind: DiagramKind) => {
    const { script } = resolved(source, map, kind);
    return buildTimeline(script).worlds;
  };

  test('when a value is given in a step, the later steps keep it until it is given again', () => {
    const w = worlds([...PIE, '  %% @step a', '  %% @do value "Login" 10', '  %% @step b', '  %% @do focus #2', '  %% @step c', '  %% @do value "Login" 20'], slices, 'pie');
    const key = valueKey('@slice:1', 1);
    expect(w.map((x) => x.values.get(key))).toEqual([undefined, 10, 10, 20]);
  });

  test('when two steps give values to different parts, the second keeps the first one’s', () => {
    const w = worlds([...PIE, '  %% @step a', '  %% @do value "Login" 10', '  %% @step b', '  %% @do value "App" 5'], slices, 'pie');
    expect([...(w[2]?.values ?? [])].sort()).toEqual([[valueKey('@slice:1', 1), 10], [valueKey('@slice:3', 1), 5]]);
    expect(w[1]?.values.size).toBe(1);
  });

  test('when a step gives no value, the world after it shares the values of the one before', () => {
    const w = worlds([...PIE, '  %% @step a', '  %% @do value "Login" 10', '  %% @step b', '  %% @do focus #2'], slices, 'pie');
    expect(w[2]?.values).toBe(w[1]?.values);
  });
});

describe('naming and checking the parts of a value', () => {
  test('when a value names a slice by label, the event has the key of the slice', () => {
    const { script, errors } = resolved([...PIE, '  %% @step s', '  %% @do value "Billing" 5'], slices, 'pie');
    expect(errors).toEqual([]);
    expect(script.steps[0]?.events[0]).toMatchObject({ type: 'value', node: '@slice:2' });
  });

  test('when a value names a slice that does not exist, it is left out with a mistake', () => {
    const { script, errors } = resolved([...PIE, '  %% @step s', '  %% @do value "Nothing" 5'], slices, 'pie');
    expect(script.steps[0]?.events).toEqual([]);
    expect(errors).toHaveLength(1);
  });

  test('when a slice is given a negative value, it is left out with a mistake', () => {
    const { script, errors } = resolved([...PIE, '  %% @step s', '  %% @do value "Login" -3'], slices, 'pie');
    expect(script.steps[0]?.events).toEqual([]);
    expect(errors[0]?.message).toMatch(/negative/);
  });

  test('when an XY chart has no range on its y-axis, its values are left out with a mistake', () => {
    const source = ['xychart-beta', '  x-axis [jan, feb, mar]', '  bar [40, 70, 55]', '  %% @step s', '  %% @do value "feb" 60'];
    const { script, errors } = resolved(source, columns, 'xychart');
    expect(script.steps[0]?.events).toEqual([]);
    expect(errors[0]?.message).toMatch(/y-axis/);
  });

  test('when a value is outside the range of the y-axis, it is left out with a mistake', () => {
    const { errors } = resolved([...XY, '  %% @step s', '  %% @do value "feb" 101'], columns, 'xychart');
    expect(errors[0]?.message).toMatch(/outside the range/);
  });

  test('when the series is not in the chart, the value is left out with a mistake', () => {
    const { errors } = resolved([...XY, '  %% @step s', '  %% @do value "feb" 50 series 3'], columns, 'xychart');
    expect(errors[0]?.message).toMatch(/no series 3/);
  });

  test('when the page gives no way to draw the diagram again, the value is left out with that reason', () => {
    const errors: ScriptError[] = [];
    const script = parse([...PIE, '  %% @step s', '  %% @do value "Login" 5'].join('\n')).script;
    if (!script) throw new Error('no script');
    const out = resolveParts(script, slices, errors, 'it needs Mermaid to draw the diagram again');
    expect(out.steps[0]?.events).toEqual([]);
    expect(errors[0]?.message).toMatch(/draw the diagram again/);
  });
});

describe('the source with values written in', () => {
  test('when a pie chart is given values, its sections change and the rest of the source stays', () => {
    const source = valueSourceOf('pie', [...PIE, '  %% @step s'].join('\n'));
    const out = source?.sourceWith(new Map([[valueKey('@slice:1', 1), 12], [valueKey('@slice:3', 1), 7.5]]));
    expect(out).toBe(['pie showData title Tickets', '  "Login" : 12', '  "Billing" : 21', '  "App" : 7.5', '  %% @step s'].join('\n'));
  });

  test('when a label is written twice in a pie chart, the value goes to the first one, which Mermaid keeps', () => {
    const source = valueSourceOf('pie', ['pie', '  "A" : 1', '  "B" : 2', '  "A" : 3'].join('\n'));
    expect(source?.sourceWith(new Map([[valueKey('@slice:1', 1), 9]]))).toBe(['pie', '  "A" : 9', '  "B" : 2', '  "A" : 3'].join('\n'));
  });

  test('when an XY chart is given values for two series, each goes to its own line and column, with the spaces kept', () => {
    const source = valueSourceOf('xychart', XY.join('\n'));
    const out = source?.sourceWith(new Map([[valueKey('@column:2', 1), 95], [valueKey('@column:3', 2), 5.5]]));
    expect(out?.split('\n').slice(4)).toEqual(['  bar [40, 95, 55]', '  line [10, 20, 5.5]']);
  });

  test('when a value is written as a small number, it is written in full, without an exponent', () => {
    const source = valueSourceOf('pie', ['pie', '  "A" : 1', '  "B" : 2'].join('\n'));
    expect(source?.sourceWith(new Map([[valueKey('@slice:1', 1), 0.0000001]]))).toContain('"A" : 0.0000001');
  });

  test('when the source is not of a kind with values, there is nothing to write into', () => {
    expect(valueSourceOf('flowchart', 'flowchart LR\n a --> b')).toBeNull();
    expect(valueSourceOf('pie', 'flowchart LR\n a --> b')).toBeNull();
  });
});

describe('the range of the y-axis', () => {
  test('when the y-axis line is made of a very long run of digits, the line is read at once', () => {
    const source = ['xychart-beta', `  y-axis "${'1'.repeat(40000)}" x 0 -- 100`, '  bar [1, 2]'].join('\n');
    const started = Date.now();
    const reason = valueSourceOf('xychart', source)?.check('@column:1', 1, 5) ?? '';
    expect(reason).toMatch(/y-axis/);
    expect(Date.now() - started).toBeLessThan(500);
  });

  test('when the y-axis gives its range after a title, the range is read', () => {
    const source = ['xychart-beta', '  y-axis "n" -10 --> 100.5', '  bar [1, 2]'].join('\n');
    const of = valueSourceOf('xychart', source);
    expect(of?.check('@column:1', 1, 100.5)).toBeNull();
    expect(of?.check('@column:1', 1, -11)).toMatch(/outside the range/);
  });
});
