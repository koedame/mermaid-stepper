import { test, expect } from '../support/fixtures';
import { afterFirstLine, example, EXAMPLE_NAMES, withLines } from '../support/examples';
import { parse } from '../../../src/script/parse.js';

const queue = example('queue');
const names = (count: number) => Array.from({ length: count }, (_, i) => `"n${i}"`).join(' ');
const PIE = ['pie showData title Tickets', '  "Login" : 46', '  "Billing" : 21', '  "App" : 18'];
const XY = ['xychart-beta', '  x-axis [jan, feb, mar]', '  y-axis "n" 0 --> 100', '  bar [40, 70, 55]', '  line [10, 20, 30]'];
const SANKEY = ['sankey-beta', '', 'Salary,Budget,3000', 'Budget,Rent,1200', 'Budget,Savings,1000'];
const TREEMAP = ['treemap-beta', '"Page weight"', '    "Scripts"', '        "Framework": 180', '    "Fonts": 60'];
const RADAR = ['radar-beta', '  axis speed["Speed"], scale["Scale"], ops["Easy to run"]', '  curve pg["Postgres"]{4, 3, 5}', '  max 5'];
const KANBAN = ['kanban', '  todo[Todo]', '    t1[Task]', '  %% @hide todo', '  %% @step s', '  %% @do focus t1', '  %% @do focus "Task"', '  %% @do show t1'];
const step = (...lines: string[]) => ['  %% @step s', ...lines.map((l) => `  %% @do ${l}`)];
const joined = (...lines: string[]) => lines.join('\n');
const SOURCES: string[] = [
  ...EXAMPLE_NAMES.map(example),
  withLines(queue, '  %% @nonsense here'),
  afterFirstLine(queue, '  %% @dur 2'),
  withLines(queue, '  %% @do A =>'),
  withLines(queue, '  %% @option speed 3'),
  withLines(queue, '  %% @do NOBODY -> q'),
  afterFirstLine(queue, '  src --> q %% @do A -> q'),
  afterFirstLine(queue, '  %% @title %%{init: {"theme": "dark"}}%%'),
  afterFirstLine(queue, '%%'),
  'sequenceDiagram\n  A->>B: hello\n  %% @step Ask\n  %% @do X A -> B',
  withLines(queue, ...Array.from({ length: 501 }, (_, i) => `  %% @step extra ${i}`)),
  'flowchart LR\n  a --> b\n',
  joined('pie', '  "A" : 1', '  "B" : 2', ...step(`focus ${names(99)} "n0" #1..#2`), '  %% @hide ' + names(99) + ' #1..#2'),
  joined('pie', '  "A" : 1', '  "B" : 2', ...step(`focus ${names(100)} #1..#2`)),
  joined('pie', '  "A" : 1', '  "B" : 2', '  %% @hide ' + names(101), ...step(`focus ${names(101)}`, 'focus "nobody"', 'focus')),
  joined(...PIE, ...step('value "Login" 12.5', 'value #2 30', 'value "App" 5'), ...step('value "Login" 20')),
  joined(...PIE, ...step('value "Login"', 'value "Login" many', 'value "Login" 3 series 2', 'value -> b', 'value "Login" 1000000000000000000')),
  joined(...XY, ...step('value "feb" 60 series 2', 'value #3 1', 'value "feb" 3 series 0', 'value "feb" 3 series')),
  joined(...SANKEY, ...step('value #2 900', 'value "Budget" 900', 'value #1 -1')),
  joined(...TREEMAP, ...step('value "Framework" 90', 'value "Fonts" 5 series 2', 'value #1 3')),
  joined(...RADAR, ...step('value pg 2 axis scale', 'value pg 2 axis "Easy to run"', 'value pg 2', 'value pg -1 axis scale')),
  joined('gantt', '  dateFormat YYYY-MM-DD', '  Design :t1, 2026-03-02, 3d', ...step('value #1 3')),
  joined('packet-beta', '  0-7: "A"', ...step('value #1 3')),
  joined(...KANBAN),
  joined(...KANBAN, '  %% @hide "Todo"', '  %% @do focus todo'),
];

test('when the examples and the scripts with each kind of mistake are parsed in Node and in a browser without Mermaid, the scripts and error lists are the same and nothing throws', async ({ page, site }) => {
  const inNode = SOURCES.map((s) => JSON.stringify(parse(s)));
  await site.open('<!doctype html><meta charset="utf-8"><body><script src="/dist/mermaid-stepper.min.js"></script></body>');
  const inBrowser = await page.evaluate((sources) => sources.map((s) => JSON.stringify(window.mermaidStepper.parse(s))), SOURCES);
  expect(inBrowser).toEqual(inNode);
  site.expectProblems([expect.stringMatching(/^warning: mermaid-stepper: Mermaid was not found/)]);
});
