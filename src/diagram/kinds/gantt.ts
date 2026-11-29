/*
 * Reads a Gantt chart. In Mermaid 11.16 to 12.4:
 *
 *   task       rect.task#<svg>-<task ID> with text#<svg>-<task ID>-text (inside or beside the bar).
 *              A task written with no ID gets "task<n>" (n counts the tasks with no ID), which
 *              cannot be told from an ID written that way. The class "milestone" marks a
 *              milestone and "vert" a vertical marker (`vert`, which has no row of its own and is
 *              not a part). Bars come in the order of their start, not as written; each task (and
 *              milestone) has its own row, top to bottom in the order written, unless displayMode
 *              is compact.
 *   section    text.sectionTitle (in the order written) and one rect.section per row. The number
 *              in their classes (section0 … section3) repeats every four sections, so a section's
 *              rows are the run of rows with the same class around its title. A section with no
 *              task is not drawn.
 *
 * The axis, the today line and the title are not parts. `#n` counts tasks (milestones too) by
 * their rows; they are the places items can be on. A task is drawn only while its section is.
 */

import { afterSvgId, boxer, centre, drawnText, keyOf, ownElements, partsMap, sortBy, spans, union, type Box, type DiagramMap, type Part } from './common.js';

export function readGantt(svg: SVGSVGElement): DiagramMap | null {
  const box = boxer(svg);
  const texts = new Map<string, SVGTextElement>();
  for (const t of ownElements<SVGTextElement>(svg, 'text[id]')) texts.set(t.id, t);

  const rows: { el: SVGRectElement; box: Box; cls: string }[] = ownElements<SVGRectElement>(svg, 'rect.section').map((el) => ({
    el, box: box(el), cls: /\bsection(\d+)\b/.exec(el.getAttribute('class') ?? '')?.[1] ?? '',
  }));
  sortBy(rows, (r) => r.box.y0);

  // Sections: each title with the run of rows of its class that holds its middle.
  const sections: Part[] = [];
  const sectionRows = new Map<Part, SVGRectElement[]>();
  let from = 0;
  for (const t of ownElements<SVGTextElement>(svg, 'text.sectionTitle')) {
    const cls = /\bsectionTitle(\d+)\b/.exec(t.getAttribute('class') ?? '')?.[1] ?? '';
    const tb = box(t);
    // Its rows come right after the rows of the section before.
    if (rows[from]?.cls !== cls) continue;
    let end = from;
    while (end + 1 < rows.length && (rows[end + 1] as (typeof rows)[number]).cls === cls) end++;
    const mine = rows.slice(from, end + 1);
    from = end + 1;
    // With no `section`, Mermaid puts the tasks in one with an empty title, which is not a part.
    const text = drawnText(t);
    if (text === '') continue;
    const part: Part = {
      key: keyOf('section', sections.length + 1), role: 'section', id: null, text, number: null, place: false,
      element: t, box: union([...mine.map((r) => r.box), tb]), outline: mine.map((r) => r.el), with: [t, ...mine.map((r) => r.el)], within: [],
    };
    sections.push(part);
    sectionRows.set(part, mine.map((r) => r.el));
  }

  const tasks: { part: Part; row: number }[] = [];
  let shared = false;
  for (const r of ownElements<SVGRectElement>(svg, 'rect.task')) {
    const id = afterSvgId(svg, r.id);
    if (id === null || r.classList.contains('vert')) continue;
    const text = texts.get(`${r.id}-text`);
    const b = box(r);
    // A task's row: the section row that holds the middle of its bar.
    const y = centre(b)[1];
    const row = rows.findIndex((q) => spans(q.box.y0, q.box.y1, y));
    const rowEl = rows[row]?.el;
    const s = rowEl ? sections.find((q) => sectionRows.get(q)?.includes(rowEl)) : undefined;
    tasks.push({
      row,
      part: { key: '', role: 'task', id, text: drawnText(text) || null, number: 0, place: true, element: r, box: b, outline: [r], with: text ? [r, text] : [r], within: s ? [s.key] : [] },
    });
  }
  if (tasks.length === 0) return null;
  // Tasks and milestones together by row; tasks that share a row (displayMode compact) by start.
  sortBy(tasks, (t) => t.row, (t) => t.part.box.x0);
  const perRow = new Map<number, number>();
  for (const t of tasks) perRow.set(t.row, (perRow.get(t.row) ?? 0) + 1);
  if ([...perRow.values()].some((n) => n > 1)) shared = true;
  tasks.forEach(({ part }, k) => {
    part.number = k + 1;
    part.key = keyOf('task', k + 1);
  });
  return partsMap([...sections, ...tasks.map((t) => t.part)], {
    containers: new Set(['section']),
    doubt: shared ? 'tasks share rows in this Gantt chart (displayMode compact), so the drawing does not keep the order they are written in' : null,
  });
}
