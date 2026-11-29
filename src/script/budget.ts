import type { ScriptEvent } from './types.js';
import { LIMITS } from './types.js';

/** The item IDs an event names. */
export function eventItems(e: ScriptEvent): string[] {
  if (e.type === 'busy' || e.type === 'flag' || e.type === 'note') return [];
  return e.type === 'copy' ? [e.item, e.as] : [e.item];
}

/** The node an event gives a note to, if any. */
function notedNode(e: ScriptEvent): string[] {
  return e.type === 'note' && e.text !== null ? [e.node] : [];
}

/**
 * Counts the items and the nodes with a note that a script uses, against LIMITS. The parser
 * and `push` count with the same object, so a script cannot get past a limit by either way in.
 */
export class Budget {
  private readonly items = new Set<string>();
  private readonly noted = new Set<string>();

  /**
   * Adds what one directive or one pushed step uses. Returns what it would go over (and adds
   * nothing then), or `null` when it fits.
   */
  take(items: Iterable<string>, noted: Iterable<string>): string | null {
    const newItems = new Set([...items].filter((id) => !this.items.has(id)));
    if (this.items.size + newItems.size > LIMITS.items) return `more than ${LIMITS.items} items`;
    const newNoted = new Set([...noted].filter((node) => !this.noted.has(node)));
    if (this.noted.size + newNoted.size > LIMITS.notedNodes) return `more than ${LIMITS.notedNodes} nodes with a note`;
    for (const id of newItems) this.items.add(id);
    for (const node of newNoted) this.noted.add(node);
    return null;
  }

  /** Adds the events of a step: what `take` does for all of them at once. */
  takeEvents(events: readonly ScriptEvent[]): string | null {
    return this.take(events.flatMap(eventItems), events.flatMap(notedNode));
  }
}
