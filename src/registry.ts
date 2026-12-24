import type { Options, ParseResult } from './script/types.js';
import { FATAL_KINDS } from './script/types.js';
import { hasScript, parse } from './script/parse.js';
import { resolveOptions } from './script/options.js';
import { hasSize, readDiagram } from './diagram/read.js';
import { Player } from './player/player.js';
import type { Redraw } from './player/frames.js';
import { namedParts, tooManyNamed } from './player/resolve.js';
import { LIMITS } from './script/types.js';
import { internalError, SANDBOXED, showStaticErrors, UNREADABLE_REASONS, unreadableDiagram, unsupportedVersion } from './report.js';
import { markPrepared, noticeStranded } from './detached.js';
import { dedent, hasWideSpacing, wideSpacingLine } from './intercept/source.js';
import { drawnByMajor } from './version.js';

/** The players on the page, in the order they were attached. */
export let players: readonly Player[] = Object.freeze([]);

let defaults: Partial<Options> = {};
/** Values given to `install` as `enforce`: no `@option` can change them. */
let enforced: Partial<Options> = {};
const sourcesByElement = new WeakMap<Element, string>();
/** The source each SVG with a player was attached with. It stays after the page takes the SVG out. */
const sourcesBySvg = new WeakMap<Element, string>();
/**
 * A drawing Mermaid finished from a string, not put into the page yet: its render id, what its
 * text adds up to (the same before and after the page puts it in), and its source, or `null` for
 * a drawing without a script.
 */
interface Finished {
  id: string;
  text: string;
  source: string | null;
}
/** The latest drawings finished from a string, oldest first, until their SVG is put into the page. */
const finished: Finished[] = [];
/** How many drawings finished from a string are kept until they are put into the page. */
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
let redrawWith: Redraw | null = null;

export function setRedraw(redraw: Redraw | null): void {
  redrawWith = redraw;
}

function redrawOf(): Redraw | null {
  if (redrawWith) return redrawWith;
  const page = (globalThis as { mermaid?: { render?: (id: string, text: string) => Promise<{ svg: string }> } }).mermaid;
  const render = page?.render;
  return typeof render === 'function' ? (id, text) => render.call(page, id, text).then((r) => r.svg) : null;
}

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
  markPrepared(element);
  sourcesByElement.set(element, source);
}

/**
 * Called when Mermaid has finished a drawing from a string, with the SVG it returns: keeps its
 * source, with its id and text, until that SVG is put into the page. `source` is `null` for a
 * drawing without a script, which is kept only when an earlier drawing under that id is, so that
 * the drawing put in is told apart from it. Only the latest RENDER_SOURCES drawings are kept.
 */
export function renderFinished(id: string, svg: string, source: string | null): void {
  if (source === null && !finished.some((f) => f.id === id)) return;
  finished.push({ id, text: textOfMarkup(svg), source });
  if (finished.length > RENDER_SOURCES) finished.splice(0, finished.length - RENDER_SOURCES);
}

/**
 * Takes the drawing an SVG put into the page was made as: of the drawings kept under its id, the
 * latest with the same text, or, when none has it (the page changed it on the way), the latest.
 */
function takeFinished(svg: SVGSVGElement): Finished | undefined {
  if (svg.id === '' || !finished.some((f) => f.id === svg.id)) return undefined;
  const text = fingerprint(svg.textContent ?? '');
  let latest = -1;
  for (let k = finished.length - 1; k >= 0; k--) {
    const f = finished[k] as Finished;
    if (f.id !== svg.id) continue;
    if (latest < 0) latest = k;
    if (f.text === text) return finished.splice(k, 1)[0];
  }
  return latest < 0 ? undefined : finished.splice(latest, 1)[0];
}

/** Character references a browser writes when it turns a drawing into markup. */
const REFERENCES = new Map([['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', "'"], ['nbsp', '\u00a0']]);

/**
 * What the text of an SVG given as markup adds up to: the same as its `textContent` once the page
 * has put it in. The markup is not parsed: the text is what lies outside its tags (with quoted
 * attribute values) and comments, with the character references a browser writes read back.
 * Markup this does not read the same way only fails to match, and then the latest drawing under
 * the id is taken.
 */
function textOfMarkup(markup: string): string {
  let text = '';
  let k = 0;
  while (k < markup.length) {
    const open = markup.indexOf('<', k);
    if (open < 0) {
      text += markup.slice(k);
      break;
    }
    text += markup.slice(k, open);
    if (markup.startsWith('<!--', open)) {
      const close = markup.indexOf('-->', open + 4);
      k = close < 0 ? markup.length : close + 3;
      continue;
    }
    let quote = '';
    k = markup.length;
    for (let j = open + 1; j < markup.length; j++) {
      const c = markup[j];
      if (quote !== '') {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '>') {
        k = j + 1;
        break;
      }
    }
  }
  const read = text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] !== '#') return REFERENCES.get(name) ?? whole;
    const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
  return fingerprint(read);
}

/** A short stand-in for a long text: its length and a 32-bit FNV-1a hash. */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let k = 0; k < text.length; k++) {
    hash ^= text.charCodeAt(k);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${text.length}:${(hash >>> 0).toString(36)}`;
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
  const source = sourcesBySvg.get(svg) ?? takeFinished(svg)?.source;
  if (source === undefined || source === null) return;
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
      noticeStranded(records);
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

/** Mermaid 13 hands the library no way to change the source it draws, so `spacing wide` cannot be applied: that is listed as a mistake. */
function withoutWideSpacingFrom13(result: ParseResult, svg: SVGSVGElement, source: string): ParseResult {
  const script = result.script;
  if ((drawnByMajor(svg) ?? 0) < 13 || !script || pageOptions(script.options).spacing !== 'wide' || !hasWideSpacing(script.kind)) return result;
  return { ...result, errors: [...result.errors, { kind: 'bad-value', line: wideSpacingLine(source), message: '"spacing wide" is not supported with Mermaid 13 yet; Mermaid\'s own spacing is used' }] };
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
  const result = withoutWideSpacingFrom13(parsed ?? parse(source), svg, source);
  const fatal = result.errors.some((e) => FATAL_KINDS.has(e.kind));
  if (fatal || !result.script) {
    // Without a fatal mistake and without a script, the `%% @` words were only comments.
    showStaticErrors(host, fatal ? result.errors : [], svg);
    return null;
  }
  const snapshot = { parent: svg.parentNode, next: svg.nextSibling, attrs: svg.getAttributeNames().map((n) => [n, svg.getAttribute(n) as string] as const) };
  let player: Player;
  try {
    // The first thing a reader says did not match is the reason: what it says after follows from it.
    let reason: string | null = null;
    const map = readDiagram(svg, result.script.kind, source, (said) => {
      reason ??= said;
      return null;
    });
    if (!map) {
      const unsupported = unsupportedVersion(svg);
      if (!warnedUnreadable) {
        warnedUnreadable = true;
        console.warn(unsupported !== null
          ? `mermaid-stepper: could not read a diagram Mermaid drew, so it stays static: ${unsupported}.`
          : reason === null
          ? `mermaid-stepper: could not find the nodes in a diagram Mermaid drew, so it stays static. The likely reasons: ${UNREADABLE_REASONS}.`
          : `mermaid-stepper: could not match a diagram Mermaid drew with its source, so it stays static: ${reason}.`);
      }
      showStaticErrors(host, [...result.errors, unreadableDiagram(reason, unsupported)], svg);
      return null;
    }
    if (!hasSize(map) && typeof ResizeObserver !== 'function') {
      // Drawn while hidden, in a browser that cannot say when it is shown: there is nothing to lay out.
      showStaticErrors(host, [...result.errors, { kind: 'unreadable-diagram', line: null, message: 'This diagram was drawn while hidden, and this browser cannot tell when it is shown' }], svg);
      return null;
    }
    // What the script lights, shows and hides is counted once the drawing says how far its ranges reach.
    const named = namedParts(result.script, map);
    if (named > LIMITS.namedParts) {
      showStaticErrors(host, [...result.errors, tooManyNamed(named)], svg);
      return null;
    }
    const options = pageOptions(result.script.options);
    player = new Player(host, svg, result.script, result.errors, map, source, options, remove, redrawOf());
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
    const text = source ?? sourcesBySvg.get(svg) ?? sourcesByElement.get(element) ?? (host ? sourcesByElement.get(host) : undefined) ?? takeFinished(svg)?.source;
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
