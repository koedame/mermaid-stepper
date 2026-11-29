/*
 * Reads a treemap. In Mermaid 11.16 to 12.4, all right under g.treemapContainer:
 *
 *   g.treemapSection     rect.treemapSectionHeader, rect.treemapSection, text.treemapSectionLabel
 *                        (cut to fit, ending in "..."), text.treemapSectionValue; the first is the
 *                        root, drawn hidden
 *   g.treemapLeafGroup   rect.treemapLeaf, text.treemapLabel (shrunk to fit, or hidden), text.treemapValue
 *
 * The groups are not nested, and not in the order written: Mermaid sorts the children of each
 * section by value, largest first (equal values keep the order written), then draws the sections
 * breadth first and the leaves depth first. So the tree is built from the source as Mermaid
 * builds it, sorted the same way, and matched with the drawing in Mermaid's order by the names;
 * when they are not those drawn, the treemap is not read. A section with nothing in it is drawn
 * as a leaf.
 *
 * Parts: a "section" per section, holding its children, and a "leaf" per leaf, in the order
 * written. A section is named by the name written (its label is often cut), a leaf by its label.
 * They are not numbered. Items cannot be used.
 */

import { boxer, drawnText, keyOf, ownElements, partsMap, type DiagramMap, type Part } from './common.js';
import { sourceLines } from './drawn.js';

export interface Row {
  name: string;
  /** Its place among the rows written, from 0. */
  order: number;
  own: number;
  value: number;
  children: Row[];
  parent: Row | null;
}

/** The tree a treemap's source writes, sorted as Mermaid sorts it, or `null` when it cannot be read. */
export function treemapWritten(source: string): Row[] | null {
  const body = sourceLines(source, /^treemap(?:-beta)?\b/);
  if (!body) return null;
  const roots: Row[] = [];
  const open: { row: Row; indent: number }[] = [];
  let order = 0;
  for (const { text } of body) {
    if (text.trim() === '' || /^\s*(title|accTitle|accDescr|classDef)\b/.test(text)) continue;
    const m = /^(\s*)(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')\s*(?::\s*([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?)\s*)?(?::::\s*[\w-]+\s*)?$/.exec(text);
    if (!m) return null;
    const indent = (m[1] as string).length;
    const leaf = m[4] !== undefined;
    const row: Row = { name: (m[2] ?? m[3] ?? '').replace(/\\(.)/g, '$1').replace(/\s+/g, ' ').trim(), order: order++, own: leaf ? Number(m[4]) : 0, value: 0, children: [], parent: null };
    while (open.length > 0 && (open[open.length - 1] as { indent: number }).indent >= indent) open.pop();
    const top = open[open.length - 1];
    if (top) {
      row.parent = top.row;
      top.row.children.push(row);
    } else roots.push(row);
    if (!leaf) open.push({ row, indent });
  }
  // Values summed up the tree; children sorted largest first, keeping the order written for equal values, as d3 does.
  const sum = (r: Row): number => (r.value = r.own + r.children.reduce((a, c) => a + sum(c), 0));
  roots.forEach(sum);
  const sort = (list: Row[]) => {
    list.sort((a, b) => b.value - a.value);
    for (const r of list) sort(r.children);
  };
  sort(roots);
  return roots;
}

/** True when a section's label, cut to fit ("Hous..." or "..."), is drawn from a name. */
function cutFrom(drawn: string, name: string): boolean {
  if (drawn === name || drawn === '' || drawn === '...') return true;
  return drawn.endsWith('...') && name.startsWith(drawn.slice(0, -3).trimEnd());
}

export function readTreemap(svg: SVGSVGElement, written: Row[] | null): DiagramMap | null {
  // The first section is the root, drawn hidden.
  const sectionGroups = ownElements<SVGGElement>(svg, 'g.treemapContainer > g.treemapSection').slice(1);
  const leafGroups = ownElements<SVGGElement>(svg, 'g.treemapContainer > g.treemapLeafGroup');
  const roots = written;
  if (!roots || sectionGroups.length + leafGroups.length === 0) return null;

  // Mermaid's order: the sections breadth first, the leaves depth first.
  const sections: Row[] = [];
  for (let level = roots.filter((r) => r.children.length > 0); level.length > 0; level = level.flatMap((r) => r.children.filter((c) => c.children.length > 0))) sections.push(...level);
  const leaves: Row[] = [];
  const walk = (r: Row) => (r.children.length === 0 ? leaves.push(r) : r.children.forEach(walk));
  roots.forEach(walk);
  if (sections.length !== sectionGroups.length || leaves.length !== leafGroups.length) return null;
  const label = (g: SVGGElement, cls: string) => drawnText(g.querySelector(`:scope > text.${cls}`));
  if (!sections.every((r, k) => cutFrom(label(sectionGroups[k] as SVGGElement, 'treemapSectionLabel'), r.name))) return null;
  if (!leaves.every((r, k) => label(leafGroups[k] as SVGGElement, 'treemapLabel') === r.name)) return null;

  const box = boxer(svg);
  const drawn = new Map<Row, { g: SVGGElement; rect: SVGRectElement | null; leaf: boolean }>();
  sections.forEach((r, k) => drawn.set(r, { g: sectionGroups[k] as SVGGElement, rect: (sectionGroups[k] as SVGGElement).querySelector(':scope > rect.treemapSection'), leaf: false }));
  leaves.forEach((r, k) => drawn.set(r, { g: leafGroups[k] as SVGGElement, rect: (leafGroups[k] as SVGGElement).querySelector(':scope > rect.treemapLeaf'), leaf: true }));
  const inOrder = [...drawn.keys()].sort((a, b) => a.order - b.order);
  const counts = { section: 0, leaf: 0 };
  const keyOfRow = new Map<Row, string>();
  for (const r of inOrder) {
    const role = (drawn.get(r) as { leaf: boolean }).leaf ? 'leaf' : 'section';
    keyOfRow.set(r, keyOf(role, ++counts[role]));
  }
  const parts: Part[] = [];
  for (const r of inOrder) {
    const d = drawn.get(r) as { g: SVGGElement; rect: SVGRectElement | null; leaf: boolean };
    if (!d.rect) return null;
    parts.push({
      key: keyOfRow.get(r) as string, role: d.leaf ? 'leaf' : 'section', id: null, text: r.name || null, number: null, place: false,
      element: d.rect, box: box(d.rect), outline: [d.rect], with: [d.g], within: r.parent ? [keyOfRow.get(r.parent) as string] : [],
    });
  }
  return partsMap(parts, { containers: new Set(['section']) });
}
