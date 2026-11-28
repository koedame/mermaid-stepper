import type { Options, ParseResult, ScriptError } from '../script/types.js';
import { FATAL_KINDS } from '../script/types.js';
import { hasScript, parse } from '../script/parse.js';
import { isOptionName, readOption, resolveOptions } from '../script/options.js';
import { attachInserted, attachRendered, currentDefaults, forgetRenderSource, internalError, rememberRenderSource, rememberSandboxed, rememberSource, sandboxedInserted, setDefaults, setRendering, showStaticErrors, watchPage } from '../registry.js';
import { SANDBOXED } from '../report.js';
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
  registerExternalDiagrams?: (diagrams: unknown[]) => unknown;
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

/** What `prepare` found. `spaced` is set when a source got a spacing directive from us. */
interface Prepared {
  pending: Pending[];
  spaced: boolean;
  /** Elements whose source could not be read; their mistake is shown once Mermaid has drawn them. */
  failed: { element: Element; entry: ScriptError }[];
}

const NOTHING: Prepared = { pending: [], spaced: false, failed: [] };

/** Whether to give Mermaid a copy of the source with the spacing directive. */
function wantsWideSpacing(parsed: ParseResult): boolean {
  const fatal = parsed.errors.some((e) => FATAL_KINDS.has(e.kind));
  return !!parsed.script && !fatal && resolveOptions(parsed.script.options, currentDefaults()).spacing === 'wide';
}

/**
 * Keeps the source of each element Mermaid will draw, and finds the mistakes that must be
 * reported even when Mermaid cannot draw the diagram. For `@option spacing wide`, gives
 * Mermaid a copy of the source with a spacing directive (the kept source stays as written).
 */
function prepare(elements: Element[]): Prepared {
  const prepared: Prepared = { pending: [], spaced: false, failed: [] };
  for (const element of elements) {
    // One element that cannot be read must not keep the others from getting a player.
    try {
      if (element.getAttribute('data-processed')) continue;
      // Mermaid is about to draw this element again: an old list of mistakes no longer applies.
      showStaticErrors(element, []);
      const source = elementSource(element);
      rememberSource(element, source);
      if (!hasScript(source)) continue;
      const parsed = parse(source);
      prepared.pending.push({ element, source, parsed, drawn: false });
      if (parsed.script && wantsWideSpacing(parsed)) {
        element.textContent = withWideSpacing(source, parsed.script.direction);
        prepared.spaced = true;
      }
    } catch (error) {
      prepared.failed.push({ element, entry: internalError(error, { phase: 'prepare', element }) });
    }
  }
  return prepared;
}

/**
 * Mermaid's `run` reads directives from each source before it has registered its diagram types
 * when the page never called `initialize`, and then fails on any source with an init directive.
 * Registering an empty list of extra diagrams registers the built-in types without touching
 * the config, so the spacing directive cannot make the page's diagrams fail.
 */
function registerDiagramTypes(m: MermaidLike): void {
  const result = m.registerExternalDiagrams?.([]);
  if (result && typeof (result as Promise<void>).catch === 'function') (result as Promise<void>).catch(() => undefined);
}

/** The elements Mermaid's `run` will draw. With neither `nodes` nor `querySelector` it draws none (and fails). */
function targets(options: RunOptions): Element[] {
  if (options.nodes) return Array.from(options.nodes);
  if (options.querySelector) return Array.from(document.querySelectorAll(options.querySelector));
  return [];
}

/** The SVG Mermaid put straight into an element (not its error picture, which is wrapped in a div). */
function drawnSvg(element: Element, id?: string): SVGSVGElement | null {
  for (const child of Array.from(element.children)) {
    if (child instanceof SVGSVGElement && (id === undefined || child.id === id)) return child;
  }
  return null;
}

/**
 * Called by Mermaid right after it has put the SVG with this id into an element. The element
 * is found among the pending ones rather than by id: ids repeat with `deterministicIds`.
 */
function drawn(id: string, pending: Pending[]): void {
  for (const item of pending) {
    if (item.drawn) continue;
    const svg = drawnSvg(item.element, id);
    if (!svg) continue;
    item.drawn = true;
    attachRendered(item.element as HTMLElement, svg, item.source, item.parsed);
    return;
  }
}

/** After Mermaid has finished: report diagrams it could not draw, sandboxed ones, and ones that could not be read. */
function finish({ pending, failed }: Prepared): void {
  for (const { element, entry } of failed) showStaticErrors(element, [entry]);
  for (const item of pending) {
    if (item.drawn) continue;
    const svg = drawnSvg(item.element);
    if (svg) {
      // Drawn, but the callback did not reach us; attach now.
      item.drawn = true;
      attachRendered(item.element as HTMLElement, svg, item.source, item.parsed);
    } else if (item.element.querySelector(':scope > iframe') && !item.element.querySelector('svg')) {
      showStaticErrors(item.element, [SANDBOXED], item.element.querySelector(':scope > iframe'));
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
      internalError(error, { phase: 'attach', id });
    }
    return user ? user(id) : undefined;
  };
}

function settle(result: Promise<void>, prepared: Prepared): Promise<void> {
  const done = () => {
    try {
      finish(prepared);
    } catch (error) {
      internalError(error, { phase: 'attach' });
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

/**
 * Mermaid could not draw a scripted diagram from a string. There is no element to list the
 * mistakes under, so the ones that keep a diagram static (some of which break Mermaid) go to
 * the console.
 */
function warnBreaking(id: string, parsed: ParseResult | null): void {
  const fatal = parsed?.errors.filter((e) => FATAL_KINDS.has(e.kind)) ?? [];
  if (fatal.length === 0) return;
  const lines = fatal.map((e) => (e.line === null ? e.message : `Line ${e.line}: ${e.message}`)).join('\n');
  console.warn(`mermaid-stepper: Mermaid could not draw the diagram "${id}". Its script has mistakes that keep it static, and some of them break Mermaid:\n${lines}`);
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
    let prepared = NOTHING;
    try {
      // Called with no argument, Mermaid draws `.mermaid`. Passing our callback needs an object,
      // so that default is written out; any object the page passes is left as it is.
      const opts: RunOptions = options === undefined ? { querySelector: '.mermaid' } : { ...options };
      prepared = prepare(targets(opts));
      if (prepared.spaced) registerDiagramTypes(m);
      opts.postRenderCallback = chainCallback(prepared.pending, options?.postRenderCallback);
      call = opts;
    } catch (error) {
      internalError(error, { phase: 'prepare' });
    }
    return settle(originalRun.call(this, call), prepared);
  };

  const originalInit = m.init;
  if (typeof originalInit === 'function') {
    m.init = function (this: unknown, config?: unknown, nodes?: unknown, callback?: Callback) {
      let wrapped = callback;
      let prepared = NOTHING;
      try {
        // The same targets Mermaid's init picks: a selector, one element, or a list of them.
        const list = typeof nodes === 'string'
          ? Array.from(document.querySelectorAll(nodes))
          : nodes instanceof Element
            ? [nodes]
            : nodes
              ? Array.from(nodes as ArrayLike<Element>)
              : Array.from(document.querySelectorAll('.mermaid'));
        prepared = prepare(list);
        if (prepared.spaced) registerDiagramTypes(m);
        wrapped = chainCallback(prepared.pending, callback);
      } catch (error) {
        internalError(error, { phase: 'prepare' });
      }
      return settle(originalInit.call(this, config, nodes, wrapped), prepared);
    };
  }

  const originalRender = m.render;
  m.render = function (this: unknown, id: string, text: string, container?: Element) {
    let call = text;
    let scripted = false;
    let parsed: ParseResult | null = null;
    try {
      // A new drawing under this id replaces whatever was drawn under it before.
      forgetRenderSource(id);
      if (typeof text === 'string' && hasScript(text)) {
        scripted = true;
        parsed = parse(text);
        if (parsed.script && wantsWideSpacing(parsed)) call = withWideSpacing(text, parsed.script.direction);
        setRendering(id, true);
        watchPage();
      }
    } catch (error) {
      internalError(error, { phase: 'render', id });
    }
    const result = originalRender.call(this, id, call, container);
    if (!scripted) return result;
    const after = () => {
      setRendering(id, false);
    };
    return Promise.resolve(result).then(
      (r) => {
        after();
        try {
          // With securityLevel "sandbox", Mermaid gives a frame instead of an SVG.
          const frame = typeof r.svg === 'string' && /^\s*<iframe\b/.test(r.svg) ? /\bsrc="([^"]*)"/.exec(r.svg)?.[1] : undefined;
          if (frame !== undefined) rememberSandboxed(frame);
          else rememberRenderSource(id, text);
          const bind = r.bindFunctions;
          r.bindFunctions = (element: Element) => {
            bind?.(element);
            try {
              const svg = Array.from(element.querySelectorAll('svg')).find((s) => s.id === id);
              if (svg) attachInserted(svg);
              const shown = frame === undefined ? undefined : Array.from(element.querySelectorAll('iframe')).find((f) => f.getAttribute('src') === frame);
              if (shown) sandboxedInserted(shown);
            } catch (error) {
              internalError(error, { phase: 'attach', id });
            }
          };
        } catch (error) {
          internalError(error, { phase: 'attach', id });
        }
        return r;
      },
      (error: unknown) => {
        after();
        warnBreaking(id, parsed);
        throw error;
      },
    );
  };

  Object.defineProperty(m, INSTALLED, { value: true });
  return mermaid;
}
