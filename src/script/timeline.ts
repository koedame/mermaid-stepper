import type { ItemDecl, Mark, Script, ScriptError, ScriptEvent, Step } from './types.js';

/** How one item looks at the end of a step. `width` is `null` when the diagram default applies. */
export interface ItemState {
  node: string;
  label: string;
  tone: number;
  mark: Mark | null;
  width: number | null;
}

/** Where everything is once a step has finished. */
export interface World {
  items: Map<string, ItemState>;
  /** Items on each node, in arrival order. The first one is at the front. */
  queues: Map<string, string[]>;
  notes: Map<string, string>;
}

export interface Timeline {
  /** `worlds[0]` is before the first step, `worlds[k]` is after step `k`. */
  worlds: World[];
  /** The script without the events that pointed at items that were not there. */
  script: Script;
  errors: ScriptError[];
}

function cloneWorld(w: World): World {
  const items = new Map<string, ItemState>();
  for (const [id, s] of w.items) items.set(id, { ...s });
  const queues = new Map<string, string[]>();
  for (const [node, q] of w.queues) queues.set(node, q.slice());
  return { items, queues, notes: new Map(w.notes) };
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

/**
 * Plays the script from the start and records where every item is after each step.
 * Events that move, change or remove an item that has not appeared yet (or has already left)
 * are dropped and reported as `unknown-item`.
 */
export function buildTimeline(script: Script): Timeline {
  const decls = new Map<string, ItemDecl>();
  for (const d of script.items) decls.set(d.id, d);

  const first: World = { items: new Map(), queues: new Map(), notes: new Map() };
  for (const n of script.notes) first.notes.set(n.node, n.value);
  for (const d of script.items) {
    if (d.at !== null && !first.items.has(d.id)) place(first, d.id, freshState(d, d.id, d.at));
  }

  const worlds: World[] = [first];
  const errors: ScriptError[] = [];
  const steps: Step[] = [];
  let world = first;

  for (const step of script.steps) {
    world = cloneWorld(world);
    const kept: ScriptEvent[] = [];
    for (const e of step.events) {
      if (apply(world, e, decls)) kept.push(e);
      else errors.push(missing(e as ScriptEvent & { item: string }));
    }
    steps.push({ ...step, events: kept });
    worlds.push(world);
  }

  return { worlds, script: { ...script, steps }, errors };
}

/** Applies one event. Returns `false` when it points at an item that is not there. */
function apply(w: World, e: ScriptEvent, decls: Map<string, ItemDecl>): boolean {
  switch (e.type) {
    case 'move':
    case 'bounce': {
      if (!w.items.has(e.item)) {
        if (e.from === null) return false;
        place(w, e.item, freshState(decls.get(e.item), e.item, e.from));
      }
      // A bounce without "-> z" comes back to where it was and keeps its place in the queue.
      if (e.to !== null) moveTo(w, e.item, e.to);
      return true;
    }
    case 'at':
      if (!w.items.has(e.item)) place(w, e.item, freshState(decls.get(e.item), e.item, e.node));
      return true;
    case 'copy': {
      const source = w.items.get(e.item);
      if (!source) return false;
      if (!w.items.has(e.as)) {
        const decl = decls.get(e.as);
        const state = decl
          ? freshState(decl, e.as, e.to)
          : { node: e.to, label: source.label, tone: source.tone, mark: null, width: source.width };
        place(w, e.as, state);
      }
      return true;
    }
    case 'end':
    case 'lost': {
      const s = w.items.get(e.item);
      if (!s) return false;
      dequeue(w, e.item, s.node);
      w.items.delete(e.item);
      return true;
    }
    case 'label':
    case 'tone':
    case 'mark': {
      const s = w.items.get(e.item);
      if (!s) return false;
      if (e.type === 'label') s.label = e.text;
      else if (e.type === 'tone') s.tone = e.tone;
      else s.mark = e.mark;
      return true;
    }
    case 'note':
      if (e.text === null) w.notes.delete(e.node);
      else w.notes.set(e.node, e.text);
      return true;
    case 'busy':
    case 'flag':
      return true;
  }
}
