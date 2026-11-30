// Which lines of the playground's editor are drawn. The line numbers and the coloured copy of the source
// (paint.ts) are made for the lines in view and a few more on each side, not for all of them, so that a
// source of many lines costs a key no more than a short one. The lines out of view are a space of the
// height they would have, so the scrolling is the textarea's own.

/** A range of lines: `first` up to, not including, `last` (counted from 0). */
export interface Lines {
  first: number;
  last: number;
}

/** What the editor's lines measure in pixels (read from the textarea's style, not assumed). */
export interface Metrics {
  /** The height of one line. */
  line: number;
  /** The space above the first line. */
  top: number;
}

/** The lines drawn on each side of those in view, so that a scroll shows drawn lines until the next draw. */
export const OVERSCAN = 40;
/** The scroll is drawn again when fewer than this many drawn lines are left on a side that has more. */
export const MARGIN = 10;

/** The lines in view, for a textarea scrolled by `scrollTop` and `height` tall, in a source of `total` lines. */
export function inView(scrollTop: number, height: number, total: number, { line, top }: Metrics): Lines {
  const clamp = (n: number) => Math.min(Math.max(0, n), total);
  const first = clamp(Math.floor((scrollTop - top) / line));
  return { first, last: Math.max(first, clamp(Math.ceil((scrollTop + height - top) / line))) };
}

/** The lines to draw for the lines in view. */
export function around(view: Lines, total: number): Lines {
  return { first: Math.max(0, view.first - OVERSCAN), last: Math.min(total, view.last + OVERSCAN) };
}

/** Whether `drawn` still has lines enough on both sides of the lines in view (or has the first or the last line of the source there). */
export function covers(drawn: Lines, view: Lines, total: number): boolean {
  const before = drawn.first === 0 || view.first - drawn.first >= MARGIN;
  const after = drawn.last >= total || drawn.last - view.last >= MARGIN;
  return before && after && drawn.last <= total;
}

/** The number of lines of a source: one more than its line breaks. Counts them without cutting the source up. */
export function countLines(text: string): number {
  let n = 1;
  for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) n++;
  return n;
}
