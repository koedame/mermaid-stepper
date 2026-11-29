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
import { sourceLines } from './drawn.js';
import { collapse } from '../../script/parts.js';

/** A task as the source writes it: its name, the ID written for it (or `null`), and the title of its section. */
interface WrittenTask {
  name: string;
  id: string | null;
  section: string;
}

/** The words of a Gantt chart that are settings, not tasks, when a line starts with them. */
const SETTINGS = /^(title|dateFormat|axisFormat|tickInterval|excludes|includes|todayMarker|weekday|weekend|displayMode|inclusiveEndDates|topAxis|accTitle|accDescr|click|section)\b/;
/** The words that may come before a task's ID, which say what kind of task it is. */
const TAGS = new Set(['active', 'done', 'crit', 'milestone', 'vert']);

/**
 * The tasks of a Gantt chart in the order its source writes them, without the vertical markers
 * (`vert`), which are not parts; `null` when the source is not one (a drawing made by hand). A task's
 * ID is written when what follows its tags has three fields (ID, start, end), as Mermaid reads it.
 */
function writtenTasks(source: string): WrittenTask[] | null {
  const lines = sourceLines(source, /^gantt\b/);
  if (lines === null) return null;
  const out: WrittenTask[] = [];
  let section = '';
  for (const { text } of lines) {
    const t = text.trim();
    const titled = /^section\s+(.*)$/.exec(t);
    if (titled) section = collapse(titled[1] as string);
    if (SETTINGS.test(t) || !t.includes(':')) continue;
    const cut = t.indexOf(':');
    const fields = t.slice(cut + 1).split(',').map((f) => f.trim());
    const tags = new Set<string>();
    while (fields.length > 0 && TAGS.has(fields[0] as string)) tags.add(fields.shift() as string);
    if (tags.has('vert')) continue;
    out.push({ name: collapse(t.slice(0, cut)), id: fields.length === 3 ? (fields[0] as string) : null, section });
  }
  return out;
}

export function readGantt(svg: SVGSVGElement, source = ''): DiagramMap | null {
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
  // The rows keep the order written, unless the page or the source asks for a compact chart: the
  // tasks are put in the order of the source, matched with the drawn ones by the ID written for
  // them, or by their name (in the order of the rows, for tasks of the same name). A drawing that
  // does not match its source is not read.
  const written = writtenTasks(source);
  if (written !== null) {
    const ids = new Set(written.flatMap((w) => (w.id === null ? [] : [w.id])));
    const left = tasks.slice();
    const ordered: (typeof tasks)[number][] = [];
    for (const w of written) {
      const unnamed = (t: (typeof tasks)[number]) => !ids.has(t.part.id as string);
      let k = left.findIndex((t) => (w.id !== null ? t.part.id === w.id : unnamed(t) && t.part.text === w.name));
      // A name Mermaid draws otherwise than it is written (an entity in it, say): the next task with no ID.
      if (k < 0 && w.id === null) k = left.findIndex(unnamed);
      if (k < 0) return null;
      const [task] = left.splice(k, 1) as [(typeof tasks)[number]];
      // A task is in the section the source writes it under; two sections of one title are one part.
      const section = sections.find((q) => q.text === w.section);
      task.part.within = section ? [section.key] : [];
      ordered.push(task);
    }
    if (left.length > 0) return null;
    tasks.splice(0, tasks.length, ...ordered);
  }
  tasks.forEach(({ part }, k) => {
    part.number = k + 1;
    part.key = keyOf('task', k + 1);
  });
  return partsMap([...sections, ...tasks.map((t) => t.part)], {
    containers: new Set(['section']),
    doubt: shared ? 'tasks share rows in this Gantt chart (displayMode compact), so the drawing does not keep the order they are written in' : null,
  });
}
