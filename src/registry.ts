import type { Options, ParseResult } from './script/types.js';
import { FATAL_KINDS } from './script/types.js';
import { hasScript, parse } from './script/parse.js';
import { resolveOptions } from './script/options.js';
import { hasSize, readDiagram } from './diagram/read.js';
import { Player } from './player/player.js';
import { internalError, SANDBOXED, showStaticErrors, unreadableDiagram } from './report.js';
import { dedent } from './intercept/source.js';

declare const __MERMAID_RANGE__: string;

/** The players on the page, in the order they were attached. */
export let players: readonly Player[] = Object.freeze([]);

let defaults: Partial<Options> = {};
/** Values given to `install` as `enforce`: no `@option` can change them. */
let enforced: Partial<Options> = {};
const sourcesByElement = new WeakMap<Element, string>();
/** The source each SVG with a player was attached with. It stays after the page takes the SVG out. */
const sourcesBySvg = new WeakMap<Element, string>();
/**
 * Sources of diagrams drawn from a string, by render id, until their SVG is put into the page: for
 * each id, the source of the latest drawing Mermaid finished under it, when that one has a script.
 */
const sourcesById = new Map<string, string>();
/** How many render ids keep a source of a drawing not put into the page yet. */
const RENDER_SOURCES = 100;
/** Frames Mermaid made for scripted diagrams drawn from a string (`securityLevel: 'sandbox'`), by their `src`. */
const sandboxedFrames = new Set<string>();
/**
 * Render ids Mermaid is drawing right now, with how many drawings under each are under way: its
 * SVG is in the page while it draws, but not finished. A page may start the next drawing under
 * an id before the last one has finished (a live preview).
 */
const rendering = new Map<string, number>();
/** SVGs put back by `destroy()`; seeing them inserted again must not attach a new player. */
const released = new WeakSet<Element>();
let warnedUnreadable = false;

export function setDefaults(options: Partial<Options>, enforce: Partial<Options> = {}): void {
  defaults = { ...defaults, ...options };
  enforced = { ...enforced, ...enforce };
}

/** The options a diagram with these `@option` values opens with on this page. */
export function pageOptions(written: Partial<Options>): Options {
  return resolveOptions(written, defaults, enforced);
}

/** Keeps the source of an element that Mermaid is about to replace with its drawing. */
export function rememberSource(element: Element, source: string): void {
  sourcesByElement.set(element, source);
}

/**
 * Called when Mermaid has finished a drawing from a string: keeps its source, by the id of its
 * SVG, until that SVG is put into the page; `null` for a drawing without a script, which so
 * replaces the source of an earlier drawing under that id. Only the latest RENDER_SOURCES ids
 * keep one.
 */
export function renderFinished(id: string, source: string | null): void {
  sourcesById.delete(id);
  if (source === null) return;
  sourcesById.set(id, source);
  for (const old of sourcesById.keys()) {
    if (sourcesById.size <= RENDER_SOURCES) break;
    sourcesById.delete(old);
  }
}

/** Keeps the `src` of the frame Mermaid made for a scripted diagram, to say so once the page shows it. */
export function rememberSandboxed(src: string): void {
  sandboxedFrames.add(src);
  for (const old of sandboxedFrames) {
    if (sandboxedFrames.size <= RENDER_SOURCES) break;
    sandboxedFrames.delete(old);
  }
}

/** Lists the `sandboxed` mistake after a frame of a scripted diagram once the page has put it in. */
export function sandboxedInserted(frame: HTMLIFrameElement): void {
  const src = frame.getAttribute('src');
  if (src === null || !sandboxedFrames.has(src) || !frame.parentElement) return;
  sandboxedFrames.delete(src);
  showStaticErrors(frame.parentElement, [SANDBOXED], frame);
}

/** Marks a drawing under a render id as under way (its SVG is not finished), or as over. */
export function setRendering(id: string, busy: boolean): void {
  const count = (rendering.get(id) ?? 0) + (busy ? 1 : -1);
  if (count > 0) rendering.set(id, count);
  else rendering.delete(id);
}

/** Called when a player is destroyed (`released`) or dropped because its SVG left the page. */
function remove(player: Player, svg: SVGSVGElement, release: boolean): void {
  players = Object.freeze(players.filter((p) => p !== player));
  if (release) released.add(svg);
}

/** Drops the players whose diagram is no longer on the page; their SVG is put back, ready to come back. */
function prune(): void {
  for (const p of players) {
    if (p.isConnected) continue;
    try {
      p.discard();
    } catch (error) {
      players = Object.freeze(players.filter((x) => x !== p));
      internalError(error, { phase: 'cleanup', element: p.element });
    }
  }
}

/**
 * True for the SVG of a drawing: not an `<svg>` inside another one, as an author can write into a
 * label. Such an inner one may carry any id, the id of another drawing too.
 */
export function isDrawing(svg: SVGSVGElement): boolean {
  return !svg.parentElement?.closest('svg');
}

/**
 * True for Mermaid's own unfinished drawing: while it draws under an id, the SVG sits in a
 * container `div#d<id>` that it removes when it is done. Only what it returns is a diagram.
 */
function isUnfinished(svg: SVGSVGElement, host: Element): boolean {
  return svg.id !== '' && host.id === `d${svg.id}` && rendering.has(svg.id);
}

/**
 * Attaches a player to an SVG that has just been put into the page, when its source is known:
 * a diagram drawn from a string, or a diagram whose element the page took out and put back.
 */
export function attachInserted(svg: SVGSVGElement): void {
  if (!svg.isConnected || !isDrawing(svg) || released.has(svg) || players.some((p) => p.owns(svg))) return;
  // A copy of a diagram that has a player (a zoom view, say) carries its overlay: leave it alone.
  if (svg.querySelector(':scope > .ms-overlay')) return;
  const host = svg.parentElement;
  if (!host || isUnfinished(svg, host)) return;
  let source = sourcesBySvg.get(svg);
  if (source === undefined && svg.id !== '') {
    source = sourcesById.get(svg.id);
    sourcesById.delete(svg.id);
  }
  if (source === undefined) return;
  attachRendered(host, svg, source);
}

let observer: MutationObserver | null = null;

/**
 * Watches the page with one observer: when it removes or replaces a diagram, the player is
 * dropped (and its timers stop); when it puts an SVG with a known source in, it gets a player.
 */
export function watchPage(): void {
  if (observer || typeof MutationObserver !== 'function' || typeof document === 'undefined') return;
  observer = new MutationObserver((records) => {
    try {
      if (records.some((r) => r.removedNodes.length > 0)) prune();
      for (const record of records) {
        for (const node of Array.from(record.addedNodes)) {
          if (!(node instanceof Element)) continue;
          const svgs = node instanceof SVGSVGElement ? [node] : Array.from(node.querySelectorAll('svg'));
          for (const svg of svgs) attachInserted(svg);
          if (sandboxedFrames.size === 0) continue;
          const frames = node instanceof HTMLIFrameElement ? [node] : Array.from(node.querySelectorAll('iframe'));
          for (const frame of frames) sandboxedInserted(frame);
        }
      }
    } catch (error) {
      internalError(error, { phase: 'watch' });
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
}

function register(player: Player): void {
  players = Object.freeze([...players, player]);
  watchPage();
}

export { internalError, showStaticErrors };

/**
 * Puts a player on a diagram Mermaid has drawn. Diagrams without a script are left alone;
 * diagrams with a mistake that keeps them static get only the list of mistakes.
 */
export function attachRendered(host: HTMLElement, svg: SVGSVGElement, source: string, parsed?: ParseResult): Player | null {
  const owner = players.find((p) => p.owns(svg));
  const kept = sourcesBySvg.get(svg);
  if (owner && kept !== undefined && sameSource(kept, source)) return owner;
  // A different source for the same drawing: the new script replaces the old one.
  owner?.destroy();
  prune();
  if (!hasScript(source)) return null;
  const result = parsed ?? parse(source);
  const fatal = result.errors.some((e) => FATAL_KINDS.has(e.kind));
  if (fatal || !result.script) {
    // Without a fatal mistake and without a script, the `%% @` words were only comments.
    showStaticErrors(host, fatal ? result.errors : [], svg);
    return null;
  }
  const snapshot = { parent: svg.parentNode, next: svg.nextSibling, attrs: svg.getAttributeNames().map((n) => [n, svg.getAttribute(n) as string] as const) };
  let player: Player;
  try {
    const map = readDiagram(svg);
    if (!map) {
      if (!warnedUnreadable) {
        warnedUnreadable = true;
        console.warn(`mermaid-stepper: could not find the nodes in a diagram Mermaid drew, so it stays static. Supported Mermaid versions: ${__MERMAID_RANGE__}.`);
      }
      showStaticErrors(host, [...result.errors, unreadableDiagram()], svg);
      return null;
    }
    if (!hasSize(map) && typeof ResizeObserver !== 'function') {
      // Drawn while hidden, in a browser that cannot say when it is shown: there is nothing to lay out.
      showStaticErrors(host, [...result.errors, { kind: 'unreadable-diagram', line: null, message: 'This diagram was drawn while hidden, and this browser cannot tell when it is shown' }], svg);
      return null;
    }
    const options = pageOptions(result.script.options);
    player = new Player(host, svg, result.script, result.errors, map, options, remove);
  } catch (error) {
    const entry = internalError(error, { phase: 'attach', element: host });
    restore(svg, snapshot);
    showStaticErrors(host, [...result.errors, entry], svg);
    return null;
  }
  showStaticErrors(host, [], svg);
  released.delete(svg);
  sourcesBySvg.set(svg, source);
  register(player);
  // Listeners of the ready event can find the player from here on.
  player.start();
  // Starting can fail (and stop the player for good); then there is no player to hand out.
  return players.includes(player) ? player : null;
}

/** True when two sources are the same text once indentation and line endings are read as Mermaid reads them. */
function sameSource(a: string, b: string): boolean {
  const norm = (text: string) => dedent(text.replace(/\r\n?/g, '\n')).trim();
  return a === b || norm(a) === norm(b);
}

/** Puts an SVG back the way Mermaid left it after a failed attempt to attach. */
function restore(svg: SVGSVGElement, snapshot: { parent: ParentNode | null; next: Node | null; attrs: (readonly [string, string])[] }): void {
  try {
    const root = svg.closest('.ms-player');
    svg.querySelector(':scope > .ms-overlay')?.remove();
    if (snapshot.parent && svg.parentNode !== snapshot.parent) {
      snapshot.parent.insertBefore(svg, snapshot.next && snapshot.next.parentNode === snapshot.parent ? snapshot.next : root && root.parentNode === snapshot.parent ? root : null);
    }
    if (root && !root.contains(svg)) root.remove();
    for (const name of svg.getAttributeNames()) svg.removeAttribute(name);
    for (const [name, value] of snapshot.attrs) svg.setAttribute(name, value);
  } catch (error) {
    console.error('mermaid-stepper: the drawing could not be put back the way Mermaid left it after the failure above.', error);
  }
}

/** Finds the player of a diagram: by its element, an element inside it, or the id of its SVG. */
export function get(target: unknown): Player | null {
  prune();
  if (typeof target === 'string') return players.find((p) => p.svgId === target) ?? null;
  if (typeof Element !== 'undefined' && target instanceof Element) {
    return players.find((p) => p.owns(target) || p.element === target || p.element.contains(target)) ?? null;
  }
  return null;
}

/**
 * Attaches to a diagram already drawn into `element`. Without `source`, the source kept when
 * Mermaid drew it is used.
 */
export function attach(element: Element, source?: string): Player | null {
  try {
    if (typeof Element === 'undefined' || !(element instanceof Element)) {
      console.warn('mermaid-stepper: attach() needs the element that holds the diagram.');
      return null;
    }
    const svg = element.tagName.toLowerCase() === 'svg' ? (element as SVGSVGElement) : element.querySelector('svg');
    if (!svg) {
      console.warn('mermaid-stepper: attach() found no SVG in the element.');
      return null;
    }
    // Given the SVG of a diagram that has a player, or a part of that player, the diagram's element
    // is the player's: the player's own wrapper goes when it is replaced.
    const owner = players.find((p) => p.owns(svg));
    const host = (owner && element !== owner.element && owner.element.contains(element) ? owner.element : element === svg ? svg.parentElement : element) as HTMLElement | null;
    const text = source ?? sourcesBySvg.get(svg) ?? sourcesByElement.get(element) ?? (host ? sourcesByElement.get(host) : undefined) ?? sourcesById.get(svg.id);
    if (typeof text !== 'string' || !host) {
      console.warn('mermaid-stepper: attach() has no source for this diagram; pass it as the second argument.');
      return null;
    }
    return attachRendered(host, svg, text);
  } catch (error) {
    internalError(error, { phase: 'attach', element });
    return null;
  }
}
