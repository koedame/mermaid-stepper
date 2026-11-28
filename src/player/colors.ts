import type { DiagramMap, DiagramNode } from '../diagram/read.js';

export interface DiagramColors {
  surface: string;
  ink: string;
  line: string;
  dark: boolean;
}

type Rgba = [number, number, number, number];

function parse(color: string): Rgba | null {
  const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(color.trim());
  if (!m) return null;
  const alpha = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  return [Number(m[1]), Number(m[2]), Number(m[3]), alpha];
}

function luminance([r, g, b]: Rgba): number {
  const c = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
}

/** The background the diagram is shown on: the first ancestor with an opaque background. */
function pageBackground(from: Element): string {
  for (let el: Element | null = from; el; el = el.parentElement) {
    const c = parse(getComputedStyle(el).backgroundColor);
    if (c && c[3] > 0.5) return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
  }
  return 'rgb(255, 255, 255)';
}

/** The opaque fill of a node's shape, as `rgb(…)`, or `null`. */
function fillOf(node: DiagramNode): string | null {
  const shape = node.element.querySelector('.label-container, rect, polygon, circle, ellipse, path');
  const fill = shape ? parse(getComputedStyle(shape).fill) : null;
  return fill && fill[3] > 0.5 ? `rgb(${fill[0]}, ${fill[1]}, ${fill[2]})` : null;
}

/**
 * The places of the diagram that show text: nodes with a label. The start and end of a state
 * diagram, its forks and choices have no label and are drawn in the ink colour; notes have a
 * colour of their own. Neither says what a place looks like.
 */
function placesWithText(map: DiagramMap): { node: DiagramNode; label: Element }[] {
  const out: { node: DiagramNode; label: Element }[] = [];
  for (const node of map.nodes.values()) {
    if (node.element.classList.contains('statediagram-note')) continue;
    const label = node.element.querySelector('.nodeLabel, .label, text');
    if (label && (label.textContent ?? '').trim() !== '') out.push({ node, label });
  }
  return out;
}

/**
 * Takes the colours of the overlay from what Mermaid drew: the fill most places with a label
 * have (surface), the colour of their label (ink) and the colour of an edge (line). Items use a
 * lighter set of tones on a dark surface.
 */
export function diagramColors(svg: SVGSVGElement, map: DiagramMap): DiagramColors {
  const places = placesWithText(map);
  const counts = new Map<string, { n: number; label: Element }>();
  for (const { node, label } of places) {
    const fill = fillOf(node);
    if (fill === null) continue;
    const seen = counts.get(fill);
    if (seen) seen.n++;
    else counts.set(fill, { n: 1, label });
  }
  let surface: string | null = null;
  let label: Element | null = places[0]?.label ?? null;
  let most = 0;
  // The first fill wins a tie, so the same drawing always gives the same colours.
  for (const [fill, seen] of counts) {
    if (seen.n <= most) continue;
    most = seen.n;
    surface = fill;
    label = seen.label;
  }
  surface ??= pageBackground(svg);
  const edge = map.edges[0]?.element;
  const labelStyle = label ? getComputedStyle(label) : null;
  const ink = labelStyle ? (label instanceof SVGElement && label.tagName.toLowerCase() === 'text' ? labelStyle.fill : labelStyle.color) : '';
  const line = edge ? getComputedStyle(edge).stroke : '';
  const surfaceRgba = parse(surface) as Rgba;
  return {
    surface,
    ink: parse(ink) ? ink : getComputedStyle(svg).color,
    line: parse(line) ? line : getComputedStyle(svg).color,
    dark: luminance(surfaceRgba) < 0.25,
  };
}
