/*
 * Reads a Venn diagram. In Mermaid 11.16 to 12.4:
 *
 *   g.venn-area.venn-circle[data-venn-sets=<ID>]            a set: a path (its circle) and a text
 *   g.venn-area.venn-intersection[data-venn-sets=<A>_<B>…]  an overlap: a path (its outline) and a text
 *   g.venn-text-nodes > g.venn-text-area > foreignObject    the `text` lines, grouped by the area they are in
 *
 * The areas come in the order the source writes its `set` and `union` lines (one of size 0 is not
 * drawn); after them Mermaid adds the overlap of every pair of sets in a `union` of three or more
 * that the source does not write. data-venn-sets is the IDs sorted and joined by "_", and an ID may
 * hold "_", so the areas are matched with the source's lines in order and checked against it.
 * When they are not those drawn, the diagram is not read; nor is one drawn with the hand-drawn
 * look (its circles are sketches).
 *
 * Parts: a "set" per set (named by its ID or its text) and an "overlap" per `union` line (named by
 * its text), drawn only while its sets are; both are places. They are not numbered. The overlaps
 * Mermaid adds are not parts: each is drawn while both its sets are. The `text` items go with the
 * area they are in.
 */

import { boxer, drawnText, keyOf, ownElements, partsMap, type DiagramMap, type Link, type Part } from './common.js';
import { sourceLines } from './drawn.js';

/** What a Venn diagram's source writes: its `set` and `union` lines, and the sets of each `text` line. */
export interface VennWritten {
  areas: Area[];
  items: string[][];
}

export interface Area {
  kind: 'set' | 'union';
  sets: string[];
}

type Token = { t: 'id' | 'str' | 'label' | ',' | ':' | 'other'; v: string };

/**
 * The tokens of a line, as Mermaid's lexer splits it (near enough for these lines). In one pass:
 * where a bracket or a quote is never closed, the search for its end is not made again.
 */
function tokens(line: string): Token[] {
  const out: Token[] = [];
  const found = new Map<string, number>();
  /** Where `c` is next at or after `from` (-1 for nowhere), searched once for each place it is found. */
  const next = (c: string, from: number): number => {
    const known = found.get(c);
    if (known !== undefined && (known < 0 || known >= from)) return known;
    const at = line.indexOf(c, from);
    found.set(c, at);
    return at;
  };
  const number = /[+-]?(?:\d+(?:\.\d+)?|\.\d+)/y;
  const id = /[A-Za-z_][A-Za-z0-9\-_]*/y;
  for (let k = 0; k < line.length;) {
    const c = line[k] as string;
    if (/\s/.test(c)) {
      k++;
      continue;
    }
    if (c === '[') {
      const quote = line[k + 1] === '"' ? next('"', k + 2) : -1;
      if (quote >= 0 && line[quote + 1] === ']') {
        out.push({ t: 'label', v: line.slice(k + 2, quote).trim() });
        k = quote + 2;
        continue;
      }
      const close = next(']', k + 1);
      const inner = close > k + 1 ? line.slice(k + 1, close) : '';
      if (inner !== '' && !inner.includes('"')) {
        out.push({ t: 'label', v: inner.trim() });
        k = close + 1;
        continue;
      }
    } else if (c === '"') {
      const close = next('"', k + 1);
      if (close >= 0) {
        out.push({ t: 'str', v: line.slice(k + 1, close).trim() });
        k = close + 1;
        continue;
      }
    } else if (c === ',' || c === ':') {
      out.push({ t: c, v: c });
      k++;
      continue;
    } else {
      // A number is read and left out (a size, `set A:10`); a word is an ID.
      number.lastIndex = k;
      const size = number.exec(line);
      if (size) {
        k += size[0].length;
        continue;
      }
      id.lastIndex = k;
      const word = id.exec(line);
      if (word) {
        out.push({ t: 'id', v: word[0] });
        k += word[0].length;
        continue;
      }
    }
    out.push({ t: 'other', v: c });
    k++;
  }
  return out;
}

/** The `set` and `union` lines and the sets of each `text` line of a Venn diagram's source, in order, or `null`. */
export function vennWritten(source: string): VennWritten | null {
  const body = sourceLines(source, /^venn-beta\b/);
  if (!body) return null;
  const areas: Area[] = [];
  const items: string[][] = [];
  let current: string[] | null = null;
  for (const { text } of body) {
    const t = text.trim();
    const word = /^(\w+)\b/.exec(t)?.[1]?.toLowerCase();
    if (word === 'set' || word === 'union') {
      const ids: string[] = [];
      for (const k of tokens(t.slice(word.length))) {
        if (k.t === 'id' || k.t === 'str') ids.push(k.v);
        else if (k.t === ':') break;
      }
      current = [...ids].sort();
      areas.push({ kind: word, sets: current });
    } else if (word === 'text') {
      const names = tokens(t.slice(4)).filter((k) => k.t === 'id' || k.t === 'str').map((k) => k.v);
      const sets = names.length > 1 ? names.slice(0, -1).sort() : current;
      if (!sets) return null;
      items.push(sets);
    }
  }
  return { areas, items };
}

export function readVenn(svg: SVGSVGElement, written: VennWritten | null): DiagramMap | null {
  const areas = ownElements<SVGGElement>(svg, 'g.venn-area');
  const read = written;
  if (areas.length === 0 || !read) return null;
  const shapeOf = (a: SVGGElement) => a.querySelector<SVGPathElement>(':scope > path');
  if (areas.some((a) => !shapeOf(a))) return null;

  // The area of each line written, in order (a line of size 0 is not drawn), then the overlaps Mermaid adds.
  const lineOf: (Area | null)[] = areas.map(() => null);
  let a = 0;
  for (const line of read.areas) {
    const el = areas[a];
    if (el && el.getAttribute('data-venn-sets') === line.sets.join('_') && el.classList.contains(line.kind === 'set' ? 'venn-circle' : 'venn-intersection')) lineOf[a++] = line;
  }
  if (a === 0 || areas.slice(a).some((el) => !el.classList.contains('venn-intersection'))) return null;

  const box = boxer(svg);
  const parts: Part[] = [];
  /** The part of each line written, by its sets joined as data-venn-sets joins them. */
  const bySets = new Map<string, Part>();
  const setKey = new Map<string, string>();
  for (const [i, line] of lineOf.entries()) {
    if (!line) continue;
    const g = areas[i] as SVGGElement;
    const shape = shapeOf(g) as SVGPathElement;
    const set = line.kind === 'set';
    const label = g.querySelector<SVGTextElement>(':scope > text');
    const text = drawnText(label) || null;
    const key = set ? keyOf('set', setKey.size + 1) : keyOf('overlap', parts.length - setKey.size + 1);
    if (set) setKey.set(line.sets[0] as string, key);
    const part: Part = {
      key, role: set ? 'set' : 'overlap', id: set ? (line.sets[0] as string) : null, text, number: null, place: true,
      // Items wait by its name: around the whole circle they would be over the others.
      element: shape, box: box(text && label ? label : shape), outline: [shape], with: [g], within: [],
    };
    parts.push(part);
    bySets.set(line.sets.join('_'), part);
  }
  for (const line of read.areas) {
    const p = bySets.get(line.sets.join('_'));
    if (p && line.kind === 'union') p.within = line.sets.map((s) => setKey.get(s)).filter((k): k is string => k !== undefined);
  }

  // The overlaps Mermaid adds: each drawn while both its sets are.
  const links: Link[] = [];
  const linkOf = new Map<string, Link>();
  for (const g of areas.slice(a)) {
    const value = g.getAttribute('data-venn-sets') ?? '';
    const pair = [...setKey.keys()].flatMap((x) => [...setKey.keys()].filter((y) => x < y && `${x}_${y}` === value).map((y) => [x, y] as const))[0];
    if (!pair) return null;
    const link: Link = { from: setKey.get(pair[0]) as string, to: setKey.get(pair[1]) as string, with: [g] };
    links.push(link);
    linkOf.set(value, link);
  }

  // The `text` items, drawn grouped by the area they are in, in the order of their first line.
  const fos = Array.from(svg.querySelectorAll<SVGForeignObjectElement>('g.venn-text-area > foreignObject.venn-text-node-fo')).filter((fo) => !fo.parentElement?.closest('foreignObject'));
  const groups = new Map<string, number>();
  for (const sets of read.items) groups.set(sets.join('_'), (groups.get(sets.join('_')) ?? 0) + 1);
  if ([...groups.values()].reduce((x, y) => x + y, 0) !== fos.length) return null;
  let k = 0;
  for (const [sets, n] of groups) {
    const drawnWith = bySets.get(sets)?.with ?? linkOf.get(sets)?.with;
    if (!drawnWith) return null;
    for (let j = 0; j < n; j++) drawnWith.push(fos[k++] as SVGForeignObjectElement);
  }
  return partsMap(parts, { links, titles: ownElements<SVGTextElement>(svg, 'text.venn-title').map(box) });
}
