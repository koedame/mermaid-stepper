import { hasScript, parse } from '../script/parse.js';
import { attachRendered, internalError, rememberSource } from '../registry.js';
import { markExtensionAttached } from '../detached.js';

interface MountContext {
  source: string;
}

interface Extension {
  kind: 'extension';
  id: string;
  afterMount: (element: Element, result: unknown, state: unknown, mount?: MountContext) => void;
}

export interface ExtensibleMermaid {
  registerPlugins: (plugins: Extension[]) => unknown;
  mount: unknown;
}

export function usesExtensions(value: unknown): value is ExtensibleMermaid {
  const candidate = value as Partial<ExtensibleMermaid> | null;
  return (typeof value === 'object' || typeof value === 'function') && value !== null
    && typeof candidate?.registerPlugins === 'function' && typeof candidate.mount === 'function';
}

function drawnSvg(element: Element): SVGSVGElement | null {
  const own = Array.from(element.children).find((child) => child instanceof SVGSVGElement);
  return (own ?? element.querySelector('svg')) as SVGSVGElement | null;
}

const extension: Extension = {
  kind: 'extension',
  id: 'mermaid-stepper',
  afterMount(element, _result, _state, mount) {
    try {
      const source = mount?.source;
      if (typeof source !== 'string' || !hasScript(source)) return;
      const svg = drawnSvg(element);
      if (!svg) return;
      rememberSource(element, source);
      attachRendered(element as HTMLElement, svg, source, parse(source));
    } catch (error) {
      internalError(error, { phase: 'attach', element });
    }
  },
};

export function registerExtension(mermaid: ExtensibleMermaid): void {
  markExtensionAttached();
  const failed = (error: unknown) => console.warn('mermaid-stepper: Mermaid refused the extension that animates its diagrams, so they get no controls.', error);
  try {
    Promise.resolve(mermaid.registerPlugins([extension])).catch(failed);
  } catch (error) {
    failed(error);
  }
}
