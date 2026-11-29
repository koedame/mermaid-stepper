import { describe, expect, test } from 'vitest';
import { sourceLines } from '../../src/diagram/kinds/drawn.js';

/*
 * The lines of a source Mermaid reads as the diagram, which the readers of some kinds match their
 * parts with: without front matter, comment lines and `%%{…}%%` directives.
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
