/*
 * Matches the names a script gives parts (IDs, texts in quotes, numbers) with the parts of the
 * drawing, and replaces each by the key of its part. What names no part, or a part that cannot be
 * used where it is named, is dropped and listed, with the directive or event it is in.
 */
import type { DiagramMap, Part } from '../diagram/read.js';
import type { PartName, Script, ScriptError, ScriptEvent } from '../script/types.js';
import { syntaxOf, type KindSyntax } from '../script/kinds.js';
import { collapse, readName } from '../script/parts.js';
import { isGraphKind } from '../diagram/kinds/graph.js';
import type { Parts } from '../script/timeline.js';

/** Where a part is named: where items are (a place), where a note, a flag or a bar goes (a mark), or in a list of parts. */
type Use = 'place' | 'mark' | 'list';

/** How a mistake shows a part's name as written: a text in quotes as it is, anything else in quotes. */
export const shownName = (name: PartName): string => (name.startsWith('"') ? name : `"${name}"`);

/** How a mistake names a part of the drawing: by its text, its ID, or its number. */
export function partName(p: Part): string {
  if (p.text !== null) return `"${p.text}"`;
  if (p.id !== null) return `"${p.id}"`;
  return p.number !== null ? `#${p.number}` : `a ${p.role}`;
}

function and(list: string[]): string {
  return list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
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
  };
}

/** Matches names with the parts of one drawing. */
class Resolver {
  private readonly syntax: KindSyntax;
  private readonly graph: boolean;
  private readonly numbered: Part[];
  private readonly byText = new Map<string, Part[]>();

  constructor(private readonly map: DiagramMap, script: Script, private readonly errors: ScriptError[]) {
    this.syntax = syntaxOf(script.kind);
    this.graph = isGraphKind(script.kind);
    this.numbered = map.parts.filter((p) => p.number !== null).sort((a, b) => (a.number as number) - (b.number as number));
    for (const p of map.parts) {
      if (p.text === null) continue;
      const list = this.byText.get(p.text);
      if (list) list.push(p);
      else this.byText.set(p.text, [p]);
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
        const node = this.graph ? this.map.parts.find((p) => p.role === 'node' && p.key === read.id) : undefined;
        const found = node ? [node] : this.map.parts.filter((p) => p.id === read.id);
        if (found.length > 0) return [found[0] as Part];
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
        if (numbers) return this.fail('ambiguous-text', line, `${what} ${shownName(name)} is the text of ${found.length} ${many} (${and(numbers)}): name the one you mean by its number`);
        const which = found.map((p) => (p.number !== null ? `${p.role} #${p.number}` : p.id !== null ? `the ${p.role} "${p.id}"` : `a ${p.role}`));
        const by = [this.syntax.numbered ? `its number` : '', this.syntax.ids ? 'its ID' : ''].filter((w) => w !== '').join(' or ');
        return this.fail('ambiguous-text', line, `${what} ${shownName(name)} is the text of ${found.length} parts (${and(which)}): name the one you mean ${by ? `by ${by}, ` : ''}or give it another text in Mermaid`);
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

  /** The keys of the parts a list names, each once, in the order named. */
  list(names: PartName[], line: number | null, what: string): string[] | null {
    const keys: string[] = [];
    for (const name of names) {
      const found = this.find(name, line, what, true);
      if (!found) return null;
      for (const p of found) if (!keys.includes(p.key)) keys.push(p.key);
    }
    return keys;
  }
}

/**
 * Replaces the names in a script by the keys of the parts they name in a drawing. Directives and
 * events that name no part, or a part that cannot be used there, are left out and listed in
 * `errors` (for `@item … at=`, only `at` is left out).
 */
export function resolveParts(script: Script, map: DiagramMap, errors: ScriptError[]): Script {
  const r = new Resolver(map, script, errors);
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
      case 'focus':
      case 'show':
      case 'hide': {
        const parts = r.list(e.parts, e.line, `@do ${e.type}:`);
        return parts === null ? null : { ...e, parts };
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
    return parts === null ? [] : [{ ...h, parts }];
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
