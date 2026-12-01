import type { DiagramMap, DiagramNode } from '../diagram/read.js';

/** The six tones of items, in order: for a light surface, and lighter ones for a dark surface. */
export const TONES = {
  light: ['#2c6cb0', '#0f7a70', '#b0580c', '#6a4aa5', '#b02a5b', '#4a5868'],
  dark: ['#7fb2ea', '#5cc9bd', '#e9a35c', '#b59cea', '#ee8db2', '#a9b5c3'],
} as const;

/** The colours of one node as Mermaid drew it: the fill of its shape and the colour of its label, where opaque. */
export interface NodeColors {
  fill: Rgba | null;
  ink: Rgba | null;
}

export interface DiagramColors {
  surface: string;
  ink: string;
  line: string;
  dark: boolean;
  /** The colours of each node, by node ID. */
  nodes: Map<string, NodeColors>;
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
export function pageBackground(from: Element): string {
  for (let el: Element | null = from; el; el = el.parentElement) {
    const c = parse(getComputedStyle(el).backgroundColor);
    if (c && c[3] > 0.5) return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
  }
  return 'rgb(255, 255, 255)';
}

const SHAPE = 'rect, polygon, circle, ellipse, path';

/**
 * The opaque fill of a node's shape, or `null`. The shape is the first one in the node (inside its
 * box when the box is a group of shapes, as a class's is), but never one in its label, nor one that
 * is not seen (the box a use case actor is measured by).
 */
function fillOf(node: DiagramNode): Rgba | null {
  const shape = Array.from(node.element.querySelectorAll(SHAPE)).find((el) => !el.closest('g.label') && getComputedStyle(el).opacity !== '0');
  const fill = shape ? parse(getComputedStyle(shape).fill) : null;
  return fill && fill[3] > 0.5 ? fill : null;
}

/**
 * The colour an SVG text is drawn in. Mermaid sets the fill of the letters of some texts on
 * their <tspan> and leaves the <text> with another one (a sequence diagram's participants have
 * a white <text> and black letters), so the first tspan is asked when there is one.
 */
function glyphFill(text: Element): string {
  return getComputedStyle(text.querySelector('tspan') ?? text).fill;
}

/** The colour the text of a node's label is drawn in, or `null` when it has no label. */
function inkOf(node: DiagramNode): Rgba | null {
  const label = node.element.querySelector('.nodeLabel') ?? node.element.querySelector('text');
  if (!label || (label.textContent ?? '').trim() === '') return null;
  // An HTML label keeps its text in a paragraph, and an SVG label in the text element itself.
  const holder = label.querySelector('p') ?? label;
  const style = getComputedStyle(holder);
  const ink = parse(holder.closest('foreignObject') ? style.color : glyphFill(holder));
  return ink && ink[3] > 0.5 ? ink : null;
}

const rgb = (c: Rgba): string => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;

function contrast(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** How much of a tone a lit node's fill takes, tried in order: the first that keeps its label readable. */
const TINTS = [0.12, 0.06];

/**
 * How a node is painted while lit in a tone: an outline in the tone and a fill tinted with it.
 * The tone is the shade made for the node's own fill (the lighter one on a dark node), and the
 * tint is mixed into that fill, as much as keeps the contrast of its label at 4.5:1 at least
 * (or as it was, when Mermaid drew it lower); `fill` is `null` when the fill is to stay as it is.
 * Where the node's shade is the diagram's, the tone is taken from the page's `--ms-t` values.
 */
export function litPaint(node: NodeColors | undefined, tone: number, diagramDark: boolean): { stroke: string; fill: string | null } {
  const fill = node?.fill ?? null;
  const dark = fill ? luminance(fill) < 0.25 : diagramDark;
  const hex = (dark ? TONES.dark : TONES.light)[tone - 1] ?? TONES.light[0];
  const paint = dark === diagramDark ? `var(--ms-t${tone})` : hex;
  if (!fill) return { stroke: paint, fill: null };
  const t: Rgba = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 1];
  const ink = node?.ink ?? null;
  for (const share of TINTS) {
    const mixed: Rgba = [0, 1, 2].map((i) => (t[i] as number) * share + (fill[i] as number) * (1 - share)).concat(1) as Rgba;
    if (!ink || contrast(mixed, ink) >= Math.min(4.5, contrast(fill, ink))) {
      return { stroke: paint, fill: `color-mix(in srgb, ${paint} ${share * 100}%, ${rgb(fill)})` };
    }
  }
  return { stroke: paint, fill: null };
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
 * Whether the page the player stands on is dark. The step buttons and the caption are on the page,
 * not on the drawing, so their tones follow this and not `DiagramColors.dark`: a drawing that keeps
 * its own light colours (a C4 diagram does) can be on a dark page.
 */
export function pageIsDark(from: Element): boolean {
  const bg = parse(pageBackground(from));
  return !!bg && luminance(bg) < 0.25;
}

/**
 * Takes the colours of the overlay from what Mermaid drew: the fill most places with a label
 * have (surface; without one, the background Mermaid paints behind the diagram, or else the
 * page's), the colour of their label (ink) and the colour of an edge (line). Items use a lighter
 * set of tones on a dark surface. Where no place gives the surface, an ink that cannot be read
 * on it (Mermaid keeps some texts black on a dark theme) gives way to the page's text colour, or
 * to black or white.
 */
export function diagramColors(svg: SVGSVGElement, map: DiagramMap): DiagramColors {
  const places = placesWithText(map);
  const counts = new Map<string, { n: number; label: Element }>();
  const nodes = new Map<string, NodeColors>();
  for (const node of map.nodes.values()) nodes.set(node.id, { fill: fillOf(node), ink: inkOf(node) });
  for (const { node, label } of places) {
    const opaque = nodes.get(node.id)?.fill;
    if (!opaque) continue;
    const fill = rgb(opaque);
    const seen = counts.get(fill);
    if (seen) seen.n++;
    else counts.set(fill, { n: 1, label });
  }
  let surface: string | null = null;
  let label: Element | null = places[0]?.label ?? null;
  let most = 0;
  // The first fill wins a tie, so the same drawing always gives the same colours. Where the
  // places are tiles on the page, no fill is the ground: the overlay's colours come from the page.
  for (const [fill, seen] of map.onPage ? [] : counts) {
    if (seen.n <= most) continue;
    most = seen.n;
    surface = fill;
    label = seen.label;
  }
  if (surface === null && map.background) {
    const painted = parse(getComputedStyle(map.background).fill);
    if (painted && painted[3] > 0.5) surface = rgb(painted);
  }
  surface ??= pageBackground(svg);
  const edge = map.edges[0]?.element;
  const labelStyle = label ? getComputedStyle(label) : null;
  const drawn = labelStyle ? (label instanceof SVGElement && label.tagName.toLowerCase() === 'text' ? glyphFill(label) : labelStyle.color) : '';
  const line = edge ? getComputedStyle(edge).stroke : '';
  const surfaceRgba = parse(surface) as Rgba;
  const page = getComputedStyle(svg).color;
  let ink = parse(drawn) ? drawn : page;
  if (most === 0) {
    // No place gave the surface, so the colour of a label was not chosen for it: the first of that
    // colour, the page's text colour, and black or white that can be read on the surface.
    const readable = (c: string): boolean => {
      const v = parse(c);
      return !!v && contrast(v, surfaceRgba) >= 4.5;
    };
    ink = [drawn, page].find(readable) ?? (luminance(surfaceRgba) < 0.18 ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)');
  }
  return {
    surface,
    ink,
    line: parse(line) ? line : getComputedStyle(svg).color,
    dark: luminance(surfaceRgba) < 0.25,
    nodes,
  };
}
