/*
 * Helpers shared by the readers of the kinds whose parts Mermaid draws with shapes of their own
 * (a mindmap, a tree view, an Ishikawa diagram, an architecture diagram, C4, an event model, a
 * Wardley map): the lines of the source Mermaid reads, the line that outlines a hand-drawn shape,
 * and the part nearest a point.
 */

import { distanceToBox, type Box, type Point } from './common.js';

/** A line of the source Mermaid reads as the diagram, with its number in the source (from 1). */
export interface SourceLine {
  text: string;
  line: number;
}

/**
 * The lines of a source that Mermaid reads as the diagram, after its first line: without the
 * front matter, `%%{…}%%` directives (over several lines too) and comment lines (Mermaid takes out
 * the directives, then every line that is "%%" and something more, not "%%{", before it reads a
 * diagram). `header` must match the first line; when it does not, the source is not one of the
 * kind, and `null` is returned. In time in proportion to the length of the source.
 */
export function sourceLines(source: string, header: RegExp): SourceLine[] | null {
  const all = source.replace(/\r\n?/g, '\n').split('\n');
  let start = 0;
  if (/^---\s*$/.test(all[0] ?? '')) {
    const end = all.findIndex((l, i) => i > 0 && /^---\s*$/.test(l));
    if (end > 0) start = end + 1;
  }
  const kept = withoutDirectives(all.slice(start).join('\n')).split('\n');
  const out: SourceLine[] = [];
  kept.forEach((text, k) => {
    const line = all[start + k] as string;
    if (/^\s*%%(?!\{)./.test(text)) return;
    if (text.trim() === '' && line.trim() !== '') return;
    out.push({ text, line: start + k + 1 });
  });
  while (out.length > 0 && (out[0] as SourceLine).text.trim() === '') out.shift();
  const first = out.shift();
  return first && header.test(first.text.trim()) ? out : null;
}

/**
 * A text without its `%%{…}%%` directives, as Mermaid takes them out: "%%{", white space (line
 * breaks too), a word, and all up to the first "}%%" after it, or to the end when none follows. The
 * line breaks inside a directive are kept, so the lines keep their places. In one pass, so a text
 * that opens many and closes none costs as much as reading it.
 */
function withoutDirectives(text: string): string {
  let kept = '';
  let at = 0;
  let from = 0;
  for (;;) {
    const start = text.indexOf('%%{', from);
    if (start < 0) return kept + text.slice(at);
    let name = start + 3;
    while (name < text.length && /\s/.test(text[name] as string)) name++;
    if (!/\w/.test(text[name] ?? '')) {
      from = start + 3;
      continue;
    }
    const close = text.indexOf('}%%', name);
    const end = close < 0 ? text.length : close + 3;
    let breaks = '';
    for (let k = start; k < end; k++) if (text[k] === '\n') breaks += '\n';
    kept += text.slice(at, start) + breaks;
    at = from = end;
  }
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
