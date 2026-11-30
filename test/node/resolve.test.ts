import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import { resolveParts, structureOf } from '../../src/player/resolve.js';
import { buildTimeline } from '../../src/script/timeline.js';
import { planSteps } from '../../src/player/plan.js';
import type { DiagramMap, Part } from '../../src/diagram/read.js';
import type { Script, ScriptError } from '../../src/script/types.js';
import { cpuMs, growth } from '../support/growth.js';

/*
 * Matching the names of a script with the parts of a drawing, on drawings made up here: the
 * matching reads only the parts' keys, roles, IDs, texts and numbers.
 */

const element = {} as SVGGraphicsElement;
const part = (key: string, role: string, fields: Partial<Part> = {}): Part => ({
  key, role, id: null, text: null, number: null, place: false, element, box: { x0: 0, y0: 0, x1: 1, y1: 1 }, outline: [], with: [], within: [], ...fields,
});
const drawing = (parts: Part[]): DiagramMap => ({
  nodes: new Map(), edges: [], labels: [], titles: [], unmatched: 0, paint: { shapes: [], outlines: [] }, notation: false, parts, links: [], doubt: null,
});

function script(source: string): Script {
  const { script: s, errors } = parse(source);
  expect(errors).toEqual([]);
  if (!s) throw new Error('no script');
  return s;
}

const resolved = (source: string, parts: Part[]) => {
  const errors: ScriptError[] = [];
  const out = resolveParts(script(source), drawing(parts), errors);
  return { script: out, errors };
};

const messages = (n: number) => Array.from({ length: n }, (_, k) => part(`message:${k + 1}`, 'message', { number: k + 1, text: `m${k + 1}` }));

describe('many names', () => {
  /** Slices of a pie chart, each drawn with an element of its own. */
  const slices = (n: number) => Array.from({ length: n }, (_, k) => part(`slice:${k + 1}`, 'slice', { number: k + 1, text: `s${k + 1}`, id: `s${k + 1}`, with: [element] }));

  test('when every @hide and hide line names a range of all the parts, the time to match them grows with the parts named, not with their square', () => {
    const source = ['pie', '  %% @hide #1..', ...Array.from({ length: 50 }, (_, k) => `  %% @step s${k}\n  %% @do ${k % 2 ? 'hide' : 'show'} #1..`)].join('\n');
    const s = script(source);
    const g = growth((n) => { const map = drawing(slices(n)); return cpuMs(() => resolveParts(s, map, [])); }, 500, 2000);
    expect(g.ratio, g.said).toBeLessThanOrEqual(g.limit);
  });

  test('when many lines name parts by ID, the time to match them grows with the names, not with names times parts', () => {
    const lines = (n: number) => ['radar-beta', '  %% @step s', ...Array.from({ length: Math.ceil(n / 100) }, (_, k) => `  %% @do focus ${Array.from({ length: 100 }, (_, j) => `s${((k * 100 + j) % n) + 1}`).join(' ')}`)].join('\n');
    const g = growth((n) => { const s = script(lines(n)); const map = drawing(slices(n)); return cpuMs(() => resolveParts(s, map, [])); }, 1000, 4000);
    expect(g.ratio, g.said).toBeLessThanOrEqual(g.limit);
  });
});

describe('lists of parts', () => {
  test('when overlapping ranges name the same messages, each is listed once, in the order first named', () => {
    const { script: s, errors } = resolved(['sequenceDiagram', '  %% @step s', '  %% @do focus #3.. #1..#4 #2'].join('\n'), messages(5));
    expect(errors).toEqual([]);
    expect(s.steps[0]?.events).toEqual([{ type: 'focus', parts: ['message:3', 'message:4', 'message:5', 'message:1', 'message:2'], line: 3 }]);
  });

  test('when 10 lines each name 100 overlapping ranges of messages, the names are matched in time in proportion to the messages, and each line lists them all', () => {
    const ranges = Array.from({ length: 100 }, (_, k) => `#${k + 1}..`).join(' ');
    const s = script(['sequenceDiagram', ...Array.from({ length: 10 }, (_, k) => `  %% @step s${k}\n  %% @do focus ${ranges}`)].join('\n'));
    let out: Script | null = null;
    // Sizes that keep the collector out of it: with more, a busy machine makes the larger a few times slower per name.
    const g = growth((n) => { const map = drawing(messages(n)); return cpuMs(() => { out = resolveParts(s, map, []); }); }, 250, 1000);
    expect((out as Script | null)?.steps.map((st) => (st.events[0] as { parts: string[] }).parts.length)).toEqual(Array(10).fill(1000));
    expect(g.ratio, g.said).toBeLessThanOrEqual(g.limit);
  });
});

describe('what a step lights', () => {
  test('when one step lights all of the messages on each of 30 lines, the plan of the step lists each once, in time in proportion to the parts', () => {
    const source = ['sequenceDiagram', '  %% @step s', ...Array.from({ length: 30 }, () => '  %% @do focus #1..')].join('\n');
    let focused: string[] = [];
    const plan = (n: number) => {
      const map = drawing(messages(n));
      const resolved = resolveParts(script(source), map, []);
      return cpuMs(() => {
        const timeline = buildTimeline(resolved, structureOf(map));
        focused = planSteps(timeline.script, timeline.worlds).plans[0]!.focused;
      });
    };
    const g = growth(plan, 750, 3000);
    expect(focused.length).toBe(3000);
    expect(new Set(focused).size).toBe(3000);
    expect(g.ratio, g.said).toBeLessThanOrEqual(g.limit);
  });
});

describe('a text that several parts show', () => {
  test('when 300 numbered parts show the text, the mistake lists the first 5 numbers and says how many more there are', () => {
    const parts = Array.from({ length: 300 }, (_, k) => part(`message:${k + 1}`, 'message', { number: k + 1, text: 'ping' }));
    const { errors } = resolved(['sequenceDiagram', '  %% @step s', '  %% @do focus "ping"'].join('\n'), parts);
    expect(errors).toEqual([{ kind: 'ambiguous-text', line: 3, message: '@do focus: "ping" is the text of 300 messages (#1, #2, #3, #4, #5 and 295 more): name the one you mean by its number' }]);
  });

  test('when parts with and without IDs show the text, the mistake lists the first 5 and suggests only the names they have', () => {
    const parts = [
      ...Array.from({ length: 4 }, (_, k) => part(`node${k}`, 'node', { id: `node${k}`, text: 'box' })),
      ...Array.from({ length: 4 }, (_, k) => part(`group:${k}`, 'group', { text: 'box' })),
    ];
    const { errors } = resolved(['flowchart LR', '  a --> b', '  %% @step s', '  %% @do focus "box"'].join('\n'), parts);
    expect(errors).toEqual([{ kind: 'ambiguous-text', line: 4, message: '@do focus: "box" is the text of 8 parts (the node "node0", the node "node1", the node "node2", the node "node3", a group and 3 more): name the one you mean by its ID, or give it another text in Mermaid' }]);
  });

  test('when events of a timeline (which have no numbers and no IDs) show the same text, the mistake says "an event", and only to give one another text', () => {
    const parts = [part('event:1', 'event', { text: 'Make tea' }), part('event:2', 'event', { text: 'Make tea' })];
    const { errors } = resolved(['timeline', '  %% @step s', '  %% @do focus "Make tea"'].join('\n'), parts);
    expect(errors).toEqual([{ kind: 'ambiguous-text', line: 3, message: '@do focus: "Make tea" is the text of 2 parts (an event and an event): give the one you mean another text in Mermaid' }]);
  });

  test('when a text is long, the mistake quotes its first 60 characters, cutting no character in half', () => {
    const long = `${'😀'.repeat(70)}`;
    const { errors } = resolved(['sequenceDiagram', '  %% @step s', `  %% @do focus "${long}"`].join('\n'), messages(2));
    expect(errors).toHaveLength(1);
    // The opening quote and 58 whole characters, then "…".
    expect(errors[0]!.message.startsWith(`@do focus: "${'😀'.repeat(58)}…: no part of this diagram shows that text`)).toBe(true);
    expect(errors[0]!.message).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });
});

describe('numbers that cannot be trusted, read without the drawing', () => {
  test('when a timeline cannot be numbered, the mistake suggests a text in quotes only, since its parts have no IDs', () => {
    const { errors } = parse(['timeline', '  2019 : Before', '  section A', '    2020 : One', '  %% @step s', '  %% @do focus #1'].join('\n'));
    expect(errors[0]?.message).toMatch(/; name it by its text in quotes$/);
  });

  test('when the drawing of a Gantt chart does not keep the order written, #n is number-unavailable, and the mistake suggests its text in quotes or its ID', () => {
    const errors: ScriptError[] = [];
    const tasks = [part('task:1', 'task', { number: 1, id: 'a', text: 'One' }), part('task:2', 'task', { number: 2, id: 'b', text: 'Two' })];
    resolveParts(script(['gantt', '  One :a, 2024-01-01, 2d', '  %% @step s', '  %% @do focus #1'].join('\n')), { ...drawing(tasks), doubt: 'tasks share rows' }, errors);
    expect(errors).toEqual([{ kind: 'number-unavailable', line: 4, message: '@do focus: "#1" cannot be used: tasks share rows; name the task by its text in quotes or its ID' }]);
  });
});

describe('a script read alone and with its drawing', () => {
  const source = ['kanban', '  todo[Todo]', '    t1[Task]', '  %% @hide todo', '  %% @step s', '  %% @do focus t1', '  %% @do focus "Task"'].join('\n');
  const parts = [
    part('column:todo', 'column', { id: 'todo', text: 'Todo', with: [element] }),
    part('card:t1', 'card', { id: 't1', text: 'Task', number: 1, within: ['column:todo'], with: [element] }),
  ];

  test('when a script is read alone (parse), nothing is in anything, so a card in a hidden column is not hidden and no mistake is found', () => {
    expect(buildTimeline(script(source)).errors).toEqual([]);
  });

  test('when the same script is read with its drawing, the card in the hidden column is hidden and the events that touch it are mistakes', () => {
    const { script: matched, errors } = resolved(source, parts);
    expect(errors).toEqual([]);
    const timeline = buildTimeline(matched, structureOf(drawing(parts)));
    expect(timeline.errors.map((e) => [e.kind, e.line])).toEqual([['hidden-part', 6], ['hidden-part', 7]]);
  });

  test('when a part is written two ways (by its ID and by its text), reading alone takes them for two parts, and the drawing makes them one', () => {
    const twoWays = ['kanban', '  todo[Todo]', '  %% @hide "Todo"', '  %% @step s', '  %% @do focus todo'].join('\n');
    expect(buildTimeline(script(twoWays)).errors).toEqual([]);
    const { script: matched, errors } = resolved(twoWays, [parts[0]!]);
    expect(errors).toEqual([]);
    const timeline = buildTimeline(matched, structureOf(drawing([parts[0]!])));
    expect(timeline.errors.map((e) => [e.kind, e.line])).toEqual([['hidden-part', 5]]);
  });

  test('when a script shows a part that is in a hidden part, reading alone cannot tell it from a part hidden under another name and says nothing, and the drawing says the part it is in is hidden', () => {
    const shown = ['kanban', '  todo[Todo]', '    t1[Task]', '  %% @hide todo', '  %% @step s', '  %% @do show t1'].join('\n');
    // Alone, t1 could be the part written "Task" and hidden.
    expect(buildTimeline(script(shown)).errors).toEqual([]);
    const { script: matched } = resolved(shown, parts);
    const timeline = buildTimeline(matched, structureOf(drawing(parts)));
    expect(timeline.errors.map((e) => [e.kind, e.line])).toEqual([['hidden-part', 6]]);
  });
});
