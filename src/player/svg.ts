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

/**
 * Shows or hides an element. `display` is used because a child's `visibility` can override its
 * parent's. An element already so is not written: a frame then changes only what it must.
 */
export function show(el: Element, visible: boolean): void {
  if (visible) el.removeAttribute('display');
  else if (el.getAttribute('display') !== 'none') el.setAttribute('display', 'none');
}

/** Sets an attribute, unless it already has that value (writing the same value still makes the browser work the style out again). */
export function setAttr(el: Element, name: string, value: string): void {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

/** Sets the text of an element, unless it already has that text. */
export function setText(el: Element, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

export const toneVar = (tone: number): string => `var(--ms-t${tone})`;

/** The tone for a part that is on the page (the step buttons and the caption), not on the drawing. */
export const pageToneVar = (tone: number): string => `var(--ms-pt${tone})`;
