/*
 * How the library tells about mistakes it cannot hand to a player: the list shown with a
 * diagram that stays static, and the report of a failure inside the library.
 */
import type { ScriptError } from './script/types.js';
import { htmlEl } from './player/svg.js';
import { ensureStyles } from './player/styles.js';
import { outsideRange } from './version.js';

declare const __MERMAID_RANGE__: string;

const panels = new WeakMap<Element, HTMLElement>();

/** How many mistakes a list shows: a script of thousands of mistaken lines would take long to lay out. */
export const SHOWN_MISTAKES = 200;

/**
 * Lists mistakes in `parent`: the first SHOWN_MISTAKES of them, each with its line, and after them a
 * line that says how many more there are (all are kept in `player.errors`).
 */
export function listMistakes(errors: readonly ScriptError[], parent: Element): void {
  const ul = htmlEl('ul', {}, undefined, parent);
  for (const e of errors.slice(0, SHOWN_MISTAKES)) {
    const attrs: Record<string, string | number> = { 'data-ms-kind': e.kind };
    if (e.line !== null) attrs['data-ms-line'] = e.line;
    htmlEl('li', attrs, e.line === null ? e.message : `Line ${e.line}: ${e.message}`, ul);
  }
  const more = errors.length - SHOWN_MISTAKES;
  if (more > 0) htmlEl('p', { class: 'ms-more' }, `And ${more.toLocaleString('en-US')} more ${more === 1 ? 'mistake' : 'mistakes'}.`, parent);
}

/**
 * Shows the mistakes of a diagram that stays static. The list goes right after the drawing (the
 * SVG, or Mermaid's sandboxed frame) inside the diagram's element, or at the end of the element
 * when nothing was drawn. So it goes away with the drawing when the page or Mermaid replaces
 * or removes it, and two drawings in one element each have their own list.
 */
export function showStaticErrors(host: Element, errors: ScriptError[], drawing?: Element | null): void {
  const key = drawing ?? host;
  panels.get(key)?.remove();
  panels.delete(key);
  if (errors.length === 0) return;
  ensureStyles(host);
  const panel = htmlEl('div', { class: 'ms-errors', 'data-ms-part': 'errors' });
  listMistakes(errors, panel);
  if (drawing && drawing.parentElement === host) drawing.after(panel);
  else host.append(panel);
  panels.set(key, panel);
}

/** Where the library was when something went wrong inside it. */
export type Phase = 'prepare' | 'render' | 'attach' | 'layout' | 'play' | 'control' | 'cleanup' | 'watch';

/** For each phase: what the library was doing to the diagram, and what that leaves. */
const PHASES: Record<Phase, { doing: string; then: string }> = {
  prepare: { doing: 'reading the script of', then: 'Mermaid draws it without animation' },
  render: { doing: 'preparing', then: 'Mermaid draws it without animation' },
  attach: { doing: 'attaching to', then: 'it is left as Mermaid drew it' },
  layout: { doing: 'laying out', then: 'it is left as Mermaid drew it' },
  play: { doing: 'playing', then: 'it is left as Mermaid drew it' },
  control: { doing: 'changing the step or view of', then: 'it is left as Mermaid drew it' },
  cleanup: { doing: 'removing the player of', then: 'that player is dropped' },
  watch: { doing: 'watching the page for', then: 'diagrams put into the page later may stay static' },
};

/**
 * Reports a failure inside the library on the console, naming the diagram (by its element's id,
 * or the render id) and what the library was doing, and returns the entry for its list.
 */
export function internalError(error: unknown, context: { phase: Phase; element?: Element | null; id?: string }): ScriptError {
  const { doing, then } = PHASES[context.phase];
  const label = context.element?.id || context.id;
  const which = context.phase === 'watch' ? 'diagrams' : label ? `the diagram "${label}"` : 'a diagram';
  const extra: unknown[] = context.element && !context.element.id ? [context.element] : [];
  console.error(`mermaid-stepper: something went wrong while ${doing} ${which}; ${then}.`, ...extra, error);
  return { kind: 'internal', line: null, message: `Something went wrong inside mermaid-stepper while ${doing} this diagram; ${then}` };
}

/** Why no node may be found in a drawing, most likely first. */
export const UNREADABLE_REASONS = `the diagram has no nodes; it uses the hand-drawn look (look: handDrawn), which is not supported; an element with the same id was on the page while Mermaid drew it; the drawing says it is another type of diagram than the source starts (its aria-roledescription); or the Mermaid version is not supported (supported: ${__MERMAID_RANGE__})`;

/**
 * The mistake for a drawing that could not be read: with what its reader says did not match
 * between the source and the drawing, or, when it found nothing of the kind to match, the likely
 * reasons.
 */
export function unreadableDiagram(reason: string | null = null, unsupported: string | null = null): ScriptError {
  if (unsupported !== null) return { kind: 'unreadable-diagram', line: null, message: `What Mermaid drew could not be read, because ${unsupported}` };
  if (reason !== null) return { kind: 'unreadable-diagram', line: null, message: `What Mermaid drew could not be matched with the source, because ${reason}` };
  return { kind: 'unreadable-diagram', line: null, message: `No node could be read from what Mermaid drew. The likely reasons: ${UNREADABLE_REASONS}` };
}

/** The mistake for a diagram Mermaid draws inside a sandboxed frame. */
export const SANDBOXED: ScriptError = { kind: 'sandboxed', line: null, message: 'Mermaid draws this diagram in a sandboxed frame (securityLevel "sandbox"), so it cannot be animated' };

/**
 * What says that a drawing was made by a Mermaid version this library does not support (naming the
 * version it carries in `data-mermaid-version`, and the supported range), or `null` when it carries
 * no version or one inside the range.
 */
export function unsupportedVersion(svg: Element): string | null {
  const version = svg.getAttribute('data-mermaid-version');
  const major = version === null ? null : outsideRange(version, __MERMAID_RANGE__);
  return version === null || major === null ? null : `it was drawn by Mermaid ${version}, and Mermaid ${major}.x is not supported (supported: ${__MERMAID_RANGE__})`;
}
