import type { ItemDecl, Mark, PartsEvent, Script, ScriptError, ScriptEvent, Step } from './types.js';

/** How one item looks at the end of a step. `width` is `null` when the diagram default applies. */
export interface ItemState {
  node: string;
  label: string;
  tone: number;
  mark: Mark | null;
  width: number | null;
}

/** Where every item is once a step has finished, and which parts are hidden. */
export interface World {
  items: Map<string, ItemState>;
  /** Items on each node, in arrival order. The first one is at the front. */
  queues: Map<string, string[]>;
  /**
   * The parts hidden by `@hide` or `hide`, until `show`. A part in a hidden one is not drawn either.
   * Never changed once its step is played out: a step that shows or hides parts makes a new set
   * the first time it does, and the steps that do not share the one before them.
   */
  hidden: ReadonlySet<string>;
  /** The parts the view is zoomed to from this step on; empty for the whole diagram. Never changed once its step is played out. */
  zoom: readonly string[];
  /**
   * The values `value` has given, by the key `valueKey` makes of the part and the series. Never
   * changed once its step is played out: a step that gives values makes a new map, and the steps
   * that do not share the one before them.
   */
  values: ReadonlyMap<string, number>;
}

/** How `World.values` names a value: the part and the series it is in. */
export const valueKey = (part: string, series: number): string => `${series}:${part}`;

/**
 * What the timeline knows about the parts of the drawing. When the script is read without its
 * drawing, a part is known only by how it is written: two ways of writing one part are two parts,
 * and nothing is in anything.
 */
export interface Parts {
  /** The parts that must be drawn for a part to be drawn: the one it is in, or the two ends of a line. */
  within(part: string): readonly string[];
  /** How a mistake names a part. */
  name(part: string): string;
  /** True when parts are known by their names only: then a part written one way may be one hidden under another. */
  byName: boolean;
  /**
   * What an item rides when it goes to this part, or `null` when the part is not one that is ridden
   * (a message of a sequence diagram is): the participants it goes from and to. `null` for an end
   * means it is not known (a script read without its drawing): nothing is checked there.
   */
  ride?(part: string): { from: string | null; to: string | null } | null;
}

/** How the parts are known when a script is read without its drawing: by how they are written. */
export const WRITTEN: Parts = {
  within: () => [],
  name: (part) => (part.startsWith('"') ? part : `"${part}"`),
  byName: true,
};

/** How the parts of a sequence diagram are known when its script is read without its drawing: a part written by number is a message to ride, whose participants are not known. */
const WRITTEN_SEQUENCE: Parts = { ...WRITTEN, ride: (part) => (part.startsWith('#') ? { from: null, to: null } : null) };

/** Which parts are hidden: a set, or what one would be with a change. */
interface Hidden {
  has(part: string): boolean;
}

/** True when a part is drawn in a world: neither it nor anything it is within is hidden. */
export function isDrawn(world: World, parts: Parts, part: string, hidden: Hidden = world.hidden, seen = new Set<string>()): boolean {
  if (hidden.has(part)) return false;
  if (seen.has(part)) return true;
  seen.add(part);
  return parts.within(part).every((p) => isDrawn(world, parts, p, hidden, seen));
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
  return { items, queues, hidden: w.hidden, zoom: w.zoom, values: w.values };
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
 * Plays a script one step at a time and records where every item is after each step, and which
 * parts are hidden. A step played costs what that step does (and the items it copies), however
 * many steps were played before it: `push` adds one to a script that has hundreds.
 *
 * Events that move, change or remove an item that has not appeared yet (or has already left) are
 * dropped and reported as `unknown-item`; events that would put an item on the diagram where it
 * already is (`A at x`, a copy whose ID is taken) are dropped and reported as `bad-do`, and so are
 * a `show` of a part that is shown and a `hide` of one that is hidden. Events that touch a part
 * that is not drawn, and a `hide` that would take away a part items are on, are dropped and
 * reported as `hidden-part`.
 */
export class TimelinePlayer {
  /** `worlds[0]` is before the first step, `worlds[k]` is after step `k`. */
  readonly worlds: World[];
  readonly notes = new Notes();
  /** The mistakes found so far, in the order they were found. */
  readonly errors: ScriptError[] = [];
  private readonly decls = new Map<string, ItemDecl>();
  private readonly items: ItemDecl[];
  /** The steps played so far, each with the events that applied. */
  private readonly steps: Step[] = [];
  private readonly base: Script;

  constructor(script: Script, private readonly parts: Parts = script.kind === 'sequenceDiagram' ? WRITTEN_SEQUENCE : WRITTEN) {
    this.base = script;
    for (const d of script.items) this.decls.set(d.id, d);
    const first: World = { items: new Map(), queues: new Map(), hidden: new Set(script.hidden.flatMap((h) => h.parts)), zoom: [], values: new Map() };
    for (const n of script.notes) this.notes.set(n.node, 0, n.value);
    this.items = script.items.map((d) => {
      if (d.at === null || isDrawn(first, parts, d.at)) return d;
      this.errors.push(hiddenPart(d.line, parts.name(d.at), `"at" of @item ${d.id}: `));
      return { ...d, at: null };
    });
    for (const d of this.items) {
      if (d.at !== null && !first.items.has(d.id)) place(first, d.id, freshState(d, d.id, d.at));
    }
    this.worlds = [first];
  }

  /** The script as played so far: its steps hold only the events that applied. The same steps array grows as steps are played. */
  get script(): Script {
    return { ...this.base, items: this.items, steps: this.steps };
  }

  /** Plays one more step after the ones played. Returns it with only the events that applied. */
  play(step: Step): Step {
    const world = cloneWorld(this.worlds[this.worlds.length - 1] as World);
    const number = this.worlds.length;
    const kept: ScriptEvent[] = [];
    for (const e of step.events) {
      const shown = reveal(world, e, this.parts);
      const mistake = (typeof shown === 'object' && shown !== null ? shown : null) ?? touchesHidden(world, e, this.parts) ?? apply(world, e, this.decls, this.parts);
      if (mistake && typeof shown === 'string') showOrHide(world, { type: 'hide', parts: [shown], line: e.line }, this.parts);
      if (mistake) this.errors.push(mistake);
      else {
        if (e.type === 'note') this.notes.set(e.node, number, e.text);
        kept.push(e);
      }
    }
    const played = { ...step, events: kept };
    this.steps.push(played);
    this.worlds.push(world);
    return played;
  }
}

/** Plays a whole script from the start. */
export function buildTimeline(script: Script, parts: Parts = script.kind === 'sequenceDiagram' ? WRITTEN_SEQUENCE : WRITTEN): Timeline {
  const player = new TimelinePlayer(script, parts);
  for (const step of script.steps) player.play(step);
  return { worlds: player.worlds, notes: player.notes, script: player.script, errors: player.errors };
}

function hiddenPart(line: number | null, name: string, prefix = ''): ScriptError {
  return { kind: 'hidden-part', line, message: `${prefix}${name} is hidden at this step: show it first, in this step or an earlier one` };
}

/** The parts an event touches that must be drawn for it to happen. */
function touched(w: World, e: ScriptEvent, parts: Parts): string[] {
  switch (e.type) {
    case 'move':
      // The paths a ride does not take are drawn for the step whether or not they are hidden.
      return [...(w.items.has(e.item) || e.from === null ? [] : [e.from]), e.to, ...(parts.ride?.(e.to) ? [] : e.not)];
    case 'bounce':
      return [...(w.items.has(e.item) || e.from === null ? [] : [e.from]), e.via, ...(e.to === null ? [] : [e.to])];
    case 'at':
      return [e.node];
    case 'copy':
      return [e.to];
    case 'busy':
    case 'flag':
    case 'note':
      return [e.node];
    case 'focus':
    case 'spotlight':
    case 'zoom':
      return e.parts;
    default:
      return [];
  }
}

/** The mistake for an event that touches a part that is not drawn at this point of its step. */
function touchesHidden(w: World, e: ScriptEvent, parts: Parts): ScriptError | null {
  for (const p of touched(w, e, parts)) if (!isDrawn(w, parts, p)) return hiddenPart(e.line, parts.name(p));
  return null;
}

/**
 * A message an item rides appears at the step it is ridden, when it was hidden: it is shown
 * before the event is checked. Returns the part it showed, the mistake when it cannot be shown (a
 * participant of it is hidden), or `null` when there was nothing to show.
 */
function reveal(w: World, e: ScriptEvent, parts: Parts): ScriptError | string | null {
  const target = e.type === 'move' ? e.to : e.type === 'bounce' ? e.via : e.type === 'copy' ? e.to : null;
  if (target === null || !w.hidden.has(target) || !parts.ride?.(target)) return null;
  return showOrHide(w, { type: 'show', parts: [target], line: e.line }, parts) ?? target;
}

/** The participant an item is at, where it is at a participant or at the end of a message. */
function whereIs(node: string, parts: Parts): string {
  return parts.ride?.(node)?.to ?? node;
}

function wrongSender(e: ScriptEvent, item: string, target: string, sender: string | null, at: string, parts: Parts): ScriptError {
  return {
    kind: 'wrong-sender',
    line: e.line,
    message: `${parts.name(target)} is sent by ${sender === null ? 'another participant' : parts.name(sender)}, but "${item}" is at ${parts.name(at)}: an item rides a message only from the participant it is at`,
  };
}

/**
 * Brings an item to the start of a message it rides: puts it at the sender when it is not on the
 * diagram yet, and checks that it is at the sender. Returns the mistake, or `null`.
 */
function startRide(w: World, e: ScriptEvent, item: string, from: string | null, target: string, decls: Map<string, ItemDecl>, parts: Parts): ScriptError | null {
  const r = parts.ride?.(target) as { from: string | null; to: string | null };
  const present = w.items.get(item);
  if (!present) {
    const base = from ?? r.from ?? '';
    if (r.from !== null && whereIs(base, parts) !== r.from) return wrongSender(e, item, target, r.from, base, parts);
    place(w, item, freshState(decls.get(item), item, base));
    return null;
  }
  if (r.from !== null && whereIs(present.node, parts) !== r.from) return wrongSender(e, item, target, r.from, whereIs(present.node, parts), parts);
  return null;
}

/** The set of hidden parts each world being played out has made of its own, which its events may change. */
const ownHidden = new WeakMap<World, Set<string>>();

/** The values each world being played out has made of its own, which its events may change. */
const ownValues = new WeakMap<World, Map<string, number>>();

/** Shows or hides parts (`show`, `hide`). Returns the mistake that keeps it from applying, or `null`. */
function showOrHide(w: World, e: PartsEvent, parts: Parts): ScriptError | null {
  const hidden = w.hidden;
  // The parts the event changes, and what is hidden with them changed: worked out without copying the set.
  const changed = new Set<string>();
  for (const p of e.parts) {
    if (e.type === 'show') {
      if (!hidden.has(p)) {
        // Known only by how they are written, a part may be one hidden under another way of writing it.
        if (parts.byName && hidden.size > 0) continue;
        if (isDrawn(w, parts, p)) return { kind: 'bad-do', line: e.line, message: `${parts.name(p)} is already shown at this step` };
        return { kind: 'hidden-part', line: e.line, message: `${parts.name(p)} is in a part that is hidden at this step: show that part` };
      }
    } else if (hidden.has(p)) return { kind: 'bad-do', line: e.line, message: `${parts.name(p)} is already hidden at this step` };
    changed.add(p);
  }
  const after: Hidden = e.type === 'show' ? { has: (x) => hidden.has(x) && !changed.has(x) } : { has: (x) => hidden.has(x) || changed.has(x) };
  if (e.type === 'show') {
    for (const p of e.parts) {
      if (!isDrawn(w, parts, p, after)) return { kind: 'hidden-part', line: e.line, message: `${parts.name(p)} is in a part that is hidden at this step: show that part too` };
    }
  } else {
    for (const [node, q] of w.queues) {
      if (q.length === 0 || isDrawn(w, parts, node, after)) continue;
      const p = e.parts.find((x) => x === node) ?? e.parts.find((x) => !isDrawn(w, parts, node, { has: (y) => y === x || hidden.has(y) })) ?? node;
      return { kind: 'hidden-part', line: e.line, message: `${parts.name(p)} cannot be hidden while items are on ${p === node ? 'it' : parts.name(node)}: move them away or end them first` };
    }
  }
  // The first change in a step copies the set it shares with the step before; later ones change the copy.
  let own = ownHidden.get(w);
  if (own !== hidden) {
    own = new Set(hidden);
    ownHidden.set(w, own);
  }
  for (const p of changed) {
    if (e.type === 'show') own.delete(p);
    else own.add(p);
  }
  w.hidden = own;
  return null;
}

/** Applies one event. Returns the mistake that keeps it from applying, or `null`. */
function apply(w: World, e: ScriptEvent, decls: Map<string, ItemDecl>, parts: Parts): ScriptError | null {
  switch (e.type) {
    case 'show':
    case 'hide':
      return showOrHide(w, e, parts);
    case 'focus':
    case 'spotlight':
      return null;
    case 'zoom':
      w.zoom = e.parts;
      return null;
    case 'value': {
      // A new map the first time a step gives a value: the steps before it keep theirs.
      let own = ownValues.get(w);
      if (own !== w.values) {
        own = new Map(w.values);
        ownValues.set(w, own);
      }
      own.set(valueKey(e.node, e.series), e.value);
      w.values = own;
      return null;
    }
    case 'move':
    case 'bounce': {
      const target = e.type === 'move' ? e.to : e.via;
      const ride = parts.ride?.(target) ?? null;
      if (ride) {
        if (e.type === 'move') {
          // The paths it does not take are other messages that the same participant sends.
          for (const x of e.not) {
            const other = parts.ride?.(x);
            if (x === target) return { kind: 'bad-do', line: e.line, message: `${parts.name(x)} is the message "${e.item}" rides: it cannot also be the one it does not take` };
            if (ride.from === null) continue;
            if (!other) return { kind: 'bad-do', line: e.line, message: `${parts.name(x)} is not a message: where "${e.item}" rides a message, \`not\` names other messages` };
            if (other.from !== ride.from) return wrongSender(e, e.item, x, other.from, ride.from, parts);
          }
        }
        const bad = startRide(w, e, e.item, e.from, target, decls, parts);
        if (bad) return bad;
      } else if (!w.items.has(e.item)) {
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
      const ride = parts.ride?.(e.to);
      if (ride && ride.from !== null && whereIs(source.node, parts) !== ride.from) return wrongSender(e, e.item, e.to, ride.from, whereIs(source.node, parts), parts);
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
