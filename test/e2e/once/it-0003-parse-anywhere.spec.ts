import { test, expect } from '../support/fixtures';
import { example, EXAMPLE_NAMES, withLines } from '../support/examples';
import { parse } from '../../../src/script/parse.js';

const queue = example('queue');
const SOURCES: string[] = [
  ...EXAMPLE_NAMES.map(example),
  withLines(queue, '  %% @nonsense here'),
  queue.replace('\n', '\n  %% @dur 2\n'),
  withLines(queue, '  %% @do A =>'),
  withLines(queue, '  %% @option speed 3'),
  withLines(queue, '  %% @do NOBODY -> q'),
  queue.replace('\n', '\n  src --> q %% @do A -> q\n'),
  queue.replace('\n', '\n  %% @title %%{init: {"theme": "dark"}}%%\n'),
  queue.replace('\n', '\n%%\n'),
  'sequenceDiagram\n  A->>B: hello\n  %% @step Ask\n  %% @do X A -> B',
  withLines(queue, ...Array.from({ length: 501 }, (_, i) => `  %% @step extra ${i}`)),
  'flowchart LR\n  a --> b\n',
];

test('IT-0003: when the examples and the scripts with each kind of mistake are parsed in Node and in a browser without Mermaid, the scripts and error lists are the same and nothing throws', async ({ page, site }) => {
  const inNode = SOURCES.map((s) => JSON.stringify(parse(s)));
  await site.open('<!doctype html><meta charset="utf-8"><body><script src="/dist/mermaid-stepper.min.js"></script></body>');
  const inBrowser = await page.evaluate((sources) => sources.map((s) => JSON.stringify(window.mermaidStepper.parse(s))), SOURCES);
  expect(inBrowser).toEqual(inNode);
  expect(site.problems).toEqual([expect.stringMatching(/^warning: mermaid-stepper: Mermaid was not found/)]);
});
