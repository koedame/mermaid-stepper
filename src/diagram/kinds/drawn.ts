/*
 * Helpers shared by the readers of the kinds whose parts Mermaid draws with shapes of their own
 * (a mindmap, a tree view, an Ishikawa diagram, an architecture diagram, C4, an event model, a
 * Wardley map): the lines of the source Mermaid reads, the line that outlines a hand-drawn shape,
 * and the part nearest a point.
 */

import { distanceToBox, type Box, type Point } from './common.js';
import { diagramLines, withoutDescriptions, type SourceLine } from '../../script/preprocess.js';

export type { SourceLine };

/** How the lines of a kind are read, where its grammar differs from the others'. */
export interface SourceOptions {
  /**
   * The grammar of the kind takes "%%" and all after it on a line for a comment, wherever it is
   * outside quotes and brackets: the lines are given without it.
   */
  comments?: boolean;
  /** The kind takes `accDescr { … }` over several lines: the lines of the block are left out. */
  descriptions?: boolean;
  /**
   * The kind takes a statement on its first line, after the word it starts with: `header` matches
   * that word at the start of the line, and what follows it is given as a line of its own.
   */
  inline?: boolean;
}

/**
 * The lines of a source that Mermaid reads as the diagram, after its first line: without the
 * front matter, `%%{…}%%` directives (over several lines too) and comment lines (Mermaid takes out
 * the directives, then every line that is "%%" and something more, not "%%{", before it reads a
 * diagram). `header` must match the first line; when it does not, the source is not one of the
 * kind, and `null` is returned. In time in proportion to the length of the source.
 */
export function sourceLines(source: string, header: RegExp, options: SourceOptions = {}): SourceLine[] | null {
  const out = diagramLines(source.replace(/\r\n?/g, '\n').split('\n'));
  const first = out.shift();
  if (!first) return null;
  const head = options.comments ? withoutComment(first.text).trim() : first.text.trim();
  const m = header.exec(head);
  if (!m) return null;
  let body = out;
  if (options.comments) body = body.map((l) => ({ text: withoutComment(l.text), line: l.line }));
  if (options.inline && m.index === 0 && head.length > m[0].length) body = [{ text: head.slice(m[0].length), line: first.line }, ...body];
  return options.descriptions ? withoutDescriptions(body) : body;
}

/**
 * A line without the comment at its end: "%%" and all after it, where it is outside quotes
 * ("…", '…', with "\\" before a character that is kept) and square brackets. Read once from end to end.
 */
export function withoutComment(line: string): string {
  if (!line.includes('%%')) return line;
  let quote = '';
  let depth = 0;
  for (let k = 0; k < line.length; k++) {
    const c = line[k];
    if (quote !== '') {
      if (c === '\\') k++;
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '[') depth++;
    else if (c === ']') depth = Math.max(0, depth - 1);
    else if (c === '%' && line[k + 1] === '%' && depth === 0) return line.slice(0, k);
  }
  return line;
}

/** Everything but letters and digits, of any script. */
const NOT_WORDS = /[^\p{L}\p{N}]+/gu;

/**
 * True when a text Mermaid drew can be the text the source writes for it: its letters and digits
 * are in the text written, in that order. Marks and white space are left out, as a source writes
 * more of them than is drawn (the marks of a shape, quotes, markdown, tags, line breaks); a text
 * drawn with no letter or digit says nothing either way. Read once from end to end.
 */
export function showsText(drawn: string, written: string): boolean {
  const d = drawn.replace(NOT_WORDS, '');
  const w = entities(written).replace(NOT_WORDS, '');
  let k = 0;
  for (let i = 0; i < w.length && k < d.length; i++) if (w[i] === d[k]) k++;
  return k === d.length;
}

/** The characters sources most often write by name (`#quot;`, `#amp;`). */
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

/**
 * A text of the source as Mermaid draws it where it writes characters by their codes, in Mermaid's
 * own form: `#35;` and `#quot;`. A name that is not known, or a code that is no character, stays
 * as written.
 */
export function entities(text: string): string {
  if (!text.includes(';')) return text;
  return text.replace(/#(?:(\d{1,7})|([a-z]{2,8}));/gi, (whole, code: string | undefined, name: string | undefined) => {
    if (name !== undefined) return NAMED[name.toLowerCase()] ?? whole;
    const n = Number(code);
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : whole;
  });
}

/**
 * The shapes that outline a shape Mermaid drew: the shape itself, or, for a shape drawn by hand
 * (`look: handDrawn`, a <g> of rough paths: the hatching that fills it, then its border), only its
 * border, so that lighting it does not trace the hatching.
 */
export function outlineOf(shape: SVGGraphicsElement | null | undefined): SVGGraphicsElement[] {
  if (!shape) return [];
  if (shape.localName !== 'g') return [shape];
  const paths = Array.from(shape.children).filter((c): c is SVGPathElement => c.localName === 'path');
  const last = paths[paths.length - 1];
  return last ? [last] : [shape];
}

/** The index of the box nearest a point, how far it is, and by how much the next is farther. */
export function nearest(boxes: (Box | null)[], p: Point, among: (i: number) => boolean = () => true): { index: number; distance: number; margin: number } {
  let index = -1;
  let distance = Infinity;
  let second = Infinity;
  boxes.forEach((b, i) => {
    if (!b || !among(i)) return;
    const d = distanceToBox(b, p);
    if (d < distance) {
      second = distance;
      distance = d;
      index = i;
    } else if (d < second) second = d;
  });
  return { index, distance, margin: second - distance };
}
