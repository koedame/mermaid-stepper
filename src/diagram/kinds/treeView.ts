/*
 * Reads a tree view. In Mermaid 11.16 to 12.4 its rows are drawn into g.tree-view, depth first:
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
  if (rows.length < 2 || rows.some((r) => r.stub === null)) return null;

  // Depth: where a stub ends, among the indents in use.
  const ends = rows.map((r) => num(r.stub as SVGLineElement, 'x2'));
  if (ends.some((x) => !Number.isFinite(x))) return null;
  const indents = [...new Set(ends)].sort((a, b) => a - b);
  rows.forEach((r, i) => { r.depth = indents.indexOf(ends[i] as number); });
  if ((rows[0] as Row).depth !== 0 || rows.slice(1).some((r) => r.depth === 0)) return null;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i] as Row;
    for (let k = i - 1; k >= 0; k--) {
      const d = (rows[k] as Row).depth;
      if (d === r.depth - 1) {
        r.parent = k;
        break;
      }
      if (d < r.depth - 1) break;
    }
    if (r.parent < 0) return null;
  }
  // A trunk is that of the parent of the last row before it whose stub starts where it is.
  const order = new Map<Element, number>(Array.from(tree.children).map((el, k) => [el, k]));
  for (const t of trunks) {
    const at = order.get(t) as number;
    for (let k = rows.length - 1; k >= 1; k--) {
      const r = rows[k] as Row;
      if ((order.get(r.group) as number) < at && Math.abs(num(r.stub as SVGLineElement, 'x1') - num(t, 'x1')) < 0.5) {
        const owner = rows[r.parent] as Row;
        if (!owner.trunk) owner.trunk = t;
        break;
      }
    }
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
