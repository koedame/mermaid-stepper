import type { DiagramKind, Direction, Options, ParseResult, ScriptError } from '../script/types.js';
import { FATAL_KINDS } from '../script/types.js';
import { diagramWord, hasScript, parse } from '../script/parse.js';
import { WORD_SINCE } from '../script/kinds.js';
import { isOptionName, optionRange, readOption } from '../script/options.js';
import { setRedraw, attachInserted, attachRendered, internalError, isDrawing, pageOptions, rememberSandboxed, rememberSource, renderFinished, sandboxedInserted, setDefaults, setRendering, showStaticErrors, watchPage } from '../registry.js';
import { SANDBOXED } from '../report.js';
import { INSTALLED } from '../detached.js';
import { elementSource, hasWideSpacing, wideSpacingLine, withWideSpacing } from './source.js';
import { registerExtension, usesExtensions } from './extension.js';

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
  detectType?: (text: string) => string;
}


function isMermaid(value: unknown): value is MermaidLike {
  return (typeof value === 'object' || typeof value === 'function') && value !== null
    && typeof (value as MermaidLike).run === 'function' && typeof (value as MermaidLike).render === 'function';
}

/** What `install` takes: defaults for the `@option` names, and under `enforce` values no `@option` can change. */
export type InstallOptions = Partial<Record<keyof Options, unknown>> & { enforce?: Partial<Record<keyof Options, unknown>> };

/**
 * Reads option values given to `install`; values that `@option` would not accept are left out,
 * and named in one warning. `enforce` is read by the caller.
 */
function readOptions(options: object, what: string): Partial<Options> {
  const out: Record<string, unknown> = {};
  const ignored: string[] = [];
  for (const [name, value] of Object.entries(options)) {
    if (what === 'install options' && name === 'enforce') continue;
    if (!isOptionName(name)) {
      ignored.push(`${name} (not an option)`);
      continue;
    }
    const read = typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? readOption(name, String(value)) : undefined;
    if (read === undefined) ignored.push(`${name} (takes ${optionRange(name)})`);
    else out[name] = read;
  }
  if (ignored.length > 0) console.warn(`mermaid-stepper: ignored ${what}: ${ignored.join(', ')}.`);
  return out as Partial<Options>;
}

/** Reads the defaults and the enforced values given to `install`. */
function readInstallOptions(options: unknown): { defaults: Partial<Options>; enforce: Partial<Options> } {
  if (!options || typeof options !== 'object') {
    console.warn('mermaid-stepper: install() takes an object of options as its second argument; it was ignored.');
    return { defaults: {}, enforce: {} };
  }
  const enforce = (options as { enforce?: unknown }).enforce;
  if (enforce !== undefined && (!enforce || typeof enforce !== 'object')) {
    console.warn('mermaid-stepper: "enforce" takes an object of option values, such as { mode: \'step\' }; it was ignored.');
  }
  return {
    defaults: readOptions(options, 'install options'),
    enforce: enforce && typeof enforce === 'object' ? readOptions(enforce, 'enforce options') : {},
  };
}

/** A diagram Mermaid is about to draw from an element. */
interface Pending {
  element: Element;
  source: string;
  parsed: ParseResult;
  drawn: boolean;
}

/** What `prepare` found. */
interface Prepared {
  pending: Pending[];
  /** Diagrams that write `spacing wide`: they get a spacing directive once Mermaid can take it. */
  wide: { item: Pending; kind: DiagramKind; direction: Direction }[];
  /** Elements whose source could not be read; their mistake is shown once Mermaid has drawn them. */
  failed: { element: Element; entry: ScriptError }[];
}

const NOTHING: Prepared = { pending: [], wide: [], failed: [] };

/** Elements whose text we changed for `spacing wide`: the text we wrote, and the source as written. */
const spaced = new WeakMap<Element, { text: string; source: string }>();

/** Whether to give Mermaid a copy of the source with the spacing directive. */
function wantsWideSpacing(parsed: ParseResult): boolean {
  const fatal = parsed.errors.some((e) => FATAL_KINDS.has(e.kind));
  return !!parsed.script && !fatal && pageOptions(parsed.script.options).spacing === 'wide' && hasWideSpacing(parsed.script.kind);
}

/**
 * Keeps the source of each element Mermaid will draw, and finds the mistakes that must be
 * reported even when Mermaid cannot draw the diagram, and the diagrams that want wide spacing.
 */
function prepare(elements: Element[]): Prepared {
  const prepared: Prepared = { pending: [], wide: [], failed: [] };
  for (const element of elements) {
    // One element that cannot be read must not keep the others from getting a player.
    try {
      if (element.getAttribute('data-processed')) continue;
      // Mermaid is about to draw this element again: an old list of mistakes no longer applies.
      showStaticErrors(element, []);
      // An element we gave a spacing directive, read again before Mermaid drew it, still has the source as written.
      const read = elementSource(element);
      const kept = spaced.get(element);
      const source = kept && kept.text === read ? kept.source : read;
      rememberSource(element, source);
      if (!hasScript(source)) continue;
      const parsed = parse(source);
      const item: Pending = { element, source, parsed, drawn: false };
      prepared.pending.push(item);
      if (parsed.script && wantsWideSpacing(parsed)) prepared.wide.push({ item, kind: parsed.script.kind, direction: parsed.script.direction });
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
 * the config, so the spacing directive cannot make the page's diagrams fail. Resolves to
 * whether that worked.
 */
async function registerDiagramTypes(m: MermaidLike): Promise<boolean> {
  if (typeof m.registerExternalDiagrams !== 'function') return false;
  try {
    await m.registerExternalDiagrams([]);
    return true;
  } catch (error) {
    console.warn('mermaid-stepper: Mermaid could not register its diagram types, so "spacing wide" is not used.', error);
    return false;
  }
}

/** Registers Mermaid's diagram types and then gives the diagrams their spacing; never rejects. */
async function withSpacing(m: MermaidLike, prepared: Prepared): Promise<void> {
  const possible = await registerDiagramTypes(m);
  try {
    applySpacing(prepared, possible);
  } catch (error) {
    internalError(error, { phase: 'prepare' });
  }
}

/**
 * Gives each diagram that wants wide spacing its spacing directive, or, when Mermaid cannot
 * take one, keeps Mermaid's spacing and lists why (the diagram is still animated).
 */
function applySpacing(prepared: Prepared, possible: boolean): void {
  for (const { item, kind, direction } of prepared.wide) {
    // Another call has handed the element to Mermaid meanwhile; its text must not change under it.
    if (item.element.getAttribute('data-processed')) continue;
    if (possible) {
      const text = withWideSpacing(item.source, kind, direction);
      item.element.textContent = text;
      spaced.set(item.element, { text, source: item.source });
      continue;
    }
    item.parsed = {
      ...item.parsed,
      errors: [...item.parsed.errors, { kind: 'bad-value', line: wideSpacingLine(item.source), message: '"spacing wide" needs a Mermaid that can register its diagram types first (registerExternalDiagrams); Mermaid\'s own spacing is used' }],
    };
  }
}

/** The elements a selector finds. One that is not valid CSS finds none: Mermaid reports it itself. */
function select(selector: string): Element[] {
  try {
    return Array.from(document.querySelectorAll(selector));
  } catch (error) {
    if (error instanceof DOMException && error.name === 'SyntaxError') return [];
    throw error;
  }
}

/** The elements Mermaid's `run` will draw. With neither `nodes` nor `querySelector` it draws none (and fails). */
function targets(options: RunOptions): Element[] {
  if (options.nodes) return Array.from(options.nodes);
  if (options.querySelector) return select(options.querySelector);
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

/**
 * The mistake for a scripted diagram Mermaid could not draw because it does not know its first
 * word: a use case diagram with Mermaid 11, or `agentflow` without "-beta" before Mermaid 12.4. `null` when Mermaid knows the type (and
 * failed for another reason), or cannot be asked. Asked only once Mermaid has tried to draw, when
 * it has registered its diagram types.
 */
function unknownToMermaid(m: MermaidLike, source: string, parsed: ParseResult | null): ScriptError | null {
  const script = parsed?.script;
  if (!script || typeof m.detectType !== 'function') return null;
  try {
    m.detectType(source);
    return null;
  } catch (error) {
    if (!(error instanceof Error) || error.name !== 'UnknownDiagramError') return null;
    const word = diagramWord(source);
    const since = WORD_SINCE[word];
    return { kind: 'unsupported-diagram', line: null, message: `This Mermaid does not know "${word}" diagrams, so it could not draw this one${since ? ` ("${word}" needs Mermaid ${since} or later)` : ''}` };
  }
}

/** After Mermaid has finished: report diagrams it could not draw, sandboxed ones, and ones that could not be read. */
function finish({ pending, failed }: Prepared, m: MermaidLike): void {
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
      const unknown = errors.length > 0 ? null : unknownToMermaid(m, item.source, item.parsed);
      if (errors.length > 0) showStaticErrors(item.element, item.parsed.errors);
      else if (unknown) showStaticErrors(item.element, [...item.parsed.errors, unknown]);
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

function settle(result: Promise<void>, prepared: Prepared, m: MermaidLike): Promise<void> {
  const done = () => {
    try {
      finish(prepared, m);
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
 * the console, and so does a type of diagram this Mermaid does not have.
 */
function warnBreaking(id: string, parsed: ParseResult | null, unknown: ScriptError | null): void {
  if (unknown) {
    console.warn(`mermaid-stepper: Mermaid could not draw the diagram "${id}". ${unknown.message}.`);
    return;
  }
  const fatal = parsed?.errors.filter((e) => FATAL_KINDS.has(e.kind)) ?? [];
  if (fatal.length === 0) return;
  const lines = fatal.map((e) => (e.line === null ? e.message : `Line ${e.line}: ${e.message}`)).join('\n');
  console.warn(`mermaid-stepper: Mermaid could not draw the diagram "${id}". Its script has mistakes that keep it static, and some of them break Mermaid:\n${lines}`);
}

/** Wraps `run` and `init` of a Mermaid that draws only through them (before Mermaid 13), so each diagram is read before it is drawn. */
function wrapRunAndInit(m: MermaidLike): void {
  const originalRun = m.run;
  m.run = function (this: unknown, options?: RunOptions) {
    let call = options;
    let prepared = NOTHING;
    const run = () => settle(originalRun.call(this, call), prepared, m);
    try {
      // Called with no argument, Mermaid draws `.mermaid`. Passing our callback needs an object,
      // so that default is written out; any object the page passes is left as it is.
      const opts: RunOptions = options === undefined ? { querySelector: '.mermaid' } : { ...options };
      prepared = prepare(targets(opts));
      opts.postRenderCallback = chainCallback(prepared.pending, options?.postRenderCallback);
      call = opts;
    } catch (error) {
      internalError(error, { phase: 'prepare' });
    }
    return prepared.wide.length === 0 ? run() : withSpacing(m, prepared).then(run);
  };

  const originalInit = m.init;
  if (typeof originalInit === 'function') {
    m.init = function (this: unknown, config?: unknown, nodes?: unknown, callback?: Callback) {
      let wrapped = callback;
      let prepared = NOTHING;
      const init = () => settle(originalInit.call(this, config, nodes, wrapped), prepared, m);
      try {
        // The same targets Mermaid's init picks: a selector, one element, or a list of them.
        const list = typeof nodes === 'string'
          ? select(nodes)
          : nodes instanceof Element
            ? [nodes]
            : nodes
              ? Array.from(nodes as ArrayLike<Element>)
              : select('.mermaid');
        prepared = prepare(list);
        wrapped = chainCallback(prepared.pending, callback);
      } catch (error) {
        internalError(error, { phase: 'prepare' });
      }
      return prepared.wide.length === 0 ? init() : withSpacing(m, prepared).then(init);
    };
  }
}

/**
 * Attaches the library to a Mermaid object: wraps `run`, `init` and `render` (from Mermaid 13,
 * registers an extension and wraps `render`) so that diagrams drawn from now on with a script get
 * a player. Calling it again changes only the defaults.
 * Returns the object it was given.
 */
export function install<T>(mermaid: T, options?: InstallOptions): T {
  if (!isMermaid(mermaid)) {
    console.warn('mermaid-stepper: install() needs the Mermaid object (with run and render); nothing was attached.');
    return mermaid;
  }
  if (options !== undefined) {
    const read = readInstallOptions(options);
    setDefaults(read.defaults, read.enforce);
  }
  const m = mermaid as MermaidLike & { [INSTALLED]?: boolean };
  if (m[INSTALLED]) return mermaid;

  const extended = usesExtensions(m);
  if (extended) registerExtension(m);
  else wrapRunAndInit(m);

  const originalRender = m.render;
  setRedraw((id, text) => Promise.resolve(originalRender.call(m, id, text)).then((r) => r.svg));
  m.render = function (this: unknown, id: string, text: string, container?: Element) {
    let call = text;
    let scripted = false;
    let parsed: ParseResult | null = null;
    // Every drawing is counted, with a script or without: while one is under way, the SVG Mermaid
    // has put into the page under this id is not finished, whichever source it is drawing.
    setRendering(id, true);
    try {
      if (typeof text === 'string' && hasScript(text)) {
        scripted = true;
        parsed = parse(text);
        if (parsed.script && !extended && wantsWideSpacing(parsed)) call = withWideSpacing(text, parsed.script.kind, parsed.script.direction);
        watchPage();
      }
    } catch (error) {
      internalError(error, { phase: 'render', id });
    }
    let result: Promise<RenderResult>;
    try {
      result = originalRender.call(this, id, call, container);
    } catch (error) {
      setRendering(id, false);
      throw error;
    }
    return Promise.resolve(result).then(
      (r) => {
        setRendering(id, false);
        if (!scripted) {
          // A drawing without a script: when it is put in, it must not take the source of an earlier drawing under this id.
          try {
            if (typeof r.svg === 'string') renderFinished(id, r.svg, null);
          } catch (error) {
            internalError(error, { phase: 'render', id });
          }
          return r;
        }
        try {
          // With securityLevel "sandbox", Mermaid gives a frame instead of an SVG.
          const frame = typeof r.svg === 'string' && /^\s*<iframe\b/.test(r.svg) ? /\bsrc="([^"]*)"/.exec(r.svg)?.[1] : undefined;
          if (frame !== undefined) rememberSandboxed(frame);
          else if (typeof r.svg === 'string') renderFinished(id, r.svg, text);
          const bind = r.bindFunctions;
          r.bindFunctions = (element: Element) => {
            bind?.(element);
            try {
              const svg = Array.from(element.querySelectorAll('svg')).find((s) => s.id === id && isDrawing(s));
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
        setRendering(id, false);
        try {
          const fatal = parsed?.errors.some((e) => FATAL_KINDS.has(e.kind)) ?? false;
          warnBreaking(id, parsed, fatal || !scripted ? null : unknownToMermaid(m, text, parsed));
        } catch (failure) {
          internalError(failure, { phase: 'render', id });
        }
        throw error;
      },
    );
  };

  Object.defineProperty(m, INSTALLED, { value: true });
  watchPage();
  return mermaid;
}
