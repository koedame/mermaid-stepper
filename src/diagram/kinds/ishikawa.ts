/*
 * Reads an Ishikawa (fishbone) diagram. In Mermaid 11.16 to 12.4:
 *
 *   g.ishikawa
 *     line.ishikawa-spine                         the spine, to the head
 *     g.ishikawa-head-group                       the effect (the first line of the source):
 *       path.ishikawa-head, text.ishikawa-head-label
 *     g.ishikawa-pair × each two causes, one above the spine and one below:
 *       line.ishikawa-branch                      a cause's bone, from the spine to its label
 *       g.ishikawa-label-group > rect.ishikawa-label-box, text.ishikawa-label.cause
 *       g.ishikawa-sub-group × each cause under it, depth first:
 *         line.ishikawa-sub-branch                from a point on its parent's bone to its text
 *         text.ishikawa-label
 *
 * With look: handDrawn each line and box is a <g> of rough paths with the same class, and each
 * bone has a <g> for its arrowhead after it. Labels are drawn a <tspan> a word or a line.
 *
 * Nothing names a part, and the order drawn is not the order written: under a cause above the
 * spine, Mermaid draws the children of every cause in the reverse order. A cause under another
 * starts its bone on its parent's bone, so its parent is the bone nearest that start; the order
 * written is then the order drawn, with the children above the spine put back the other way round.
 *
 * `#n` counts the causes (at every depth) in the order written; the effect is named by its text.
 * A cause is drawn only while the cause it is under is. Items cannot be used.
 */

import { boxer, drawnText, keyOf, ownElements, partsMap, type DiagramMap, type Part, type Point } from './common.js';
import { outlineOf } from './drawn.js';

/** A bone: what is drawn for it, and where it starts and ends in the coordinates of g.ishikawa. */
interface Bone {
  elements: SVGGraphicsElement[];
  a: Point;
  b: Point;
}

interface Drawn {
  /** What stands for it, and what is hidden with it. */
  element: SVGGraphicsElement;
  label: SVGTextElement;
  with: SVGGraphicsElement[];
  outline: SVGGraphicsElement[];
  bone: Bone | null;
  /** The index (among the drawn) of the cause it hangs from, -1 for the effect. */
  parent: number;
  /** Whether it is above the spine. */
  upper: boolean;
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

export function readIshikawa(svg: SVGSVGElement): DiagramMap | null {
  const root = ownElements<SVGGElement>(svg, 'g.ishikawa')[0];
  const head = root?.querySelector<SVGGElement>(':scope > g.ishikawa-head-group');
  const headLabel = head?.querySelector<SVGTextElement>(':scope > text.ishikawa-head-label');
  if (!root || !head || !headLabel) return null;
  // Lines and paths are read in the coordinates of g.ishikawa.
  const rootCtm = root.getScreenCTM();
  const local = (el: SVGGraphicsElement) => {
    const m = el.getScreenCTM();
    if (!rootCtm || !m) return (x: number, y: number): Point => [x, y];
    const k = rootCtm.inverse().multiply(m);
    return (x: number, y: number): Point => [k.a * x + k.c * y + k.e, k.b * x + k.d * y + k.f];
  };
  const boneOf = (el: SVGGraphicsElement, more: SVGGraphicsElement[]): Bone | null => {
    const line = el instanceof SVGGeometryElement ? el : el.querySelector<SVGGeometryElement>('path, line');
    if (!line) return null;
    let length = 0;
    try {
      length = line.getTotalLength();
    } catch {
      return null;
    }
    if (!(length > 0)) return null;
    const to = local(line);
    const s = line.getPointAtLength(0);
    const e = line.getPointAtLength(length);
    return { elements: [el, ...more], a: to(s.x, s.y), b: to(e.x, e.y) };
  };

  const spine = root.querySelector<SVGGraphicsElement>(':scope > .ishikawa-spine');
  const drawn: Drawn[] = [{
    element: head, label: headLabel, with: spine ? [head, spine] : [head],
    outline: outlineOf(head.querySelector<SVGGraphicsElement>(':scope > .ishikawa-head')), bone: null, parent: -1, upper: false,
  }];
  for (const pair of Array.from(root.querySelectorAll<SVGGElement>(':scope > g.ishikawa-pair'))) {
    let cause = -1;
    // Mermaid draws a cause's sub-causes each before its own, so a sub-cause's parent is the cause or
    // one of the sub-causes drawn last at each depth so far: those, from the cause down.
    const open: number[] = [];
    let branch: SVGGraphicsElement | null = null;
    let arrows: SVGGraphicsElement[] = [];
    for (const el of Array.from(pair.children) as SVGGraphicsElement[]) {
      if (el.classList.contains('ishikawa-branch')) {
        branch = el;
        arrows = [];
      } else if (el.classList.contains('ishikawa-label-group')) {
        const label = el.querySelector<SVGTextElement>(':scope > text.ishikawa-label');
        const bone = branch ? boneOf(branch, arrows) : null;
        if (!label || !bone) return null;
        // The bone of a cause above the spine goes up, from the spine to its label.
        drawn.push({ element: el, label, with: [el, ...bone.elements], outline: outlineOf(el.querySelector<SVGGraphicsElement>(':scope > .ishikawa-label-box')), bone, parent: 0, upper: bone.b[1] < bone.a[1] });
        cause = drawn.length - 1;
        open.length = 0;
        open.push(cause);
        branch = null;
      } else if (el.classList.contains('ishikawa-sub-group')) {
        const line = el.querySelector<SVGGraphicsElement>(':scope > .ishikawa-sub-branch');
        const label = el.querySelector<SVGTextElement>(':scope > text.ishikawa-label');
        const bone = line ? boneOf(line, []) : null;
        if (!bone || !label || cause < 0) return null;
        // Its parent: the bone, among those open, that its own bone starts on.
        let best = -1;
        let bestD = Infinity;
        open.forEach((k, depth) => {
          const b = (drawn[k] as Drawn).bone as Bone;
          const d = distanceToSegment(bone.a, b.a, b.b);
          if (d < bestD) {
            bestD = d;
            best = depth;
          }
        });
        if (best < 0) return null;
        drawn.push({ element: el, label, with: [el], outline: [label], bone, parent: open[best] as number, upper: (drawn[cause] as Drawn).upper });
        open.length = best + 1;
        open.push(drawn.length - 1);
      } else if (branch && el.localName === 'g' && !el.getAttribute('class')) {
        // The arrowhead of a cause's bone, when hand-drawn.
        arrows.push(el);
      }
    }
  }

  // The order written: the order drawn, with the children of the causes above the spine reversed.
  const children: number[][] = drawn.map(() => []);
  drawn.forEach((d, i) => { if (i > 0) (children[d.parent] as number[]).push(i); });
  drawn.forEach((d, i) => { if (i > 0 && d.upper) (children[i] as number[]).reverse(); });
  const written: number[] = [];
  const walk = (i: number) => {
    written.push(i);
    for (const c of children[i] as number[]) walk(c);
  };
  walk(0);
  if (written.length !== drawn.length) return null;

  const box = boxer(svg);
  const keyAt = new Map(written.map((i, k) => [i, k === 0 ? keyOf('effect', 1) : keyOf('cause', k)]));
  const parts: Part[] = written.map((i, k) => {
    const d = drawn[i] as Drawn;
    return {
      key: keyAt.get(i) as string, role: k === 0 ? 'effect' : 'cause', id: null, text: drawnText(d.label) || null,
      number: k === 0 ? null : k, place: false, element: d.element,
      // A cause under another has no box of its own: it is its text.
      box: box(d.outline[0] === d.label ? d.label : d.element), outline: d.outline, with: d.with,
      within: d.parent < 0 ? [] : [keyAt.get(d.parent) as string],
    };
  });
  return partsMap(parts);
}
