/**
 * How a diagram's source is changed to give parts their values: `check` says whether a part (by
 * its key, in a series: an XY chart's, or the axis of a radar chart, from 1) can have a value, and
 * `sourceWith` gives the source with the values written in, by the keys `valueKey` makes.
 */
export interface ValueSource {
  /** The mistake that keeps a part (by its key) from having the value, in the series (the axis of a radar chart, from 1), or `null`. */
  check(key: string, series: number, value: number): string | null;
  sourceWith(values: ReadonlyMap<string, number>): string;
}

/** The series (or axis) a key of `World.values` is in. */
export const seriesOf = (key: string): number => Number(key.slice(0, key.indexOf(':')));

/** The number of the part a key of `World.values` is of: the last number after a colon. */
export const numberOf = (key: string): number => Number(key.slice(key.lastIndexOf(':') + 1));

/** The role and the number of a part, from its key (`@flow:3`). */
export function partOfKey(key: string): { role: string; n: number } {
  const at = key.indexOf(':');
  return { role: key.slice(key.startsWith('@') ? 1 : 0, at), n: Number(key.slice(at + 1)) };
}

/** A number written in full, with no exponent, as the grammars of the kinds read it. */
export function inFull(n: number): string {
  const s = String(n);
  return /e/i.test(s) ? n.toFixed(12).replace(/0+$/, '').replace(/\.$/, '') : s;
}

/** One number as the sources write it: a sign, digits with a decimal point, and an exponent. */
export const NUMBER = '[-+]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:e[-+]?\\d+)?';

export const splitLines = (source: string): string[] => source.replace(/\r\n?/g, '\n').split('\n');
