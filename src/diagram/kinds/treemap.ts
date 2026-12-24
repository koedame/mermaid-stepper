/*
 * Reads a treemap. In Mermaid 13 the first section is the root written, drawn like the others. In Mermaid
 * 11.16 to 12.4, all right under g.treemapContainer:
 *
 *   g.treemapSection     rect.treemapSectionHeader, rect.treemapSection, text.treemapSectionLabel
 *                        (cut to fit, ending in "..."), text.treemapSectionValue; the first is a
 *                        root of its own, drawn hidden
 *   g.treemapLeafGroup   rect.treemapLeaf, text.treemapLabel (shrunk to fit, or hidden), text.treemapValue
 *
 * The groups are not nested, and not in the order written: Mermaid sorts the children of each
 * section by value, largest first (equal values keep the order written), then draws the sections
 * breadth first and the leaves depth first. So the tree is built from the source as Mermaid
 * builds it (a value after ":" or ",", written with digits, "." and ","; names as written, with no
 * escapes), summed and sorted the same way, and matched with the drawing in Mermaid's order by the
 * names. The sums decide the order, so they are added as d3 adds them, the last child first: with
 * decimals, another order gives another sum. Each part must also lie inside the section it is
 * written in; when the names or the places are not those drawn, the treemap is not read. A section
 * with nothing in it is drawn as a leaf.
 *
 * Parts: a "section" per section, holding its children, and a "leaf" per leaf, in the order
 * written. A section is named by the name written (its label is often cut), a leaf by its label.
 * They are not numbered. Items cannot be used.
 */

import { boxer, drawnText, keyOf, ownElements, partsMap, quoted, unasked, type Box, type DiagramMap, type Part, type Why } from './common.js';
import { entities, sourceLines } from './drawn.js';

export interface Row {
  name: string;
  /** Its place among the rows written, from 0. */
  order: number;
  /** The line of the source it is written on, from 1. */
  line: number;
  /** Whether it is written with a value (a section with nothing in it is drawn as a leaf, with none). */
  valued: boolean;
  own: number;
  value: number;
  children: Row[];
  parent: Row | null;
}

/** The tree a treemap's source writes, sorted as Mermaid sorts it, or `null` when it cannot be read. */
export function treemapWritten(source: string, why: Why = unasked): Row[] | null {
  const body = sourceLines(source, /^treemap(?:-beta)?\b/, { descriptions: true });
  if (!body) return null;
  const roots: Row[] = [];
  const open: { row: Row; indent: number }[] = [];
  let order = 0;
  for (const { text, line } of body) {
    if (text.trim() === '' || /^\s*(title|accTitle|accDescr|classDef)\b/.test(text)) continue;
    // A name in quotes, then maybe its value after ":" or "," (digits, with "." and ","), then maybe its class.
    const m = /^(\s*)(?:"([^"]*)"|'([^']*)')\s*(?:[:,]\s*([\d.,][\d_.,]*)\s*)?(?::::\s*[\w-]+\s*)?$/.exec(text);
    if (!m) return why(`line ${line} of the source is not read as a section or a leaf (a name in quotes, then ": " and a number for a leaf)`);
    const indent = (m[1] as string).length;
    const leaf = m[4] !== undefined;
    const own = leaf ? parseFloat((m[4] as string).replace(/,/g, '')) : 0;
    if (Number.isNaN(own)) return why(`the value on line ${line} of the source is not a number`);
    const row: Row = { name: entities(m[2] ?? m[3] ?? '').replace(/\s+/g, ' ').trim(), order: order++, line, valued: leaf, own, value: 0, children: [], parent: null };
    while (open.length > 0 && (open[open.length - 1] as { indent: number }).indent >= indent) open.pop();
    const top = open[open.length - 1];
    if (top) {
      row.parent = top.row;
      top.row.children.push(row);
    } else roots.push(row);
    if (!leaf) open.push({ row, indent });
  }
  // Values summed up the tree, each section from its last child to its first, as d3 adds them;
  // children sorted largest first, keeping the order written for equal values, as d3 does.
  const sum = (r: Row): number => {
    let total = r.own;
    for (let k = r.children.length - 1; k >= 0; k--) total += sum(r.children[k] as Row);
    return (r.value = total);
  };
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

/** True when a box lies in another, give or take a unit. */
const within = (inner: Box, outer: Box): boolean => inner.x0 >= outer.x0 - 1 && inner.y0 >= outer.y0 - 1 && inner.x1 <= outer.x1 + 1 && inner.y1 <= outer.y1 + 1;

export function readTreemap(svg: SVGSVGElement, written: Row[] | null, why: Why = unasked): DiagramMap | null {
  const allSections = ownElements<SVGGElement>(svg, 'g.treemapContainer > g.treemapSection');
  const leafGroups = ownElements<SVGGElement>(svg, 'g.treemapContainer > g.treemapLeafGroup');
  const roots = written;
  if (!roots || allSections.length + leafGroups.length === 0) return null;

  // Mermaid's order: the sections breadth first, the leaves depth first.
  const sections: Row[] = [];
  for (let level = roots.filter((r) => r.children.length > 0); level.length > 0; level = level.flatMap((r) => r.children.filter((c) => c.children.length > 0))) sections.push(...level);
  const leaves: Row[] = [];
  const walk = (r: Row) => (r.children.length === 0 ? leaves.push(r) : r.children.forEach(walk));
  roots.forEach(walk);
  // Before Mermaid 13 the first section is a root of its own, drawn hidden.
  const sectionGroups = allSections.length === sections.length + 1 ? allSections.slice(1) : allSections;
  if (sections.length !== sectionGroups.length || leaves.length !== leafGroups.length) return why(`the source writes ${sections.length} sections and ${leaves.length} leaves, and Mermaid drew ${sectionGroups.length} and ${leafGroups.length}`);
  const label = (g: SVGGElement, cls: string) => drawnText(g.querySelector(`:scope > text.${cls}`));
  for (const [k, r] of sections.entries()) {
    const drawn = label(sectionGroups[k] as SVGGElement, 'treemapSectionLabel');
    if (!cutFrom(drawn, r.name)) return why(`the section ${quoted(r.name)} of the source is drawn where Mermaid shows ${quoted(drawn)}`);
  }
  for (const [k, r] of leaves.entries()) {
    const g = leafGroups[k] as SVGGElement;
    const drawn = label(g, 'treemapLabel');
    // Mermaid 13 draws no label in a leaf too small for one; its data-id ends in the name.
    if (g.querySelector(':scope > text.treemapLabel') === null && /^node:(?:.*\/)?/.test(g.getAttribute('data-id') ?? '') && (g.getAttribute('data-id') ?? '').endsWith(r.name)) continue;
    if (drawn !== r.name) return why(`the leaf ${quoted(r.name)} of the source is drawn where Mermaid shows ${quoted(drawn)}`);
  }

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
  const boxOf = new Map<Row, Box>();
  for (const r of inOrder) {
    const rect = (drawn.get(r) as { rect: SVGRectElement | null }).rect;
    if (!rect) return null;
    boxOf.set(r, box(rect));
  }
  const parts: Part[] = [];
  for (const r of inOrder) {
    const d = drawn.get(r) as { g: SVGGElement; rect: SVGRectElement; leaf: boolean };
    const b = boxOf.get(r) as Box;
    // Two sections whose labels are cut to the same text are told apart only by where their parts are.
    if (r.parent && !within(b, boxOf.get(r.parent) as Box)) return why(`${quoted(r.name)} is not drawn inside ${quoted(r.parent.name)}, the section the source writes it in`);
    parts.push({
      key: keyOfRow.get(r) as string, role: d.leaf ? 'leaf' : 'section', id: null, text: r.name || null, number: null, place: false,
      element: d.rect, box: b, outline: [d.rect], with: [d.g], within: r.parent ? [keyOfRow.get(r.parent) as string] : [],
    });
  }
  return partsMap(parts, { containers: new Set(['section']) });
}
