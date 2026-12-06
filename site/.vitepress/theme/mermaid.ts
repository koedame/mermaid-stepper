// Loads Mermaid and mermaid-stepper in the browser, once, and draws a source into an element.
import type { Mermaid } from 'mermaid';

type Stepper = typeof import('mermaid-stepper');

let loading: Promise<{ mermaid: Mermaid; stepper: Stepper }> | undefined;

/**
 * Mermaid with mermaid-stepper attached. Both are loaded the first time a page needs them.
 *
 * d3-transition is loaded with them: Mermaid's flowchart tooltips call `transition()` on a d3
 * selection, which d3-transition adds when it loads. Mermaid imports it only through `d3`, whose
 * package says it has no side effects, so the bundle leaves it out unless it is imported here.
 */
export function load(): Promise<{ mermaid: Mermaid; stepper: Stepper }> {
  loading ??= Promise.all([import('mermaid'), import('mermaid-stepper'), import('d3-transition')]).then(([m, stepper]) => {
    const mermaid = m.default;
    stepper.install(mermaid);
    return { mermaid, stepper };
  });
  return loading;
}

const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

/**
 * Mermaid scales a drawing down to the width of the page. On a phone that makes the labels of a
 * wide diagram too small to read, so a drawing is never narrower than this (or than itself), and
 * the page scrolls sideways instead.
 */
const MIN_WIDTH = 560;

let drawn = 0;

/**
 * Draws `source` with Mermaid and puts the drawing into `host`, where mermaid-stepper gives it a
 * player when it has a script. Each drawing gets a new id, so the one it replaces never shares it.
 * Throws Mermaid's error when Mermaid cannot read the source. `minWidth` is the narrowest the drawing
 * is made (see MIN_WIDTH); a small preview of a diagram passes 0, so that it can be scaled down to fit.
 */
export async function draw(host: HTMLElement, source: string, dark: boolean, minWidth: number = MIN_WIDTH): Promise<Stepper> {
  const { mermaid, stepper } = await load();
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: dark ? 'dark' : 'default',
    // The dark theme's edge labels are #ccc on #585858 (4.43:1); this background makes it 7:1.
    themeVariables: dark ? { edgeLabelBackground: '#3a3a3a' } : {},
    fontFamily: FONT,
  });
  const id = `ms-diagram-${++drawn}`;
  try {
    const { svg, bindFunctions } = await mermaid.render(id, source);
    host.innerHTML = svg;
    const drawing = host.querySelector('svg');
    const width = drawing?.viewBox.baseVal?.width ?? 0;
    if (drawing && width > 0 && minWidth > 0) drawing.style.minWidth = `${Math.min(width, minWidth)}px`;
    bindFunctions?.(host);
  } finally {
    // When Mermaid fails, it can leave its drawing area in the page.
    document.getElementById(`d${id}`)?.remove();
  }
  return stepper;
}

/** The source without its script: what Mermaid alone draws, and what any other Mermaid tool shows. */
export function withoutScript(source: string): string {
  return source.split('\n').filter((line) => !/^\s*%%\s*@/.test(line)).join('\n');
}
