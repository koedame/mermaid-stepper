/*
 * Reads a tree view. In Mermaid 13 each entry is a g[data-id="node:<path>"], the root "/" has no stub, and
 * the lines carry the data-id of the entry they belong to. In Mermaid 11.16 to 12.4 its rows are drawn into g.tree-view, depth first:
 *
 *   <g>     an entry: text.treeView-node-label (its name, with the class treeView-node-dir for a
 *           folder, whose "/" is not drawn), and maybe rect.treeView-highlight-bg, an icon and
 *           text.treeView-node-description
 *   <line>  the entry's stub, level with its row, ending where the entry is indented
 *   …       the entry's children
 *   <line>  for an entry with children, its trunk: down from its row to the row of its last
 *           child, where the stubs of its children start
 *
 * The first row is Mermaid's own root, drawn as "/", which the source does not write. Nothing in
 * the SVG says whose child an entry is: its depth is where its stub ends (the entries of a depth
 * are indented alike), and its parent the last entry before it one level less deep.
 *
 * `#n` counts the entries in the order written, from the first under the root. An entry is drawn
 * only while its parent is; a parent's trunk keeps its length when a child is hidden. Items go
 * in straight lines.
 */

import { boxer, drawnText, keyOf, ownElements, partsMap, type DiagramMap, type Part } from './common.js';

interface Row {
  group: SVGGElement;
  stub: SVGLineElement | null;
  trunk: SVGLineElement | null;
  depth: number;
  parent: number;
}

const num = (el: Element, name: string): number => Number(el.getAttribute(name));

export function readTreeView(svg: SVGSVGElement): DiagramMap | null {
  const tree = ownElements<SVGGElement>(svg, 'g.tree-view')[0];
  if (!tree) return null;
  const rows: Row[] = [];
  const trunks: SVGLineElement[] = [];
  for (const el of Array.from(tree.children)) {
    if (el instanceof SVGGElement && el.querySelector(':scope > text.treeView-node-label')) {
      rows.push({ group: el, stub: null, trunk: null, depth: -1, parent: -1 });
    } else if (el instanceof SVGLineElement && el.classList.contains('treeView-node-line')) {
      const last = rows[rows.length - 1];
      if (num(el, 'y1') === num(el, 'y2') && last && last.stub === null) last.stub = el;
      else if (num(el, 'x1') === num(el, 'x2')) trunks.push(el);
    }
  }
  const rooted = rows[0]?.stub === null;
  const entries = rooted ? rows.slice(1) : rows;
  if (rows.length < 2 || entries.some((r) => r.stub === null)) return null;

  // Depth: where a stub ends, among the indents in use.
  const ends = entries.map((r) => num(r.stub as SVGLineElement, 'x2'));
  if (ends.some((x) => !Number.isFinite(x))) return null;
  const indents = new Map([...new Set(ends)].sort((a, b) => a - b).map((x, d) => [x, d + (rooted ? 1 : 0)]));
  entries.forEach((r, i) => { r.depth = indents.get(ends[i] as number) as number; });
  if (rooted) (rows[0] as Row).depth = 0;
  if ((rows[0] as Row).depth !== 0 || rows.slice(1).some((r) => r.depth === 0)) return null;
  // A row's parent is the last row before it one step less deep, unless a row less deep than that
  // came between: the last row at each depth, those deeper than a row dropped when it comes.
  const lastAt: number[] = [0];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i] as Row;
    r.parent = r.depth - 1 < lastAt.length ? (lastAt[r.depth - 1] as number) : -1;
    if (r.parent < 0) return null;
    lastAt.length = r.depth;
    lastAt.push(i);
  }
  // A trunk is that of the parent of the last row before it whose stub starts where it is: the
  // drawing is walked in order, with the last row (but the root) whose stub starts at each place.
  const rowAt = new Map<Element, number>(rows.map((r, i) => [r.group, i]));
  const trunkSet = new Set<Element>(trunks);
  const lastStub = new Map<number, number>();
  for (const el of Array.from(tree.children)) {
    const i = rowAt.get(el);
    if (i !== undefined) {
      if (i >= 1) lastStub.set(num((rows[i] as Row).stub as SVGLineElement, 'x1'), i);
      continue;
    }
    if (!trunkSet.has(el)) continue;
    const x = num(el, 'x1');
    let k = -1;
    for (const [at, row] of lastStub) if (Math.abs(at - x) < 0.5 && row > k) k = row;
    if (k < 0) continue;
    const owner = rows[(rows[k] as Row).parent] as Row;
    if (!owner.trunk) owner.trunk = el as SVGLineElement;
  }

  const box = boxer(svg);
  const key = (i: number) => (i === 0 ? keyOf('root', 1) : keyOf('entry', i));
  const parts: Part[] = rows.map((r, i) => ({
    key: key(i), role: i === 0 ? 'root' : 'entry', id: null,
    text: drawnText(r.group.querySelector(':scope > text.treeView-node-label')) || null,
    number: i === 0 ? null : i, place: true, element: r.group, box: box(r.group),
    outline: [r.group], with: [r.group, r.stub as SVGLineElement, ...(r.trunk ? [r.trunk] : [])],
    within: i === 0 ? [] : [key(r.parent)],
  }));
  return partsMap(parts);
}
