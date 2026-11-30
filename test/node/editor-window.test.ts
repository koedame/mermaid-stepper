// Which lines of the playground's editor are drawn (site/.vitepress/theme/window.ts): the lines in view
// and some on each side, and when the scroll asks for others.
import { describe, expect, test } from 'vitest';
import { around, countLines, covers, inView, MARGIN, OVERSCAN } from '../../site/.vitepress/theme/window.js';

const METRICS = { line: 20, top: 12 };

describe('the lines in view', () => {
  test('the textarea is not scrolled, the lines in view start at the first and end where its height ends', () => {
    expect(inView(0, 400, 1000, METRICS)).toEqual({ first: 0, last: 20 });
  });

  test('the textarea is scrolled by a part of a line, the lines it shows in part are in view', () => {
    // From 112 px down the first line shown is the one at 100 px (line 5, from 0), up to 500 px past the top space.
    expect(inView(112, 400, 1000, METRICS)).toEqual({ first: 5, last: 25 });
  });

  test('the source has fewer lines than the textarea is tall, only its lines are in view', () => {
    expect(inView(0, 720, 3, METRICS)).toEqual({ first: 0, last: 3 });
  });

  test('the source has no line to show, nothing is in view', () => {
    expect(inView(0, 720, 0, METRICS)).toEqual({ first: 0, last: 0 });
  });

  test('the textarea is scrolled past the last line, the view stays inside the source', () => {
    const view = inView(1_000_000, 720, 100, METRICS);
    expect(view.first).toBeLessThanOrEqual(100);
    expect(view.last).toBe(100);
  });
});

describe('the lines to draw', () => {
  test('lines are in view, some on each side are drawn too, up to the ends of the source', () => {
    expect(around({ first: 500, last: 536 }, 10_000)).toEqual({ first: 500 - OVERSCAN, last: 536 + OVERSCAN });
    expect(around({ first: 0, last: 36 }, 20)).toEqual({ first: 0, last: 20 });
  });

  test('a source of 10,000 lines is in view at the middle, a hundred lines or so are drawn, not 10,000', () => {
    const drawn = around(inView(100_000, 720, 10_000, METRICS), 10_000);
    expect(drawn.last - drawn.first).toBeLessThan(150);
  });
});

describe('when the scroll asks for other lines', () => {
  const drawn = { first: 460, last: 576 };

  test('the lines in view are well inside what is drawn, nothing is drawn again', () => {
    expect(covers(drawn, { first: 500, last: 536 }, 10_000)).toBe(true);
  });

  test('the lines in view come within the margin of the first drawn line, the lines are drawn again', () => {
    expect(covers(drawn, { first: drawn.first + MARGIN - 1, last: 520 }, 10_000)).toBe(false);
  });

  test('the lines in view come within the margin of the last drawn line, the lines are drawn again', () => {
    expect(covers(drawn, { first: 520, last: drawn.last - MARGIN + 1 }, 10_000)).toBe(false);
  });

  test('the first line is drawn, the view at the top of the source needs no lines before it', () => {
    expect(covers({ first: 0, last: 76 }, { first: 0, last: 36 }, 10_000)).toBe(true);
  });

  test('the last line is drawn, the view at the end of the source needs no lines after it', () => {
    expect(covers({ first: 9_924, last: 10_000 }, { first: 9_964, last: 10_000 }, 10_000)).toBe(true);
  });

  test('the source got shorter than what is drawn, the lines are drawn again', () => {
    expect(covers({ first: 0, last: 76 }, { first: 0, last: 10 }, 30)).toBe(false);
  });

  test('the source got longer than what is drawn reaches, the lines are drawn again', () => {
    expect(covers({ first: 0, last: 20 }, { first: 0, last: 20 }, 10_000)).toBe(false);
  });
});

describe('the number of lines of a source', () => {
  test('the source is empty, it has one line', () => {
    expect(countLines('')).toBe(1);
  });

  test('the source has line breaks, it has one line more than they are', () => {
    expect(countLines('a\nb\n')).toBe(3);
    expect(countLines('\n'.repeat(49_999))).toBe(50_000);
  });

  test('the source is cut at its line breaks, it has the lines that are', () => {
    const text = 'x\n\n  %% @step A\nlast';
    expect(countLines(text)).toBe(text.split('\n').length);
  });
});
