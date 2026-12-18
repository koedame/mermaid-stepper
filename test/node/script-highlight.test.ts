// The colours of script lines on the website (site/.vitepress/theme/script-highlight.ts): the rules the
// playground's editor colours a source with, and the code blocks too (the website's build checks that
// its highlighter gives the same colours, on the same samples and on every block).
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { isError, parseEvent } from '../../src/script/event.js';
import { parse } from '../../src/script/parse.js';
import type { ScriptEvent } from '../../src/script/types.js';
import { DIRECTIVES, EFFECTS, ITEM_EVENT_WORDS, NODE_EVENT_WORDS, OPTION_NAMES } from '../../src/script/vocabulary.js';
import { marksOf, MARK_LETTERS, SAMPLES } from '../../site/.vitepress/script-samples.js';
import { FLAG_MARKS, FORMS, highlightLine, highlightLines, ITEM_EVENT_FORMS, KEY, KINDS, PART_EVENT_WORDS, plainLines, RULES, type Kind } from '../../site/.vitepress/theme/script-highlight.js';
import { LIMITS } from '../../src/script/types.js';
import { slowGrowth } from '../support/long-lines.js';
import { codeBlocks } from '../support/markdown.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** The kind of each word of `line` (split at spaces), or null; throws when a word has more than one. */
function wordKinds(line: string): (Kind | null)[] {
  const spans = highlightLine(line);
  const out: (Kind | null)[] = [];
  for (const m of line.matchAll(/\S+/g)) {
    const kinds = new Set<Kind | null>();
    for (let k = m.index; k < m.index + m[0].length; k++) kinds.add(spans.find((s) => s.start <= k && k < s.end)?.kind ?? null);
    if (kinds.size !== 1) throw new Error(`"${m[0]}" in "${line}" has the colours of ${[...kinds].join(' and ')}`);
    out.push([...kinds][0] as Kind | null);
  }
  return out;
}

/** What each word after `@do` is, as the parser read the event. */
function eventKinds(event: ScriptEvent, words: string[]): Kind[] {
  const rest = (n: number, kind: Kind) => words.slice(n).map(() => kind);
  switch (event.type) {
    case 'move': {
      const head: Kind[] = event.from === null ? ['item', 'word', 'node'] : ['item', 'node', 'word', 'node'];
      return words.length > head.length ? [...head, 'word', ...rest(head.length + 1, 'node')] : head;
    }
    case 'bounce': {
      const head: Kind[] = event.from === null ? ['item', 'word', 'node'] : ['item', 'node', 'word', 'node'];
      return event.to === null ? head : [...head, 'word', 'node'];
    }
    case 'at': return ['item', 'word', 'node'];
    case 'copy': return ['item', 'word', 'item', 'word', 'node'];
    case 'label': return ['item', 'word', ...rest(2, 'text')];
    case 'tone': return ['item', 'word', 'value'];
    case 'mark':
    case 'end':
    case 'lost': return ['item', 'word'];
    case 'busy': return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(words[2] ?? '') ? ['word', 'node', 'value', ...rest(3, 'text')] : ['word', 'node', ...rest(2, 'text')];
    case 'value': return words.length > 3 ? ['word', 'node', 'value', 'word', 'value'] : ['word', 'node', 'value'];
    case 'flag': return words.length === 3 ? ['word', 'node', 'word'] : ['word', 'node'];
    case 'note': return event.text === null ? ['word', 'node', 'word'] : ['word', 'node', ...rest(2, 'text')];
    case 'focus':
    case 'zoom': return event.parts.length === 0 ? ['word', 'word'] : ['word', ...rest(1, 'node')];
    case 'spotlight':
    case 'show':
    case 'hide': return ['word', ...rest(1, 'node')];
  }
}

/** Every sequence of up to `max` of these words. */
function* sequences(words: readonly string[], max: number): Generator<string[]> {
  if (max === 0) return;
  for (const w of words) {
    yield [w];
    for (const tail of sequences(words, max - 1)) yield [w, ...tail];
  }
}

describe('the colours of script lines', () => {
  test('when the sample lines are coloured, each character is marked as the samples say', () => {
    for (const sample of SAMPLES) {
      const lines = sample.lines.map(([line]) => line);
      const spans = highlightLines(lines);
      const got = lines.map((line, i) => marksOf(line, (k) => spans[i]?.find((s) => s.start <= k && k < s.end)?.kind ?? null));
      expect(got, sample.name).toEqual(sample.lines.map(([, marks]) => marks));
    }
  });

  test('when an @do line is coloured, it is read as an event exactly when the parser reads one, and each word takes the colour of what the parser reads it as', () => {
    // Every line of up to three words, and up to five of the words that make the longer events.
    const words = ['A', 'x', '3', '-', 'not', ...NODE_EVENT_WORDS, ...ITEM_EVENT_WORDS];
    const longer = ['A', 'x', '3', 'not', 'copy', 'note', '->', '~>'];
    const bodies = [...sequences(words, 3), ...[...sequences(longer, 5)].filter((b) => b.length > 3), ['busy', 'x', '2', 'working', 'on', 'it'], ['A', '=', 'Paid', 'in', 'full']];
    const wrong: string[] = [];
    let events = 0;
    for (const body of bodies) {
      const line = `  %% @do ${body.join(' ')}`;
      const kinds = wordKinds(line).slice(2);
      const read = parseEvent(body.join(' '), 1);
      let wanted: (Kind | null)[] | null;
      if (isError(read)) wanted = read.kind === 'bad-do' ? body.map(() => 'comment') : null;
      else {
        wanted = eventKinds(read, body);
        events++;
      }
      if (wanted === null ? kinds.includes('comment') : kinds.join(' ') !== wanted.join(' ')) wrong.push(`${line}: ${kinds.join(' ')}; the parser reads ${wanted?.join(' ') ?? 'an event'}`);
    }
    expect(wrong).toEqual([]);
    expect(events).toBeGreaterThan(1000);
    // Tens of thousands of lines: a busy machine takes longer than the usual five seconds.
  }, 60_000);

  test('when the forms are compared with the parser’s words, there is one for each directive, and the event forms name every event word', () => {
    expect(Object.keys(FORMS).sort()).toEqual([...DIRECTIVES].sort());
    expect(Object.values(ITEM_EVENT_FORMS).flat().sort()).toEqual([...ITEM_EVENT_WORDS].sort());
    for (const word of NODE_EVENT_WORDS) expect(wordKinds(`%% @do ${word} x ${word === 'value' ? '1' : 'ok'}`)[2], word).toBe('word');
    for (const mark of ['ok', 'ng', 'wait', 'clear', 'done']) {
      const read = parseEvent(`flag x ${mark}`, 1);
      expect((FLAG_MARKS as readonly string[]).includes(mark), mark).toBe(!isError(read));
    }
  });

  test('when @legend and @option name an effect or option the parser knows, it is coloured as a word, and one it does not know leaves the rest of the line in the comment colour', () => {
    for (const effect of EFFECTS) expect(wordKinds(`%% @legend ${effect} A thing`), effect).toEqual(['directive', 'directive', 'word', 'text', 'text']);
    for (const name of OPTION_NAMES) expect(wordKinds(`%% @option ${name} 1`), name).toEqual(['directive', 'directive', 'word', 'value']);
    expect(wordKinds('%% @legend sparkle A thing')).toEqual(['directive', 'directive', 'comment', 'comment', 'comment']);
    expect(wordKinds('%% @option colour red')).toEqual(['directive', 'directive', 'comment', 'comment']);
  });

  test('when a comment line is not a script line, it is all in the comment colour: an ordinary comment, an unknown directive, a directive without a space after it, a line with only "%%", and a script line with "%%{"', () => {
    for (const line of ['  %% memo', '%% @todo later', '%% @step:Go', '%%', '  %% @title %%{init: {}}%%', '%%{init: {"theme": "dark"}}%%']) {
      expect(highlightLine(line), line).toEqual([{ start: line.indexOf('%%'), end: line.length, kind: 'comment' }]);
    }
  });

  test('when "%% @" follows diagram code on the same line, nothing on that line is coloured as script', () => {
    expect(highlightLine('  a --> b %% @do A a -> b')).toEqual([]);
    expect(highlightLine('  a --> b %% @step Go')).toEqual([]);
  });

  test('when a script line is in the front matter, it is not coloured, and the lines after the closing "---" are', () => {
    const lines = ['---', 'title: A queue', '%% @title In the front matter', '---', 'flowchart LR', '  %% @step Go'];
    expect(highlightLines(lines).map((s) => s.length)).toEqual([0, 0, 0, 0, 0, 3]);
    expect(highlightLines(['---', '%% @step Go', 'flowchart LR']).map((s) => s.length)).toEqual([0, 0, 0]);
  });

  test('when a script line is inside a data block of an event model, it is not coloured, as the parser leaves it out (script-in-data); the same line outside the block is', () => {
    const step = '  %% @step Go';
    const lines = ['eventmodeling', 'tf 01 cmd A [[D]]', 'data D {', step, '  id: string', '}', step];
    expect(parse(lines.join('\n')).errors.map((e) => [e.kind, e.line])).toEqual([['script-in-data', 4]]);
    const spans = highlightLines(lines);
    expect(spans[3]).toEqual([]);
    expect(spans[6]).toEqual(highlightLine(step));
    expect(spans[6]?.map((s) => s.kind)).toEqual(['directive', 'directive', 'name']);
  });

  test('when a diagram of another type has a "data … {" line, the script lines after it are coloured, as the parser reads them', () => {
    const lines = ['erDiagram', '  data {', '    string id', '    %% @step Go', '  }'];
    expect(parse(lines.join('\n')).errors.map((e) => e.kind)).not.toContain('script-in-data');
    expect(highlightLines(lines)[3]?.map((s) => s.kind)).toEqual(['directive', 'directive', 'name']);
  });

  test('when a source is coloured, the script lines that take no colour outside the front matter are exactly those the parser lists as script-in-data', () => {
    // Every source of up to five of these lines (four after front matter), and a script line at its end.
    const LINES = ['eventmodeling', 'flowchart LR', 'data A {', '  data B{ ', 'data { x }', '  } x', '%% @step s', '%% memo', '', '%%{init: {', '}}%%', '%%{init: {}}%%'];
    const FRONT = ['---', 'title: data A {', '---'];
    const wrong: string[] = [];
    let inData = 0;
    let coloured = 0;
    for (const body of sequences(LINES, 5)) {
      for (const front of body.length === 5 ? [[]] : [[], FRONT]) {
        const lines = [...front, ...body, '%% @step last'];
        const listed = new Set(parse(lines.join('\n')).errors.filter((e) => e.kind === 'script-in-data').map((e) => e.line));
        highlightLines(lines).forEach((spans, i) => {
          if (i < front.length || !/^\s*%%\s*@/.test(lines[i] as string)) return;
          if (listed.has(i + 1)) inData++;
          else coloured++;
          if ((spans.length === 0) !== listed.has(i + 1) && wrong.length < 10) wrong.push(`line ${i + 1} of ${JSON.stringify(lines)}: ${spans.length} colours, ${listed.has(i + 1) ? 'in' : 'not in'} a data block for the parser`);
        });
      }
    }
    expect(wrong).toEqual([]);
    expect(inData, 'script lines in a data block').toBeGreaterThan(1000);
    expect(coloured, 'script lines out of one').toBeGreaterThan(1000);
  }, 60_000);

  test('when the examples of the website, the docs and the skill are coloured, no line of a script without mistakes has a part in the comment colour', () => {
    const files = [
      // The folders in examples/ (the Slidev example) are projects, not sources.
      ...readdirSync(path.join(ROOT, 'examples'), { withFileTypes: true }).filter((f) => f.isFile()).map((f) => `examples/${f.name}`),
      ...readdirSync(path.join(ROOT, 'site/examples')).filter((f) => f.endsWith('.mmd')).map((f) => `site/examples/${f}`),
    ];
    const sources = files.map((f) => readFileSync(path.join(ROOT, f), 'utf8'));
    for (const f of ['docs/syntax.md', 'README.md', 'skills/mermaid-stepper/SKILL.md', ...readdirSync(path.join(ROOT, 'site'), { recursive: true, encoding: 'utf8' }).filter((p) => p.endsWith('.md') && !p.startsWith('node_modules')).map((p) => `site/${p}`)]) {
      sources.push(...codeBlocks(readFileSync(path.join(ROOT, f), 'utf8')).filter((b) => b.lang === 'mermaid' && !b.invalid).map((b) => b.source));
    }
    let lines = 0;
    for (const source of sources) {
      if (parse(source).errors.length > 0) continue;
      const split = source.split('\n');
      highlightLines(split).forEach((spans, i) => {
        if (!/^\s*%%\s*@/.test(split[i] as string)) return;
        expect(spans.filter((s) => s.kind === 'comment'), split[i]).toEqual([]);
        expect(spans[0]?.kind, split[i]).toBe('directive');
        lines++;
      });
    }
    expect(lines).toBeGreaterThan(300);
  });

  test('when the key to the colours and the letters of the samples are read, each names every kind once', () => {
    expect(new Set(KEY.flatMap((row) => row.samples.map(([kind]) => kind)))).toEqual(new Set(KINDS));
    expect(Object.keys(MARK_LETTERS).sort()).toEqual([...KINDS].sort());
    expect(new Set(Object.values(MARK_LETTERS)).size).toBe(KINDS.length);
  });
});

/** The lines (1-based) the parser says are script lines inside a data block. */
function scriptInData(source: string): number[] {
  return parse(source)
    .errors.filter((e) => e.kind === 'script-in-data')
    .flatMap((e) => (e.line === null ? [] : [e.line]));
}

/** The lines (1-based) of `source` that are directive lines inside a data block as the highlighter reads them. */
function directivesInside(source: string): number[] {
  const lines = source.split('\n');
  const plain = plainLines(lines);
  return lines.flatMap((text, i) => (plain[i] && /^\s*%%\s*@/.test(text) ? [i + 1] : []));
}

const SOURCES: [string, string][] = [
  ['a block with a script line in it', ['eventmodeling', 'tf 01 cmd A [[D]]', 'data D {', '  %% @step s', '  id: string', '}', '%% @step t'].join('\n')],
  ['a block with no script line', ['eventmodeling', 'tf 01 cmd A [[D]]', 'data D {', '  id: string', '}', '%% @step t', '%% @do focus #1'].join('\n')],
  ['two blocks, the second with a script line', ['eventmodeling', 'data D {', '  a: 1', '}', '%% @step a', 'data E {', '  %% @do focus #1', '}'].join('\n')],
  ['a commented-out opening line', ['eventmodeling', '%% data D {', '%% @step s', '  %% @step u', '}'].join('\n')],
  ['front matter that looks like a block', ['---', 'title: data x {', '---', 'eventmodeling', '%% @step s'].join('\n')],
  ['a block in a diagram of another kind', ['flowchart LR', 'data D {', '%% @step s', '}'].join('\n')],
  ['a block that is never closed', ['eventmodeling', 'data D {', '  %% @step s', '  %% @do focus #1'].join('\n')],
];

describe('data blocks of an event model', () => {
  test.each(SOURCES)('when the source is %s, the highlighter reads as inside the block the lines the parser calls script-in-data', (_name, source) => {
    expect(directivesInside(source)).toEqual(scriptInData(source));
  });

  test('when the diagram is not an event model, no line is inside a block', () => {
    expect(plainLines(['flowchart LR', 'data D {', '  a', '}'])).toEqual([false, false, false, false]);
  });

  test('when a block opens and closes, the lines in it are told apart from the opening line, the closing line and those outside', () => {
    expect(plainLines(['eventmodeling', 'data D {', '  id: string', '}', 'tf 01 cmd A [[D]]'])).toEqual([false, false, true, false, false]);
  });
});

/** The starts of the script lines each rule reads, for a long line of hostile characters after each. */
const HEADS = [
  ...DIRECTIVES.map((d) => `%% @${d} `),
  '%% @step a ',
  '%% @step a: ',
  `%% @legend ${EFFECTS[0]} `,
  `%% @option ${OPTION_NAMES[0]} `,
  '%% @cap a ',
  '%% @note a ',
  ...['busy', 'flag', 'note', 'value', ...PART_EVENT_WORDS].map((w) => `%% @do ${w} `),
  '%% @do busy a ',
  '%% @do busy a 2 ',
  '%% @do note a ',
  ...Object.values(ITEM_EVENT_FORMS).flat().map((w) => `%% @do A ${w} `),
  '%% @do A a -> ',
  '%% @do A a -> b not ',
  '%% @do A copy B -> ',
  '%% @do A a ~> b -> ',
];

describe('long lines', () => {
  test('when a long run of hostile characters follows the start of a script line, each rule of the colours reads it in time in proportion to its length', () => {
    const rules = RULES.map((r) => new RegExp(r.match, 'd'));
    // All the rules run on each line: a run of them is judged by how it grows from 100 ms on (one
    // that took the square of the line went from 31 ms at 4,000 characters to 434 ms at 16,000).
    expect(slowGrowth((line) => rules.map((re) => re.exec(line)), HEADS, { noise: 100 })).toEqual([]);
  }, 300_000);

  test('when a long run of hostile characters follows the start of a line that tells where the plain lines are, they are found in time in proportion to its length', () => {
    // The line as the first of the source, as one of a directive before an event model, and as one of an event model, out of and in a data block.
    const find = (line: string) => [[line], ['%%{', line, '}}%%', 'eventmodeling'], ['eventmodeling', line], ['eventmodeling', 'data A {', line]].map((lines) => plainLines(lines));
    expect(slowGrowth(find, ['', '---', '%%', '%%{', '}', '}}%%', 'eventmodeling', 'data', 'data ', 'data A {', 'data {'])).toEqual([]);
  }, 300_000);

  test('when a script line is longer than the parser takes, it is a mistake: the directive is coloured, the rest of it is in the comment colour, and colouring it takes time in proportion to its length', () => {
    const long = `%% @step Go: ${'x '.repeat(LIMITS.lineLength / 2)}`;
    expect(parse(`flowchart LR\n  a\n${long}`).errors.map((e) => e.kind)).toEqual(['over-limit']);
    expect(highlightLine(long)).toEqual([{ start: 0, end: 2, kind: 'directive' }, { start: 3, end: 8, kind: 'directive' }, { start: 8, end: long.length, kind: 'comment' }]);
    const memo = `%% ${'memo '.repeat(LIMITS.lineLength / 4)}`;
    expect(highlightLine(memo)).toEqual([{ start: 0, end: memo.length, kind: 'comment' }]);
    expect(slowGrowth(highlightLine, HEADS)).toEqual([]);
  }, 300_000);
});
