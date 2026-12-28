/*
 * Reads a user journey. In Mermaid 13 a section is a g.journey-section (a rect and a text.section-label)
 * and a task is a g.task[data-id="t:<n>"] (a rect and a text.task-label). In Mermaid 11.16 to 12.4 it is drawn left to right, in the order written:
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
  const drawnSection = (r: SVGRectElement, g: SVGGElement, text: string): void => {
    sections.push({ key: keyOf('section', sections.length + 1), role: 'section', id: null, text: text || null, number: null, place: false, element: r, box: box(r), outline: [r], with: [g], within: [] });
  };
  for (const g of ownElements<SVGGElement>(svg, 'g.journey-section')) {
    const r = g.querySelector<SVGRectElement>(':scope > rect');
    if (r) drawnSection(r, g, drawnText(g.querySelector('text.section-label')));
  }
  if (sections.length === 0) {
    for (const r of ownElements<SVGRectElement>(svg, 'rect.journey-section')) {
      const g = r.parentElement as SVGGElement | null;
      if (g) drawnSection(r, g, words(g, 'journey-section'));
    }
  }

  const tasks: { part: Part; n: number }[] = [];
  const addTask = (g: SVGGElement, rect: SVGRectElement, n: number, text: string): void => {
    tasks.push({ n, part: { key: '', role: 'task', id: null, text: text || null, number: 0, place: true, element: rect, box: box(rect), outline: [rect], with: [g], within: [] } });
  };
  for (const g of ownElements<SVGGElement>(svg, 'g.task[data-id]')) {
    const rect = g.querySelector<SVGRectElement>(':scope > rect');
    const n = /^t:(\d+)$/.exec(g.getAttribute('data-id') ?? '')?.[1];
    if (rect) addTask(g, rect, n === undefined ? -1 : Number(n), drawnText(g.querySelector('text.task-label')));
  }
  if (tasks.length === 0) {
    for (const line of ownElements<SVGLineElement>(svg, 'line.task-line')) {
      const g = line.parentElement as SVGGElement | null;
      const rect = g?.querySelector<SVGRectElement>(':scope > rect.task');
      if (!g || !rect) continue;
      const n = /^task(\d+)$/.exec(afterSvgId(svg, line.id) ?? '')?.[1];
      addTask(g, rect, n === undefined ? -1 : Number(n), words(g, 'task'));
    }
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
