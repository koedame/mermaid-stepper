import type { Options, ParseResult, ScriptError } from './script/types.js';
import { FATAL_KINDS } from './script/types.js';
import { hasScript, parse } from './script/parse.js';
import { resolveOptions } from './script/options.js';
import { readDiagram } from './diagram/read.js';
import { Player } from './player/player.js';
import { htmlEl } from './player/svg.js';
import { ensureStyles } from './player/styles.js';
import { dedent } from './intercept/source.js';

declare const __MERMAID_RANGE__: string;

/** The players on the page, in the order they were attached. */
export let players: readonly Player[] = Object.freeze([]);

let defaults: Partial<Options> = {};
const sourcesByElement = new WeakMap<Element, string>();
/** The source each SVG with a player was attached with. It stays after the page takes the SVG out. */
const sourcesBySvg = new WeakMap<Element, string>();
/** Sources of diagrams drawn from a string, by render id, until their SVG is put into the page. */
const sourcesById = new Map<string, string>();
/** How many sources drawn from a string, but not put into the page yet, are kept. */
const RENDER_SOURCES = 100;
/** Render ids Mermaid is drawing right now; their SVG is in the page while it draws, but not finished. */
const rendering = new Set<string>();
const panels = new WeakMap<Element, HTMLElement>();
/** SVGs put back by `destroy()`; seeing them inserted again must not attach a new player. */
const released = new WeakSet<Element>();
let warnedUnreadable = false;

export function setDefaults(options: Partial<Options>): void {
  defaults = { ...defaults, ...options };
}

export function currentDefaults(): Partial<Options> {
  return defaults;
}

/** Keeps the source of an element that Mermaid is about to replace with its drawing. */
export function rememberSource(element: Element, source: string): void {
  sourcesByElement.set(element, source);
}

/**
 * Keeps the source of a diagram drawn from a string, by the id of its SVG, until that SVG is
 * put into the page. Only the latest RENDER_SOURCES are kept.
 */
export function rememberRenderSource(id: string, source: string): void {
  sourcesById.delete(id);
  sourcesById.set(id, source);
  for (const old of sourcesById.keys()) {
    if (sourcesById.size <= RENDER_SOURCES) break;
    sourcesById.delete(old);
  }
}

/** Forgets the source kept for a render id, before that id is drawn again. */
export function forgetRenderSource(id: string): void {
  sourcesById.delete(id);
}

/** Marks a render id as being drawn (its SVG is not finished), or as finished. */
export function setRendering(id: string, busy: boolean): void {
  if (busy) rendering.add(id);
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
      internalError(error);
    }
  }
}

/**
 * Attaches a player to an SVG that has just been put into the page, when its source is known:
 * a diagram drawn from a string, or a diagram whose element the page took out and put back.
 */
export function attachInserted(svg: SVGSVGElement): void {
  if (!svg.isConnected || released.has(svg) || players.some((p) => p.owns(svg))) return;
  // A copy of a diagram that has a player (a zoom view, say) carries its overlay: leave it alone.
  if (svg.querySelector(':scope > .ms-overlay')) return;
  const host = svg.parentElement;
  if (!host) return;
  let source = sourcesBySvg.get(svg);
  if (source === undefined && svg.id !== '' && !rendering.has(svg.id)) {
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
        }
      }
    } catch (error) {
      internalError(error);
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
}

function register(player: Player): void {
  players = Object.freeze([...players, player]);
  watchPage();
}

/** Shows the mistakes of a diagram that stays static, right after its element. */
export function showStaticErrors(host: Element, errors: ScriptError[]): void {
  panels.get(host)?.remove();
  panels.delete(host);
  if (errors.length === 0) return;
  ensureStyles(host.ownerDocument);
  const panel = htmlEl('div', { class: 'ms-errors', 'data-ms-part': 'errors' });
  const ul = htmlEl('ul', {}, undefined, panel);
  for (const e of errors) {
    const attrs: Record<string, string | number> = { 'data-ms-kind': e.kind };
    if (e.line !== null) attrs['data-ms-line'] = e.line;
    htmlEl('li', attrs, e.line === null ? e.message : `Line ${e.line}: ${e.message}`, ul);
  }
  host.after(panel);
  panels.set(host, panel);
}

export function internalError(error: unknown): ScriptError {
  console.error('mermaid-stepper: something went wrong; the diagram is left as Mermaid drew it.', error);
  return { kind: 'internal', line: null, message: 'Something went wrong inside mermaid-stepper; the diagram is left as Mermaid drew it' };
}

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
    showStaticErrors(host, fatal ? result.errors : []);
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
      showStaticErrors(host, [...result.errors, { kind: 'unreadable-diagram', line: null, message: `The nodes of this diagram could not be read; supported Mermaid versions are ${__MERMAID_RANGE__}` }]);
      return null;
    }
    const options = resolveOptions(result.script.options, defaults);
    player = new Player(host, svg, result.script, result.errors, map, options, remove);
  } catch (error) {
    restore(svg, snapshot);
    showStaticErrors(host, [...result.errors, internalError(error)]);
    return null;
  }
  showStaticErrors(host, []);
  released.delete(svg);
  sourcesBySvg.set(svg, source);
  register(player);
  // Listeners of the ready event can find the player from here on.
  player.start();
  return player;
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
  } catch {
    // Nothing more can be done; the error has been reported.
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
    const host = (element === svg ? svg.parentElement : element) as HTMLElement | null;
    const text = source ?? sourcesBySvg.get(svg) ?? sourcesByElement.get(element) ?? (host ? sourcesByElement.get(host) : undefined) ?? sourcesById.get(svg.id);
    if (typeof text !== 'string' || !host) {
      console.warn('mermaid-stepper: attach() has no source for this diagram; pass it as the second argument.');
      return null;
    }
    return attachRendered(host, svg, text);
  } catch (error) {
    internalError(error);
    return null;
  }
}
