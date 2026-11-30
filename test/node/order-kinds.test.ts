import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import { KIND_WORDS } from '../../src/script/kinds.js';
import type { DiagramKind } from '../../src/script/types.js';

/*
 * The first words of sequence diagrams, Gantt charts, user journeys, timelines and kanban boards:
 * the word a diagram starts with decides which kind its script is read as.
 */

const STEP = ['  %% @step s', '  %% @do focus #1'];

/** Each first word, the kind it starts, and lines of a diagram of that kind. */
const WORDS: [string, DiagramKind, string[]][] = [
  ['sequenceDiagram', 'sequenceDiagram', ['  A->>B: hello']],
  ['gantt', 'gantt', ['  dateFormat YYYY-MM-DD', '  section Plan', '    Design :t1, 2026-03-02, 3d']],
  ['journey', 'journey', ['  section Choose', '    Browse: 5: Me']],
  ['timeline', 'timeline', ['  section A', '    2020 : One']],
  ['kanban', 'kanban', ['  todo[Todo]', '    t1[Task]']],
];

describe('the first words of sequence diagrams, Gantt charts, user journeys, timelines and kanban boards', () => {
  for (const [word, kind, body] of WORDS) {
    test(`when the first line is "${word}", the script is read as a ${kind}`, () => {
      const { script, errors } = parse([word, ...body, ...STEP].join('\n'));
      expect(errors, word).toEqual([]);
      expect(script?.kind, word).toBe(kind);
    });

    test(`when "${word}" comes after a front matter, a settings line and comments, the script is still read as a ${kind}`, () => {
      const source = ['---', 'title: Chart', '---', '%%{init: {"theme": "default"}}%%', '%% a comment', '', word, ...body, ...STEP].join('\n');
      const { script, errors } = parse(source);
      expect(errors, word).toEqual([]);
      expect(script?.kind, word).toBe(kind);
    });

    test(`when the first line is "${word}" with a space after it, the script is read as a ${kind}`, () => {
      const { script } = parse([`${word} `, ...body, ...STEP].join('\n'));
      expect(script?.kind, word).toBe(kind);
    });
  }

  test('when a word only starts like one of their first words ("sequence", "sequenceDiagrams", "ganttChart", "journeys", "timelines", "kanbans"), the diagram cannot be animated', () => {
    for (const word of ['sequence', 'sequenceDiagrams', 'ganttChart', 'journeys', 'timelines', 'kanbans']) {
      expect(parse([word, '  a', '  %% @step s'].join('\n')).errors.map((e) => e.kind), word).toEqual(['unsupported-diagram']);
    }
  });

  test('when the list of first words is read, it holds the first word of each of these kinds', () => {
    for (const [word] of WORDS) expect(KIND_WORDS, word).toContain(word);
  });
});
