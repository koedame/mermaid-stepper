/*
 * Reads a radar chart. In Mermaid 11.16 to 12.4:
 *
 *   line.radarAxisLine, text.radarAxisLabel   one pair per axis, in the order written
 *   .radarCurve-<k>                            a path (a polygon with `graticule polygon`) per
 *                                              curve, k its place in the source from 0; a curve
 *                                              with as many values as axes only
 *   g > rect.radarLegendBox-<k>, text          a legend row per curve, drawn or not (none with
 *                                              `showLegend false`)
 *
 * The IDs are in the source only (`axis m["Math"], s` and `curve a["Alice"]{…}`, the label in
 * double or single quotes; one without a label shows its ID), so the axes and curves the source
 * writes must be those drawn, with the same texts; otherwise the chart is not read. Nor is it when
 * an axis or a curve of the source cannot be read: leaving one out would give its place, and its
 * number, to the next. A curve with no legend row shows no text to check it by: such curves must
 * reach as far along each axis as the values written for them say (a larger value no nearer the
 * middle, the same value as far), or the chart is not read.
 *
 * Parts: an "axis" per axis and a "curve" per curve, named by ID or text; `#n` counts the curves
 * in the order written. A curve drawn as a legend row only (its values do not match the axes) is
 * that row. Items cannot be used.
 */

import { boxer, drawnText, keyOf, ownElements, partsMap, quoted, unasked, union, type DiagramMap, type Part, type Why } from './common.js';
import { entities, sourceLines } from './drawn.js';

/** What a radar chart's source writes: its axes and curves, in order. */
export interface RadarWritten {
  axes: Named[];
  curves: Named[];
}

export interface Named {
  id: string;
  label: string | null;
  /** The values of a curve: in the order written, or by the ID of their axis; `null` for an axis. */
  values: number[] | Map<string, number> | null;
  /** Where it is written: the line of the source (from 1), and the place in the line, with a comment at its end cut off, where its text starts. */
  at: { line: number; from: number };
}

/** The lines of the source a radar chart is read from, as `radarWritten` reads them. */
export const RADAR_LINES = { comments: true, descriptions: true, inline: true } as const;

/** The values in the braces of a curve, `{1, 2, 3}` or `{ a: 1, b: 2 }`, or `null` when they are not read. */
function valuesOf(braces: string): Named['values'] {
  const m = /^\{([^{}]*)\}\s*$/.exec(braces);
  if (!m) return null;
  const list: number[] = [];
  const keyed = new Map<string, number>();
  for (const piece of (m[1] as string).split(',')) {
    const v = /^(?:([^\s:,]+)\s*:\s*)?([-+]?(?:\d+(?:\.\d*)?|\.\d+))$/.exec(piece.trim());
    if (!v) return null;
    if (v[1] === undefined) list.push(Number(v[2]));
    else keyed.set(v[1], Number(v[2]));
  }
  if (list.length > 0 && keyed.size > 0) return null;
  return keyed.size > 0 ? keyed : list;
}

/** The pieces of a list, split at the commas outside quotes, brackets and braces. In one pass, however long the line. */
export function pieces(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = '';
  let from = 0;
  for (let k = 0; k < list.length; k++) {
    const c = list[k];
    if (quote !== '') {
      if (c === '\\') k++;
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') depth = Math.max(0, depth - 1);
    else if (c === ',' && depth === 0) {
      out.push(list.slice(from, k));
      from = k + 1;
    }
  }
  out.push(list.slice(from));
  return out;
}

/** An axis or a curve: its ID, and the label in brackets after it (`m["Math"]`, `m['Math']`), with what follows. */
const NAMED = /^\s*([^\s,[\]{}"']+)(?:\s*\[\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')\s*\])?(.*)$/s;

/**
 * The axes and curves a radar chart's source writes, in order, or `null` when it is not a radar
 * chart, or when one of them cannot be read.
 */
export function radarWritten(source: string, why: Why = unasked): RadarWritten | null {
  const lines = sourceLines(source, /^radar-beta\b/, RADAR_LINES);
  if (!lines) return null;
  const axes: Named[] = [];
  const curves: Named[] = [];
  for (const { text, line: lineNo } of lines) {
    const line = /^\s*(axis|curve)\b(.*)$/s.exec(text);
    if (!line) continue;
    let from = text.length - (line[2] as string).length;
    for (const piece of pieces(line[2] as string)) {
      const at = { line: lineNo, from };
      from += piece.length + 1;
      const m = NAMED.exec(piece);
      const rest = (m?.[4] ?? '').trim();
      const label = m?.[2] ?? m?.[3];
      const values = line[1] === 'curve' ? valuesOf(rest) : null;
      const named = { id: m?.[1] ?? '', label: label === undefined ? null : label.replace(/\\(.)/g, '$1'), values, at };
      if (m && line[1] === 'axis' && rest === '') axes.push(named);
      else if (m && line[1] === 'curve' && values !== null) curves.push(named);
      else return why(`${line[1] === 'axis' ? 'an axis' : 'a curve'} on line ${lineNo} of the source is not read (${quoted(piece.trim())}): write its ID, then maybe its label in brackets and quotes${line[1] === 'curve' ? ', then its values in braces' : ''}`);
    }
  }
  return { axes, curves };
}

/** True when a label of the source is the text drawn, as written or with the characters it writes by their codes (`#quot;`). */
const same = (a: string, b: string) => a.replace(/\s+/g, ' ').trim() === b || entities(a).replace(/\s+/g, ' ').trim() === b;

/**
 * How far from the middle a curve is on each axis, in the order of the axes: the corners of a
 * polygon, or the points a path goes through (where it starts, and the end of each of its curves
 * but the last, which comes back to the start). `null` for another shape.
 */
function radiiOf(curve: SVGGraphicsElement): number[] | null {
  const numbers = (text: string) => (text.match(/[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number);
  const points: number[][] = [];
  if (curve.localName === 'polygon') {
    const n = numbers(curve.getAttribute('points') ?? '');
    for (let k = 0; k + 1 < n.length; k += 2) points.push([n[k] as number, n[k + 1] as number]);
  } else if (curve.localName === 'path') {
    for (const part of (curve.getAttribute('d') ?? '').split(/(?=[MLC])/i)) {
      const n = numbers(part.slice(1));
      if (!/^[MLC]/.test(part) || n.length < 2) continue;
      points.push([n[n.length - 2] as number, n[n.length - 1] as number]);
    }
    const first = points[0];
    const last = points[points.length - 1];
    if (points.length > 1 && first && last && Math.hypot((first[0] as number) - (last[0] as number), (first[1] as number) - (last[1] as number)) < 0.01) points.pop();
  } else return null;
  return points.map((p) => Math.hypot(p[0] as number, p[1] as number));
}

export function readRadar(svg: SVGSVGElement, written: RadarWritten | null, why: Why = unasked): DiagramMap | null {
  const lines = ownElements<SVGLineElement>(svg, 'line.radarAxisLine');
  const labels = ownElements<SVGTextElement>(svg, 'text.radarAxisLabel');
  if (lines.length === 0 || labels.length !== lines.length) return null;
  const numbered = (selector: string, pattern: RegExp) => {
    const out = new Map<number, SVGGraphicsElement>();
    for (const el of ownElements<SVGGraphicsElement>(svg, selector)) {
      const k = pattern.exec(el.getAttribute('class') ?? '')?.[1];
      if (k !== undefined && !out.has(Number(k))) out.set(Number(k), el);
    }
    return out;
  };
  const curveOf = numbered('[class*="radarCurve-"]', /(?:^|\s)radarCurve-(\d+)(?:\s|$)/);
  const rowOf = new Map<number, SVGGElement>();
  for (const [k, mark] of numbered('rect[class*="radarLegendBox-"]', /(?:^|\s)radarLegendBox-(\d+)(?:\s|$)/)) {
    if (mark.parentElement instanceof SVGGElement) rowOf.set(k, mark.parentElement);
  }

  const read = written;
  if (!read) return null;
  if (read.axes.length !== lines.length) return why(`the source writes ${read.axes.length} axes, and Mermaid drew ${lines.length}`);
  for (const [i, a] of read.axes.entries()) {
    if (!same(a.label ?? a.id, drawnText(labels[i]))) return why(`the axis ${quoted(a.id)} of the source (${quoted(a.label ?? a.id)}) is drawn where Mermaid shows ${quoted(drawnText(labels[i]))}`);
  }
  if ([...curveOf.keys(), ...rowOf.keys()].some((k) => k >= read.curves.length)) return why(`the source writes ${read.curves.length} curves, and Mermaid drew more`);
  for (const [k, row] of rowOf) {
    const c = read.curves[k] as Named;
    if (!same(c.label ?? c.id, drawnText(row.querySelector('text')))) return why(`the curve ${quoted(c.id)} of the source (${quoted(c.label ?? c.id)}) is drawn where the legend shows ${quoted(drawnText(row.querySelector('text')))}`);
  }

  // The curves no legend row names: checked by how far each reaches along each axis.
  const reach: { value: number; radius: number }[] = [];
  for (const [k, curve] of curveOf) {
    if (rowOf.has(k)) continue;
    const c = read.curves[k] as Named;
    // With no `max` and values that are all 0, Mermaid divides by a range of 0 and draws NaN: no place to light, hide or tell apart.
    if (/NaN/.test(curve.getAttribute('d') ?? curve.getAttribute('points') ?? '')) return why(`Mermaid drew the curve ${quoted(c.id)} at no place (its coordinates are NaN, as it does for values that are all 0 with no \`max\`): write a \`max\` above 0 in the source, or keep the legend`);
    const radii = radiiOf(curve);
    if (radii === null || radii.length !== read.axes.length) return why(`the curve ${quoted(c.id)} is not drawn with one corner on each axis, so it cannot be told from the others without a legend`);
    for (const [i, radius] of radii.entries()) {
      const value = c.values instanceof Map ? c.values.get((read.axes[i] as Named).id) : c.values?.[i];
      if (value === undefined) return why(`the curve ${quoted(c.id)} of the source has no value for the axis ${quoted((read.axes[i] as Named).id)}`);
      reach.push({ value, radius });
    }
  }
  // One value is drawn at one distance, and a larger value no nearer the middle than a smaller one.
  // Different values may be drawn at one distance: Mermaid draws no value past `max` or under `min`.
  reach.sort((a, b) => a.value - b.value || a.radius - b.radius);
  let farthest = -Infinity;
  for (let k = 0; k < reach.length; k++) {
    const b = reach[k] as { value: number; radius: number };
    const a = reach[k - 1];
    const apart = a !== undefined && a.value === b.value && b.radius - a.radius > 0.5;
    const nearer = b.radius < farthest - 0.5;
    farthest = Math.max(farthest, b.radius);
    if (apart || nearer) return why('the curves are not drawn as far along each axis as the values the source gives them, in the order it writes them (with no legend, nothing else tells the curves apart)');
  }

  const box = boxer(svg);
  const parts: Part[] = read.axes.map((a, i) => {
    const line = lines[i] as SVGLineElement;
    const label = labels[i] as SVGTextElement;
    return {
      key: keyOf('axis', i + 1), role: 'axis', id: a.id, text: drawnText(label) || null, number: null, place: false,
      element: line, box: union([box(line), box(label)]), outline: [line], with: [line, label], within: [],
    };
  });
  for (const [k, c] of read.curves.entries()) {
    const curve = curveOf.get(k) ?? null;
    const row = rowOf.get(k) ?? null;
    // A curve of zeros is drawn as a point: its legend row stands for it.
    const drawn = curve ? box(curve) : null;
    const flat = drawn !== null && drawn.x1 - drawn.x0 < 1 && drawn.y1 - drawn.y0 < 1;
    const shown = (flat ? row : null) ?? curve ?? row;
    // The mark of a legend row stands for a curve drawn as its row only (not the row: it holds the
    // label, and a part that holds its label is taken for a place with that fill).
    const element = shown === row ? row?.querySelector<SVGRectElement>(':scope > rect') ?? row : shown;
    // A curve drawn nowhere (its values do not match the axes, with no legend) would leave a gap in the numbers.
    if (!element) return why(`Mermaid drew nothing for the curve ${quoted(c.id)}: it needs as many values as there are axes, or a legend to stand for it`);
    parts.push({
      key: keyOf('curve', k + 1), role: 'curve', id: c.id, text: row ? drawnText(row.querySelector('text')) || null : null, number: k + 1, place: false,
      element, box: box(shown as SVGGraphicsElement), outline: [shown as SVGGraphicsElement], with: [...(curve ? [curve] : []), ...(row ? [row] : [])], within: [],
    });
  }
  return partsMap(parts);
}
