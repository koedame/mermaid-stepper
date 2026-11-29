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
  shown: string[];
  hidden: string[];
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

/** Adds the parts not in a list yet, in their order: a part named twice in a step is read out once. */
function addOnce(list: string[], parts: string[]): void {
  for (const p of parts) if (!list.includes(p)) list.push(p);
}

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
 * which marks appear. `worlds[k]` is the state after step `k` (`worlds[0]` before the start).
 */
export function planSteps(script: Script, worlds: World[]): { plans: StepPlan[]; busy: Busy[] } {
  const total = script.steps.length;
  const busy: Busy[] = [];
  const plans = script.steps.map((step, index): StepPlan => {
    const number = index + 1;
    const before = worlds[index] as World;
    const after = worlds[number] as World;
    const touches = new Map<string, Touch>();
    const flags = new Map<string, Mark>();
    const active = new Set<string>();
    const focused: string[] = [];
    const shown: string[] = [];
    const hidden: string[] = [];
    let hasAlt = false;
    for (const e of step.events) {
      switch (e.type) {
        case 'move':
        case 'bounce': {
          const t = touchOf(touches, e.item);
          if (e.from !== null) t.spawnAt = e.from;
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
        case 'busy':
          active.add(e.node);
          busy.push({ node: e.node, label: e.label, start: number, count: Math.min(e.steps, total - number + 1) });
          break;
        case 'flag':
          active.add(e.node);
          flags.set(e.node, e.mark);
          break;
        case 'note':
          active.add(e.node);
          break;
        case 'focus':
        case 'show':
          for (const p of e.parts) active.add(p);
          addOnce(e.type === 'focus' ? focused : shown, e.parts);
          break;
        case 'hide':
          addOnce(hidden, e.parts);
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
    return { step, touches, moves, active: [...active], focused, shown, hidden, flags, tone: tone || 1, depart: hasAlt ? DECIDE : DEPART };
  });
  return { plans, busy };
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
  const used = new Set<Effect>(['item', 'active']);
  if (!alwaysItems && script.items.length === 0 && !script.steps.some((s) => s.events.some((e) => 'item' in e))) used.delete('item');
  if (script.caps.length > 0) used.add('slot');
  if (script.hidden.length > 0) used.add('show');
  if (script.notes.length > 0) used.add('note');
  for (const step of script.steps) {
    for (const e of step.events) {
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
    }
  }
  return used;
}
