import type { Effect, Mark, Script, Step } from '../script/types.js';
import type { ItemState, World } from '../script/timeline.js';

/** What happens to one item during one step, as far as drawing is concerned. */
export interface Touch {
  /** The node an item appears at when it was not there before the step. */
  spawnAt: string | null;
  /** The item a copy comes out of. */
  copyOf: string | null;
  /** The node it goes to and turns back at. */
  via: string | null;
  /** Paths it did not take. */
  not: string[];
  removed: boolean;
  /** Removed with an × (lost) rather than fading out (end). */
  drop: boolean;
}

export interface Move {
  item: string;
  from: string;
  to: string;
  via: string | null;
  not: string[];
  /** A copy coming out of another item; drawn without lighting up an edge. */
  copy: boolean;
}

export interface Busy {
  node: string;
  label: string;
  /** First step (1-based) of the bar. */
  start: number;
  /** Number of steps it spans, cut at the last step. */
  count: number;
}

export interface StepPlan {
  step: Step;
  touches: Map<string, Touch>;
  moves: Move[];
  /** Nodes (and other parts) taking part in the step: lit during it. */
  active: string[];
  /** The parts the step lights with `focus`, shows with `show` and hides with `hide`, in the order written. */
  focused: string[];
  /** True when the step has a `spotlight`: every part it does not light is dimmed for the step. */
  spotlit: boolean;
  /** The parts a `zoom` of the step moves the view to (none for `zoom -`), or `null` when the step has no `zoom`. */
  zoomed: string[] | null;
  shown: string[];
  hidden: string[];
  /** The parts that get a value in the step (`value`), in the order written. */
  valued: string[];
  flags: Map<string, Mark>;
  /** The tone of the first item the step touches (1 when none). */
  tone: number;
  /** When items leave: later when the step first shows the paths to choose from. */
  depart: number;
}

/** Timing inside one step (progress from 0 to 1). */
export const DEPART = 0.1;
export const DECIDE = 0.32;
export const ARRIVE = 0.8;

function touchOf(touches: Map<string, Touch>, id: string): Touch {
  let t = touches.get(id);
  if (!t) {
    t = { spawnAt: null, copyOf: null, via: null, not: [], removed: false, drop: false };
    touches.set(id, t);
  }
  return t;
}

/**
 * Works out, for each step, which items move from where to where, which nodes take part and
 * which marks appear. A step added costs what that step does, however many came before it.
 * The bars of `busy` that run to the end of the steps are cut at the last step, so each time a
 * step is added they grow by one step, until they are whole.
 */
export class Planner {
  readonly plans: StepPlan[] = [];
  readonly busy: Busy[] = [];
  /** The bars that are cut at the last step, with the steps each was written to last. */
  private cut: { bar: Busy; steps: number }[] = [];

  /** `rideOf` tells, for a part that is a message of a sequence diagram, the participant that sends it. */
  constructor(private readonly rideOf: (part: string) => { from: string | null } | null = () => null) {}

  /** Plans a step. `before` and `after` are the worlds around it. */
  add(step: Step, before: World, after: World): StepPlan {
    const number = this.plans.length + 1;
    for (const c of this.cut) c.bar.count = Math.min(c.steps, number - c.bar.start + 1);
    this.cut = this.cut.filter((c) => c.bar.count < c.steps);
    const touches = new Map<string, Touch>();
    const flags = new Map<string, Mark>();
    const active = new Set<string>();
    const focused = new Set<string>();
    const shown = new Set<string>();
    const hidden = new Set<string>();
    const valued = new Set<string>();
    let hasAlt = false;
    let spotlit = false;
    let zoomed: string[] | null = null;
    for (const e of step.events) {
      switch (e.type) {
        case 'move':
        case 'bounce': {
          const t = touchOf(touches, e.item);
          // An item that is not on the diagram yet appears where it is written, or else at the sender of the message it rides.
          const sender = this.rideOf(e.type === 'bounce' ? e.via : e.to)?.from ?? null;
          if (e.from !== null) t.spawnAt = e.from;
          else if (sender !== null && !before.items.has(e.item)) t.spawnAt ??= sender;
          if (e.type === 'bounce') t.via = e.via;
          else t.via = null;
          t.not = e.type === 'move' ? e.not : [];
          if (t.not.length > 0) hasAlt = true;
          break;
        }
        case 'at':
          touchOf(touches, e.item).spawnAt = e.node;
          break;
        case 'copy': {
          const t = touchOf(touches, e.as);
          t.spawnAt = e.to;
          t.copyOf = e.item;
          break;
        }
        case 'end':
        case 'lost': {
          const t = touchOf(touches, e.item);
          t.removed = true;
          t.drop = e.type === 'lost';
          break;
        }
        case 'label':
        case 'tone':
        case 'mark':
          touchOf(touches, e.item);
          break;
        case 'busy': {
          active.add(e.node);
          const bar = { node: e.node, label: e.label, start: number, count: Math.min(e.steps, 1) };
          this.busy.push(bar);
          if (bar.count < e.steps) this.cut.push({ bar, steps: e.steps });
          break;
        }
        case 'flag':
          active.add(e.node);
          flags.set(e.node, e.mark);
          break;
        case 'note':
          active.add(e.node);
          break;
        case 'focus':
        case 'spotlight':
        case 'show':
          for (const p of e.parts) active.add(p);
          if (e.type === 'spotlight') spotlit = true;
          // A part named twice in a step is read out once.
          for (const p of e.parts) (e.type === 'show' ? shown : focused).add(p);
          break;
        case 'zoom':
          // The view moves; no part is lit by it. The last `zoom` of a step is the one that counts.
          zoomed = [...e.parts];
          break;
        case 'hide':
          for (const p of e.parts) hidden.add(p);
          break;
        case 'value':
          active.add(e.node);
          valued.add(e.node);
          break;
      }
    }
    const moves: Move[] = [];
    let tone = 0;
    for (const [id, t] of touches) {
      const from = before.items.get(id)?.node ?? t.spawnAt;
      const to = after.items.get(id)?.node;
      if (from) active.add(from);
      if (to) active.add(to);
      if (t.via) active.add(t.via);
      if (!tone) tone = (after.items.get(id) ?? before.items.get(id))?.tone ?? 0;
      if (to && from && (from !== to || t.via)) {
        moves.push({ item: id, from, to, via: t.via, not: t.not, copy: false });
      } else if (to && t.copyOf) {
        const source = before.items.get(t.copyOf)?.node;
        if (source) moves.push({ item: id, from: source, to, via: null, not: [], copy: true });
      }
    }
    const plan: StepPlan = { step, touches, moves, active: [...active], focused: [...focused], spotlit, zoomed, shown: [...shown], hidden: [...hidden], valued: [...valued], flags, tone: tone || 1, depart: hasAlt ? DECIDE : DEPART };
    this.plans.push(plan);
    return plan;
  }
}

/** Plans every step of a script. `worlds[k]` is the state after step `k` (`worlds[0]` before the start). */
export function planSteps(script: Script, worlds: World[], rideOf?: (part: string) => { from: string | null } | null): { plans: StepPlan[]; busy: Busy[] } {
  const planner = new Planner(rideOf);
  script.steps.forEach((step, index) => planner.add(step, worlds[index] as World, worlds[index + 1] as World));
  return { plans: planner.plans, busy: planner.busy };
}

/** How an item looks before it has appeared: as declared, or its ID in the first tone. */
export function declaredLook(script: Script, id: string): ItemState {
  const d = script.items.find((x) => x.id === id);
  return { node: '', label: d?.label ?? id, tone: d?.tone ?? 1, mark: null, width: d?.width ?? null };
}

/**
 * The effects a script actually uses, for the legend. `active` is always there, and so is `item`
 * in the kinds of nodes and edges; in the other kinds, `item` is there when the script has items.
 */
export function usedEffects(script: Script, alwaysItems = true): Set<Effect> {
  const used = new Set<Effect>(['active']);
  if (alwaysItems || script.items.length > 0) used.add('item');
  if (script.caps.length > 0) used.add('slot');
  if (script.hidden.length > 0) used.add('show');
  if (script.notes.length > 0) used.add('note');
  for (const step of script.steps) addEffects(used, step);
  return used;
}

/** Adds the effects a step uses to those a script uses (an event about an item brings `item`). */
export function addEffects(used: Set<Effect>, step: Step): void {
  for (const e of step.events) {
    if ('item' in e) used.add('item');
    if (e.type === 'move' || e.type === 'bounce') used.add('move');
    if (e.type === 'move' && e.not.length > 0) used.add('alt');
    if (e.type === 'bounce') used.add('bounce');
    if (e.type === 'busy') used.add('work');
    if (e.type === 'flag' || (e.type === 'mark' && e.mark !== null)) used.add('flag');
    if (e.type === 'note') used.add('note');
    if (e.type === 'copy') used.add('copy');
    if (e.type === 'end') used.add('gone');
    if (e.type === 'lost') used.add('drop');
    if (e.type === 'show') used.add('show');
    if (e.type === 'hide') used.add('hide');
    if (e.type === 'value') used.add('value');
  }
}
