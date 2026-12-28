/*
 * Reads a timeline. In Mermaid 13 a section is the g.timeline-node itself, right under the svg. In Mermaid 11.16 to 12.4 each node is a <g> right under the svg, in the order
 * written, holding g.timeline-node with path#<svg>-node-<n> (n counts sections, time points and
 * events together, from 0) and its text (one <tspan> per wrapped line):
 *
 *   section     a <g> with no class (only when the source has sections)
 *   time point  g.taskWrapper, followed by g.lineWrapper: the dotted line down to its events, drawn
 *               even when it has none
 *   event       g.eventWrapper, after its time point
 *
 * The last g.lineWrapper is the time axis, and the title is a <text>; neither is a part. When the
 * source has sections, Mermaid does not draw the time points written before the first one (the
 * parser says so when a script numbers time points). `#n` counts time points, the places items can
 * be on; an event is drawn only while its time point is.
 */

import { boxer, drawnText, keyOf, partsMap, type DiagramMap, type Part } from './common.js';

export function readTimeline(svg: SVGSVGElement): DiagramMap | null {
  const box = boxer(svg);
  const byRole: Record<'section' | 'point' | 'event', Part[]> = { section: [], point: [], event: [] };
  let section: Part | null = null;
  let point: Part | null = null;
  let last: Part | null = null;
  for (const g of Array.from(svg.children)) {
    if (!(g instanceof SVGGElement)) continue;
    if (g.classList.contains('lineWrapper')) {
      // The dotted line (upright) of the time point just drawn; the axis (level) comes after every node.
      const l = g.querySelector('line');
      const upright = l !== null && l.getAttribute('x1') === l.getAttribute('x2');
      if (upright && last !== null && last === point && last.with.length === 1) last.with.push(g);
      continue;
    }
    const node = g.classList.contains('timeline-node') ? g : g.querySelector<SVGGElement>(':scope > g.timeline-node');
    const bkg = node?.querySelector<SVGGraphicsElement>('path.node-bkg');
    if (!node || !bkg) continue;
    const role = g.classList.contains('taskWrapper') ? 'point' : g.classList.contains('eventWrapper') ? 'event' : 'section';
    const list = byRole[role];
    const n = list.length + 1;
    // Mermaid 13 draws every section before the time points: a time point is in the section whose span holds it.
    const b = box(bkg);
    const held = g.hasAttribute('data-id') ? byRole.section.find((p) => p.box.x0 <= b.x0 + 1 && b.x1 <= p.box.x1 + 1) : section;
    const within = role === 'event' ? (point ? [point.key] : []) : role === 'point' && held ? [held.key] : [];
    const part: Part = {
      key: keyOf(role, n), role: role === 'point' ? 'time point' : role, id: null, text: drawnText(node.querySelector('text')) || null,
      number: role === 'point' ? n : null, place: role === 'point', element: bkg, box: b, outline: [bkg], with: [g], within,
    };
    list.push(part);
    if (role === 'section') section = part;
    if (role === 'point') point = part;
    last = part;
  }
  if (byRole.point.length === 0) return null;
  return partsMap([...byRole.section, ...byRole.point, ...byRole.event], { containers: new Set(['section']) });
}
