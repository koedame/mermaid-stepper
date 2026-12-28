import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import { resolveOptions } from '../../src/script/options.js';
import { FATAL_KINDS, type Script } from '../../src/script/types.js';
import { KIND_WORDS } from '../../src/script/kinds.js';
import { cpuMs, growth } from '../support/growth.js';

const flow = (...lines: string[]) => ['flowchart LR', '  a --> b --> c', ...lines].join('\n');

function read(source: string): Script {
  const { script, errors } = parse(source);
  expect(errors).toEqual([]);
  if (!script) throw new Error('no script');
  return script;
}

describe('whole-diagram directives', () => {
  test('when @title and @claim are written, the script holds their text; when omitted, they are null', () => {
    const s = read(flow('%% @title Requests in a queue', '%% @claim Arrivals faster than work fill the queue', '%% @step x'));
    expect(s.title).toBe('Requests in a queue');
    expect(s.claim).toBe('Arrivals faster than work fill the queue');
    const bare = read(flow('%% @step x'));
    expect(bare.title).toBeNull();
    expect(bare.claim).toBeNull();
  });

  test('when @item has a label, tone, at and w, each is read; words not starting with tone=, at= or w= form the label', () => {
    const s = read(flow('%% @item r Request #128 a=b tone=3 at=a w=80'));
    expect(s.items).toEqual([{ id: 'r', label: 'Request #128 a=b', tone: 3, at: 'a', width: 80, line: 3 }]);
  });

  test('when @item has only an ID, label, tone, place and width are left to the defaults', () => {
    const s = read(flow('%% @item r'));
    expect(s.items).toEqual([{ id: 'r', label: null, tone: null, at: null, width: null, line: 3 }]);
  });

  test('when @cap has a count it is used; when the count is left out, it is 1', () => {
    const s = read(flow('%% @cap b 3', '%% @cap c'));
    expect(s.caps).toEqual([
      { node: 'b', value: 3, line: 3 },
      { node: 'c', value: 1, line: 4 },
    ]);
    expect(read(flow('%% @step x')).caps).toEqual([]);
  });

  test('when @cap is given again for the same node, the later line replaces the earlier one', () => {
    const s = read(flow('%% @cap b 2', '%% @cap c', '%% @cap b 5'));
    expect(s.caps).toEqual([
      { node: 'c', value: 1, line: 4 },
      { node: 'b', value: 5, line: 5 },
    ]);
  });

  test('when @note is written, the node starts with that text', () => {
    const s = read(flow('%% @note c searched 0 times'));
    expect(s.notes).toEqual([{ node: 'c', value: 'searched 0 times', line: 3 }]);
  });

  test('when @legend gives a text it replaces the default; "off" hides the row', () => {
    const s = read(flow('%% @legend bounce Turning back means the queue was full', '%% @legend copy off'));
    expect(s.legend).toEqual([
      { effect: 'bounce', text: 'Turning back means the queue was full', line: 3 },
      { effect: 'copy', text: null, line: 4 },
    ]);
  });

  test('when every @option is written with a valid value, each value is read', () => {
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

  test('when no @option is written, the diagram opens with the defaults of the option table', () => {
    expect(resolveOptions(read(flow('%% @step x')).options)).toEqual({
      mode: 'step', step: 0, t: 1, group: 1, speed: 1, loop: 'off', view: 'anim',
      legend: 'closed', controls: 'on', stepMs: 1700, holdMs: 600, item: 60, spacing: 'keep',
    });
  });

  test('when mode is static and t is not written, the progress is 0.45', () => {
    expect(resolveOptions(read(flow('%% @option mode static')).options).t).toBe(0.45);
  });

  test('when install defaults are given, they apply to options the script does not write', () => {
    const o = resolveOptions(read(flow('%% @option loop on')).options, { speed: 2, loop: 'off' });
    expect(o.speed).toBe(2);
    expect(o.loop).toBe('on');
  });
});

describe('step directives', () => {
  test('when @step has a name and a caption, the text before the first colon is the name', () => {
    const s = read(flow('%% @step Arrive: request A joins: the queue', '%% @step Fullwidth：caption here', '%% @step Only name'));
    expect(s.steps.map((x) => [x.name, x.caption])).toEqual([
      ['Arrive', 'request A joins: the queue'],
      ['Fullwidth', 'caption here'],
      ['Only name', ''],
    ]);
  });

  test('when @dur follows a @step it sets that step’s length; when omitted, it is 1', () => {
    const s = read(flow('%% @step one', '%% @dur 2.5', '%% @step two'));
    expect(s.steps.map((x) => x.dur)).toEqual([2.5, 1]);
  });

  test('when @beat comes before a @step, a new group starts there and carries the name', () => {
    const s = read(flow('%% @step zero', '%% @beat Second run', '%% @step one', '%% @step two', '%% @beat Third', '%% @step three'));
    expect(s.steps.map((x) => [x.group, x.beat])).toEqual([[1, null], [2, 'Second run'], [2, null], [3, 'Third']]);
  });

  test('when @beat comes before the first step, it names the first group', () => {
    const s = read(flow('%% @beat First run', '%% @step one'));
    expect(s.steps.map((x) => [x.group, x.beat])).toEqual([[1, 'First run']]);
  });

  test('when several @do lines follow a @step, they all belong to that step in order', () => {
    const s = read(flow('%% @step one', '%% @do A a -> b', '%% @do busy b 2 working', '%% @step two', '%% @do A -> c'));
    expect(s.steps.map((x) => x.events.map((e) => e.type))).toEqual([['move', 'busy'], ['move']]);
    expect(s.steps[0]?.events[0]?.line).toBe(4);
  });
});

describe('how lines are written', () => {
  const base = read(flow('%% @title T', '%% @item A Item tone=2', '%% @step one: caption', '%% @do A a -> b'));
  const variants: [string, string][] = [
    ['indented', flow('    %% @title T', '\t%% @item A Item tone=2', '  %% @step one: caption', '  %% @do A a -> b')],
    ['without a space after %%', flow('%%@title T', '%%@item A Item tone=2', '%%@step one: caption', '%%@do A a -> b')],
    ['with trailing spaces', flow('%% @title T   ', '%% @item A Item tone=2  ', '%% @step one: caption \t', '%% @do A a -> b  ')],
    ['with CRLF line ends', flow('%% @title T', '%% @item A Item tone=2', '%% @step one: caption', '%% @do A a -> b').replace(/\n/g, '\r\n')],
  ];
  for (const [what, source] of variants) {
    test(`when the script lines are ${what}, the result is the same`, () => {
      expect(read(source)).toEqual(base);
    });
  }

  test('when the source starts with front matter, the kind and direction are read and lines count from the first line', () => {
    const s = parse(['---', 'title: Queue', 'config:', '  theme: base', '---', 'flowchart RL', '  a --> b', '  %% @step one', '  %% @do X a -> zz zz'].join('\n'));
    expect(s.script?.kind).toBe('flowchart');
    expect(s.script?.direction).toBe('RL');
    expect(s.script?.steps[0]?.line).toBe(8);
    expect(s.errors).toEqual([expect.objectContaining({ kind: 'bad-do', line: 9 })]);
  });

  test('when the source starts with a directive line, the kind and direction are read after it', () => {
    const s = parse(['%%{init: {"theme": "dark"}}%%', 'stateDiagram-v2', '  direction LR', '  a --> b', '  %% @step one'].join('\n'));
    expect(s.script?.kind).toBe('stateDiagram');
    expect(s.script?.direction).toBe('LR');
    expect(s.script?.steps[0]?.line).toBe(5);
  });

  test('when the header has no direction, it is TB, and TD is read as TB', () => {
    expect(read('graph\n a --> b\n %% @step x').direction).toBe('TB');
    expect(read('graph TD\n a --> b\n %% @step x').direction).toBe('TB');
    expect(read('stateDiagram\n a --> b\n %% @step x').kind).toBe('stateDiagram');
  });

  test('when a flowchart header has no direction, a direction line at the top (which Mermaid ignores) or in a subgraph (which turns only the subgraph) leaves it TB', () => {
    expect(read('flowchart\n direction LR\n a --> b\n %% @step x').direction).toBe('TB');
    expect(read('flowchart\n a --> b\n subgraph s\n  direction LR\n  x --> y\n end\n %% @step x').direction).toBe('TB');
  });

  test('when a state diagram has direction lines, only one outside composite states sets its direction', () => {
    expect(read('stateDiagram-v2\n state P {\n  direction LR\n  p1 --> p2\n }\n a --> b\n %% @step x').direction).toBe('TB');
    expect(read('stateDiagram-v2\n state P {\n  direction RL\n  p1 --> p2\n }\n direction LR\n a --> b\n %% @step x').direction).toBe('LR');
  });

  test('when a state diagram has two direction lines outside composite states, the last one sets its direction, as Mermaid lays it out', () => {
    expect(read('stateDiagram-v2\n direction LR\n a --> b\n direction BT\n %% @step x').direction).toBe('BT');
    expect(read('stateDiagram-v2\n direction RL\n state P {\n  direction LR\n  p1 --> p2\n }\n a --> b\n %% @step x').direction).toBe('RL');
  });
});

describe('lines that break Mermaid', () => {
  const FRONT = ['---', 'title: Queue', '%% @title Inside the front matter', '---'];

  test('when a script line is inside the front matter, it is script-in-front-matter on its line, a mistake that keeps the diagram static', () => {
    const { errors } = parse([...FRONT, 'flowchart LR', '  a --> b', '  %% @step one'].join('\n'));
    expect(errors).toEqual([{ kind: 'script-in-front-matter', line: 3, message: expect.stringContaining('front matter') }]);
    expect(FATAL_KINDS.has('script-in-front-matter')).toBe(true);
  });

  test('when "%% @" is in an indented line, a YAML comment or a quoted value of the front matter, it is YAML that Mermaid can read, not script: nothing is listed and no step is read from it', () => {
    for (const yaml of [['title: x', '  %% @step bad'], ['# %% @step c', 'title: T'], ['title: "x %% @step q"']]) {
      const { script, errors } = parse(['---', ...yaml, '---', 'flowchart LR', '  a --> b', '  %% @step one'].join('\n'));
      expect(errors, yaml.join(' / ')).toEqual([]);
      expect(script?.steps.map((s) => s.name), yaml.join(' / ')).toEqual(['one']);
    }
  });

  test('when the closing "---" has spaces after it, or a YAML block holds an indented "---", the front matter ends where Mermaid ends it', () => {
    expect(read(['---', 'title: T', '---   ', 'stateDiagram-v2', '  direction LR', '  a --> b', '  %% @step one'].join('\n')).direction).toBe('LR');
    const { script, errors } = parse(['---', 'title: |', '  a', '  ---', '  %% @step inside the title', '---', 'flowchart LR', '  a --> b', '  %% @step one'].join('\n'));
    expect(errors).toEqual([]);
    expect(script?.kind).toBe('flowchart');
    expect(script?.steps.map((s) => s.name)).toEqual(['one']);
  });

  test('when the front matter has no closing "---" at the start of a line, the diagram cannot be animated and the mistake says the front matter is not closed', () => {
    for (const closing of [[], ['  ---'], ['----']]) {
      const { script, errors } = parse(['---', 'title: T', ...closing, 'flowchart LR', '  a --> b', '  %% @step one'].join('\n'));
      expect(script).toBeNull();
      expect(errors).toEqual([{ kind: 'unsupported-diagram', line: 1, message: expect.stringContaining('no closing "---" line') }]);
    }
  });

  test('when a script line is inside the front matter of a diagram that cannot be animated, it is listed with the unsupported-diagram mistake', () => {
    const { errors } = parse([...FRONT, 'info', '  %% @step one'].join('\n'));
    expect(errors.map((e) => [e.kind, e.line])).toEqual([['script-in-front-matter', 3], ['unsupported-diagram', null]]);
  });

  test('when a script line is between the lines of a directive that has several lines, it is script-in-directive on its line, a mistake that keeps the diagram static', () => {
    for (const inside of [['%%{', '  init: {"theme": "dark"}', '  %% @title Inside', '}%%'], ['%%{', '%% @title Inside', 'init: {"theme": "dark"}', '}%%'], ['%%{init: {', '%%@title Inside', '}}%%'], ['%%{ init: {"theme": "dark"},', '  %% @claim words', '  "flowchart": {} }%% %% x']]) {
      const { errors } = parse(['flowchart LR', ...inside, '  a --> b', '  %% @step one'].join('\n'));
      const at = inside.findIndex((l) => /^\s*%%\s*@/.test(l)) + 2;
      expect(errors, inside.join(' / ')).toEqual([{ kind: 'script-in-directive', line: at, message: expect.stringContaining('directive') }]);
    }
    expect(FATAL_KINDS.has('script-in-directive')).toBe(true);
  });

  test('when a directive has several lines and a script line comes before it, after it, or no "}%%" closes it, nothing is listed and each script line is read as one', () => {
    type Read = { title: string | null; claim: string | null; steps: number };
    const cases: [string, string[], Read][] = [
      ['before and after', ['  %% @title Before', '%%{', '  init: {"theme": "dark"}', '}%%', '  %% @claim After'], { title: 'Before', claim: 'After', steps: 1 }],
      ['one line', ['%%{init: {"theme": "dark"}}%%', '  %% @claim After'], { title: null, claim: 'After', steps: 1 }],
      ['an ordinary comment inside, which changes nothing in the script', ['%%{', '  %% memo', '  init: {"theme": "dark"}', '}%%', '  %% @claim After'], { title: null, claim: 'After', steps: 1 }],
      ['two directives, the script lines between them and around them', ['  %% @title Before', '%%{', 'init: {}', '}%%', '  %% @claim Between', '%%{', 'init: {}', '}%%', '  %% @step Last'], { title: 'Before', claim: 'Between', steps: 2 }],
      ['no closing line', ['%%{ init: {"theme": "dark"}', '  %% @claim Unclosed'], { title: null, claim: 'Unclosed', steps: 1 }],
    ];
    for (const [name, lines, read] of cases) {
      const { errors, script } = parse(['flowchart LR', ...lines, '  a --> b', '  %% @step one'].join('\n'));
      expect(errors, name).toEqual([]);
      expect({ title: script?.title, claim: script?.claim, steps: script?.steps.length }, name).toEqual(read);
    }
  });

  test('when a script is written on the line that opens a directive that has several lines, nothing is listed, and the text is not read as a script line', () => {
    const { errors, script } = parse(['flowchart LR', '%%{ %% @title Same line', '  init: {"theme": "dark"}', '}%%', '  a --> b', '  %% @step one'].join('\n'));
    expect(errors).toEqual([]);
    expect(script?.title).toBeNull();
    expect(script?.steps).toHaveLength(1);
  });

  test('when a script is written on the line that closes a directive that has several lines, "}%%" after it is read as the end of the text and nothing is listed, and a script after "}%%" is a trailing-script on that line', () => {
    const before = parse(['flowchart LR', '%%{', '  init: {"theme": "dark"}', '%% @title Same }%%', '  a --> b', '  %% @step one'].join('\n'));
    expect(before.errors).toEqual([]);
    expect(before.script?.title).toBe('Same }%%');
    const after = parse(['flowchart LR', '%%{', '  init: {"theme": "dark"}', '}%% %% @title Same', '  a --> b', '  %% @step one'].join('\n'));
    expect(after.errors.map((e) => [e.kind, e.line])).toEqual([['trailing-script', 4]]);
    expect(after.script?.title).toBeNull();
  });

  test('when a directive that has several lines is opened and no "}%%" closes it, the script lines after it are read as script lines, and nothing is listed', () => {
    for (const open of ['%%{', '%%{ init: {"theme": "dark"}']) {
      const { errors, script } = parse(['flowchart LR', open, '  %% @claim Unclosed', '  a --> b', '  %% @step one'].join('\n'));
      expect(errors, open).toEqual([]);
      expect(script?.claim, open).toBe('Unclosed');
    }
  });

  test('when a source of 48,000 characters is made of directives of two lines each, it is read in time in proportion to its length', () => {
    // Looking for the line that closes each directive from the top of the source makes the time grow with the square of the length.
    const g = growth((n) => {
      const source = ['flowchart LR', '  a --> b', ...Array.from({ length: n }, () => '%%{\n}%%'), '  %% @step one'].join('\n');
      return cpuMs(() => { for (let k = 0; k < 4; k++) expect(parse(source).errors).toEqual([]); }, 5);
    }, 750, 6_000);
    expect(g.ratio, g.said).toBeLessThanOrEqual(g.limit);
  });

  test('when a script line is inside the front matter and another inside a directive that has several lines, both are reported, each as what it is', () => {
    const { errors } = parse([...FRONT, '%%{', '  %% @title Inside', '}%%', 'flowchart LR', '  a --> b', '  %% @step one'].join('\n'));
    expect(errors.map((e) => [e.kind, e.line])).toEqual([['script-in-front-matter', 3], ['script-in-directive', 6]]);
  });

  const AGENT = ['agentflow-beta TB', '  a["A"]@{ shape: task }', '  b["B"]@{ shape: task }', '  a --> b'];

  test('when an agentflow has a line that starts with "%%@", at the start of a line, it is script-without-space on its line, a mistake that keeps the diagram static', () => {
    // Before the diagram's first line, after its first line, among its lines and after the last one.
    for (const at of [0, 1, 2, AGENT.length]) {
      for (const bad of ['%%@step Go', '%%@title A title']) {
        const lines = [...AGENT.slice(0, at), bad, ...AGENT.slice(at), '  %% @step one'];
        const { errors } = parse(lines.join('\n'));
        expect(errors, `${bad} at ${at}`).toEqual([{ kind: 'script-without-space', line: at + 1, message: expect.stringContaining('%% @') }]);
      }
    }
    // A word that is no directive is listed as such too: the line is a script line, and Mermaid cannot read it either.
    const { errors } = parse([...AGENT, '%%@memo', '  %% @step one'].join('\n'));
    expect(errors.map((e) => [e.kind, e.line])).toEqual([['script-without-space', 5], ['unknown-directive', 5]]);
    expect(FATAL_KINDS.has('script-without-space')).toBe(true);
  });

  test('when an agentflow has "%% @", an indented "%%@" or a comment without "@", nothing is listed; and "%%@" at the start of a line in any other type is read as script', () => {
    for (const ok of ['%% @step Go', '  %%@step Go', '\t%%@step Go', '%%memo', '%% memo']) {
      const { errors } = parse([...AGENT, ok, '  %% @step one'].join('\n'));
      expect(errors, ok).toEqual([]);
    }
    const flowchart = parse(['flowchart LR', '  a --> b', '%%@step Go', '%%@do A a -> b'].join('\n'));
    expect(flowchart.errors).toEqual([]);
    expect(flowchart.script?.steps.map((s) => s.name)).toEqual(['Go']);
  });

  test('when "%%@" starts a line of the front matter of an agentflow, it is a script-in-front-matter and nothing more', () => {
    const { errors } = parse(['---', 'title: T', '%%@title x', '---', 'agentflow', '  a --> b', '  %% @step one'].join('\n'));
    expect(errors.map((e) => [e.kind, e.line])).toEqual([['script-in-front-matter', 3]]);
  });

  test('when the script lines come right after the front matter, nothing is listed', () => {
    expect(parse(['---', 'title: Queue', '---', '%% @title After the front matter', 'flowchart LR', '  a --> b', '  %% @step one'].join('\n')).errors).toEqual([]);
  });
});

describe('directives that are not in the table', () => {
  test('when an @option name or @legend effect is unknown, each is bad-value on its line', () => {
    const { errors } = parse(flow('%% @option colour red', '%% @legend sparkle Shiny'));
    expect(errors.map((e) => [e.kind, e.line])).toEqual([['bad-value', 3], ['bad-value', 4]]);
  });

  test('when @dur or @do comes before any @step, it is do-before-step and the line is dropped', () => {
    const { script, errors } = parse(flow('%% @dur 2', '%% @do A a -> b', '%% @step one'));
    expect(errors.map((e) => [e.kind, e.line])).toEqual([['do-before-step', 3], ['do-before-step', 4]]);
    expect(script?.steps[0]).toMatchObject({ dur: 1, events: [] });
  });

  test('when an @ word is not a directive, it is unknown-directive and the rest still reads', () => {
    const { script, errors } = parse(flow('%% @titel Typo', '%% @ nothing', '%% @step one'));
    expect(errors.map((e) => [e.kind, e.line])).toEqual([['unknown-directive', 3], ['unknown-directive', 4]]);
    expect(script?.steps).toHaveLength(1);
  });

  test('when no "%% @" word is a directive (an existing "%% @todo" comment), there is no script and only the unknown words are listed', () => {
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

  test('when parse is given null, a number or an object instead of a source, it returns no script and no error', () => {
    for (const value of [null, 42, { source: 'flowchart LR' }]) expect(parse(value as unknown as string)).toEqual({ script: null, errors: [] });
  });

  test('when a source has no "%% @" at all, there is no script and no error is looked for', () => {
    expect(parse('flowchart LR\n  a --> b\n%%\n  %% plain comment')).toEqual({ script: null, errors: [] });
  });
});

describe('kinds of diagrams', () => {
  const STEP = '  %% @step one';
  const WORDS: [string, string][] = [
    ['flowchart', 'flowchart'], ['graph', 'flowchart'], ['flowchart-elk', 'flowchart'],
    ['stateDiagram-v2', 'stateDiagram'], ['stateDiagram', 'stateDiagram'],
    ['classDiagram', 'classDiagram'], ['classDiagram-v2', 'classDiagram'],
    ['erDiagram', 'erDiagram'], ['requirementDiagram', 'requirementDiagram'],
    ['block-beta', 'block'], ['block', 'block'], ['swimlane-beta', 'swimlane'],
    ['usecase-beta', 'usecase'], ['agentflow-beta', 'agentflow'], ['agentflow', 'agentflow'],
  ];

  for (const [word, kind] of WORDS) {
    test(`when the first line is "${word}", the script is read as a ${kind} diagram`, () => {
      expect(read([word, '  a --> b', STEP].join('\n')).kind).toBe(kind);
    });
  }

  test('when the first word only starts like a kind ("requirement", "classDiagramX", "block:"), the diagram cannot be animated, as Mermaid cannot read it either', () => {
    for (const word of ['requirement', 'classDiagramX', 'swimlane', 'usecase', 'blockX']) {
      const { script, errors } = parse([word, '  a --> b', STEP].join('\n'));
      expect(script, word).toBeNull();
      expect(errors, word).toEqual([{ kind: 'unsupported-diagram', line: null, message: expect.stringContaining(`"${word}" diagrams cannot be animated; only flowchart / graph / flowchart-elk, stateDiagram-v2 / stateDiagram, classDiagram`) }]);
    }
  });

  test('when the first words of the kinds are read into a pattern, they need no escaping: each is letters, digits and "-"', () => {
    for (const word of KIND_WORDS) expect(word).toMatch(/^[A-Za-z0-9-]+$/);
  });

  test('when a class, ER or requirement diagram has direction lines outside { } blocks, the last one sets its direction; without one it is TB', () => {
    expect(read('classDiagram\n  direction LR\n  class A {\n    direction BT\n  }\n  A --> B\n  direction RL\n' + STEP).direction).toBe('RL');
    expect(read('classDiagram\n  A --> B\n' + STEP).direction).toBe('TB');
    expect(read('erDiagram\n  direction LR\n  A ||--o{ B : has\n' + STEP).direction).toBe('LR');
    expect(read('requirementDiagram\n  direction LR\n  direction BT\n' + STEP).direction).toBe('BT');
  });

  test('when a use case diagram has no direction line it is LR, as Mermaid draws it; with direction lines the last one sets it', () => {
    expect(read('usecase-beta\nactor A\nA --> b\n' + STEP).direction).toBe('LR');
    expect(read('usecase-beta\ndirection TB\nactor A\nA --> b\ndirection BT\n' + STEP).direction).toBe('BT');
  });

  test('when a swimlane or an agentflow writes its direction after the first word it is read there, and a direction line at the top is ignored, as Mermaid ignores it', () => {
    expect(read('swimlane-beta LR\n  a --> b\n' + STEP).direction).toBe('LR');
    expect(read('swimlane-beta\n  direction LR\n  a --> b\n' + STEP).direction).toBe('TB');
    expect(read('agentflow-beta RL\n  a --> b\n' + STEP).direction).toBe('RL');
    expect(read('agentflow\n  direction LR\n  a --> b\n' + STEP).direction).toBe('TB');
  });

  test('when a block diagram is read, its direction is LR, as its rows fill from left to right, whatever lines it has', () => {
    expect(read('block-beta\n  columns 3\n  a b c\n' + STEP).direction).toBe('LR');
  });
});

describe('sources written in ways Mermaid also reads', () => {
  const STEPS = ['  %% @step one', '  %% @do A a -> b'];

  test('when the front matter is indented and closed with the same indentation, the kind and direction are read and lines count from the first line', () => {
    for (const indent of ['  ', '\t']) {
      const source = [`${indent}---`, `${indent}title: Queue`, `${indent}---`, 'flowchart RL', '  a --> b', '  %% @step one', '  %% @do X a -> zz zz'].join('\n');
      const { script, errors } = parse(source);
      expect(script?.kind, indent).toBe('flowchart');
      expect(script?.direction, indent).toBe('RL');
      expect(script?.steps[0]?.line, indent).toBe(6);
      expect(errors.map((e) => [e.kind, e.line]), indent).toEqual([['bad-do', 7]]);
    }
  });

  test('when an indented front matter is not closed with the same indentation, the mistake says the front matter is not closed', () => {
    for (const closing of ['---', '    ---']) {
      const { script, errors } = parse(['  ---', '  title: T', closing, 'flowchart LR', '  a --> b', ...STEPS].join('\n'));
      expect(script, closing).toBeNull();
      expect(errors, closing).toEqual([{ kind: 'unsupported-diagram', line: 1, message: expect.stringContaining('no closing "---" line') }]);
    }
  });

  test('when a script line of an indented front matter starts at its indentation or at the start of the line, it is script-in-front-matter, and a deeper one is YAML', () => {
    for (const script of ['  %% @title Inside', '%% @title Inside']) {
      const { errors } = parse(['  ---', '  title: T', script, '  ---', 'flowchart LR', '  a --> b', ...STEPS].join('\n'));
      expect(errors, script).toEqual([{ kind: 'script-in-front-matter', line: 3, message: expect.stringContaining('front matter') }]);
    }
    expect(parse(['  ---', '  title: T', '    %% @step bad', '  ---', 'flowchart LR', '  a --> b', ...STEPS].join('\n')).errors).toEqual([]);
  });

  test('when the first word of an Ishikawa diagram is in another case, it is read as one, as Mermaid reads it', () => {
    for (const word of ['Ishikawa', 'ISHIKAWA', 'ishikawa-BETA', 'Ishikawa-Beta']) {
      expect(read([word, '  effect[Outage]', '  cause[Power]', '  %% @step s', '  %% @do focus "Outage"'].join('\n')).kind, word).toBe('ishikawa');
    }
  });

  test('when the first word of another kind is in another case, it is not read as that kind, as Mermaid does not', () => {
    for (const word of ['Flowchart', 'Mindmap', 'Kanban']) {
      expect(parse([word, '  a', '  %% @step s'].join('\n')).script, word).toBeNull();
    }
  });

  test('when the first word is on the same line as a directive, the kind and direction are read after the directive', () => {
    const openings = [
      ['%%{init: {"theme": "dark"}}%% flowchart RL'],
      ['  %%{init: {"theme": "dark"}}%%flowchart RL'],
      ['%%{wrap}%% %%{init: {}}%% flowchart RL'],
      ['%%{', '  init: {"theme": "dark"}', '}%% flowchart RL'],
      ['flowchart %%{init: {}}%% RL'],
    ];
    for (const opening of openings) {
      const script = read([...opening, '  a --> b', ...STEPS].join('\n'));
      expect([script.kind, script.direction], opening.join(' / ')).toEqual(['flowchart', 'RL']);
    }
  });

  test('when a directive before the first word is never closed, the mistake says there is no diagram left to read', () => {
    const { script, errors } = parse(['%%{init: {"theme": "dark"}', 'flowchart LR', '  a --> b', ...STEPS].join('\n'));
    expect(script).toBeNull();
    expect(errors).toEqual([{ kind: 'unsupported-diagram', line: null, message: expect.stringContaining('no "}%%"') }]);
  });

  test('when a direction line has a directive before it, it sets the direction', () => {
    expect(read('stateDiagram-v2\n %%{init: {}}%% direction LR\n a --> b\n %% @step x').direction).toBe('LR');
  });

  const directionAfter = (...lines: string[]) => read([...lines, '  %% @step x'].join('\n')).direction;

  test('when a block is closed by a "}" at the end of a line, a direction line after it sets the direction', () => {
    const cases = [
      ['erDiagram', ' List {', ' string a }', ' direction LR', ' List ||--o{ B : x'],
      ['classDiagram', ' class A {', ' +a() }', ' direction LR'],
      ['classDiagram', ' class A {', ' +name: string }', ' direction LR'],
      ['classDiagram', ' namespace N {', ' class List }', ' direction LR'],
      ['stateDiagram-v2', ' state P {', ' x --> y }', ' direction LR'],
      ['erDiagram', ' A { string a }', ' direction LR'],
    ];
    for (const lines of cases) expect(directionAfter(...lines), lines.join(' / ')).toBe('LR');
  });

  test('when braces are part of an ER relationship, a quoted text, a label or a note, they open and close no block', () => {
    const cases = [
      ['erDiagram', ' A ||--o{ B : has', ' C }o--|| D : has', ' E }|..|{ F : has', ' G u--o{ H : has', ' I }o to o{ J : has', ' direction LR'],
      ['erDiagram', ' p["Person {"] {', ' string a "}"', ' }', ' direction LR'],
      ['erDiagram', ' accTitle: all {', ' direction LR'],
      ['classDiagram', ' A --> B : sends {', ' direction LR'],
      ['classDiagram', ' class `A{`', ' direction LR'],
      ['classDiagram', ' accDescr {', ' one {', ' }', ' direction LR'],
      ['stateDiagram-v2', ' a --> b : press {', ' direction LR'],
      ['stateDiagram-v2', ' note right of a', '  open {', ' end note', ' direction LR'],
      ['stateDiagram-v2', ' a --> b %% {', ' direction LR'],
    ];
    for (const lines of cases) expect(directionAfter(...lines), lines.join(' / ')).toBe('LR');
  });

  test('when a direction line is inside a block whose other lines hold braces that are text, it does not set the direction', () => {
    const cases = [
      ['stateDiagram-v2', ' state P {', '  a --> b : :-}', '  direction LR', ' }'],
      ['stateDiagram-v2', ' state P:::hot {', '  direction LR', ' }'],
      ['erDiagram', ' A {', '  string a "}"', '  direction LR', ' }'],
    ];
    for (const lines of cases) expect(directionAfter(...lines), lines.join(' / ')).toBe('TB');
  });

  test('when a note, a quoted text, an ER relationship or a comment is written another way Mermaid reads, its braces still open and close no block', () => {
    const cases = [
      ['stateDiagram-v2', ' state P {', ' x --> y', ' }', ' Note right of a', '  }', ' End Note', ' direction LR'],
      ['stateDiagram-v2', ' note right of a:::x', '  {', ' end note', ' direction LR'],
      ['stateDiagram-v2', ' state P {', ' a --> b # {', ' }', ' direction LR'],
      ['stateDiagram-v2', ' state "first', '{ second" as q', ' direction LR'],
      ['classDiagram', ' class A["first', '{"]', ' direction LR'],
      ['classDiagram', ' note for A "one', '{"', ' direction LR'],
      ['classDiagram', ' class A {', ' +size 5"', ' }', ' direction LR'],
      ['classDiagram', ' click A call f({)', ' direction LR'],
      ['erDiagram', ' A }o TO o{ B : x', ' C }o Optionally To o{ D : x', ' direction LR'],
    ];
    for (const lines of cases) expect(directionAfter(...lines), lines.join(' / ')).toBe('LR');
  });

  test('when a note, a description or a quoted text ends on a line that goes on, what follows is read', () => {
    const cases = [
      ['stateDiagram-v2', ' state P {', ' note right of a', '  x }', ' end note', ' direction LR', ' }'],
      ['stateDiagram-v2', ' accDescr {', ' text', ' } state P {', ' direction LR', ' }'],
      ['stateDiagram-v2', ' state "one', 'direction LR', 'two" as q'],
    ];
    for (const lines of cases) expect(directionAfter(...lines), lines.join(' / ')).toBe('TB');
  });

  test('when a "%%{" that is not closed is followed by two words, the lines after it are still read, as Mermaid reads them', () => {
    expect(directionAfter('classDiagram', ' %%{x y', ' direction LR')).toBe('LR');
  });
});
