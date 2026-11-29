import { describe, expect, test } from 'vitest';
import { sourceLines } from '../../src/diagram/kinds/drawn.js';
import { notesWritten } from '../../src/diagram/kinds/sequence.js';

/*
 * The lines of a source Mermaid reads as the diagram, which the readers of some kinds match their
 * parts with: without front matter, comment lines and `%%{…}%%` directives; and what the reader of
 * sequence diagrams reads from them.
 */

describe('the lines of a source', () => {
  test('when a line holds directives, they are left out, each up to the first "}%%" after it, and one never closed is kept', () => {
    const lines = sourceLines(['gantt', '  a %%{init: {}}%% b %%{x}%%c', '  d %%{ e', '  %% a comment', '%%{init: {"x": 1}}%%', '  f'].join('\n'), /^gantt\b/);
    expect(lines).toEqual([{ text: '  a  b c', line: 2 }, { text: '  d %%{ e', line: 3 }, { text: '  f', line: 6 }]);
  });

  test('when a line of 50,000 characters opens directives it never closes, it is read in time in proportion to its length', () => {
    const source = `sequenceDiagram\n  A->>B: ${'%%{'.repeat(16_000)}\n  %% @step s`;
    let best = Infinity;
    for (let k = 0; k < 3; k++) {
      const t0 = process.cpuUsage();
      const lines = sourceLines(source, /^sequenceDiagram\b/);
      const t = process.cpuUsage(t0);
      best = Math.min(best, (t.user + t.system) / 1000);
      expect(lines?.[0]?.text.length).toBe(source.split('\n')[1]!.length);
    }
    // A scan from each "%%{" to the end of the line takes a hundred times as long.
    expect(best, 'CPU milliseconds').toBeLessThan(20);
  });
});

describe('the notes of a sequence diagram', () => {
  test('when notes are written beside or over participants, each lists them in the order written', () => {
    expect(notesWritten(['sequenceDiagram', '  A->>B: hi', '  Note right of C: by C', '  note over A, B : both', '  NOTE LEFT OF  B:x', '  Note over A', '  %% Note over Z: a comment'].join('\n'))).toEqual([['C'], ['A', 'B'], ['B']]);
  });

  test('when a note line holds 40,000 spaces and no colon, it is read in time in proportion to its length', () => {
    const source = `sequenceDiagram\n  Note over A${' '.repeat(40_000)}\n  %% @step s`;
    let best = Infinity;
    for (let k = 0; k < 3; k++) {
      const t0 = process.cpuUsage();
      expect(notesWritten(source)).toEqual([]);
      const t = process.cpuUsage(t0);
      best = Math.min(best, (t.user + t.system) / 1000);
    }
    // Trying each way to split the spaces between the parts of a pattern takes seconds.
    expect(best, 'CPU milliseconds').toBeLessThan(20);
  });
});
