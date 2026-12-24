/*
 * Reads a Gantt chart. In Mermaid 13 a task is rect.task[data-id=<task ID>] and its text is
 * text.taskText*[data-id=<task ID>]; the rest is drawn as below. In Mermaid 11.16 to 12.4:
 *
 *   task       rect.task#<svg>-<task ID> with text#<svg>-<task ID>-text (inside or beside the bar).
 *              A task written with no ID gets "task<n>" (n counts the tasks written with no ID).
 *              The class "milestone" marks a milestone and "vert" a vertical marker (`vert`, which
 *              has no row of its own and is not a part). Bars come in the order of their start,
 *              not as written; each task (and milestone) has its own row, top to bottom in the
 *              order written, unless displayMode is compact.
 *   section    text.sectionTitle, one for each section with tasks, in the order their first tasks
 *              are written (two sections of one title are one), and one rect.section per row. The
 *              number in their classes (section0 … section3) repeats every four sections.
 *
 * The axis, the today line and the title are not parts. `#n` counts tasks (milestones too) in the
 * order the source writes them, found by their IDs; they are the places items can be on. A task
 * is drawn only while its section is. When the tasks drawn are not those the source writes (a
 * source read otherwise than Mermaid reads it), the tasks are taken in the order of their rows,
 * each in the section whose rows it is on, and `#n` cannot be used.
 */

import { afterSvgId, boxer, centre, drawnText, keyOf, ownElements, partsMap, sortBy, spans, union, type Box, type DiagramMap, type Part } from './common.js';
import { sourceLines } from './drawn.js';

/** A task as the source writes it: the ID Mermaid gives it (`null` when it gives none), and the section it is written under. */
interface WrittenTask {
  id: string | null;
  section: string;
}

/**
 * A task drawn: its part, its row (an index into the rows top to bottom), the rect of that row,
 * and the section whose rows hold it (an index into the sections drawn, those without a title
 * too; -1 for a row no section's run of rows holds).
 */
interface Drawn {
  part: Part;
  row: number;
  rowEl: SVGRectElement | undefined;
  run: number;
}

/** What the source of a Gantt chart writes: its tasks, in order, without the vertical markers. */
export interface GanttWritten {
  tasks: WrittenTask[];
}

/** The words that may come before a task's ID, which say what kind of task it is (as Mermaid matches them: case counts). */
const TAGS = new Set(['active', 'done', 'crit', 'milestone', 'vert']);

/**
 * The statements of a Gantt chart that are not tasks or sections, by how they start, as Mermaid's
 * grammar reads them (case does not count).
 */
const STATEMENTS: readonly RegExp[] = [
  /^accTitle\s*:/i, /^accDescr\s*:/i, /^accDescription\s/i, /^title\s/i, /^href\s+"/i, /^call\s/i, /^click\s/i, /^gantt\b/i,
  /^dateFormat\s/i, /^inclusiveEndDates\b/i, /^topAxis\b/i, /^axisFormat\s/i, /^tickInterval\s/i, /^includes\s/i, /^excludes\s/i, /^todayMarker\s/i,
  /^weekday\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i, /^weekend\s+(?:friday|saturday)\b/i, /^\d\d\d\d-\d\d-\d\d\b/,
];

/**
 * The tasks of a Gantt chart in the order its source writes them, as Mermaid reads them; `null`
 * when the source is not one (a drawing made by hand). Each line is read from where its first
 * word starts:
 *
 * - "%", or one character other than "}" and then "%", starts a comment;
 * - `accDescr {` starts a description, up to the next "}" (over several lines too);
 * - `section` and one space or tab start a section: the rest of the line is its title;
 * - otherwise a line with a colon is a task: what follows the colon, up to "#" or ";", is split at
 *   commas; after the tags, three fields are its ID, start and end, and one or two fields give it
 *   the ID "task<n>".
 *
 * Only `indexOf` and patterns anchored at the start of the line are used, so a long line is read in
 * time in proportion to its length.
 */
export function ganttWritten(source: string): GanttWritten | null {
  const lines = sourceLines(source, /^gantt\b/);
  if (lines === null) return null;
  const tasks: WrittenTask[] = [];
  let section = '';
  let unnamed = 0;
  let description = false;
  for (const line of lines) {
    let t = line.text;
    if (description) {
      const end = t.indexOf('}');
      if (end < 0) continue;
      description = false;
      t = t.slice(end + 1);
    }
    t = t.trimStart();
    if (t === '' || t[0] === '%' || (t[1] === '%' && t[0] !== '}')) continue;
    const opened = /^accDescr\s*\{/i.exec(t);
    if (opened) {
      description = t.indexOf('}', opened[0].length) < 0;
      continue;
    }
    if (STATEMENTS.some((r) => r.test(t))) continue;
    if (/^section\s/i.test(t) && t.length > 8) {
      section = t.slice(8);
      continue;
    }
    const colon = t.indexOf(':');
    if (colon < 0) continue;
    let end = t.length;
    for (const stop of ['#', ';']) {
      const k = t.indexOf(stop, colon + 1);
      if (k >= 0 && k < end) end = k;
    }
    const fields = t.slice(colon + 1, end).split(',');
    let vert = false;
    while (fields.length > 1 && TAGS.has((fields[0] as string).trim())) vert = fields.shift()?.trim() === 'vert' || vert;
    const id = fields.length === 3 ? (fields[0] as string).trim() : fields.length < 3 ? `task${++unnamed}` : null;
    if (!vert) tasks.push({ id, section });
  }
  return { tasks };
}

export function readGantt(svg: SVGSVGElement, written: GanttWritten | null): DiagramMap | null {
  const box = boxer(svg);
  // The texts by their ids, in the order drawn: two tasks given one ID have bars and texts of one
  // id, which go together in the order they are drawn.
  const texts = new Map<string, SVGTextElement[]>();
  for (const t of ownElements<SVGTextElement>(svg, 'text[id], text[data-id][class*="taskText"]')) {
    const key = t.hasAttribute('data-id') ? `data:${t.getAttribute('data-id')}` : t.id;
    const list = texts.get(key);
    if (list) list.push(t);
    else texts.set(key, [t]);
  }

  const rows: { el: SVGRectElement; box: Box; cls: string }[] = ownElements<SVGRectElement>(svg, 'rect.section').map((el) => ({
    el, box: box(el), cls: /\bsection(\d+)\b/.exec(el.getAttribute('class') ?? '')?.[1] ?? '',
  }));
  sortBy(rows, (r) => r.box.y0);

  // Sections: each title with the run of rows of its class that holds its middle. A section whose
  // title shows nothing (the one Mermaid puts tasks written before any `section` in, say) has rows
  // too, but is not a part.
  const sections: Part[] = [];
  const runs: { part: Part | null; rows: SVGRectElement[] }[] = [];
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
    const text = drawnText(t);
    if (text === '') {
      runs.push({ part: null, rows: mine.map((r) => r.el) });
      continue;
    }
    const part: Part = {
      key: keyOf('section', sections.length + 1), role: 'section', id: null, text, number: null, place: false,
      element: t, box: union([...mine.map((r) => r.box), tb]), outline: mine.map((r) => r.el), with: [t, ...mine.map((r) => r.el)], within: [],
    };
    sections.push(part);
    runs.push({ part, rows: mine.map((r) => r.el) });
  }

  const tasks: Drawn[] = [];
  let shared = false;
  for (const r of ownElements<SVGRectElement>(svg, 'rect.task')) {
    const drawnId = r.getAttribute('data-id');
    const id = drawnId ?? afterSvgId(svg, r.id);
    if (id === null || r.classList.contains('vert')) continue;
    const text = texts.get(drawnId !== null ? `data:${drawnId}` : `${r.id}-text`)?.shift();
    const b = box(r);
    // A task's row: the section row that holds the middle of its bar.
    const y = centre(b)[1];
    const row = rows.findIndex((q) => spans(q.box.y0, q.box.y1, y));
    const rowEl = rows[row]?.el;
    const run = rowEl ? runs.findIndex((q) => q.rows.includes(rowEl)) : -1;
    const s = runs[run]?.part;
    tasks.push({
      row,
      rowEl,
      run,
      part: { key: '', role: 'task', id, text: drawnText(text) || null, number: 0, place: true, element: r, box: b, outline: [r], with: text ? [r, text] : [r], within: s ? [s.key] : [] },
    });
  }
  if (tasks.length === 0) return null;
  // Tasks and milestones together by row; tasks that share a row (displayMode compact) by start.
  sortBy(tasks, (t) => t.row, (t) => t.part.box.x0);
  const perRow = new Map<number, number>();
  for (const t of tasks) perRow.set(t.row, (perRow.get(t.row) ?? 0) + 1);
  if ([...perRow.values()].some((n) => n > 1)) shared = true;
  // The tasks in the order the source writes them, found by the IDs Mermaid gives them, each in
  // the section it is written under (matched with the sections drawn in the order they come).
  const ordered = written ? byWritten(tasks, written, runs, shared) : null;
  if (ordered) tasks.splice(0, tasks.length, ...ordered);
  tasks.forEach(({ part }, k) => {
    part.number = k + 1;
    part.key = keyOf('task', k + 1);
  });
  return partsMap([...sections, ...tasks.map((t) => t.part)], {
    containers: new Set(['section']),
    doubt: shared
      ? 'tasks share rows in this Gantt chart (displayMode compact), so the drawing does not keep the order they are written in'
      : written && !ordered
        ? 'the tasks Mermaid drew could not be matched with those the source writes, so their order is not known'
        : null,
  });
}

/**
 * The tasks in the order the source writes them, each found by its ID, and put in the section it
 * is written under (with its row); `null` when the tasks drawn are not those the source writes.
 *
 * The drawing has the last word: two misreadings of the source could make up for each other in
 * the number and the IDs of the tasks. So, unless tasks share rows, the order written must be that
 * of the rows (each task has a row of its own, in the order Mermaid read them), or, in a compact
 * chart, the rows must be those Mermaid gives tasks; and when the sections written are as many as
 * those drawn, each task must be written under the section whose rows hold it.
 */
function byWritten(tasks: Drawn[], written: GanttWritten, runs: { part: Part | null; rows: SVGRectElement[] }[], shared: boolean): Drawn[] | null {
  if (written.tasks.length !== tasks.length) return null;
  // Tasks given one ID are taken in the order of their rows.
  const byId = new Map<string, Drawn[]>();
  for (const t of [...tasks].sort((a, b) => a.row - b.row)) {
    const list = byId.get(t.part.id as string);
    if (list) list.push(t);
    else byId.set(t.part.id as string, [t]);
  }
  const ordered: Drawn[] = [];
  for (const w of written.tasks) {
    const task = w.id === null ? undefined : byId.get(w.id)?.shift();
    if (!task) return null;
    ordered.push(task);
  }
  if (!shared && !ordered.every((t, k) => k === 0 || t.row > (ordered[k - 1] as Drawn).row) && !compactRows(ordered)) return null;
  // The sections drawn are those of the tasks, each once, in the order their first tasks are written.
  const sections = new Map<string, number>();
  for (const w of written.tasks) if (!sections.has(w.section)) sections.set(w.section, sections.size);
  if (sections.size !== runs.length) return ordered;
  const runOf = written.tasks.map((w) => sections.get(w.section) as number);
  if (ordered.some((t, k) => t.run >= 0 && t.run !== runOf[k])) return null;
  ordered.forEach((task, k) => {
    const { part, rowEl } = task;
    const run = runs[runOf[k] as number] as (typeof runs)[number];
    part.within = run.part ? [run.part.key] : [];
    // A task written under a section of a title used before is on a row of its own, which goes with that section.
    if (!run.part || !rowEl || run.part.with.includes(rowEl)) return;
    for (const other of runs) {
      if (!other.part) continue;
      other.part.with = other.part.with.filter((e) => e !== rowEl);
      other.part.outline = other.part.outline.filter((e) => e !== rowEl);
    }
    run.part.with.push(rowEl);
    run.part.outline.push(rowEl);
  });
  return ordered;
}

/**
 * Whether the rows of the tasks are those Mermaid gives them in a compact chart: the sections one
 * after another, in the order their first tasks are written, and in each, the tasks by their starts
 * (then in the order written), each on the first row whose last task has ended by then. A
 * milestone starts and ends at its middle.
 */
function compactRows(ordered: Drawn[]): boolean {
  const bySection = new Map<number, { task: Drawn; k: number }[]>();
  ordered.forEach((task, k) => {
    const list = bySection.get(task.run);
    if (list) list.push({ task, k });
    else bySection.set(task.run, [{ task, k }]);
  });
  let below = -1;
  for (const list of bySection.values()) {
    const span = ({ task }: { task: Drawn }): [number, number] => {
      const b = task.part.box;
      if (!task.part.element.classList.contains('milestone')) return [b.x0, b.x1];
      const middle = (b.x0 + b.x1) / 2;
      return [middle, middle];
    };
    const sorted = [...list].sort((a, b) => span(a)[0] - span(b)[0] || a.k - b.k);
    const first = Math.min(...list.map(({ task }) => task.row));
    // The sections come in the order their first tasks are written, each below the one before.
    if (first <= below) return false;
    const ends: number[] = [];
    for (const item of sorted) {
      const [start, end] = span(item);
      let row = ends.findIndex((e) => start >= e - 0.5);
      if (row < 0) row = ends.push(end) - 1;
      else ends[row] = end;
      if (item.task.row - first !== row) return false;
    }
    below = first + ends.length - 1;
  }
  return true;
}
