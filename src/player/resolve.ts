/*
 * Matches the names a script gives parts (IDs, texts in quotes, numbers) with the parts of the
 * drawing, and replaces each by the key of its part. What names no part, or a part that cannot be
 * used where it is named, is dropped and listed, with the directive or event it is in.
 */
import type { DiagramMap, Part } from '../diagram/read.js';
import { LIMITS, type PartName, type Script, type ScriptError, type ScriptEvent } from '../script/types.js';
import { syntaxOf, type KindSyntax } from '../script/kinds.js';
import { collapse, readName } from '../script/parts.js';
import { isGraphKind } from '../diagram/kinds/graph.js';
import type { Parts } from '../script/timeline.js';
import type { ValueSource } from '../diagram/values.js';

/** Where a part is named: where items are (a place), where a note, a flag or a bar goes (a mark), or in a list of parts. */
type Use = 'place' | 'mark' | 'list';

/** How long a name a mistake quotes, and how many of the parts a text names it lists. */
const SHOWN_NAME = 60;
const SHOWN_PARTS = 5;

/** The first `n` characters of a text (whole characters, never half of one), with "…" when it is longer. */
export function cut(text: string, n: number): string {
  const chars = Array.from(text);
  return chars.length > n ? `${chars.slice(0, n - 1).join('')}…` : text;
}

/** How a mistake shows a part's name as written: a text in quotes as it is, anything else in quotes; a long one cut. */
export const shownName = (name: PartName): string => cut(name.startsWith('"') ? name : `"${name}"`, SHOWN_NAME);

/** "a" or "an", as the word after it begins. */
const article = (word: string): string => (/^[aeiou]/i.test(word) ? `an ${word}` : `a ${word}`);

/** How a mistake names a part of the drawing: by its text, its ID, or its number. */
export function partName(p: Part): string {
  if (p.text !== null) return `"${cut(p.text, SHOWN_NAME)}"`;
  if (p.id !== null) return `"${cut(p.id, SHOWN_NAME)}"`;
  return p.number !== null ? `#${p.number}` : article(p.role);
}

/** A list in words, its first `most` items, then how many more there are. */
function and(list: string[], most = Infinity): string {
  const shown = list.slice(0, most);
  const more = list.length - shown.length;
  if (more > 0) return `${shown.join(', ')} and ${more} more`;
  return shown.length <= 1 ? shown.join('') : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
}

/** What the timeline needs to know about the parts of a drawing. */
export function structureOf(map: DiagramMap): Parts {
  const byKey = new Map(map.parts.map((p) => [p.key, p]));
  return {
    within: (key) => byKey.get(key)?.within ?? [],
    name: (key) => {
      const p = byKey.get(key);
      return p ? partName(p) : shownName(key);
    },
    byName: false,
    ride: (key) => {
      const r = map.rides?.messages.get(key);
      return r ? { from: r.from, to: r.to } : null;
    },
  };
}

/** Matches names with the parts of one drawing. */
class Resolver {
  private readonly syntax: KindSyntax;
  private readonly graph: boolean;
  private readonly numbered: Part[];
  /** The parts by their keys, IDs and texts, looked up once for each name. */
  private readonly byKey = new Map<string, Part>();
  private readonly byId = new Map<string, Part[]>();
  private readonly byText = new Map<string, Part[]>();

  constructor(private readonly map: DiagramMap, script: Script, private readonly errors: ScriptError[]) {
    this.syntax = syntaxOf(script.kind);
    this.graph = isGraphKind(script.kind);
    this.numbered = map.parts.filter((p) => p.number !== null).sort((a, b) => (a.number as number) - (b.number as number));
    const add = (list: Map<string, Part[]>, name: string, p: Part) => {
      const found = list.get(name);
      if (found) found.push(p);
      else list.set(name, [p]);
    };
    for (const p of map.parts) {
      if (!this.byKey.has(p.key)) this.byKey.set(p.key, p);
      if (p.id !== null) add(this.byId, p.id, p);
      if (p.text !== null) add(this.byText, p.text, p);
    }
  }

  private fail(kind: ScriptError['kind'], line: number | null, message: string): null {
    this.errors.push({ kind, line, message });
    return null;
  }

  /** The parts a name names, or `null` (with the mistake listed) when it names none, or more than one where one is wanted. */
  private find(name: PartName, line: number | null, what: string, list: boolean): Part[] | null {
    const read = readName(name, this.syntax.numbered !== null);
    const many = this.syntax.numbered?.many ?? 'parts';
    const one = this.syntax.numbered?.one ?? 'part';
    switch (read.by) {
      case 'id': {
        const keyed = this.graph ? this.byKey.get(read.id) : undefined;
        const node = keyed?.role === 'node' ? keyed : undefined;
        const found = node ? [node] : this.byId.get(read.id) ?? [];
        if (found.length === 1) return found;
        if (found.length > 1) {
          // Mermaid draws two tasks of a Gantt chart given one ID, say: the ID names neither.
          const same = found.every((p) => p.role === one);
          const which = found.map((p) => (p.number !== null ? `${same ? '' : `${p.role} `}#${p.number}` : p.text !== null ? `the ${p.role} "${cut(p.text, SHOWN_NAME)}"` : article(p.role)));
          const by = [found.some((p) => p.number !== null) ? 'its number' : '', found.some((p) => p.text !== null) ? 'its text in quotes' : ''].filter((w) => w !== '').join(' or ');
          return this.fail('ambiguous-id', line, `${what} "${cut(read.id, SHOWN_NAME)}" is the ID of ${found.length} ${same ? many : 'parts'} (${and(which, SHOWN_PARTS)}): ${by ? `name the one you mean by ${by}, or give it` : 'give the one you mean'} another ID in Mermaid`);
        }
        if (this.graph) {
          const numbered = /^#\d/.test(read.id) ? `; the nodes of ${this.syntax.name} are not numbered, so name it by its ID or its text in quotes` : '';
          return this.fail('unknown-node', line, `${what} "${read.id}" is not a node of this diagram${numbered}`);
        }
        return this.fail('unknown-node', line, `${what} "${read.id}" is not the ID of a part of this diagram`);
      }
      case 'text': {
        const found = this.byText.get(collapse(read.text)) ?? [];
        if (found.length === 1) return found;
        if (found.length === 0) {
          return this.fail('unknown-text', line, `${what} ${shownName(name)}: no part of this diagram shows that text; quote the text as it is drawn (case counts; spaces between words count as one)`);
        }
        const numbers = found.every((p) => p.number !== null) ? found.map((p) => `#${p.number}`) : null;
        if (numbers) return this.fail('ambiguous-text', line, `${what} ${shownName(name)} is the text of ${found.length} ${many} (${and(numbers, SHOWN_PARTS)}): name the one you mean by its number`);
        const which = found.map((p) => (p.number !== null ? `${p.role} #${p.number}` : p.id !== null ? `the ${p.role} "${cut(p.id, SHOWN_NAME)}"` : article(p.role)));
        // What the parts it names can be named by instead: a number, where one of them has one, and an ID, the same.
        const by = [found.some((p) => p.number !== null) ? 'its number' : '', found.some((p) => p.id !== null) ? 'its ID' : ''].filter((w) => w !== '').join(' or ');
        return this.fail('ambiguous-text', line, `${what} ${shownName(name)} is the text of ${found.length} parts (${and(which, SHOWN_PARTS)}): ${by ? `name the one you mean by ${by}, or give it` : 'give the one you mean'} another text in Mermaid`);
      }
      case 'number':
      case 'range': {
        const count = this.numbered.length;
        if (this.map.doubt !== null) {
          return this.fail('number-unavailable', line, `${what} "${name}" cannot be used: ${this.map.doubt}; name the ${one} by its text in quotes${this.syntax.ids ? ' or its ID' : ''}`);
        }
        const from = read.by === 'number' ? read.n : read.from;
        // A range reaches no further than the last part, however large its end is written.
        const to = read.by === 'number' ? read.n : Math.min(read.to ?? count, count);
        if (from > count) return this.fail('unknown-number', line, `${what} "${name}" is past the last ${one}: this diagram has ${count} ${count === 1 ? one : many}`);
        if (read.by === 'range' && !list) return this.fail('bad-do', line, `${what} ${name} names several ${many}; only one can be named here`);
        return this.numbered.slice(from - 1, to);
      }
    }
  }

  /** The key of the one part a name names, if it can be used there. */
  one(name: PartName, line: number | null, what: string, use: Exclude<Use, 'list'>): string | null {
    const found = this.find(name, line, what, false);
    if (!found) return null;
    const part = found[0] as Part;
    const ok = use === 'place' ? part.place && this.map.nodes.has(part.key) : this.map.nodes.has(part.key);
    if (ok) return part.key;
    if (this.graph) return this.fail('unknown-node', line, `${what} ${shownName(name)} is not a node of this diagram${name.startsWith('"') ? ': it holds other parts' : ''}`);
    const why = use === 'place' ? 'items cannot be on it' : 'it cannot have a note, a flag or a bar';
    return this.fail('unknown-node', line, `${what} ${shownName(name)} is a ${part.role} of ${this.syntax.name}, and ${why}`);
  }

  /**
   * True when the parts can be shown and hidden. A part Mermaid draws nothing for alone (a
   * quadrant of a quadrant chart, a domain of a Cynefin diagram: the background the other parts
   * are drawn on; a column of an XY chart with only points on lines and numbers on its axis) cannot.
   */
  hideable(keys: string[], line: number | null, what: string): boolean {
    for (const key of keys) {
      const p = this.byKey.get(key);
      if (!p || p.with.length > 0) continue;
      // A quadrant of a quadrant chart and a domain of a Cynefin diagram are the background the other
      // parts are drawn on; a column of an XY chart can have nothing of its own (points on lines drawn
      // through every column, and no category on its axis).
      const why = p.role === 'quadrant' || p.role === 'domain' ? `the ${p.role}s of ${this.syntax.name} are its background`
        : p.role === 'column' ? 'Mermaid draws nothing for it alone: it has no bar, its point is on a line drawn through every column, and its axis names no category there'
          : 'Mermaid draws nothing for it alone';
      this.fail('unsupported-event', line, `${what} ${partName(p)} cannot be shown or hidden: ${why}`);
      return false;
    }
    return true;
  }

  /** The keys of the parts a list names, each once, in the order named. */
  list(names: PartName[], line: number | null, what: string): string[] | null {
    // A set keeps the order the parts are named in, each once, however many ranges overlap.
    const seen = new Set<string>();
    for (const name of names) {
      const found = this.find(name, line, what, true);
      if (!found) return null;
      for (const p of found) seen.add(p.key);
    }
    return [...seen];
  }
}

/**
 * How many parts the `focus`, `spotlight`, `zoom`, `show`, `hide` and `@hide` lines of a script name in a drawing, a
 * range counting the parts it reaches, and any other name one: what the script asks the player to
 * light, show and hide. Counted without matching the names, in time in proportion to them.
 */
export function namedParts(script: Script, map: DiagramMap): number {
  const numbered = syntaxOf(script.kind).numbered !== null;
  const count = map.parts.reduce((n, p) => n + (p.number !== null ? 1 : 0), 0);
  const size = (names: PartName[]) => names.reduce((n, name) => {
    const read = readName(name, numbered);
    return n + (read.by === 'range' ? Math.max(0, Math.min(read.to ?? count, count) - read.from + 1) : 1);
  }, 0);
  let n = script.hidden.reduce((sum, h) => sum + size(h.parts), 0);
  for (const step of script.steps) for (const e of step.events) if (e.type === 'focus' || e.type === 'spotlight' || e.type === 'zoom' || e.type === 'show' || e.type === 'hide') n += size(e.parts);
  return n;
}

/** The mistake for a script that names more parts than the player may light, show and hide. */
export function tooManyNamed(n: number): ScriptError {
  return { kind: 'over-limit', line: null, message: `The script names ${n.toLocaleString('en-US')} parts in its focus, spotlight, zoom, show, hide and @hide lines (a range counts the parts it reaches); at most ${LIMITS.namedParts.toLocaleString('en-US')} can be named` };
}

/**
 * Replaces the names in a script by the keys of the parts they name in a drawing. Directives and
 * events that name no part, or a part that cannot be used there, are left out and listed in
 * `errors` (for `@item … at=`, only `at` is left out).
 */
export function resolveParts(script: Script, map: DiagramMap, errors: ScriptError[], values: ValueSource | string | null = null): Script {
  const r = new Resolver(map, script, errors);
  const parts = new Map(map.parts.map((p) => [p.key, p]));
  const place = (name: PartName, line: number | null, what = 'Node') => r.one(name, line, what, 'place');
  const mark = (name: PartName, line: number | null, what = 'Node') => r.one(name, line, what, 'mark');
  const event = (e: ScriptEvent): ScriptEvent | null => {
    switch (e.type) {
      case 'move': {
        const from = e.from === null ? null : place(e.from, e.line);
        if (e.from !== null && from === null) return null;
        const to = place(e.to, e.line);
        if (to === null) return null;
        const not: string[] = [];
        for (const x of e.not) {
          const k = place(x, e.line);
          if (k === null) return null;
          if (!not.includes(k)) not.push(k);
        }
        return { ...e, from, to, not };
      }
      case 'bounce': {
        const from = e.from === null ? null : place(e.from, e.line);
        if (e.from !== null && from === null) return null;
        const via = place(e.via, e.line);
        if (via === null) return null;
        const to = e.to === null ? null : place(e.to, e.line);
        if (e.to !== null && to === null) return null;
        if (to !== null && map.rides?.messages.has(via)) {
          errors.push({ kind: 'bad-do', line: e.line, message: `@do ${e.item} ~> ${partName(parts.get(via) as Part)} -> …: an item that rides a message and comes back stays where it was; it cannot go on to another part` });
          return null;
        }
        return { ...e, from, via, to };
      }
      case 'at':
      case 'busy': {
        const node = place(e.node, e.line);
        return node === null ? null : { ...e, node };
      }
      case 'copy': {
        const to = place(e.to, e.line);
        return to === null ? null : { ...e, to };
      }
      case 'flag':
      case 'note': {
        const node = mark(e.node, e.line);
        return node === null ? null : { ...e, node };
      }
      case 'value': {
        const node = mark(e.node, e.line, '@do value:');
        if (node === null) return null;
        let series = e.series;
        if (e.axis !== null) {
          const key = mark(e.axis, e.line, '@do value: axis');
          if (key === null) return null;
          const part = parts.get(key) as Part;
          if (part.role !== 'axis') {
            errors.push({ kind: 'bad-do', line: e.line, message: `@do value: axis ${shownName(e.axis)} is a ${part.role} of ${syntaxOf(script.kind).name}, not an axis` });
            return null;
          }
          series = Number(key.slice(key.lastIndexOf(':') + 1));
        }
        const why = typeof values === 'string' ? values : values === null ? 'this diagram has no values in its source to change' : values.check(node, series, e.value);
        if (why === null) return { ...e, node, series, axis: null };
        errors.push({ kind: 'unsupported-event', line: e.line, message: `@do value: ${why}` });
        return null;
      }
      case 'focus':
      case 'spotlight':
      case 'zoom':
      case 'show':
      case 'hide': {
        const parts = r.list(e.parts, e.line, `@do ${e.type}:`);
        if (parts === null || ((e.type === 'show' || e.type === 'hide') && !r.hideable(parts, e.line, `@do ${e.type}:`))) return null;
        return { ...e, parts };
      }
      default:
        return e;
    }
  };
  const caps = script.caps.flatMap((c) => {
    const node = place(c.node, c.line, '@cap node');
    return node === null ? [] : [{ ...c, node }];
  });
  const notes = script.notes.flatMap((n) => {
    const node = mark(n.node, n.line, '@note node');
    return node === null ? [] : [{ ...n, node }];
  });
  const hidden = script.hidden.flatMap((h) => {
    const parts = r.list(h.parts, h.line, '@hide:');
    return parts === null || !r.hideable(parts, h.line, '@hide:') ? [] : [{ ...h, parts }];
  });
  const items = script.items.map((d) => {
    if (d.at === null) return d;
    const at = place(d.at, d.line, `"at" of @item ${d.id}:`);
    return at === null ? { ...d, at: null } : { ...d, at };
  });
  const steps = script.steps.map((s) => ({ ...s, events: s.events.flatMap((e) => {
    const out = event(e);
    return out === null ? [] : [out];
  }) }));
  return { ...script, caps, notes, hidden, items, steps };
}
