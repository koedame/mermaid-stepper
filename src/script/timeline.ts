import type { ItemDecl, Mark, Script, ScriptError, ScriptEvent, Step } from './types.js';

/** How one item looks at the end of a step. `width` is `null` when the diagram default applies. */
export interface ItemState {
  node: string;
  label: string;
  tone: number;
  mark: Mark | null;
  width: number | null;
}

/** Where every item is once a step has finished. */
export interface World {
  items: Map<string, ItemState>;
  /** Items on each node, in arrival order. The first one is at the front. */
  queues: Map<string, string[]>;
}

/**
 * The notes under the nodes over all steps. Each node keeps the list of its changes, so a step
 * that changes no note costs nothing and a step that changes one note stores only that note.
 */
export class Notes {
  private readonly changes = new Map<string, { step: number; text: string | null }[]>();

  /** Sets (or with `null` removes) the note under `node` from step `step` on. */
  set(node: string, step: number, text: string | null): void {
    const list = this.changes.get(node);
    if (!list) this.changes.set(node, [{ step, text }]);
    else if (list[list.length - 1]?.step === step) (list[list.length - 1] as { text: string | null }).text = text;
    else list.push({ step, text });
  }

  /** The note under `node` once step `step` has finished (0 is before the first step). */
  at(node: string, step: number): string | undefined {
    const list = this.changes.get(node);
    if (!list) return undefined;
    let lo = 0;
    let hi = list.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if ((list[mid] as { step: number }).step <= step) {
        found = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return found < 0 ? undefined : list[found]?.text ?? undefined;
  }

  /** Every text each node shows at some step. */
  texts(): Map<string, Set<string>> {
    const out = new Map<string, Set<string>>();
    for (const [node, list] of this.changes) {
      const set = new Set<string>();
      for (const c of list) if (c.text !== null && c.text !== '') set.add(c.text);
      if (set.size > 0) out.set(node, set);
    }
    return out;
  }
}

export interface Timeline {
  /** `worlds[0]` is before the first step, `worlds[k]` is after step `k`. */
  worlds: World[];
  notes: Notes;
  /** The script without the events that pointed at items that were not there. */
  script: Script;
  errors: ScriptError[];
}

function cloneWorld(w: World): World {
  const items = new Map<string, ItemState>();
  for (const [id, s] of w.items) items.set(id, { ...s });
  const queues = new Map<string, string[]>();
  for (const [node, q] of w.queues) queues.set(node, q.slice());
  return { items, queues };
}

function freshState(decl: ItemDecl | undefined, id: string, node: string): ItemState {
  return {
    node,
    label: decl?.label ?? id,
    tone: decl?.tone ?? 1,
    mark: null,
    width: decl?.width ?? null,
  };
}

function enqueue(w: World, id: string, node: string): void {
  const q = w.queues.get(node);
  if (q) q.push(id);
  else w.queues.set(node, [id]);
}

function dequeue(w: World, id: string, node: string): void {
  const q = w.queues.get(node);
  if (!q) return;
  const i = q.indexOf(id);
  if (i >= 0) q.splice(i, 1);
}

function place(w: World, id: string, state: ItemState): void {
  w.items.set(id, state);
  enqueue(w, id, state.node);
}

function moveTo(w: World, id: string, node: string): void {
  const s = w.items.get(id);
  if (!s || s.node === node) return;
  dequeue(w, id, s.node);
  s.node = node;
  enqueue(w, id, node);
}

function missing(event: ScriptEvent & { item: string }): ScriptError {
  return {
    kind: 'unknown-item',
    line: event.line,
    message: `"${event.item}" is not on the diagram at this step`,
  };
}

function alreadyThere(event: ScriptEvent, id: string, why: string): ScriptError {
  return { kind: 'bad-do', line: event.line, message: `"${id}" is already on the diagram at this step; ${why}` };
}

/**
 * Plays the script from the start and records where every item is after each step.
 * Events that move, change or remove an item that has not appeared yet (or has already left)
 * are dropped and reported as `unknown-item`; events that would put an item on the diagram
 * where it already is (`A at x`, a copy whose ID is taken) are dropped and reported as `bad-do`.
 */
export function buildTimeline(script: Script): Timeline {
  const decls = new Map<string, ItemDecl>();
  for (const d of script.items) decls.set(d.id, d);

  const first: World = { items: new Map(), queues: new Map() };
  const notes = new Notes();
  for (const n of script.notes) notes.set(n.node, 0, n.value);
  for (const d of script.items) {
    if (d.at !== null && !first.items.has(d.id)) place(first, d.id, freshState(d, d.id, d.at));
  }

  const worlds: World[] = [first];
  const errors: ScriptError[] = [];
  const steps: Step[] = [];
  let world = first;

  for (const step of script.steps) {
    world = cloneWorld(world);
    const number = worlds.length;
    const kept: ScriptEvent[] = [];
    for (const e of step.events) {
      if (e.type === 'note') notes.set(e.node, number, e.text);
      const mistake = apply(world, e, decls);
      if (mistake) errors.push(mistake);
      else kept.push(e);
    }
    steps.push({ ...step, events: kept });
    worlds.push(world);
  }

  return { worlds, notes, script: { ...script, steps }, errors };
}

/** Applies one event. Returns the mistake that keeps it from applying, or `null`. */
function apply(w: World, e: ScriptEvent, decls: Map<string, ItemDecl>): ScriptError | null {
  switch (e.type) {
    case 'move':
    case 'bounce': {
      if (!w.items.has(e.item)) {
        if (e.from === null) return missing(e);
        place(w, e.item, freshState(decls.get(e.item), e.item, e.from));
      }
      // A bounce without "-> z" comes back to where it was and keeps its place in the queue.
      if (e.to !== null) moveTo(w, e.item, e.to);
      return null;
    }
    case 'at':
      if (w.items.has(e.item)) return alreadyThere(e, e.item, '"at" only puts an item on the diagram; use "->" to move it');
      place(w, e.item, freshState(decls.get(e.item), e.item, e.node));
      return null;
    case 'copy': {
      const source = w.items.get(e.item);
      if (!source) return missing(e);
      if (w.items.has(e.as)) return alreadyThere(e, e.as, 'a copy needs an item ID that is not on the diagram');
      const decl = decls.get(e.as);
      const state = decl
        ? freshState(decl, e.as, e.to)
        : { node: e.to, label: source.label, tone: source.tone, mark: null, width: source.width };
      place(w, e.as, state);
      return null;
    }
    case 'end':
    case 'lost': {
      const s = w.items.get(e.item);
      if (!s) return missing(e);
      dequeue(w, e.item, s.node);
      w.items.delete(e.item);
      return null;
    }
    case 'label':
    case 'tone':
    case 'mark': {
      const s = w.items.get(e.item);
      if (!s) return missing(e);
      if (e.type === 'label') s.label = e.text;
      else if (e.type === 'tone') s.tone = e.tone;
      else s.mark = e.mark;
      return null;
    }
    case 'note':
    case 'busy':
    case 'flag':
      return null;
  }
}
