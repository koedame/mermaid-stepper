import type { DiagramMap, Part } from '../diagram/read.js';
import { hasSize, readDiagram } from '../diagram/read.js';
import type { Effect, Options, Script, ScriptError, ScriptEvent, Step } from '../script/types.js';
import { LIMITS } from '../script/types.js';
import type { World } from '../script/timeline.js';
import { Notes, TimelinePlayer } from '../script/timeline.js';
import { isError, parseEvent } from '../script/event.js';
import { syntaxOf } from '../script/kinds.js';
import { isGraphKind } from '../diagram/kinds/graph.js';
import { cut, namedParts, partName, resolveParts, structureOf, tooManyNamed } from './resolve.js';
import { dropUnavailableNumbers, sortErrors } from '../script/parse.js';
import { Budget } from '../script/budget.js';
import { toNumber } from '../script/options.js';
import { diagramColors, pageIsDark, type NodeColors } from './colors.js';
import { ACTIVE_PARTS, fillLegend } from './legend.js';
import { Overlay, type Scene } from './overlay.js';
import type { Busy, StepPlan } from './plan.js';
import { addEffects, ARRIVE, DEPART, Planner, usedEffects } from './plan.js';
import { mixDrawings, mixValue, valueSourceOf } from '../diagram/values.js';
import { Frames, valuesKey, type Frame, type Redraw } from './frames.js';
import { edgeBetween } from './geometry.js';
import { htmlEl, pageToneVar } from './svg.js';
import { ensureStyles } from './styles.js';
import { internalError, listMistakes, showStaticErrors, unreadableDiagram, type Phase } from '../report.js';

export type View = 'anim' | 'mermaid' | 'overview';

export interface PlayerState {
  step: number;
  t: number;
  total: number;
  playing: boolean;
  view: View;
  /** The group shown in the overview, or `null` outside it. */
  group: number | null;
}

/** A step added from code. Its strings are shown as text. */
export interface PushStep {
  name: string;
  caption?: string;
  do: string[];
  /** A number, or a decimal written as text. */
  dur?: number | string;
  beat?: string;
}

const EVENT = {
  ready: 'mermaid-stepper:ready',
  step: 'mermaid-stepper:step',
  error: 'mermaid-stepper:error',
} as const;

const SVG_ATTRS = ['viewBox', 'width', 'height', 'style', 'role', 'aria-label'] as const;
/** Added to the label of a diagram that hides parts. */
const HIDDEN_PARTS = 'Some parts appear in later steps; the Mermaid view shows the whole diagram.';
/** Added to the label of a diagram whose view moves to parts of it. */
const VALUES = 'The values of some parts change in some steps; the Mermaid view shows the first values.';

const NO_REDRAW = 'it needs Mermaid to draw the diagram again, and this page gave no way to call it (use install(mermaid), or have window.mermaid)';

const ZOOMS = 'The view moves to parts of the diagram in some steps; the Mermaid view shows the whole diagram.';
/** How many parts a sentence read out names before it says how many more there are, and how long a name it reads. */
const SAID_PARTS = 5;
const SAID_NAME = 40;
const PAD = 12;
/** How many mistakes `push` adds to the list; after them, one entry says that later ones are not listed. @internal */
export const PUSH_MISTAKES = 100;

function easeValue(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}
/**
 * The shortest a step lasts while the diagram plays by itself, its movement and the pause after
 * it together, whatever `@dur`, `speed`, `stepMs` and `holdMs` say: a diagram cannot flash.
 * @internal
 */
export const MIN_PLAYED_STEP_MS = 200;

/**
 * Numbers the players, so that each one's highlight rules apply to its own wrapper only. The count
 * is kept on the global object, so that two copies of the library on one page (a script file and
 * a module, say) never give two players the same number.
 */
const PLAYER_COUNT = Symbol.for('mermaid-stepper.player-count');
function nextPlayerNumber(): number {
  const shared = globalThis as unknown as Record<symbol, { n: number } | undefined>;
  const count = (shared[PLAYER_COUNT] ??= { n: 0 });
  return ++count.n;
}
/** Said once a page: a drawing without a viewBox cannot be widened to hold the items beside its outer nodes. */
let warnedViewBox = false;
/** Said once a page: a drawing without a viewBox cannot be zoomed. */
let warnedZoom = false;

const reducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Plays one scripted diagram: draws the overlay for (step, progress), runs the controls, and
 * answers the per-diagram API. The picture depends only on (step, progress).
 */
export class Player {
  readonly element: HTMLElement;
  private readonly svg: SVGSVGElement;
  private readonly options: Options;
  private script: Script;
  private worlds: World[] = [];
  private notes = new Notes();
  private plans: StepPlan[] = [];
  private busy: Busy[] = [];
  /** The script played out so far; a step pushed is played onto it, and the steps before it are not played again. */
  private timeline!: TimelinePlayer;
  private planner = new Planner();
  /** What the legend is made from: the effects the script uses. */
  private effects = new Set<Effect>();
  /** True when a step pushed has brought an effect the legend does not show yet. */
  private legendStale = false;
  private map: DiagramMap;
  /** The source Mermaid drew the diagram from, which some kinds are read with. */
  private readonly source: string;
  private drawnSource: string;
  private base: Map<string, string | null>;
  private frames: Frames | null = null;
  private shownFrame: Frame | null = null;
  private mixed = false;
  private liveShape = '';
  private loadedFrames = new Set<string>();
  private overlay: Overlay | null = null;
  /** The colours of each node as Mermaid drew it, read when the diagram is laid out. */
  private colors: { nodes: Map<string, NodeColors>; dark: boolean } = { nodes: new Map(), dark: false };
  private errorList: ScriptError[];
  /** What the script uses, counted against the limits; `push` adds to it. */
  private readonly budget = new Budget();
  /** Characters given to `push` so far. */
  private pushedText = 0;
  /** How many parts the script and the pushed steps name in their focus, spotlight, zoom, show, hide and @hide lines. */
  private named = 0;
  /** Mistakes `push` has added to the list so far. */
  private pushMistakes = 0;

  private stepNo = 0;
  private progress = 1;
  private playing = false;
  private currentView: View = 'anim';
  private overviewGroup = 1;
  private speed: number;
  private loop: boolean;
  private frame = 0;
  private runs = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private building = true;
  private announced = -1;
  /** Set once the player is removed (destroyed, dropped or stopped by a failure); it then does nothing. */
  private destroyed = false;
  /** `mode play` on a diagram drawn while hidden: it starts once the diagram is shown. */
  private playWhenShown = false;

  private readonly controlsShown: boolean;
  private readonly saved: { attrs: Map<string, string | null>; parent: Node };
  private readonly root: HTMLDivElement;
  private readonly stage: HTMLDivElement;
  private readonly parts: {
    steps?: HTMLOListElement;
    caption?: HTMLDivElement;
    prev?: HTMLButtonElement;
    next?: HTMLButtonElement;
    play?: HTMLButtonElement;
    speed?: HTMLSelectElement;
    loop?: HTMLInputElement;
    view?: HTMLDivElement;
    legend?: HTMLDetailsElement;
    legendList?: HTMLUListElement;
    errors: HTMLDivElement;
    live?: HTMLDivElement;
  };
  private resizeWatch: ResizeObserver | null = null;
  /** Set once this player has said that items go in a straight line beside edges it could not follow. */
  private warnedStraight = false;
  private readonly onDestroy: (p: Player, svg: SVGSVGElement, released: boolean) => void;

  /** @internal Players are made by the library; pages get them from `attach`, `get` and `players`. */
  constructor(host: HTMLElement, svg: SVGSVGElement, script: Script, errors: ScriptError[], map: DiagramMap, source: string, options: Options, onDestroy: (p: Player, svg: SVGSVGElement, released: boolean) => void, redraw: Redraw | null = null) {
    this.element = host;
    this.svg = svg;
    this.options = options;
    this.map = map;
    this.source = source;
    this.drawnSource = source;
    this.onDestroy = onDestroy;
    this.errorList = errors.slice();
    this.speed = options.speed;
    this.loop = options.loop === 'on';
    this.controlsShown = options.controls === 'on' && options.mode !== 'static';

    this.budget.take(script.items.map((d) => d.id), script.notes.map((n) => n.node));
    for (const s of script.steps) this.budget.takeEvents(s.events);
    this.named = namedParts(script, map);
    const values = valueSourceOf(script.kind, source);
    const checked = resolveParts(script, map, this.errorList, redraw === null ? NO_REDRAW : values);
    this.script = this.replay(checked);
    this.errorList = sortErrors(this.errorList);

    ensureStyles(host);
    this.saved = { attrs: new Map(SVG_ATTRS.map((a) => [a, svg.getAttribute(a)])), parent: svg.parentNode ?? host };
    this.base = new Map(this.saved.attrs);
    if (redraw !== null && values !== null && this.worlds.some((w) => w.values.size > 0)) this.frames = new Frames(svg, source, values, redraw);
    this.root = htmlEl('div', { class: 'ms-player', 'data-ms-player': nextPlayerNumber() });
    const title = this.script.title;
    if (title) htmlEl('div', { 'data-ms-part': 'title' }, title, this.root);
    if (this.script.claim) htmlEl('p', { 'data-ms-part': 'claim' }, this.script.claim, this.root);
    this.stage = htmlEl('div', { 'data-ms-part': 'stage' }, undefined, this.root);
    this.parts = { errors: htmlEl('div', { class: 'ms-errors', 'data-ms-part': 'errors', hidden: '' }) };
    if (this.controlsShown) this.buildControls();
    if (options.legend !== 'none') this.buildLegend();
    this.root.appendChild(this.parts.errors);
    if (this.controlsShown) this.parts.live = htmlEl('div', { class: 'ms-live', 'aria-live': 'polite' }, '', this.root);

    // A diagram that plays by itself can always be paused, also without its controls.
    if (!this.controlsShown && options.mode === 'play') this.addPauseButton();

    this.saved.parent.insertBefore(this.root, svg);
    this.stage.appendChild(svg);
    // A diagram that hides parts says that the Mermaid view has them all.
    const hiding = this.script.hidden.length > 0 || this.script.steps.some((s) => s.events.some((e) => e.type === 'show' || e.type === 'hide'));
    const zooming = this.script.steps.some((s) => s.events.some((e) => e.type === 'zoom'));
    const sentences = [hiding ? HIDDEN_PARTS : '', zooming ? ZOOMS : '', this.frames ? VALUES : ''].filter((s) => s !== '');
    const label = `${title || 'Diagram'}${sentences.length > 0 ? `${/[.!?]$/.test(title ?? '') ? '' : '.'} ${sentences.join(' ')}` : ''}`;
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
    if (this.controlsShown) {
      this.stage.tabIndex = 0;
      this.stage.setAttribute('role', 'group');
      this.stage.setAttribute('aria-label', label);
      this.stage.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight Space Home');
      this.stage.addEventListener('keydown', this.onKey);
    }
    this.showErrors();

    try {
      if (hasSize(map)) this.layout();
      else this.waitForSize();

      this.stepNo = Math.min(options.step, this.total);
      this.progress = options.t;
      if (options.view === 'overview') this.setView('overview', options.group);
      else if (options.view === 'mermaid') this.setView('mermaid');
      else this.render();
      this.loadFrames();
    } catch (error) {
      // The caller puts the drawing back; nothing of this player may carry on, nor stay on Mermaid's elements.
      this.resizeWatch?.disconnect();
      this.resizeWatch = null;
      this.overlay?.remove();
      throw error;
    }
    this.building = false;
  }

  /** Announces the player and, for `mode play`, starts playing. Called once it is registered. @internal */
  start(): void {
    this.guard('play', () => {
      this.dispatch(EVENT.ready, { total: this.total, errors: this.errors });
      if (this.options.mode !== 'play' || this.currentView !== 'anim' || reducedMotion()) return;
      // Hidden when drawn: nothing can be seen yet, so playing waits until the diagram is shown.
      if (this.overlay) this.play();
      else this.playWhenShown = true;
    });
  }

  /**
   * Runs `fn`, unless the player has been removed. A failure inside it is the library's own: the
   * player stops for good and the diagram is left as Mermaid drew it, with the mistake listed.
   */
  private guard(phase: Phase, fn: () => void): void {
    if (this.destroyed) return;
    try {
      fn();
    } catch (error) {
      this.fail(internalError(error, { phase, element: this.element }));
    }
  }

  /** Stops for good: puts the drawing back, lists the mistake under it and in `errors`, and fires the error event. */
  private fail(entry: ScriptError): void {
    if (this.destroyed) return;
    this.errorList.push(entry);
    try {
      this.teardown(true);
    } catch (error) {
      console.error('mermaid-stepper: the player could not be removed after the failure above.', error);
    }
    try {
      showStaticErrors(this.element, this.errorList, this.svg);
      this.dispatch(EVENT.error, { errors: this.errors });
    } catch (error) {
      console.error('mermaid-stepper: the failure above could not be shown under the diagram.', error);
    }
  }

  /* ---------- the per-diagram API ---------- */

  /** @internal The number of steps; pages read it from `state`. */
  get total(): number {
    return this.script.steps.length;
  }

  get state(): PlayerState {
    return {
      step: this.stepNo,
      t: this.progress,
      total: this.total,
      playing: this.playing,
      view: this.currentView,
      group: this.currentView === 'overview' ? this.overviewGroup : null,
    };
  }

  get errors(): ScriptError[] {
    return this.errorList.map((e) => ({ ...e }));
  }

  next(): void {
    this.guard('control', () => {
      if (this.currentView !== 'anim') return;
      this.stopPlaying();
      if (this.stepNo < this.total) this.animate(this.stepNo + 1);
      else this.show(this.stepNo, 1);
    });
  }

  prev(): void {
    this.guard('control', () => {
      if (this.currentView !== 'anim') return;
      this.stopPlaying();
      if (this.stepNo > 0) this.show(this.stepNo - 1, 1);
      else this.show(0, 1);
    });
  }

  goto(step: number, t = 1): void {
    this.guard('control', () => {
      if (!Number.isFinite(step)) {
        console.warn(`mermaid-stepper: goto() needs a finite step number, not ${String(step)}; the step is unchanged.`);
        return;
      }
      this.stopPlaying();
      const s = Math.round(step);
      const p = Number.isFinite(t) ? Math.max(0, Math.min(1, t)) : 1;
      this.show(Math.max(0, Math.min(this.total, s)), p);
    });
  }

  reset(): void {
    this.goto(0, 1);
  }

  play(): void {
    this.guard('play', () => {
      if (this.currentView !== 'anim' || this.playing || this.total === 0) return;
      this.addPauseButton();
      this.playing = true;
      if (this.stepNo >= this.total) {
        this.show(0, 1);
        // The step event fired there; a listener may have paused or moved the player.
        if (!this.playing || this.frame !== 0) return;
      }
      this.sync();
      this.chain();
    });
  }

  pause(): void {
    this.guard('control', () => {
      // A diagram drawn while hidden that would start playing once shown does not.
      this.playWhenShown = false;
      if (!this.playing) return;
      this.stopPlaying();
    });
  }

  private toggle(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  view(name: View, group?: number): void {
    this.guard('control', () => {
      if (name !== 'anim' && name !== 'mermaid' && name !== 'overview') {
        console.warn(`mermaid-stepper: view() takes "anim", "mermaid" or "overview", not ${JSON.stringify(String(name))}; the view is unchanged.`);
        return;
      }
      this.setView(name, group);
    });
  }

  push(input: PushStep): void {
    this.guard('control', () => this.add(input));
  }

  private add(input: PushStep): void {
    const before = this.errorList.length;
    let step = this.readPushed(input);
    // A step that would name more parts than the player may light, show and hide is not added.
    const more = step ? namedParts({ ...this.script, hidden: [], steps: [step] }, this.map) : 0;
    if (step && this.named + more > LIMITS.namedParts) {
      this.errorList.push({ ...tooManyNamed(this.named + more), message: `${tooManyNamed(this.named + more).message}; the pushed step was not added` });
      step = null;
    }
    if (step) {
      this.named += more;
      const lines = this.errorList.length;
      // Numbers the source says cannot be trusted are refused as in the script written in it, then
      // the names are matched with the drawing, which refuses numbers it does not keep.
      const read = dropUnavailableNumbers(this.source, { ...this.script, items: [], caps: [], notes: [], hidden: [], steps: [step] }, this.errorList);
      const checked = resolveParts(read, this.map, this.errorList, 'it cannot be used in a step pushed: the drawings of the values are made from the script as it is written');
      const added = checked.steps[0] as Step;
      const atEnd = this.stepNo === this.total && this.progress >= 1;
      const plan = this.extend(added);
      this.errorList = this.errorList.slice(0, lines).concat(sortErrors(this.errorList.slice(lines)));
      this.refreshParts(plan);
      // While playing, the running playback goes on to the new step by itself.
      if (!this.playing && atEnd && this.currentView === 'anim' && this.options.mode !== 'static') this.animate(this.total);
      else this.render();
    }
    // However often a page pushes a step that is refused, the list (and redrawing it) stays small.
    const room = Math.max(0, PUSH_MISTAKES - this.pushMistakes);
    const added = this.errorList.length - before;
    if (added > room) {
      this.errorList.length = before + room;
      if (this.pushMistakes <= PUSH_MISTAKES) {
        this.errorList.push({ kind: 'over-limit', line: null, message: `push has added ${PUSH_MISTAKES} mistakes; later ones are not listed` });
      }
      this.pushMistakes = PUSH_MISTAKES + 1;
    } else this.pushMistakes += added;
    if (this.errorList.length > before) {
      this.showErrors();
      this.dispatch(EVENT.error, { errors: this.errors });
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    try {
      this.teardown(true);
    } catch (error) {
      internalError(error, { phase: 'cleanup', element: this.element });
    }
  }

  /**
   * Drops the player of a diagram the page has taken out (or Mermaid has replaced). The SVG is
   * put back as Mermaid drew it, so the diagram is still there if the page puts it back.
   * @internal
   */
  discard(): void {
    if (!this.destroyed) this.teardown(false);
  }

  private teardown(release: boolean): void {
    this.destroyed = true;
    this.playWhenShown = false;
    try {
      this.stopTimers();
      this.playing = false;
      this.resizeWatch?.disconnect();
      this.resizeWatch = null;
      this.overlay?.remove();
      this.overlay = null;
      this.frames?.stop();
      if (this.frames) this.svg.replaceChildren(...this.frames.original.root.cloneNode(true).childNodes);
      // The wrapper stands where the SVG was. When Mermaid replaced the drawing, the wrapper has no
      // parent; when the SVG itself was removed, it is no longer in the stage. Neither is put back.
      if (this.root.parentNode && this.svg.parentNode === this.stage) this.root.parentNode.insertBefore(this.svg, this.root);
      this.root.remove();
      for (const [name, value] of this.saved.attrs) {
        if (value === null) this.svg.removeAttribute(name);
        else this.svg.setAttribute(name, value);
      }
    } finally {
      this.onDestroy(this, this.svg, release);
    }
  }

  /** False once the page has removed the diagram. @internal */
  get isConnected(): boolean {
    return this.svg.isConnected;
  }

  /** The id of the SVG Mermaid drew. @internal */
  get svgId(): string {
    return this.svg.id;
  }

  /** True when this player draws on the given SVG. @internal */
  owns(svg: Element): boolean {
    return svg === this.svg;
  }

  /* ---------- building ---------- */

  /** Plays the script through and keeps the result; adds any `unknown-item` it finds. */
  private replay(script: Script): Script {
    const structure = structureOf(this.map);
    const timeline = new TimelinePlayer(script, structure);
    this.timeline = timeline;
    this.planner = new Planner((part) => structure.ride?.(part) ?? null);
    this.worlds = timeline.worlds;
    this.notes = timeline.notes;
    this.plans = this.planner.plans;
    this.busy = this.planner.busy;
    for (const step of script.steps) this.planNext(step);
    this.errorList.push(...timeline.errors);
    return timeline.script;
  }

  /** Plays one step onto the script played so far, and plans it. Returns the step as played, with the events that applied. */
  private planNext(step: Step): StepPlan {
    const worlds = this.timeline.worlds;
    const played = this.timeline.play(step);
    return this.planner.add(played, worlds[worlds.length - 2] as World, worlds[worlds.length - 1] as World);
  }

  /** Adds a step to the script played out, adding any `unknown-item` it finds; only that step is played. */
  private extend(step: Step): StepPlan {
    const found = this.timeline.errors.length;
    const plan = this.planNext(step);
    this.errorList.push(...this.timeline.errors.slice(found));
    this.script = this.timeline.script;
    const effects = this.effects.size;
    addEffects(this.effects, plan.step);
    this.legendStale = this.effects.size !== effects;
    return plan;
  }

  private scene(): Scene {
    return { script: this.script, worlds: this.worlds, notes: this.notes, plans: this.plans, busy: this.busy, map: this.map, itemWidth: this.options.item, colors: this.colors };
  }

  /** Reads where Mermaid put the nodes, then builds the overlay and widens the picture to fit it. */
  private layout(): void {
    // The colours are read from the drawing as Mermaid drew it, without the highlight of an old overlay.
    this.overlay?.remove();
    this.overlay = null;
    const colors = diagramColors(this.svg, this.map);
    this.colors = { nodes: colors.nodes, dark: colors.dark };
    this.root.classList.toggle('ms-dark', colors.dark);
    this.root.classList.toggle('ms-page-dark', pageIsDark(this.root));
    this.root.style.setProperty('--ms-surface', colors.surface);
    this.root.style.setProperty('--ms-ink', colors.ink);
    this.root.style.setProperty('--ms-line', colors.line);
    this.root.style.setProperty('--ms-muted', `color-mix(in srgb, ${colors.ink} 55%, ${colors.surface})`);
    this.overlay = new Overlay(this.svg, this.scene(), `[data-ms-player="${this.root.getAttribute('data-ms-player')}"]`);
    this.overlay.setVisible(this.currentView !== 'mermaid');
    this.fitViewBox();
    this.warnStraightLines();
  }

  /**
   * Edges that do not end at two nodes (to a subgraph, say) are not followed. When an item then
   * goes between two nodes in a straight line, one of those may be the edge the author meant: the
   * console says so, once for this diagram.
   */
  private warnStraightLines(plans: readonly StepPlan[] = this.plans): void {
    if (this.warnedStraight || this.map.unmatched === 0) return;
    const straight = new Set<string>();
    const byKey = new Map(this.map.parts.map((p) => [p.key, p]));
    const name = (key: string) => (isGraphKind(this.script.kind) ? key : partName(byKey.get(key) as Part));
    for (const plan of plans) {
      for (const m of plan.moves) {
        const to = m.via ?? m.to;
        if (!m.copy && !edgeBetween(this.map.edges, m.from, to)) straight.add(`${name(m.from)} -> ${name(to)}`);
      }
    }
    if (straight.size === 0) return;
    this.warnedStraight = true;
    const which = this.script.title ?? (this.element.id || this.svg.id);
    console.warn(`mermaid-stepper: in the diagram "${which}", items go in a straight line (${[...straight].join(', ')}): no edge joins those nodes, and ${this.map.unmatched} edge(s) Mermaid drew do not end at two nodes (an edge to a subgraph, say), so they cannot be followed.`);
  }

  /** Grows the viewBox so items above or beside the outer nodes are not cut off, keeping the scale. */
  private fitViewBox(): void {
    const original = this.base.get('viewBox');
    const vb = (original ?? '').trim().split(/[\s,]+/).map(Number);
    if (!this.overlay) return;
    if (vb.length !== 4 || !vb.every(Number.isFinite)) {
      this.overlay.setWholeView(null);
      if (!warnedZoom && this.script.steps.some((s) => s.events.some((e) => e.type === 'zoom'))) {
        warnedZoom = true;
        console.warn('mermaid-stepper: a diagram has no viewBox, so its view cannot be moved: its zoom events do nothing.');
      }
      if (!warnedViewBox) {
        warnedViewBox = true;
        console.warn('mermaid-stepper: a diagram has no viewBox, so the drawing cannot be widened, and items beside its outer nodes may be cut off.');
      }
      return;
    }
    const [x, y, w, h] = vb as [number, number, number, number];
    const e = this.overlay.extent();
    const x0 = Math.min(x, e.x0 - PAD);
    const y0 = Math.min(y, e.y0 - PAD);
    const x1 = Math.max(x + w, e.x1 + PAD);
    const y1 = Math.max(y + h, e.y1 + PAD);
    const nw = x1 - x0;
    const nh = y1 - y0;
    this.svg.setAttribute('viewBox', `${x0} ${y0} ${nw} ${nh}`);
    this.overlay.setWholeView([x0, y0, nw, nh]);
    const scale = (attr: 'width' | 'height', factor: number) => {
      const v = this.base.get(attr);
      if (v && /^[\d.]+(px)?$/.test(v)) this.svg.setAttribute(attr, String(parseFloat(v) * factor));
    };
    scale('width', nw / w);
    scale('height', nh / h);
    const maxWidth = /max-width:\s*([\d.]+)px/.exec(this.base.get('style') ?? '');
    if (maxWidth) this.svg.style.maxWidth = `${parseFloat(maxWidth[1] as string) * (nw / w)}px`;
  }

  /** A diagram drawn while hidden has no sizes yet; lay it out once it is shown. */
  private waitForSize(): void {
    this.resizeWatch = new ResizeObserver(() => this.guard('layout', () => {
      const map = readDiagram(this.svg, this.script.kind, this.drawnSource);
      if (!map || !hasSize(map)) {
        // Shown, but still no node to read: the drawing has a shape this library does not know.
        const box = this.svg.getBoundingClientRect();
        if (!map && box.width > 0 && box.height > 0) this.fail(unreadableDiagram());
        return;
      }
      this.resizeWatch?.disconnect();
      this.resizeWatch = null;
      this.map = map;
      this.layout();
      this.render();
      if (this.playWhenShown) {
        this.playWhenShown = false;
        this.play();
      }
    }));
    this.resizeWatch.observe(this.svg);
  }

  private buildControls(): void {
    const steps = htmlEl('ol', { 'data-ms-part': 'steps' }, undefined, this.root);
    steps.addEventListener('click', (ev) => {
      const button = (ev.target as Element).closest('button[data-ms-step]');
      if (!button || this.currentView !== 'anim') return;
      this.goto(Number(button.getAttribute('data-ms-step')), 1);
    });
    const caption = htmlEl('div', { 'data-ms-part': 'caption' }, undefined, this.root);
    const bar = htmlEl('div', { class: 'ms-controls' }, undefined, this.root);
    const prev = htmlEl('button', { type: 'button', 'data-ms-part': 'prev' }, 'Previous', bar);
    const play = htmlEl('button', { type: 'button', 'data-ms-part': 'play' }, 'Play', bar);
    const next = htmlEl('button', { type: 'button', 'data-ms-part': 'next' }, 'Next', bar);
    prev.addEventListener('click', () => this.prev());
    next.addEventListener('click', () => this.next());
    play.addEventListener('click', () => this.toggle());
    htmlEl('span', { class: 'ms-gap' }, undefined, bar);
    const speedLabel = htmlEl('label', {}, 'Speed ', bar);
    const speed = htmlEl('select', { 'data-ms-part': 'speed' }, undefined, speedLabel);
    for (const v of ['0.5', '1', '2']) htmlEl('option', { value: v }, `${v}×`, speed);
    speed.value = String(this.speed);
    speed.addEventListener('change', () => {
      this.speed = toNumber(speed.value) ?? 1;
    });
    const loopLabel = htmlEl('label', {}, undefined, bar);
    const loop = htmlEl('input', { type: 'checkbox', 'data-ms-part': 'loop' }, undefined, loopLabel);
    loopLabel.append(' Loop');
    loop.checked = this.loop;
    loop.addEventListener('change', () => {
      this.loop = loop.checked;
    });
    const view = htmlEl('div', { 'data-ms-part': 'view', role: 'group', 'aria-label': 'View' }, undefined, bar);
    for (const [v, text] of [['anim', 'Animated'], ['mermaid', 'Mermaid'], ['overview', 'Overview']] as const) {
      htmlEl('button', { type: 'button', 'data-ms-view': v, 'aria-pressed': 'false' }, text, view).addEventListener('click', () => this.view(v));
    }
    Object.assign(this.parts, { steps, caption, prev, next, play, speed, loop, view });
    this.fillSteps();
  }

  /**
   * Without the controls, one button to pause and play again, under the diagram, with the live
   * region that names the step it stops at.
   */
  private addPauseButton(): void {
    if (this.parts.play) return;
    const bar = htmlEl('div', { class: 'ms-controls' });
    const play = htmlEl('button', { type: 'button', 'data-ms-part': 'play' }, 'Play', bar);
    play.addEventListener('click', () => this.toggle());
    this.stage.after(bar);
    this.parts.play = play;
    this.parts.live ??= htmlEl('div', { class: 'ms-live', 'aria-live': 'polite' }, '', this.root);
  }

  private buildLegend(): void {
    const legend = htmlEl('details', { 'data-ms-part': 'legend' }, undefined, this.root);
    htmlEl('summary', {}, 'How to read this diagram', legend);
    const list = htmlEl('ul', {}, undefined, legend);
    legend.open = this.options.legend === 'open';
    this.parts.legend = legend;
    this.parts.legendList = list;
    this.fillLegendList();
  }

  /** The legend's rows: in the kinds that are not nodes and edges, parts are outlined, and items are there only when the script has some. */
  private fillLegendList(): void {
    const graph = isGraphKind(this.script.kind);
    this.effects = usedEffects(this.script, graph);
    this.drawLegendList();
  }

  private drawLegendList(): void {
    if (!this.parts.legendList) return;
    const graph = isGraphKind(this.script.kind);
    this.legendStale = false;
    fillLegend(this.parts.legendList, this.effects, this.script.legend, graph ? {} : { active: ACTIVE_PARTS });
  }

  /** Lists the steps from the `from`th (0-based) on, after those before it, which are left as they are. */
  private fillSteps(from = 0): void {
    const list = this.parts.steps;
    if (!list) return;
    if (from === 0) list.replaceChildren();
    for (let i = from; i < this.script.steps.length; i++) {
      const s = this.script.steps[i] as Step;
      if (s.beat !== null) htmlEl('li', { class: 'ms-group' }, s.beat, list);
      const li = htmlEl('li', {}, undefined, list);
      const button = htmlEl('button', { type: 'button', 'data-ms-step': i + 1 }, undefined, li);
      htmlEl('span', { class: 'ms-n' }, String(i + 1), button);
      button.append(s.name);
    }
  }

  /** Brings the parts of the player in line with a step that was pushed: only what that step adds is made again. */
  private refreshParts(plan: StepPlan): void {
    this.fillSteps(this.script.steps.length - 1);
    // The legend has a row for each effect the script uses, so it changes only when a step brings a new one.
    if (this.legendStale) this.drawLegendList();
    this.overlay?.setScene(this.scene());
    this.fitViewBox();
    this.warnStraightLines([plan]);
  }

  private showErrors(): void {
    const box = this.parts.errors;
    box.hidden = this.errorList.length === 0;
    box.replaceChildren();
    if (this.errorList.length === 0) return;
    listMistakes(this.errorList, box);
  }

  /** Reads a step given to `push`. Returns `null` (and records why) when it cannot be added. */
  private readPushed(input: unknown): Step | null {
    const refuse = (kind: 'bad-value' | 'over-limit', why: string): null => {
      this.errorList.push({ kind, line: null, message: `${why}; the pushed step was not added` });
      return null;
    };
    if (!input || typeof input !== 'object') return refuse('bad-value', 'push takes an object: { name, caption?, do: [...], dur?, beat? }');
    // The fields are read once, into plain values: an object whose getters throw is refused like any other wrong value.
    let raw: { name: unknown; caption: unknown; do: unknown[] | null; dur: unknown; beat: unknown };
    try {
      const fields = input as Record<string, unknown>;
      const list = fields['do'];
      let events: unknown[] | null = null;
      if (Array.isArray(list)) {
        // Read by index, never through its iterator, which a page can make endless.
        const length = list.length;
        if (length > LIMITS.eventsPerStep) return refuse('over-limit', `A step can have at most ${LIMITS.eventsPerStep} events`);
        events = [];
        for (let k = 0; k < length; k++) events.push(list[k]);
      }
      raw = { name: fields['name'], caption: fields['caption'], do: events, dur: fields['dur'], beat: fields['beat'] };
    } catch (error) {
      return refuse('bad-value', `The step could not be read (${error instanceof Error ? error.message : 'reading it failed'})`);
    }
    if (raw.do === null) return refuse('bad-value', '"do" must be an array of event strings');
    // Only strings and numbers are taken as text; anything else (an object, say) is refused.
    const asText = (v: unknown): string | null => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : null);
    const read = raw.do.map(asText);
    if (read.some((t) => t === null)) return refuse('bad-value', '"do" must be an array of event strings');
    const list = read as string[];
    const named = [raw.name, raw.caption, raw.beat].filter((t) => t !== undefined && t !== null).map(asText);
    if (named.some((t) => t === null)) return refuse('bad-value', 'name, caption and beat must be text');
    const texts = (named as string[]).concat(list);
    const length = texts.reduce((n, t) => n + t.length, 0);
    if (this.pushedText + length > LIMITS.pushedText) return refuse('over-limit', `The text given to push can add up to at most ${LIMITS.pushedText} characters`);
    if (this.total >= LIMITS.steps) return refuse('over-limit', `A diagram can have at most ${LIMITS.steps} steps`);
    if (list.some((t) => t.length > LIMITS.lineLength)) return refuse('over-limit', `An event can have at most ${LIMITS.lineLength} characters`);
    const events: ScriptEvent[] = [];
    const mistakes: ScriptError[] = [];
    for (const text of list) {
      const e = parseEvent(text, null, syntaxOf(this.script.kind));
      if (!isError(e)) events.push(e);
      else if (e.kind === 'over-limit') return refuse('over-limit', e.message);
      else mistakes.push(e);
    }
    const over = this.budget.takeEvents(events);
    if (over !== null) return refuse('over-limit', `The diagram would have ${over}`);
    this.pushedText += length;
    this.errorList.push(...mistakes);
    let dur = 1;
    if (raw.dur !== undefined) {
      // A number, or a decimal written as text; nothing else is converted.
      const n = typeof raw.dur === 'number' ? raw.dur : typeof raw.dur === 'string' ? toNumber(raw.dur.trim()) : null;
      if (n !== null && Number.isFinite(n) && n > 0 && n <= 20) dur = n;
      else this.errorList.push({ kind: 'bad-value', line: null, message: 'dur takes a number greater than 0 and up to 20; 1 is used' });
    }
    const last = this.script.steps[this.total - 1];
    const beat = raw.beat === undefined || raw.beat === null ? null : asText(raw.beat);
    const group = (last?.group ?? 0) + (beat !== null || !last ? 1 : 0);
    return { name: asText(raw.name ?? '') ?? '', caption: asText(raw.caption ?? '') ?? '', dur, beat, group, line: null, events };
  }

  /* ---------- playing ---------- */

  private dispatch(type: string, detail: object): void {
    this.element.dispatchEvent(new CustomEvent(type, { bubbles: true, detail }));
  }

  private stopTimers(): void {
    // Anything started before this call must not carry on, even if it is still on the stack.
    this.runs++;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** Stops playing (and any running animation) and shows the current step finished. */
  private stopPlaying(): void {
    this.playWhenShown = false;
    const wasMoving = this.frame !== 0 || this.playing;
    this.stopTimers();
    this.playing = false;
    if (wasMoving && this.progress < 1 && this.stepNo > 0) this.show(this.stepNo, 1);
    else this.sync();
  }

  private stepLength(step: number): number {
    return (this.options.stepMs * (this.script.steps[step - 1]?.dur ?? 1)) / this.speed;
  }

  /** Moves step `step` from start to end; calls `done` when it has finished. */
  private animate(step: number, done?: () => void): void {
    this.stopTimers();
    const run = this.runs;
    if (reducedMotion()) {
      this.show(step, 1);
      if (done && run === this.runs) this.timer = setTimeout(() => this.guard('play', done), this.stepLength(step));
      return;
    }
    const length = this.stepLength(step);
    const start = performance.now();
    // Showing the step fires its event; a listener may stop or move the player right there.
    this.show(step, 0);
    if (run !== this.runs) return;
    const tick = (now: number) => this.guard('play', () => {
      if (run !== this.runs) return;
      const t = Math.max(0, Math.min(1, (now - start) / length));
      this.show(step, t);
      if (t < 1) this.frame = requestAnimationFrame(tick);
      else {
        this.frame = 0;
        done?.();
      }
    });
    this.frame = requestAnimationFrame(tick);
  }

  /** The pause after a step played by itself: with its movement, at least MIN_PLAYED_STEP_MS. */
  private holdAfter(movement: number): number {
    return Math.max(this.options.holdMs / this.speed, MIN_PLAYED_STEP_MS - movement);
  }

  private chain(): void {
    const step = this.stepNo + 1;
    this.animate(step, () => {
      this.timer = setTimeout(() => this.guard('play', () => {
        if (!this.playing) return;
        if (this.stepNo < this.total) this.chain();
        else if (this.loop) {
          this.show(0, 1);
          // The step event fired there; a listener may have paused or moved the player.
          if (!this.playing || this.frame !== 0) return;
          this.timer = setTimeout(() => this.guard('play', () => {
            if (this.playing) this.chain();
          }), this.holdAfter(0));
        } else {
          this.playing = false;
          this.sync();
        }
      }), this.holdAfter(this.stepLength(step)));
    });
  }

  private groupOf(step: number): number {
    if (step <= 0) return 1;
    return this.script.steps[step - 1]?.group ?? 1;
  }

  private setView(name: View, group?: number): void {
    if (name === this.currentView && (name !== 'overview' || group === undefined || group === this.overviewGroup)) return;
    this.stopPlaying();
    if (name === 'overview') {
      const groups = this.script.steps.reduce((m, s) => Math.max(m, s.group), 1);
      const wanted = group === undefined || !Number.isFinite(group) ? this.groupOf(this.stepNo) : Math.round(group);
      this.overviewGroup = Math.max(1, Math.min(groups, wanted));
    }
    this.currentView = name;
    this.root.classList.toggle('ms-view-mermaid', name === 'mermaid');
    this.overlay?.setVisible(name !== 'mermaid');
    this.render();
  }

  /** Shows (step, progress) in the current view and keeps the controls in step. */
  private show(at: number, t: number): void {
    if (this.destroyed) return;
    const step = Math.max(0, Math.min(this.total, at));
    const changed = step !== this.stepNo;
    this.stepNo = step;
    this.progress = t;
    this.render();
    if (changed && !this.building) this.dispatch(EVENT.step, { step, total: this.total });
  }

  private render(): void {
    if (!this.svg.isConnected) {
      // The page removed the diagram: stop for good.
      this.playing = false;
      this.stopTimers();
      return;
    }
    if (this.overlay) {
      this.arrange();
      if (this.currentView === 'overview') this.overlay.draw(0, 1, this.overviewGroup);
      else if (this.currentView === 'anim') this.overlay.draw(this.stepNo, this.progress);
      if (this.overlay.waitsForLayout) this.drawWhenShown();
    }
    this.sync();
  }

  /**
   * A part was to be outlined while the drawing was hidden (in a closed details element, say), with
   * no positions to copy: draws again once the drawing has a size, as for a diagram drawn while hidden.
   */
  private drawWhenShown(): void {
    if (this.resizeWatch || typeof ResizeObserver !== 'function') return;
    this.resizeWatch = new ResizeObserver(() => this.guard('layout', () => {
      const box = this.svg.getBoundingClientRect();
      if (!(box.width > 0 && box.height > 0)) return;
      this.resizeWatch?.disconnect();
      this.resizeWatch = null;
      this.render();
    }));
    this.resizeWatch.observe(this.svg);
  }

  /** Draws the values of the world shown: the drawing Mermaid made for them, and, while a step moves, the picture between two. */
  private arrange(): void {
    const frames = this.frames;
    if (!frames || !this.overlay) return;
    const step = this.currentView === 'anim' ? this.stepNo : 0;
    const before = frames.frameFor(this.worlds[Math.max(0, step - 1)] as World);
    const after = frames.frameFor(this.worlds[step] as World);
    const depart = this.plans[step - 1]?.depart ?? DEPART;
    const u = step === 0 ? 1 : easeValue((this.progress - depart) / (ARRIVE - depart));
    if (before === after || u <= 0) this.exact(before);
    else if (u >= 1) this.exact(after);
    else if (before.shape !== after.shape) this.exact(u < 0.5 ? before : after);
    else {
      if (this.liveShape !== before.shape) this.exact(before);
      mixDrawings(this.svg, before.root, after.root, u);
      for (const name of ['viewBox', 'width', 'height', 'style']) {
        const p = before.root.getAttribute(name);
        const q = after.root.getAttribute(name);
        this.base.set(name, p === null || q === null ? p : mixValue(p, q, u));
      }
      this.mixed = true;
      this.overlay?.dropOutlines();
      this.fitViewBox();
    }
  }

  /** Puts the drawing of a frame in place of the one shown, and reads it again. */
  private exact(frame: Frame): void {
    if (this.shownFrame === frame && !this.mixed) return;
    const wasShown = this.shownFrame;
    this.overlay?.remove();
    this.overlay = null;
    this.svg.replaceChildren(...frame.root.cloneNode(true).childNodes);
    for (const name of ['viewBox', 'width', 'height', 'style']) this.base.set(name, frame.root.getAttribute(name));
    this.drawnSource = frame.source;
    this.liveShape = frame.shape;
    this.mixed = false;
    this.shownFrame = frame;
    const map = readDiagram(this.svg, this.script.kind, frame.source);
    const same = map !== null && map.parts.length === this.map.parts.length && map.parts.every((p, i) => p.key === (this.map.parts[i] as Part).key);
    if (!map || !same) {
      const original = (this.frames as Frames).original;
      this.frames?.fail(valuesKey(this.worlds[Math.min(this.stepNo, this.worlds.length - 1)] as World));
      this.errorList.push({ kind: 'unreadable-diagram', line: null, message: 'Mermaid drew a diagram with the new values that this library cannot read as the first one; those values are not shown' });
      this.showErrors();
      this.dispatch(EVENT.error, { errors: this.errors });
      if (frame !== original && wasShown !== original) this.exact(original);
      else if (frame !== original) this.exact(original);
      return;
    }
    this.map = map;
    if (hasSize(map)) this.layout();
    else this.waitForSize();
  }

  /** Has Mermaid draw the diagram with each set of values the script gives, in the order of the steps. */
  private loadFrames(): void {
    const frames = this.frames;
    if (!frames) return;
    this.root.setAttribute('data-ms-values', 'loading');
    void frames.load(this.worlds, (key, error) => this.guard('layout', () => {
      if (error) {
        this.errorList.push({ kind: 'unreadable-diagram', line: null, message: `Mermaid could not draw the diagram with some values of the script: ${error.message}` });
        this.showErrors();
        this.dispatch(EVENT.error, { errors: this.errors });
      }
      this.loadedFrames.add(key);
      if (frames.ready) this.root.setAttribute('data-ms-values', 'ready');
      this.render();
    }));
  }

  /** Brings the controls in line with the state. */
  private sync(): void {
    const p = this.parts;
    const anim = this.currentView === 'anim';
    const plan = this.stepNo > 0 ? this.plans[this.stepNo - 1] : undefined;
    const tone = pageToneVar(plan?.tone ?? 1);
    if (p.play) p.play.textContent = this.playing ? 'Pause' : 'Play';
    for (const b of [p.prev, p.next, p.play]) if (b) b.disabled = !anim;
    if (p.view) {
      for (const b of Array.from(p.view.querySelectorAll('button'))) {
        b.setAttribute('aria-pressed', String(b.getAttribute('data-ms-view') === this.currentView));
      }
    }
    if (p.steps) {
      p.steps.style.setProperty('--ms-tone', tone);
      for (const b of Array.from(p.steps.querySelectorAll<HTMLButtonElement>('button[data-ms-step]'))) {
        const k = Number(b.getAttribute('data-ms-step'));
        const current = this.currentView !== 'overview' && k === this.stepNo;
        if (current) b.setAttribute('aria-current', 'step');
        else b.removeAttribute('aria-current');
        b.parentElement?.classList.toggle('ms-done', this.currentView !== 'overview' && k < this.stepNo);
        b.disabled = !anim;
      }
    }
    if (p.caption) {
      const overview = this.currentView === 'overview';
      const step = this.script.steps[this.stepNo - 1];
      const group = overview ? this.script.steps.find((s) => s.group === this.overviewGroup && s.beat !== null)?.beat ?? '' : '';
      p.caption.style.setProperty('--ms-tone', tone);
      p.caption.replaceChildren();
      htmlEl('span', { class: 'ms-count' }, overview ? group : `${this.stepNo} / ${this.total}`, p.caption);
      htmlEl('span', { class: 'ms-name' }, overview ? 'Overview' : step ? step.name : 'Before start', p.caption);
      htmlEl('span', { class: 'ms-text' }, overview ? 'Numbers show the order of the steps' : step?.caption ?? '', p.caption);
    }
    // While it plays by itself, the steps are not read out one by one: the step it stops at is.
    if (p.live && this.announced !== this.stepNo && this.currentView === 'anim' && !this.playing) {
      this.announced = this.stepNo;
      const step = this.script.steps[this.stepNo - 1];
      const said = step ? (step.caption ? `${step.name}: ${step.caption}` : step.name) : 'Before start';
      const changes = this.changesSaid(this.plans[this.stepNo - 1]);
      if (!this.building) p.live.textContent = changes === '' ? said : `${said}${/[.!?]$/.test(said) ? '' : '.'} ${changes}`;
    }
  }

  /** What a step lights, shows and hides, in sentences read out with its name; empty when it does none of these. */
  private changesSaid(plan: StepPlan | undefined): string {
    if (!plan) return '';
    const byKey = new Map(this.map.parts.map((p) => [p.key, p]));
    const names = (keys: string[]): string => {
      const said = keys.slice(0, SAID_PARTS).map((k) => {
        const p = byKey.get(k);
        // A part with no text and no ID (a commit written without one) is read out by its role and number.
        const name = p ? (p.text ?? p.id ?? (p.number !== null ? `${p.role} ${p.number}` : partName(p))) : k;
        return cut(name, SAID_NAME);
      });
      const more = keys.length - said.length;
      return more > 0 ? `${said.join(', ')} and ${more} more` : said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}` : said.join('');
    };
    const out: string[] = [];
    if (plan.zoomed !== null) out.push(plan.zoomed.length > 0 ? `Zoomed to: ${names(plan.zoomed)}.` : 'Zoomed out: the whole diagram.');
    if (plan.focused.length > 0) out.push(`Look at: ${names(plan.focused)}.`);
    if (plan.shown.length > 0) out.push(`Now shown: ${names(plan.shown)}.`);
    if (plan.hidden.length > 0) out.push(`No longer shown: ${names(plan.hidden)}.`);
    if (plan.valued.length > 0) out.push(`Value changes: ${names(plan.valued)}.`);
    return out.join(' ');
  }

  private readonly onKey = (ev: KeyboardEvent): void => {
    if (this.destroyed) return;
    if (ev.target !== this.stage || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (this.currentView !== 'anim') return;
    if (ev.key === 'ArrowRight') this.next();
    else if (ev.key === 'ArrowLeft') this.prev();
    else if (ev.key === ' ' || ev.key === 'Spacebar') this.toggle();
    else if (ev.key === 'Home') this.reset();
    else return;
    ev.preventDefault();
  };
}
