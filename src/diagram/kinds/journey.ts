/*
 * Reads a user journey. In Mermaid 11.16 to 12.4 it is drawn left to right, in the order written:
 *
 *   section  a <g> holding rect.journey-section and its text (a <switch> with a foreignObject and
 *            a <text> of the same words; the <text> is read). A section written twice apart is
 *            two sections.
 *   task     a <g> holding line#<svg>-task<n> (n from 0, in the order written), the face (its
 *            height is the score), rect.task, a circle for each actor (with a <title>), and its
 *            text, as for a section. Tasks have no IDs in the source.
 *
 * The title and the legend of actors are not parts. `#n` counts tasks, the places items can be on.
 */

import { afterSvgId, boxer, centre, drawnText, keyOf, ownElements, partsMap, type DiagramMap, type Part } from './common.js';

/** The words of a section or a task: from the <text> of its <switch> (the same words as its foreignObject). */
function words(g: Element, cls: string): string {
  const t = Array.from(g.querySelectorAll(`switch > text.${cls}`)).find((e) => !e.closest('foreignObject'));
  return drawnText(t);
}

export function readJourney(svg: SVGSVGElement): DiagramMap | null {
  const box = boxer(svg);
  const sections: Part[] = [];
  for (const r of ownElements<SVGRectElement>(svg, 'rect.journey-section')) {
    const g = r.parentElement as SVGGElement | null;
    if (!g) continue;
    sections.push({ key: keyOf('section', sections.length + 1), role: 'section', id: null, text: words(g, 'journey-section') || null, number: null, place: false, element: r, box: box(r), outline: [r], with: [g], within: [] });
  }

  const tasks: { part: Part; n: number }[] = [];
  for (const line of ownElements<SVGLineElement>(svg, 'line.task-line')) {
    const g = line.parentElement as SVGGElement | null;
    const rect = g?.querySelector<SVGRectElement>(':scope > rect.task');
    if (!g || !rect) continue;
    const n = /^task(\d+)$/.exec(afterSvgId(svg, line.id) ?? '')?.[1];
    tasks.push({
      n: n === undefined ? -1 : Number(n),
      part: { key: '', role: 'task', id: null, text: words(g, 'task') || null, number: 0, place: true, element: rect, box: box(rect), outline: [rect], with: [g], within: [] },
    });
  }
  if (tasks.length === 0) return null;
  // The ids number the tasks in the order written; when one has none, the order drawn (left to right) is used.
  if (!tasks.some((t) => t.n < 0) && new Set(tasks.map((t) => t.n)).size === tasks.length) tasks.sort((a, b) => a.n - b.n);
  tasks.forEach(({ part }, k) => {
    part.number = k + 1;
    part.key = keyOf('task', k + 1);
    const x = centre(part.box)[0];
    const s = sections.find((q) => x >= q.box.x0 && x <= q.box.x1);
    if (s) part.within = [s.key];
  });
  return partsMap([...sections, ...tasks.map((t) => t.part)], { containers: new Set(['section']) });
}
