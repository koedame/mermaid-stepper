import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import { valueKey } from '../../src/script/timeline.js';
import { resolveParts } from '../../src/player/resolve.js';
import { valueSourceOf } from '../../src/diagram/values.js';
import type { DiagramKind, ScriptError } from '../../src/script/types.js';
import type { DiagramMap, Part } from '../../src/diagram/read.js';

const SANKEY = ['sankey-beta', '', 'Salary,Budget,3000', '"Free, lance",Budget,800', 'Budget,Rent,1200', 'Budget,Savings,1000'];
const TREEMAP = ['treemap-beta', '"Page weight"', '    "Scripts"', '        "Framework": 180', '        "App code", 1,200  ', '    "Images"', '        "Hero image": 400 :::big', '    "Fonts": 60', '    "Empty"'];
const RADAR = ['radar-beta', '  title T', '  axis speed["Speed"], scale["Scale"], ops["Easy to run"]', '  curve pg["Postgres"]{4, 3, 5}', '  curve cass["Cassandra"]{speed: 4, ops: 2, scale: 5} %% keyed', '  max 5', '  min 0'];

const events = (source: string[]) => parse(source.join('\n')).script?.steps.flatMap((s) => s.events) ?? [];
const kinds = (source: string[]) => parse(source.join('\n')).errors.map((e) => e.kind);

const element = {} as SVGGraphicsElement;
const part = (key: string, role: string, number: number | null, text: string | null, id: string | null = null): Part => ({
  key, role, id, text, number, place: false, element, box: { x0: 0, y0: 0, x1: 1, y1: 1 }, outline: [], with: [], within: [],
});
const drawing = (parts: Part[]): DiagramMap => ({
  nodes: new Map(parts.map((p) => [p.key, { ...p.box, key: p.key }])) as unknown as DiagramMap['nodes'],
  edges: [], labels: [], titles: [], unmatched: 0, paint: { shapes: [], outlines: [] }, notation: false, parts, links: [], doubt: null,
});
const sankey = drawing([
  part('@node:1', 'node', null, 'Salary'), part('@node:2', 'node', null, 'Budget'), part('@flow:1', 'flow', 1, null), part('@flow:2', 'flow', 2, null), part('@flow:3', 'flow', 3, null), part('@flow:4', 'flow', 4, null),
]);
const treemap = drawing([
  part('@section:1', 'section', null, 'Scripts'), part('@leaf:1', 'leaf', null, 'Framework'), part('@leaf:2', 'leaf', null, 'App code'), part('@leaf:3', 'leaf', null, 'Hero image'), part('@leaf:4', 'leaf', null, 'Fonts'), part('@leaf:5', 'leaf', null, 'Empty'),
]);
const radar = drawing([
  part('@axis:1', 'axis', null, 'Speed', 'speed'), part('@axis:2', 'axis', null, 'Scale', 'scale'), part('@axis:3', 'axis', null, 'Easy to run', 'ops'),
  part('@curve:1', 'curve', 1, 'Postgres', 'pg'), part('@curve:2', 'curve', 2, 'Cassandra', 'cass'),
]);

function resolved(source: string[], map: DiagramMap, kind: DiagramKind) {
  const errors: ScriptError[] = [];
  const text = source.join('\n');
  const script = parse(text).script;
  if (!script) throw new Error('no script');
  const out = resolveParts(script, map, errors, valueSourceOf(kind, text));
  return { script: out, errors };
}

const step = (...lines: string[]) => ['  %% @step s', ...lines.map((l) => `  %% @do ${l}`)];

describe('the value event in a Sankey diagram, a treemap and a radar chart', () => {
  test('when a flow is given a value by its number, the event has the flow and the number', () => {
    expect(events([...SANKEY, ...step('value #3 1500')])[0]).toMatchObject({ type: 'value', node: '#3', value: 1500, series: 1, axis: null });
  });

  test('when a leaf of a treemap is given a value by its name, the event has the name and the number', () => {
    expect(events([...TREEMAP, ...step('value "Hero image" 90')])[0]).toMatchObject({ type: 'value', node: '"Hero image"', value: 90 });
  });

  test('when a curve of a radar chart is given a value on an axis, the event has the curve and the axis as written', () => {
    expect(events([...RADAR, ...step('value pg 2 axis scale')])[0]).toMatchObject({ type: 'value', node: 'pg', value: 2, axis: 'scale' });
    expect(events([...RADAR, ...step('value pg 2 axis "Easy to run"')])[0]).toMatchObject({ axis: '"Easy to run"' });
  });

  test('when a radar chart is given a value with no axis, or with series, the line is a mistake', () => {
    expect(kinds([...RADAR, ...step('value pg 2')])).toEqual(['bad-do']);
    expect(kinds([...RADAR, ...step('value pg 2 series 2')])).toEqual(['bad-do']);
    expect(kinds([...RADAR, ...step('value pg 2 axis')])).toEqual(['bad-do']);
    expect(kinds([...RADAR, ...step('value pg 2 axis scale more')])).toEqual(['bad-do']);
  });

  test('when axis is written in a chart that has no axes to name, or series in a Sankey diagram, the line is a mistake', () => {
    expect(kinds([...SANKEY, ...step('value #1 5 axis a')])).toEqual(['bad-do']);
    expect(kinds([...SANKEY, ...step('value #1 5 series 2')])).toEqual(['bad-value']);
    expect(kinds([...TREEMAP, ...step('value "Fonts" 5 series 2')])).toEqual(['bad-value']);
  });

  test('when a value is given in a packet diagram, the line says that the width of a field changes the rows, and which kinds can have a value', () => {
    const errors = parse(['packet-beta', '  0-7: "A"', ...step('value #1 8')].join('\n')).errors;
    expect(errors[0]?.kind).toBe('unsupported-event');
    expect(errors[0]?.message).toMatch(/width of a field changes how the rows are laid out.*only a pie chart, an XY chart, a radar chart, a Sankey diagram and a treemap can have a value changed/);
  });

  test('when a value is given in a Gantt chart, the line says that the length of a task moves the dates on its axis', () => {
    const errors = parse(['gantt', '  dateFormat YYYY-MM-DD', '  section S', '  Task :a1, 2024-01-01, 5d', ...step('value a1 8')].join('\n')).errors;
    expect(errors[0]?.kind).toBe('unsupported-event');
    expect(errors[0]?.message).toMatch(/length of a task moves the dates drawn on its time axis/);
  });

  test('when a value is given in a diagram that no value is written in, the line says which kinds have one', () => {
    const errors = parse(['flowchart LR', '  a --> b', ...step('value a 8')].join('\n')).errors;
    expect(errors[0]?.kind).toBe('unsupported-event');
    expect(errors[0]?.message).toMatch(/only a pie chart, an XY chart, a radar chart, a Sankey diagram and a treemap have values/);
  });
});

describe('naming and checking the parts of a value in a Sankey diagram', () => {
  test('when a flow is named by its number, the event has the key of the flow', () => {
    const { script, errors } = resolved([...SANKEY, ...step('value #2 900')], sankey, 'sankey');
    expect(errors).toEqual([]);
    expect(script.steps[0]?.events[0]).toMatchObject({ type: 'value', node: '@flow:2' });
  });

  test('when a node is given a value, it is left out and the flows are named instead', () => {
    const { script, errors } = resolved([...SANKEY, ...step('value "Budget" 900')], sankey, 'sankey');
    expect(script.steps[0]?.events).toEqual([]);
    expect(errors[0]?.message).toMatch(/node of a Sankey diagram has no value of its own.*name a flow/);
  });

  test('when a flow is given a negative value, or there is no such flow, it is left out with a mistake', () => {
    expect(resolved([...SANKEY, ...step('value #1 -1')], sankey, 'sankey').errors[0]?.message).toMatch(/cannot be negative/);
    expect(resolved([...SANKEY, ...step('value #9 1')], sankey, 'sankey').errors).toHaveLength(1);
  });

  test('when the value of a row is in quotes, it is left out with a mistake', () => {
    const source = ['sankey-beta', 'a,b,"5"', ...step('value #1 6')];
    expect(resolved(source, drawing([part('@flow:1', 'flow', 1, null)]), 'sankey').errors[0]?.message).toMatch(/in quotes/);
  });
});

describe('the source of a Sankey diagram with values written in', () => {
  test('when a row has a very long run of spaces inside its last field, the source is read at once', () => {
    const source = ['sankey-beta', `a,b,${' '.repeat(100000)}x`, '  %% @step s'].join('\n');
    const started = Date.now();
    valueSourceOf('sankey', source)?.check('@flow:1', 1, 5);
    expect(Date.now() - started).toBeLessThan(500);
  });

  test('when flows are given values, only the value of each row changes, with names in quotes and spaces kept', () => {
    const source = valueSourceOf('sankey', [...SANKEY, '  %% @step s'].join('\n'));
    const out = source?.sourceWith(new Map([[valueKey('@flow:2', 1), 950.5], [valueKey('@flow:4', 1), 0]]));
    expect(out).toBe(['sankey-beta', '', 'Salary,Budget,3000', '"Free, lance",Budget,950.5', 'Budget,Rent,1200', 'Budget,Savings,0', '  %% @step s'].join('\n'));
  });

  test('when a row is indented and has spaces around its value, they are kept', () => {
    const source = valueSourceOf('sankey', ['sankey-beta', '  a,b, 7 ', '  b,c,3'].join('\n'));
    expect(source?.sourceWith(new Map([[valueKey('@flow:1', 1), 12]]))).toBe(['sankey-beta', '  a,b, 12 ', '  b,c,3'].join('\n'));
  });

  test('when a row is not read as a flow, there is nothing to write into', () => {
    expect(valueSourceOf('sankey', ['sankey-beta', 'a,b'].join('\n'))).toBeNull();
  });
});

describe('naming and checking the parts of a value in a treemap', () => {
  test('when a leaf is named by its text, the event has the key of the leaf', () => {
    const { script, errors } = resolved([...TREEMAP, ...step('value "Hero image" 90')], treemap, 'treemap');
    expect(errors).toEqual([]);
    expect(script.steps[0]?.events[0]).toMatchObject({ type: 'value', node: '@leaf:3' });
  });

  test('when a section is given a value, it is left out and the leaves are named instead', () => {
    const { errors } = resolved([...TREEMAP, ...step('value "Scripts" 90')], treemap, 'treemap');
    expect(errors[0]?.message).toMatch(/section of a treemap has no value of its own.*name a leaf/);
  });

  test('when a section with nothing in it, drawn as a leaf, is given a value, it is left out with a mistake', () => {
    const { errors } = resolved([...TREEMAP, ...step('value "Empty" 3')], treemap, 'treemap');
    expect(errors[0]?.message).toMatch(/no value written/);
  });

  test('when a leaf is given a negative value, it is left out with a mistake', () => {
    expect(resolved([...TREEMAP, ...step('value "Fonts" -3')], treemap, 'treemap').errors[0]?.message).toMatch(/cannot be negative/);
  });
});

describe('the source of a treemap with values written in', () => {
  test('when leaves are given values, the value, with its separator or its class, is written over and the rest stays', () => {
    const source = valueSourceOf('treemap', [...TREEMAP, '  %% @step s'].join('\n'));
    const out = source?.sourceWith(new Map([[valueKey('@leaf:2', 1), 75], [valueKey('@leaf:3', 1), 0.5]]));
    expect(out?.split('\n').slice(2, 8)).toEqual(['    "Scripts"', '        "Framework": 180', '        "App code", 75  ', '    "Images"', '        "Hero image": 0.5 :::big', '    "Fonts": 60']);
  });

  test('when the leaves are not in the order of their values, they are still numbered in the order written', () => {
    const source = valueSourceOf('treemap', ['treemap-beta', '"R"', '    "a": 1', '    "b": 9', '    "c": 5'].join('\n'));
    expect(source?.sourceWith(new Map([[valueKey('@leaf:3', 1), 7]]))).toBe(['treemap-beta', '"R"', '    "a": 1', '    "b": 9', '    "c": 7'].join('\n'));
  });
});

describe('naming and checking the parts of a value in a radar chart', () => {
  test('when a curve is given a value on an axis, the axis becomes its place among the axes, in the series of the event', () => {
    const { script, errors } = resolved([...RADAR, ...step('value cass 1 axis ops')], radar, 'radar');
    expect(errors).toEqual([]);
    expect(script.steps[0]?.events[0]).toMatchObject({ type: 'value', node: '@curve:2', series: 3, axis: null });
  });

  test('when the axis named is a curve, or no part, the value is left out with a mistake', () => {
    expect(resolved([...RADAR, ...step('value pg 1 axis cass')], radar, 'radar').errors[0]?.message).toMatch(/is a curve of a radar chart, not an axis/);
    expect(resolved([...RADAR, ...step('value pg 1 axis nothing')], radar, 'radar').errors).toHaveLength(1);
  });

  test('when an axis is given a value, it is left out and a curve is named instead', () => {
    expect(resolved([...RADAR, ...step('value scale 1 axis speed')], radar, 'radar').errors[0]?.message).toMatch(/axis of a radar chart has no value of its own/);
  });

  test('when a value is outside the scale between min and max, it is left out with a mistake', () => {
    expect(resolved([...RADAR, ...step('value pg 6 axis speed')], radar, 'radar').errors[0]?.message).toMatch(/outside the scale of the chart \(0 to 5\)/);
    expect(resolved([...RADAR, ...step('value pg -1 axis speed')], radar, 'radar').errors[0]?.message).toMatch(/outside the scale/);
  });

  test('when a radar chart has no max, its values are left out with a mistake', () => {
    const source = RADAR.filter((l) => !/max/.test(l));
    expect(resolved([...source, ...step('value pg 2 axis speed')], radar, 'radar').errors[0]?.message).toMatch(/needs a `max`/);
  });

  test('when a curve has no number for an axis, the value is left out with a mistake', () => {
    const source = ['radar-beta', '  axis a, b, c', '  curve x{a: 1, b: 2}', '  max 5'];
    const map = drawing([part('@axis:1', 'axis', null, 'a', 'a'), part('@axis:2', 'axis', null, 'b', 'b'), part('@axis:3', 'axis', null, 'c', 'c'), part('@curve:1', 'curve', 1, 'x', 'x')]);
    expect(resolved([...source, ...step('value x 2 axis c')], map, 'radar').errors[0]?.message).toMatch(/no number for the axis "c"/);
  });

  test('when a curve is on the line of radar-beta, the value is left out with a mistake', () => {
    const source = ['radar-beta axis a, b', '  curve x{1, 2}', '  max 5'];
    const map = drawing([part('@axis:1', 'axis', null, 'a', 'a'), part('@axis:2', 'axis', null, 'b', 'b'), part('@curve:1', 'curve', 1, 'x', 'x')]);
    expect(resolved([...source, ...step('value x 2 axis a')], map, 'radar').errors).toEqual([]);
    const inline = ['radar-beta axis a, b curve x{1, 2}'];
    expect(valueSourceOf('radar', inline.join('\n'))).toBeNull();
  });
});

describe('the source of a radar chart with values written in', () => {
  test('when curves are given values, the number of the axis is written over, in a list of values and in a keyed one', () => {
    const source = valueSourceOf('radar', [...RADAR, '  %% @step s'].join('\n'));
    const out = source?.sourceWith(new Map([[valueKey('@curve:1', 2), 1.5], [valueKey('@curve:2', 3), 0], [valueKey('@curve:2', 2), 4]]));
    expect(out?.split('\n').slice(3, 5)).toEqual(['  curve pg["Postgres"]{4, 1.5, 5}', '  curve cass["Cassandra"]{speed: 4, ops: 0, scale: 4} %% keyed']);
  });

  test('when a curve has a very long run of digits that is not a number, the source is read in a time that does not grow with its square', () => {
    const digits = '1'.repeat(60000);
    const started = Date.now();
    for (const body of [`${digits}x, 2`, `2, ${digits}x`, `${digits} 2, 3`, `${digits}.${digits}.5, 1`]) {
      valueSourceOf('radar', ['radar-beta', '  axis a, b', `  curve x{${body}}`, '  max 9', '  %% @step s'].join('\n'))?.check('@curve:1', 1, 3);
    }
    expect(Date.now() - started).toBeLessThan(1000);
  });

  test('when two curves are on one line, each value goes to its own curve', () => {
    const source = valueSourceOf('radar', ['radar-beta', '  axis a, b', '  curve x{1, 2}, y["Why, not"]{3, 4}', '  max 9'].join('\n'));
    const out = source?.sourceWith(new Map([[valueKey('@curve:1', 2), 8], [valueKey('@curve:2', 1), 7]]));
    expect(out?.split('\n')[2]).toBe('  curve x{1, 8}, y["Why, not"]{7, 4}');
  });

  test('when the source is not a radar chart, there is nothing to write into', () => {
    expect(valueSourceOf('radar', 'flowchart LR\n a --> b')).toBeNull();
  });
});
