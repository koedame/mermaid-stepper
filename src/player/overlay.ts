import type { Box, DiagramEdge, DiagramMap, Point } from '../diagram/read.js';
import { ownElements } from '../diagram/read.js';
import type { Direction, Mark, Script } from '../script/types.js';
import type { ItemState, Notes, World } from '../script/timeline.js';
import type { Busy, Move, StepPlan } from './plan.js';
import { ARRIVE, DEPART, declaredLook } from './plan.js';
import { centre, clamp01, ease, edgeBetween, lengthOf, pathBetween, pointAt, shift } from './geometry.js';
import { show, svgEl, toneVar } from './svg.js';

const ITEM_HEIGHT = 24;
const MARK_TEXT: Record<Mark, string> = { ok: '✓', ng: '×', wait: '…' };

/** What the overlay draws from: the script played out, and where Mermaid put things. */
export interface Scene {
  script: Script;
  worlds: World[];
  notes: Notes;
  plans: StepPlan[];
  busy: Busy[];
  map: DiagramMap;
  itemWidth: number;
}

interface NodeParts {
  track: SVGRectElement;
  fill: SVGRectElement;
  note: SVGTextElement;
  flag: SVGGElement;
  flagText: SVGTextElement;
}

interface ItemParts {
  g: SVGGElement;
  rect: SVGRectElement;
  label: SVGTextElement;
  mark: SVGGElement;
  markText: SVGTextElement;
}

type PoolKind = 'line' | 'arrow' | 'alt' | 'x';

/**
 * The layer drawn over Mermaid's SVG: items, marks, bars, notes, and the lit-up nodes and
 * edges. It is one `<g>` added at the end of the `svg`; Mermaid's own elements are only
 * styled through a `<style>` inside it, so removing the `<g>` puts everything back.
 */
export class Overlay {
  readonly group: SVGGElement;
  private readonly style: SVGStyleElement;
  private readonly defs: SVGDefsElement;
  private readonly layers: Record<'links' | 'cells' | 'dyn' | 'items' | 'flags' | 'badges', SVGGElement>;
  private readonly nodeParts = new Map<string, NodeParts>();
  private readonly itemParts = new Map<string, ItemParts>();
  private readonly pools: Record<PoolKind, SVGElement[]> = { line: [], arrow: [], alt: [], x: [] };
  private readonly used: Record<PoolKind, number> = { line: 0, arrow: 0, alt: 0, x: 0 };
  private readonly tonedMarkers = new Map<string, string>();
  private styleText = '';
  private scene: Scene;
  private readonly boxes: Map<string, Box>;
  private readonly edges: DiagramEdge[];
  private readonly caps = new Map<string, number>();
  private readonly direction: Direction;

  /**
   * `scope` is a selector for the player's own wrapper around the SVG. The highlight rules are
   * limited to it rather than to the SVG's id, which two drawings on one page can share.
   */
  constructor(private readonly svg: SVGSVGElement, scene: Scene, private readonly scope: string) {
    this.scene = scene;
    this.boxes = new Map([...scene.map.nodes].map(([id, n]) => [id, n as Box]));
    this.edges = scene.map.edges;
    this.direction = scene.script.direction;
    for (const c of scene.script.caps) this.caps.set(c.node, c.value);
    this.group = svgEl('g', { class: 'ms-overlay' });
    this.style = svgEl('style', {}, this.group);
    this.defs = svgEl('defs', {}, this.group);
    this.layers = {
      links: svgEl('g', {}, this.group),
      cells: svgEl('g', {}, this.group),
      dyn: svgEl('g', {}, this.group),
      items: svgEl('g', {}, this.group),
      flags: svgEl('g', {}, this.group),
      badges: svgEl('g', {}, this.group),
    };
    for (const [id, box] of this.boxes) {
      const cap = this.caps.get(id) ?? 0;
      for (let k = 0; k < cap; k++) {
        const [x, y] = this.slot(id, k, cap);
        const w = scene.itemWidth;
        svgEl('rect', { class: 'ms-cell', x: x - w / 2, y: y - ITEM_HEIGHT / 2, width: w, height: ITEM_HEIGHT, rx: 6 }, this.layers.cells);
      }
      const width = Math.max(0, box.x1 - box.x0 - 20);
      const track = svgEl('rect', { class: 'ms-track', x: box.x0 + 10, y: box.y1 - 8, width, height: 4, rx: 2, display: 'none' }, this.layers.dyn);
      const fill = svgEl('rect', { class: 'ms-fill', x: box.x0 + 10, y: box.y1 - 8, width: 0, height: 4, rx: 2, display: 'none' }, this.layers.dyn);
      const note = svgEl('text', { class: 'ms-note', 'data-ms-note': id, x: (box.x0 + box.x1) / 2, y: box.y1 + 16, 'text-anchor': 'middle' }, this.layers.dyn);
      const flag = svgEl('g', { class: 'ms-flag', 'data-ms-flag': id, transform: `translate(${box.x1 - 2},${box.y0 + 2})`, display: 'none' }, this.layers.flags);
      svgEl('circle', { r: 11 }, flag);
      const flagText = svgEl('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, flag);
      this.nodeParts.set(id, { track, fill, note, flag, flagText });
    }
    this.createItems();
    svg.appendChild(this.group);
  }

  /** Replaces the played-out script (after steps are pushed). The layout stays. */
  setScene(scene: Scene): void {
    this.scene = scene;
    this.createItems();
  }

  /**
   * Creates the element of every item in the order the script names them, so items that
   * overlap are stacked the same way however the picture was reached.
   */
  private createItems(): void {
    const { script } = this.scene;
    for (const d of script.items) this.itemEl(d.id);
    for (const step of script.steps) {
      for (const e of step.events) {
        if ('item' in e) this.itemEl(e.item);
        if (e.type === 'copy') this.itemEl(e.as);
      }
    }
  }

  /** The box that holds everything the overlay may draw, in SVG coordinates. */
  extent(): Box {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const grow = (x: number, y: number) => {
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    };
    const most = new Map<string, number>();
    for (const w of this.scene.worlds) for (const [node, q] of w.queues) most.set(node, Math.max(most.get(node) ?? 0, q.length));
    const widest = Math.max(this.scene.itemWidth, ...this.scene.script.items.map((d) => d.width ?? 0));
    const texts = this.noteTexts();
    for (const [id, box] of this.boxes) {
      grow(box.x0, box.y0);
      grow(box.x1, box.y1 + 22);
      const parts = this.nodeParts.get(id);
      const values = texts.get(id);
      if (parts && values) {
        // Notes are centred under their node and can be wider than it.
        const shown = parts.note.textContent;
        let widest = 0;
        for (const v of values) {
          parts.note.textContent = v;
          widest = Math.max(widest, parts.note.getComputedTextLength());
        }
        parts.note.textContent = shown;
        const cx = (box.x0 + box.x1) / 2;
        grow(cx - widest / 2 - 4, box.y1);
        grow(cx + widest / 2 + 4, box.y1);
      }
      const n = Math.max(this.caps.get(id) ?? 0, most.get(id) ?? 0);
      for (let k = 0; k < n; k++) {
        const [x, y] = this.slot(id, k, n);
        grow(x - widest / 2, y - ITEM_HEIGHT / 2 - 10);
        grow(x + widest / 2 + 10, y + ITEM_HEIGHT / 2);
      }
    }
    return { x0, y0, x1, y1 };
  }

  /** Every text that may show under each node: notes and the labels of bars. */
  private noteTexts(): Map<string, Set<string>> {
    const texts = this.scene.notes.texts();
    for (const b of this.scene.busy) {
      if (b.label === '') continue;
      const set = texts.get(b.node) ?? new Set<string>();
      set.add(b.label);
      texts.set(b.node, set);
    }
    return texts;
  }

  setVisible(visible: boolean): void {
    this.group.style.display = visible ? '' : 'none';
    if (!visible) this.setHighlight('');
  }

  remove(): void {
    this.group.remove();
  }

  /** Where an item sits on a node: above it in a left-right diagram, to its right in a top-down one. Index 0 is the front. */
  private slot(node: string, index: number, count: number): Point {
    const box = this.boxes.get(node) as Box;
    const [cx, cy] = centre(box);
    const m = this.caps.get(node) || count;
    const off = (m - 1) / 2 - Math.min(index, m - 1);
    const w = this.scene.itemWidth;
    if (this.direction === 'TB' || this.direction === 'BT') {
      return [box.x1 + w / 2 + 8, cy + (this.direction === 'BT' ? -off : off) * (ITEM_HEIGHT + 4)];
    }
    return [cx + (this.direction === 'RL' ? -off : off) * (w + 4), box.y0 - ITEM_HEIGHT / 2 - 6];
  }

  private itemPos(world: World, id: string): Point {
    const s = world.items.get(id) as ItemState;
    const q = world.queues.get(s.node) ?? [];
    return this.slot(s.node, q.indexOf(id), q.length);
  }

  private path(a: string, b: string): Point[] {
    return pathBetween(this.edges, this.boxes, a, b);
  }

  /**
   * The way an item travels from `p0` on node `a` to `p1` on node `b`, keeping its height.
   * With `via` it goes to that node and turns back; `touchAt` is when it reaches it.
   */
  private route(a: string, b: string, via: string | null, p0: Point, p1: Point): { points: Point[]; touchAt: number } {
    const sub = (p: Point, q: Point): Point => [p[0] - q[0], p[1] - q[1]];
    if (via) {
      const go = this.path(a, via);
      const o0 = sub(p0, go[0] as Point);
      const turn: Point = this.direction === 'TB' || this.direction === 'BT' ? [o0[0], 0] : [0, o0[1]];
      const out = shift(go, o0, turn);
      const back = b === a ? shift(go.slice().reverse(), turn, sub(p1, go[0] as Point)).slice(1) : [p1];
      const points = out.concat(back);
      return { points, touchAt: lengthOf(out) / (lengthOf(points) || 1) };
    }
    if (a === b) return { points: [p0, p1], touchAt: 1 };
    const path = this.path(a, b);
    return { points: shift(path, sub(p0, path[0] as Point), sub(p1, path[path.length - 1] as Point)), touchAt: 1 };
  }

  private take(kind: PoolKind): SVGElement {
    const pool = this.pools[kind];
    if (this.used[kind] >= pool.length) {
      if (kind === 'line') pool.push(svgEl('path', { class: 'ms-line-on' }, this.layers.links));
      else if (kind === 'arrow') pool.push(svgEl('polygon', { class: 'ms-arrow', points: '0,0 -11,-5.5 -11,5.5' }, this.layers.links));
      else if (kind === 'alt') pool.push(svgEl('path', { class: 'ms-line-alt' }, this.layers.links));
      else {
        const x = svgEl('text', { class: 'ms-x', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, this.layers.flags);
        x.textContent = '×';
        pool.push(x);
      }
    }
    const el = pool[this.used[kind]++] as SVGElement;
    show(el, true);
    return el;
  }

  private putX(p: Point, bad: boolean): void {
    const x = this.take('x');
    x.setAttribute('x', String(p[0]));
    x.setAttribute('y', String(p[1]));
    x.classList.toggle('ms-bad', bad);
  }

  private itemEl(id: string): ItemParts {
    const found = this.itemParts.get(id);
    if (found) return found;
    const g = svgEl('g', { class: 'ms-item', 'data-ms-item': id, display: 'none' }, this.layers.items);
    const rect = svgEl('rect', { y: -ITEM_HEIGHT / 2, height: ITEM_HEIGHT, rx: 6 }, g);
    const label = svgEl('text', { class: 'ms-label', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g);
    const mark = svgEl('g', { class: 'ms-mark', display: 'none' }, g);
    svgEl('circle', { r: 8 }, mark);
    const markText = svgEl('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, mark);
    const parts = { g, rect, label, mark, markText };
    this.itemParts.set(id, parts);
    return parts;
  }

  /**
   * A copy of an arrowhead in an item's tone. `flip` points it the other way, for travel against
   * the edge. `null` when the arrowhead is not in the drawing (the edge then keeps its own).
   */
  private toneMarker(id: string | null, tone: number, flip = false): string | null {
    if (!id) return 'none';
    const key = `${id}-ms${tone}${flip ? 'r' : ''}`;
    const known = this.tonedMarkers.get(key);
    if (known) return known;
    // Only an arrowhead Mermaid defined itself, never one inside a label.
    const source = ownElements<SVGMarkerElement>(this.svg, 'marker').find((m) => m.id === id);
    if (!source) return null;
    const copy = source.cloneNode(true) as SVGMarkerElement;
    copy.id = key;
    if (flip) copy.setAttribute('orient', 'auto-start-reverse');
    const vb = (copy.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
    const K = 1.4;
    if (vb.length === 4 && vb.every(Number.isFinite)) {
      const refX = Number(copy.getAttribute('refX')) || 0;
      const tip = /End/.test(id) ? (vb[0] as number) + (vb[2] as number) : (vb[0] as number);
      copy.setAttribute('refX', String(tip - (tip - refX) / K));
      copy.setAttribute('markerWidth', String((Number(copy.getAttribute('markerWidth')) || 8) * K));
      copy.setAttribute('markerHeight', String((Number(copy.getAttribute('markerHeight')) || 8) * K));
    }
    for (const child of Array.from(copy.querySelectorAll<SVGElement>('*'))) {
      child.style.setProperty('fill', toneVar(tone), 'important');
      child.style.setProperty('stroke', toneVar(tone), 'important');
    }
    this.defs.appendChild(copy);
    const url = `url(#${CSS.escape(key)})`;
    this.tonedMarkers.set(key, url);
    return url;
  }

  private setHighlight(css: string): void {
    if (css === this.styleText) return;
    this.styleText = css;
    this.style.textContent = css;
  }

  /** Draws the picture for step `step` (0 is before the first step) at progress `t`. */
  draw(step: number, t: number, overview: number | null = null): void {
    const { worlds, plans, busy, script } = this.scene;
    const plan = step > 0 ? plans[step - 1] ?? null : null;
    const before = worlds[Math.max(0, step - 1)] as World;
    const after = worlds[step] as World;
    const arrived = t >= ARRIVE;
    const depart = plan ? plan.depart : DEPART;
    const e = ease(clamp01((t - depart) / (ARRIVE - depart)));
    const decided = t >= depart;
    for (const k of Object.keys(this.used) as PoolKind[]) {
      for (const el of this.pools[k]) show(el, false);
      this.used[k] = 0;
    }

    // The moment an item reaches the node it turns back at: marks and changes show from then.
    const touched = new Map<string, boolean>();
    if (plan) {
      for (const m of plan.moves) {
        if (!m.via) continue;
        const p0 = before.items.has(m.item) ? this.itemPos(before, m.item) : this.slot(m.from, 0, 1);
        const touchAt = this.route(m.from, m.to, m.via, p0, this.itemPos(after, m.item)).touchAt;
        touched.set(m.via, e >= touchAt - 0.02);
      }
    }

    const rules: string[] = [];
    const tone = plan ? plan.tone : 1;
    for (const [id, parts] of this.nodeParts) {
      const node = this.scene.map.nodes.get(id);
      if (node?.element.id && plan?.active.includes(id)) {
        const n = `${this.scope} #${CSS.escape(node.element.id)}`;
        const shapes = ['> rect', '> polygon', '> circle', '> ellipse', '> path', '.label-container', '.label-container > path'].map((s) => `${n} ${s}`).join(', ');
        rules.push(`${shapes} { stroke: ${toneVar(tone)} !important; stroke-width: 2.5px !important; fill: color-mix(in srgb, ${toneVar(tone)} 12%, var(--ms-surface)) !important; }`);
      }
      const bar = step > 0 ? busy.find((b) => b.node === id && step >= b.start && step < b.start + b.count) : undefined;
      const working = !!bar && !(step === bar.start + bar.count - 1 && t >= 1);
      show(parts.track, working);
      show(parts.fill, working);
      parts.fill.setAttribute('style', `--ms-tone: ${toneVar(tone)}`);
      if (bar && working) {
        const full = Number(parts.track.getAttribute('width'));
        parts.fill.setAttribute('width', String(full * clamp01((step - bar.start + Math.min(1, t / ARRIVE)) / bar.count)));
      }
      const label = working && bar?.label ? bar.label : this.scene.notes.at(id, arrived ? step : Math.max(0, step - 1)) ?? '';
      parts.note.textContent = label;
      parts.note.setAttribute('class', working && bar?.label ? 'ms-note ms-working' : 'ms-note');
      parts.note.setAttribute('style', `--ms-tone: ${toneVar(tone)}`);
      const flag = plan?.flags.get(id);
      show(parts.flag, !!flag && (touched.has(id) ? touched.get(id) === true : arrived));
      if (flag) {
        parts.flag.setAttribute('class', `ms-flag ms-${flag}`);
        parts.flagText.textContent = MARK_TEXT[flag];
      }
    }

    if (plan) {
      for (const m of plan.moves) {
        if (m.copy) continue;
        const itemTone = (after.items.get(m.item) ?? before.items.get(m.item))?.tone ?? 1;
        const target = m.via ?? m.to;
        const consider = m.not.length > 0 && !decided;
        const lit = this.lightEdge(rules, m.from, target, itemTone, consider ? 'consider' : 'on', !m.via);
        if (!lit) {
          const way = this.path(m.from, target);
          if (consider) {
            const el = this.take('alt');
            el.setAttribute('d', pathData(way));
            el.setAttribute('style', `--ms-tone: ${toneVar(itemTone)}`);
            el.classList.add('ms-consider');
          } else {
            const el = this.take('line');
            el.setAttribute('d', pathData(way));
            el.setAttribute('style', `--ms-tone: ${toneVar(itemTone)}`);
            if (!m.via) {
              const head = this.take('arrow');
              head.setAttribute('style', `--ms-tone: ${toneVar(itemTone)}`);
              head.setAttribute('transform', arrowTransform(way));
            }
          }
        }
        this.drawUntaken(rules, m, itemTone, decided);
      }
    }
    this.setHighlight(rules.join('\n'));

    for (const parts of this.itemParts.values()) show(parts.g, false);
    const ids = new Set([...before.items.keys(), ...after.items.keys()]);
    for (const id of ids) {
      const was = before.items.get(id);
      const now = after.items.get(id);
      const touch = plan?.touches.get(id);
      let pos: Point;
      let opacity = 1;
      let look: ItemState;
      if (now) {
        const p1 = this.itemPos(after, id);
        const via = touch?.via ?? null;
        if (was) {
          const p0 = this.itemPos(before, id);
          pos = was.node !== now.node || via
            ? pointAt(this.route(was.node, now.node, via, p0, p1).points, e)
            : [p0[0] + (p1[0] - p0[0]) * e, p0[1] + (p1[1] - p0[1]) * e];
          look = (via ? touched.get(via) === true : arrived) ? now : was;
        } else {
          look = via && touched.get(via) !== true ? declaredLook(script, id) : now;
          const copyOf = touch?.copyOf ? before.items.get(touch.copyOf) : undefined;
          if (touch?.copyOf && copyOf) {
            pos = pointAt([this.itemPos(before, touch.copyOf), p1], e);
            opacity = clamp01(t / 0.08);
          } else if (touch?.spawnAt && (touch.spawnAt !== now.node || via)) {
            pos = pointAt(this.route(touch.spawnAt, now.node, via, this.slot(touch.spawnAt, 0, 1), p1).points, e);
            opacity = clamp01(t / 0.08);
          } else {
            pos = p1;
            opacity = clamp01((t - DEPART) / 0.2);
          }
        }
      } else {
        const gone = was as ItemState;
        pos = this.itemPos(before, id);
        look = gone;
        opacity = 1 - clamp01((t - 0.5) / 0.25);
        if (touch?.drop && t >= 0.5) this.putX(pos, true);
      }
      const parts = this.itemEl(id);
      const w = look.width ?? this.scene.itemWidth;
      show(parts.g, opacity > 0);
      parts.g.setAttribute('style', `--ms-tone: ${toneVar(look.tone)}`);
      parts.g.setAttribute('opacity', String(opacity));
      parts.g.setAttribute('transform', `translate(${pos[0].toFixed(1)},${pos[1].toFixed(1)})`);
      parts.rect.setAttribute('x', String(-w / 2));
      parts.rect.setAttribute('width', String(w));
      parts.label.textContent = look.label;
      show(parts.mark, look.mark !== null && opacity > 0);
      if (look.mark !== null) {
        parts.mark.setAttribute('class', `ms-mark ms-${look.mark}`);
        parts.mark.setAttribute('transform', `translate(${w / 2 - 1},${-ITEM_HEIGHT / 2 + 1})`);
        parts.markText.textContent = MARK_TEXT[look.mark];
      }
    }

    this.layers.badges.replaceChildren();
    if (overview !== null) this.drawBadges(overview);
  }

  /**
   * Lights up Mermaid's own edge between two nodes. Returns `false` when there is no such edge,
   * or it has no id to style it by; the caller then draws its own line.
   */
  private lightEdge(rules: string[], a: string, b: string, tone: number, kind: 'on' | 'consider' | 'alt', oneWay: boolean): boolean {
    const found = edgeBetween(this.edges, a, b);
    if (!found || !found.edge.element.id) return false;
    const { edge, forward } = found;
    const sel = `${this.scope} #${CSS.escape(edge.element.id)}`;
    if (kind === 'alt') {
      rules.push(`${sel} { stroke: var(--ms-muted) !important; stroke-width: 1.5px !important; stroke-dasharray: 5 5 !important; }`);
    } else if (kind === 'consider') {
      rules.push(`${sel} { stroke: ${toneVar(tone)} !important; stroke-width: 2.5px !important; stroke-dasharray: 5 5 !important; }`);
    } else {
      const anyEnd = this.edges.find((x) => x.markerEnd)?.markerEnd ?? null;
      // One-way travel shows a head only at the end it goes to; a round trip keeps the edge's own heads.
      const start = oneWay ? (forward ? 'none' : this.toneMarker(edge.markerEnd ?? anyEnd, tone, true)) : this.toneMarker(edge.markerStart, tone);
      const end = oneWay ? (forward ? this.toneMarker(edge.markerEnd ?? anyEnd, tone) : 'none') : this.toneMarker(edge.markerEnd, tone);
      // Without a toned copy of an arrowhead, the edge keeps the arrowheads it was drawn with.
      const heads = start !== null && end !== null ? ` marker-start: ${start} !important; marker-end: ${end} !important;` : '';
      rules.push(`${sel} { stroke: ${toneVar(tone)} !important; stroke-width: 2.5px !important;${heads} }`);
    }
    return true;
  }

  /** The paths an item did not take: dashed candidates before the choice, then dashed with an ×. */
  private drawUntaken(rules: string[], m: Move, tone: number, decided: boolean): void {
    for (const x of m.not) {
      if (!this.boxes.has(x)) continue;
      const way = this.path(m.from, x);
      if (!this.lightEdge(rules, m.from, x, tone, decided ? 'alt' : 'consider', false)) {
        const el = this.take('alt');
        el.setAttribute('d', pathData(way));
        el.setAttribute('style', `--ms-tone: ${toneVar(tone)}`);
        el.classList.toggle('ms-consider', !decided);
      }
      // The × sits near the fork; the middle of the edge is where Mermaid puts its label.
      if (decided) this.putX(pointAt(way, 0.18), false);
    }
  }

  /** The overview: step numbers of one group placed on the edges they use. */
  private drawBadges(group: number): void {
    const layer = this.layers.badges;
    const circle = (p: Point, text: string) => {
      const g = svgEl('g', { class: 'ms-badge', transform: `translate(${p[0]},${p[1]})` }, layer);
      svgEl('circle', { r: 11 }, g);
      svgEl('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g).textContent = text;
    };
    const byPath = new Map<string, { points: Point[]; numbers: number[] }>();
    const corner = new Map<string, number>();
    this.scene.plans.forEach((plan, index) => {
      if (plan.step.group !== group) return;
      const number = index + 1;
      const moves = plan.moves.filter((m) => !m.copy);
      if (moves.length === 0) {
        const id = plan.active[0];
        const box = id === undefined ? undefined : this.boxes.get(id);
        if (!id || !box) return;
        const c = (corner.get(id) ?? 0) + 1;
        corner.set(id, c);
        circle([box.x0 + 2 + (c - 1) * 24, box.y1 - 2], String(number));
        return;
      }
      for (const m of moves) {
        const ends = [m.from, m.via ?? m.to].sort() as [string, string];
        const key = ends.join('\u0000');
        let entry = byPath.get(key);
        if (!entry) {
          entry = { points: this.path(ends[0], ends[1]), numbers: [] };
          byPath.set(key, entry);
        }
        entry.numbers.push(number);
      }
    });
    for (const { points, numbers } of byPath.values()) {
      if (numbers.length * 26 > lengthOf(points)) {
        const p = pointAt(points, 0.5);
        const g = svgEl('g', { class: 'ms-badge', transform: `translate(${p[0]},${p[1]})` }, layer);
        const rect = svgEl('rect', { y: -11, height: 22, rx: 11 }, g);
        const text = svgEl('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g);
        text.textContent = numbers.join('·');
        const w = text.getComputedTextLength() + 16;
        rect.setAttribute('width', String(w));
        rect.setAttribute('x', String(-w / 2));
      } else {
        numbers.forEach((n, j) => circle(pointAt(points, (j + 1) / (numbers.length + 1)), String(n)));
      }
    }
  }
}

function pathData(points: Point[]): string {
  return 'M' + points.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' L');
}

function arrowTransform(points: Point[]): string {
  const a = points[points.length - 2] as Point;
  const b = points[points.length - 1] as Point;
  return `translate(${b[0]},${b[1]}) rotate(${(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI})`;
}
