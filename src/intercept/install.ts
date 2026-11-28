import type { Options, ParseResult } from '../script/types.js';
import { FATAL_KINDS } from '../script/types.js';
import { hasScript, parse } from '../script/parse.js';
import { isOptionName, readOption, resolveOptions } from '../script/options.js';
import { attachRendered, currentDefaults, internalError, rememberRenderSource, rememberSource, renderSource, setDefaults, showStaticErrors, players } from '../registry.js';
import { elementSource, withWideSpacing } from './source.js';

/* The parts of Mermaid's object this library uses. */
type Callback = (id: string) => unknown;
interface RunOptions {
  querySelector?: string;
  nodes?: ArrayLike<Element>;
  postRenderCallback?: Callback;
  suppressErrors?: boolean;
}
interface RenderResult {
  svg: string;
  bindFunctions?: (element: Element) => void;
}
interface MermaidLike {
  run: (options?: RunOptions) => Promise<void>;
  render: (id: string, text: string, container?: Element) => Promise<RenderResult>;
  init?: (config?: unknown, nodes?: unknown, callback?: Callback) => Promise<void>;
}

const INSTALLED = Symbol.for('mermaid-stepper.installed');

function isMermaid(value: unknown): value is MermaidLike {
  return (typeof value === 'object' || typeof value === 'function') && value !== null
    && typeof (value as MermaidLike).run === 'function' && typeof (value as MermaidLike).render === 'function';
}

/** Reads the defaults given to `install`; values that `@option` would not accept are left out. */
function readDefaults(options: unknown): Partial<Options> {
  const out: Record<string, unknown> = {};
  const ignored: string[] = [];
  if (options && typeof options === 'object') {
    for (const [name, value] of Object.entries(options)) {
      const read = isOptionName(name) ? readOption(name, String(value)) : undefined;
      if (read === undefined) ignored.push(name);
      else out[name] = read;
    }
  }
  if (ignored.length > 0) console.warn(`mermaid-stepper: ignored install options: ${ignored.join(', ')}.`);
  return out as Partial<Options>;
}

/** A diagram Mermaid is about to draw from an element. */
interface Pending {
  element: Element;
  source: string;
  parsed: ParseResult;
  drawn: boolean;
}

/**
 * Keeps the source of each element Mermaid will draw, and finds the mistakes that must be
 * reported even when Mermaid cannot draw the diagram. For `@option spacing wide`, gives
 * Mermaid a copy of the source with a spacing directive (the kept source stays as written).
 */
function prepare(elements: Element[]): Pending[] {
  const pending: Pending[] = [];
  for (const element of elements) {
    if (element.getAttribute('data-processed')) continue;
    const source = elementSource(element);
    rememberSource(element, source);
    if (!hasScript(source)) continue;
    const parsed = parse(source);
    pending.push({ element, source, parsed, drawn: false });
    const fatal = parsed.errors.some((e) => FATAL_KINDS.has(e.kind));
    if (parsed.script && !fatal && resolveOptions(parsed.script.options, currentDefaults()).spacing === 'wide') {
      element.textContent = withWideSpacing(source, parsed.script.direction);
    }
  }
  return pending;
}

function targets(options: RunOptions): Element[] {
  if (options.nodes) return Array.from(options.nodes);
  if (options.querySelector) return Array.from(document.querySelectorAll(options.querySelector));
  return [];
}

/** Called by Mermaid right after it has put the SVG with this id into the page. */
function drawn(id: string, pending: Pending[]): void {
  const svg = document.getElementById(id);
  if (!(svg instanceof SVGSVGElement) || !svg.parentElement) return;
  const item = pending.find((p) => p.element === svg.parentElement);
  if (!item) return;
  item.drawn = true;
  attachRendered(svg.parentElement, svg, item.source, item.parsed);
}

/** After Mermaid has finished: report diagrams it could not draw, and sandboxed ones. */
function finish(pending: Pending[]): void {
  for (const item of pending) {
    if (item.drawn) continue;
    if (item.element.querySelector(':scope > iframe') && !item.element.querySelector('svg')) {
      showStaticErrors(item.element, [{ kind: 'sandboxed', line: null, message: 'Mermaid draws this diagram in a sandboxed frame (securityLevel "sandbox"), so it cannot be animated' }]);
    } else {
      const errors = item.parsed.errors.filter((e) => FATAL_KINDS.has(e.kind));
      if (errors.length > 0) showStaticErrors(item.element, item.parsed.errors);
    }
  }
}

/** Wraps the user's callback so the player is attached first, then theirs runs with the same argument. */
function chainCallback(pending: Pending[], user: Callback | undefined): Callback {
  return (id: string) => {
    try {
      drawn(id, pending);
    } catch (error) {
      internalError(error);
    }
    return user ? user(id) : undefined;
  };
}

function settle(result: Promise<void>, pending: Pending[]): Promise<void> {
  const done = () => {
    try {
      finish(pending);
    } catch (error) {
      internalError(error);
    }
  };
  return Promise.resolve(result).then(
    (value) => {
      done();
      return value;
    },
    (error: unknown) => {
      done();
      throw error;
    },
  );
}

let observer: MutationObserver | null = null;

/** Attaches to SVGs from `render` once they are put into the page, for pages that never call `bindFunctions`. */
function watchInsertions(): void {
  if (observer || typeof MutationObserver !== 'function') return;
  observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of Array.from(record.addedNodes)) {
        if (!(node instanceof Element)) continue;
        const svgs = node instanceof SVGSVGElement ? [node] : Array.from(node.querySelectorAll('svg[id]'));
        for (const svg of svgs) insertedSvg(svg as SVGSVGElement);
      }
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
}

function insertedSvg(svg: SVGSVGElement): void {
  const source = renderSource(svg.id);
  const host = svg.parentElement;
  if (source === undefined || !host || !svg.isConnected) return;
  if (players.some((p) => p.owns(svg))) return;
  try {
    attachRendered(host, svg, source);
  } catch (error) {
    internalError(error);
  }
}

/**
 * Attaches the library to a Mermaid object: wraps `run`, `init` and `render` so that diagrams
 * drawn from now on with a script get a player. Calling it again changes only the defaults.
 * Returns the object it was given.
 */
export function install<T>(mermaid: T, options?: Partial<Record<keyof Options, unknown>>): T {
  if (!isMermaid(mermaid)) {
    console.warn('mermaid-stepper: install() needs the Mermaid object (with run and render); nothing was attached.');
    return mermaid;
  }
  if (options !== undefined) setDefaults(readDefaults(options));
  const m = mermaid as MermaidLike & { [INSTALLED]?: boolean };
  if (m[INSTALLED]) return mermaid;

  const originalRun = m.run;
  m.run = function (this: unknown, options?: RunOptions) {
    let call = options;
    let pending: Pending[] = [];
    try {
      const opts: RunOptions = { ...(options ?? {}) };
      // Mermaid needs one of the two; with neither it fails. Fill in its own default.
      if (!opts.nodes && !opts.querySelector) opts.querySelector = '.mermaid';
      pending = prepare(targets(opts));
      opts.postRenderCallback = chainCallback(pending, options?.postRenderCallback);
      call = opts;
    } catch (error) {
      internalError(error);
    }
    return settle(originalRun.call(this, call), pending);
  };

  const originalInit = m.init;
  if (typeof originalInit === 'function') {
    m.init = function (this: unknown, config?: unknown, nodes?: unknown, callback?: Callback) {
      let wrapped = callback;
      let pending: Pending[] = [];
      try {
        // The same targets Mermaid's init picks: a selector, one element, or a list of them.
        const list = typeof nodes === 'string'
          ? Array.from(document.querySelectorAll(nodes))
          : nodes instanceof Element
            ? [nodes]
            : nodes
              ? Array.from(nodes as ArrayLike<Element>)
              : Array.from(document.querySelectorAll('.mermaid'));
        pending = prepare(list);
        wrapped = chainCallback(pending, callback);
      } catch (error) {
        internalError(error);
      }
      return settle(originalInit.call(this, config, nodes, wrapped), pending);
    };
  }

  const originalRender = m.render;
  m.render = function (this: unknown, id: string, text: string, container?: Element) {
    let call = text;
    let scripted = false;
    try {
      if (typeof text === 'string' && hasScript(text)) {
        scripted = true;
        rememberRenderSource(id, text);
        const parsed = parse(text);
        const fatal = parsed.errors.some((e) => FATAL_KINDS.has(e.kind));
        if (parsed.script && !fatal && resolveOptions(parsed.script.options, currentDefaults()).spacing === 'wide') {
          call = withWideSpacing(text, parsed.script.direction);
        }
        watchInsertions();
      }
    } catch (error) {
      internalError(error);
    }
    const result = originalRender.call(this, id, call, container);
    if (!scripted) return result;
    return Promise.resolve(result).then((r) => {
      try {
        const bind = r.bindFunctions;
        r.bindFunctions = (element: Element) => {
          bind?.(element);
          try {
            const svg = Array.from(element.querySelectorAll('svg')).find((s) => s.id === id);
            if (svg) insertedSvg(svg);
          } catch (error) {
            internalError(error);
          }
        };
      } catch (error) {
        internalError(error);
      }
      return r;
    });
  };

  Object.defineProperty(m, INSTALLED, { value: true });
  return mermaid;
}
