/*
 * Reads a Venn diagram. In Mermaid 13 a `text` line is a text.venn-text-node, not a foreignObject. In Mermaid 11.16 to 12.4:
 *
 *   g.venn-area.venn-circle[data-venn-sets=<ID>]            a set: a path (its circle) and a text
 *   g.venn-area.venn-intersection[data-venn-sets=<A>_<B>…]  an overlap: a path (its outline) and a text
 *   g.venn-text-nodes > g.venn-text-area > foreignObject    the `text` lines, grouped by the area they are in
 *
 * The areas come in the order the source writes its `set` and `union` lines (one of size 0 is not
 * drawn); after them Mermaid adds the overlap of every pair of sets in a `union` of three or more
 * that the source does not write. data-venn-sets is the IDs sorted and joined by "_", and an ID may
 * hold "_" (the set `A_B` and the union of `A` and `B` are written alike there), so the areas are
 * matched with the source's lines in order and checked against it, and the library keeps each by
 * the list of its sets, never by that joined text. A line may end with a comment ("%%" and the
 * rest). When the lines are not the areas drawn, the diagram is not read; nor is one drawn with
 * the hand-drawn look (its circles are sketches).
 *
 * Parts: a "set" per set (named by its ID or its text) and an "overlap" per `union` line (named by
 * its text), drawn only while its sets are; both are places. They are not numbered. The overlaps
 * Mermaid adds are not parts: each is drawn while both its sets are. The `text` items go with the
 * area they are in.
 */

import { boxer, drawnText, keyOf, ownElements, partsMap, quoted, unasked, type DiagramMap, type Link, type Part, type Why } from './common.js';
import { showsText, sourceLines } from './drawn.js';

/** What a Venn diagram's source writes: its `set` and `union` lines, and the sets and the text of each `text` line. */
export interface VennWritten {
  areas: Area[];
  items: { sets: string[]; text: string }[];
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
    } else if (c === '%' && line[k + 1] === '%') {
      // A comment: the rest of the line.
      break;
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
export function vennWritten(source: string, why: Why = unasked): VennWritten | null {
  const body = sourceLines(source, /^venn-beta\b/);
  if (!body) return null;
  const areas: Area[] = [];
  const items: VennWritten['items'] = [];
  let current: string[] | null = null;
  for (const { text, line } of body) {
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
      const names: string[] = [];
      let label: string | null = null;
      for (const k of tokens(t.slice(4))) {
        if (k.t === 'id' || k.t === 'str') names.push(k.v);
        else if (k.t === 'label') label ??= k.v;
      }
      const sets = names.length > 1 ? names.slice(0, -1).sort() : current;
      if (!sets) return why(`line ${line} of the source writes a text before any set or union it could be in`);
      // It shows its label, or its ID without one.
      items.push({ sets, text: label ?? names[names.length - 1] ?? '' });
    }
  }
  return { areas, items };
}

const ordinal = (n: number): string => (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');

/** The sets of an area as one text, whatever their IDs hold. */
const setsKey = (sets: readonly string[]): string => JSON.stringify(sets);

export function readVenn(svg: SVGSVGElement, written: VennWritten | null, why: Why = unasked): DiagramMap | null {
  const areas = ownElements<SVGGElement>(svg, 'g.venn-area');
  const read = written;
  if (areas.length === 0 || !read) return null;
  const shapeOf = (a: SVGGElement) => a.querySelector<SVGPathElement>(':scope > path');
  if (areas.some((a) => !shapeOf(a))) return why('an area is drawn as a sketch, not as one shape: the diagram uses the hand-drawn look (look: handDrawn), which is not supported in a Venn diagram');

  // The area of each line written, in order (a line of size 0 is not drawn), then the overlaps Mermaid adds.
  const lineOf: (Area | null)[] = areas.map(() => null);
  let a = 0;
  for (const line of read.areas) {
    const el = areas[a];
    if (el && el.getAttribute('data-venn-sets') === line.sets.join('_') && el.classList.contains(line.kind === 'set' ? 'venn-circle' : 'venn-intersection')) lineOf[a++] = line;
  }
  if (a === 0 || areas.slice(a).some((el) => !el.classList.contains('venn-intersection'))) {
    const el = areas[a] as SVGGElement;
    return why(`the ${a + 1}${ordinal(a + 1)} area Mermaid drew (${quoted(drawnText(el.querySelector(':scope > text')) || (el.getAttribute('data-venn-sets') ?? ''))}) is not the next set or union the source writes`);
  }

  const box = boxer(svg);
  const parts: Part[] = [];
  /** The part of each line written, by its sets. */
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
    bySets.set(setsKey(line.sets), part);
  }
  for (const line of read.areas) {
    const p = bySets.get(setsKey(line.sets));
    if (p && line.kind === 'union') p.within = line.sets.map((s) => setKey.get(s)).filter((k): k is string => k !== undefined);
  }

  // The overlaps Mermaid adds, each drawn while both its sets are: of the pairs of sets in the
  // unions of three or more that the source does not write, the one data-venn-sets names. Two such
  // pairs that it would write alike cannot be told apart.
  const pairs = new Map<string, (readonly [string, string])[]>();
  for (const line of read.areas) {
    if (line.kind !== 'union' || line.sets.length < 3) continue;
    for (const [i, x] of line.sets.entries()) {
      for (const y of line.sets.slice(i + 1)) {
        if (x === y || !setKey.has(x) || !setKey.has(y) || bySets.has(setsKey([x, y]))) continue;
        const list = pairs.get(`${x}_${y}`) ?? [];
        if (!list.some((p) => p[0] === x && p[1] === y)) list.push([x, y]);
        pairs.set(`${x}_${y}`, list);
      }
    }
  }
  const links: Link[] = [];
  const linkOf = new Map<string, Link>();
  for (const g of areas.slice(a)) {
    const value = g.getAttribute('data-venn-sets') ?? '';
    const named = pairs.get(value) ?? [];
    const pair = named[0];
    if (!pair || named.length > 1) return why(`Mermaid drew an overlap (${quoted(value)}) that ${pair ? 'two pairs of the sets written could be' : 'is not the next line of the source, nor two sets of a union written with three or more'}`);
    const link: Link = { from: setKey.get(pair[0]) as string, to: setKey.get(pair[1]) as string, with: [g] };
    links.push(link);
    linkOf.set(setsKey(pair), link);
  }

  // The `text` items, drawn grouped by the area they are in, in the order of their first line.
  const fos = Array.from(svg.querySelectorAll<SVGGraphicsElement>('g.venn-text-area > foreignObject.venn-text-node-fo, g.venn-text-area > text.venn-text-node')).filter((fo) => !fo.parentElement?.closest('foreignObject'));
  const groups = new Map<string, string[]>();
  for (const { sets, text } of read.items) {
    const key = setsKey(sets);
    const list = groups.get(key);
    if (list) list.push(text);
    else groups.set(key, [text]);
  }
  if (read.items.length !== fos.length) return why(`the source writes ${read.items.length} text lines, and Mermaid drew ${fos.length}`);
  let k = 0;
  for (const [sets, n] of groups) {
    const drawnWith = bySets.get(sets)?.with ?? linkOf.get(sets)?.with;
    if (!drawnWith) return why(`a text line of the source is in an area that is not drawn (the sets ${(JSON.parse(sets) as string[]).join(', ')})`);
    for (const text of n) {
      const fo = fos[k++] as SVGGraphicsElement;
      // As many texts could still be other texts: each must show what its line writes.
      if (!showsText(drawnText(fo), text)) return why(`a text line of the source (${quoted(text)}) is drawn where Mermaid shows ${quoted(drawnText(fo))}`);
      drawnWith.push(fo);
    }
  }
  return partsMap(parts, { links, titles: ownElements<SVGTextElement>(svg, 'text.venn-title').map(box) });
}
