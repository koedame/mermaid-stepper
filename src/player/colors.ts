import type { DiagramMap } from '../diagram/read.js';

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

/**
 * Takes the colours of the overlay from what Mermaid drew: the fill of a node (surface),
 * the colour of its label (ink) and the colour of an edge (line). Items use a lighter set of
 * tones on a dark surface.
 */
export function diagramColors(svg: SVGSVGElement, map: DiagramMap): DiagramColors {
  const node = map.nodes.values().next().value?.element;
  const shape = node?.querySelector('.label-container, rect, polygon, circle, ellipse, path');
  const label = node?.querySelector('.nodeLabel, .label, text');
  const edge = map.edges[0]?.element;
  const fill = shape ? parse(getComputedStyle(shape).fill) : null;
  const surface = fill && fill[3] > 0.5 ? `rgb(${fill[0]}, ${fill[1]}, ${fill[2]})` : pageBackground(svg);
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
