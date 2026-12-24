/*
 * Reads a git graph. In Mermaid 13 a branch is g.branch-lane (its line, rect.branchLabelBkg and g.branchLabel), a
 * commit is g.commit-bullet[data-id=<ID>] holding its shapes, and its label and tags in g.commit-labels carry
 * the same data-id. In Mermaid 11.16 to 12.4 (left to right, or top to bottom with `TB:`/`BT:`):
 *
 *   branch   line.branch, then rect.branchLabelBkg and g.branchLabel with its name, in the order
 *            of the branches (their classes number them modulo 8, so the order drawn is used).
 *            A branch is named by its text.
 *   commit   the shapes in g.commit-bullets whose class is "commit <ID> …": a circle; a merge adds
 *            circle.commit-merge; REVERSE a crossing path; HIGHLIGHT two rects; a cherry-pick three
 *            circles and two lines. The ID is the class with the words Mermaid adds taken away
 *            (an ID with spaces is split into several class words). A commit written with no ID
 *            gets "<n>-<7 hex digits>", different at each drawing: it is named by its number only.
 *            Commits come in the order written (from the last, bottom to top with `BT:`), which
 *            with parallelCommits is not the order of their x.
 *   label    g.commit-labels: a <g> (rect.commit-label-bkg, text.commit-label) per commit that
 *            shows one (a cherry-pick shows none), and for each tag polygon.tag-label-bkg,
 *            circle.tag-hole and text.tag-label; matched to commits by text, and tags by place.
 *            Both are hidden with their commit.
 *   arrow    path.arrow in g.commit-arrows, from the middle of the parent to the middle of the
 *            child; its ends are found by geometry. Items follow it.
 *
 * `#n` counts commits, the places items can be on. A commit is drawn only while its branch is.
 */

import { boxer, centre, drawnText, endsOf, keyOf, ownElements, partsMap, pointsAlong, union, type Box, type DiagramEdge, type DiagramMap, type Link, type Part, type Point } from './common.js';

/** The class words Mermaid adds to a commit's shapes, around the commit ID. */
const ADDED = /^(commit|commit\d+|commit-merge|commit-reverse|commit-cherry-pick|commit-highlight\d*|commit-highlight-(outer|inner))$/;
const AUTO_ID = /^\d+-[0-9a-f]{7}$/;

function commitIdOf(el: Element): string | null {
  const words = (el.getAttribute('class') ?? '').split(' ');
  if (words[0] !== 'commit') return null;
  const id = words.filter((w, k) => k > 0 && !ADDED.test(w)).join(' ');
  return id === '' ? null : id;
}

export function readGitGraph(svg: SVGSVGElement): DiagramMap | null {
  const box = boxer(svg);

  // Branches: each line with the label background and the label after it.
  const branches: Part[] = [];
  for (const lane of ownElements<SVGGElement>(svg, 'g.branch-lane')) {
    const line = lane.querySelector<SVGLineElement>(':scope > line.branch');
    if (!line) continue;
    const bkg = lane.querySelector<SVGGraphicsElement>(':scope > rect.branchLabelBkg');
    const name = drawnText(lane.querySelector(':scope > g.branchLabel text'));
    branches.push({ key: keyOf('branch', branches.length + 1), role: 'branch', id: null, text: name || null, number: null, place: false, element: line, box: union((bkg ? [line, bkg] : [line]).map(box)), outline: bkg ? [line, bkg] : [line], with: [lane], within: [] });
  }
  for (const line of branches.length > 0 ? [] : ownElements<SVGLineElement>(svg, 'line.branch')) {
    const with_: SVGGraphicsElement[] = [line];
    for (let e = line.nextElementSibling; e && !(e instanceof SVGLineElement && e.classList.contains('branch')); e = e.nextElementSibling) {
      if (e.classList.contains('branchLabelBkg') || e.classList.contains('branchLabel')) with_.push(e as SVGGraphicsElement);
    }
    const name = drawnText(with_.find((p) => p.classList.contains('branchLabel'))?.querySelector('text'));
    const bkg = with_.find((p) => p.classList.contains('branchLabelBkg'));
    branches.push({ key: keyOf('branch', branches.length + 1), role: 'branch', id: null, text: name || null, number: null, place: false, element: line, box: union((bkg ? [line, bkg] : [line]).map(box)), outline: bkg ? [line, bkg] : [line], with: with_, within: [] });
  }
  const upright = branches.length > 0 && branches.every((b) => { const l = box(b.element); return l.x1 - l.x0 < 1; });
  /** The middle of a branch's line, across it: its y, or its x when the graph is upright. */
  const across = (b: Part): number => { const l = box(b.element); return upright ? (l.x0 + l.x1) / 2 : (l.y0 + l.y1) / 2; };

  // Commits: the shapes with the same ID, in the order drawn.
  const commits: Part[] = [];
  const byId = new Map<string, Part>();
  const drawn = ownElements<SVGGElement>(svg, 'g.commit-bullet[data-id]');
  for (const g of drawn) {
    const id = g.getAttribute('data-id') ?? '';
    const shape = g.querySelector<SVGGraphicsElement>(':scope > .commit');
    if (id === '' || !shape || byId.has(id)) continue;
    const c: Part = { key: '', role: 'commit', id: AUTO_ID.test(id) ? null : id, text: null, number: 0, place: true, element: shape, box: box(shape), outline: [shape], with: [g], within: [] };
    byId.set(id, c);
    commits.push(c);
  }
  const bullets = drawn.length > 0 ? null : ownElements<SVGGElement>(svg, 'g.commit-bullets').find((g) => g.childElementCount > 0);
  if (!bullets && drawn.length === 0) return null;
  for (const s of bullets ? (Array.from(bullets.children) as SVGGraphicsElement[]) : []) {
    const id = commitIdOf(s);
    if (id === null) continue;
    let c = byId.get(id);
    if (!c) {
      c = { key: '', role: 'commit', id: AUTO_ID.test(id) ? null : id, text: null, number: 0, place: true, element: s, box: box(s), outline: [s], with: [], within: [] };
      byId.set(id, c);
      commits.push(c);
    }
    c.with.push(s);
  }
  if (commits.length === 0) return null;
  // The middle of a commit: of its first shape (the outer circle or rect).
  const middle = new Map<Part, Point>(commits.map((c) => [c, centre(c.box)]));
  // Bottom to top (`BT:`), Mermaid draws the commits last first: the arrows, from parent to child, go up.
  const arrows = ownElements<SVGGElement>(svg, 'g.commit-arrows')[0];
  const paths = arrows ? Array.from(arrows.querySelectorAll<SVGPathElement>('path.arrow')) : [];
  const ends = paths.map((a) => endsOf(svg, a));
  const rise = ends.reduce((sum, [s, e]) => sum + (s && e ? Math.sign(e[1] - s[1]) : 0), 0);
  if (upright && rise < 0) commits.reverse();
  commits.forEach((c, k) => {
    c.number = k + 1;
    c.key = keyOf('commit', k + 1);
    const m = middle.get(c) as Point;
    let best: Part | null = null;
    let bestD = Infinity;
    for (const b of branches) {
      const d = Math.abs(across(b) - (upright ? m[0] : m[1]));
      if (d < bestD) { bestD = d; best = b; }
    }
    if (best && bestD < 5) c.within = [best.key];
  });

  // Labels and tags, hidden with their commits.
  const labels = ownElements<SVGGElement>(svg, 'g.commit-labels').find((g) => g.childElementCount > 0);
  const nearest = (b: Box): Part | null => {
    const [x, y] = centre(b);
    let best: Part | null = null;
    let bestD = Infinity;
    for (const c of commits) {
      const m = middle.get(c) as Point;
      const d = upright ? Math.abs(m[1] - y) : Math.abs(m[0] - x);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  };
  if (labels) {
    let tag: SVGGraphicsElement[] = [];
    const closeTag = () => {
      if (tag.length === 0) return;
      nearest(union(tag.map(box)))?.with.push(...tag);
      tag = [];
    };
    for (const e of Array.from(labels.children) as SVGGraphicsElement[]) {
      const own = byId.get(e.getAttribute('data-id') ?? '');
      if (own && drawn.length > 0) {
        const text = drawnText(e.querySelector('text.commit-label'));
        if (text !== '' && !e.classList.contains('tag-label')) own.text = AUTO_ID.test(text) ? null : text;
        own.with.push(e);
        continue;
      }
      if (e.classList.contains('tag-label-bkg')) closeTag();
      if (e.classList.contains('tag-label-bkg') || e.classList.contains('tag-hole') || e.classList.contains('tag-label')) {
        tag.push(e);
        if (e.classList.contains('tag-label')) closeTag();
        continue;
      }
      const text = drawnText(e.querySelector('text.commit-label'));
      if (text === '') continue;
      const c = byId.get(text) ?? nearest(box(e));
      if (!c) continue;
      // The label of a commit written with no ID is an ID made at random, different at each drawing: not a text to name it by.
      c.text = AUTO_ID.test(text) ? null : text;
      c.with.push(e);
    }
    closeTag();
  }

  // Arrows: from the commit at the start of each to the one at its end. The commits are put in the
  // cells of a grid, so that each end looks only at the commits around it.
  const NEAR = 12;
  const cell = (v: number) => Math.floor(v / NEAR);
  const grid = new Map<string, Part[]>();
  for (const c of commits) {
    const [x, y] = middle.get(c) as Point;
    const k = `${cell(x)},${cell(y)}`;
    grid.set(k, [...(grid.get(k) ?? []), c]);
  }
  const at = (p: Point): Part | null => {
    let best: Part | null = null;
    let bestD = Infinity;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const c of grid.get(`${cell(p[0]) + i},${cell(p[1]) + j}`) ?? []) {
          const m = middle.get(c) as Point;
          const d = Math.hypot(m[0] - p[0], m[1] - p[1]);
          if (d < bestD) { bestD = d; best = c; }
        }
      }
    }
    return bestD < NEAR ? best : null;
  };
  const edges: DiagramEdge[] = [];
  const links: Link[] = [];
  let unmatched = 0;
  for (const [k, a] of paths.entries()) {
    const [start, end] = ends[k] as [Point, Point] | [null, null];
    const from = start ? at(start) : null;
    const to = end ? at(end) : null;
    if (!from || !to) {
      unmatched++;
      continue;
    }
    const points = pointsAlong(svg, a, 24, paths.length);
    edges.push({ from: from.key, to: to.key, get points() { return points(); }, box: box(a), element: a, markerStart: null, markerEnd: null });
    links.push({ from: from.key, to: to.key, with: [a] });
  }
  const map = partsMap([...branches, ...commits], { edges, links, containers: new Set(['branch']) });
  map.unmatched = unmatched;
  return map;
}
