export const SVG_NS = 'http://www.w3.org/2000/svg';

type Attrs = Record<string, string | number>;

/** Creates an SVG element with attributes, optionally appended to a parent. */
export function svgEl<K extends keyof SVGElementTagNameMap>(name: K, attrs: Attrs = {}, parent?: Element): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, name);
  // Own properties only: something another script added to Object.prototype must not become an attribute.
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (parent) parent.appendChild(el);
  return el;
}

/** Creates an HTML element with attributes and text, optionally appended to a parent. */
export function htmlEl<K extends keyof HTMLElementTagNameMap>(name: K, attrs: Attrs = {}, text?: string, parent?: Element): HTMLElementTagNameMap[K] {
  const el = document.createElement(name);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text !== undefined) el.textContent = text;
  if (parent) parent.appendChild(el);
  return el;
}

/** Shows or hides an element. `display` is used because a child's `visibility` can override its parent's. */
export function show(el: Element, visible: boolean): void {
  if (visible) el.removeAttribute('display');
  else el.setAttribute('display', 'none');
}

export const toneVar = (tone: number): string => `var(--ms-t${tone})`;
