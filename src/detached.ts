import { hasScript } from './script/parse.js';

export const INSTALLED = Symbol.for('mermaid-stepper.installed');

const HOW_TO_ATTACH = "Attach to the Mermaid that draws with mermaidStepper.install(mermaid), or, with ES modules, import mermaid from 'mermaid-stepper/mermaid'.";

const PREPARED = Symbol.for('mermaid-stepper.prepared');

let warnedReplaced = false;
let warnedStranded = false;
let extensionAttached = false;

export function markExtensionAttached(): void {
  extensionAttached = true;
}

function isAttached(value: unknown): boolean {
  return (typeof value === 'object' || typeof value === 'function') && value !== null && (value as { [INSTALLED]?: boolean })[INSTALLED] === true;
}

function preparedElements(): WeakSet<Element> {
  const page = globalThis as { [PREPARED]?: WeakSet<Element> };
  return (page[PREPARED] ??= new WeakSet());
}

/** Says that an attached Mermaid is about to draw this element; every copy of the library on the page shares the list. */
export function markPrepared(element: Element): void {
  preparedElements().add(element);
}

function isObject(value: unknown): boolean {
  return (typeof value === 'object' || typeof value === 'function') && value !== null;
}

/**
 * Warns once when `globalThis.mermaid`, where the script build found Mermaid, is given another
 * object that nothing has attached to: diagrams drawn by that one get no controls. Does nothing
 * when the property cannot be watched.
 */
export function watchReplacement(): void {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'mermaid');
  if (!descriptor || !descriptor.configurable || !('value' in descriptor) || !descriptor.writable) return;
  let current: unknown = descriptor.value;
  Object.defineProperty(globalThis, 'mermaid', {
    configurable: true,
    enumerable: descriptor.enumerable,
    get: () => current,
    set: (value: unknown) => {
      const before = current;
      current = value;
      if (warnedReplaced || value === before || !isObject(value) || isAttached(value)) return;
      warnedReplaced = true;
      console.warn(`mermaid-stepper: the Mermaid it was attached to was replaced by another object (window.mermaid was assigned), so diagrams drawn by the new one get no controls. ${HOW_TO_ATTACH}`);
    },
  });
}

/**
 * Warns once when a diagram whose element had a script has been drawn by a Mermaid this library
 * is not attached to: the page's text in the element, with the script, is what the drawing
 * replaced, and no attached Mermaid (of any copy of the library on the page) was given the element. The
 * replacement warning already tells as much, so it stands for these.
 */
export function noticeStranded(records: MutationRecord[]): void {
  if (warnedStranded || warnedReplaced || extensionAttached) return;
  for (const record of records) {
    const element = record.target;
    if (record.removedNodes.length === 0 || !(element instanceof Element) || !element.hasAttribute('data-processed')) continue;
    for (const node of Array.from(record.removedNodes)) {
      if (node.nodeType !== Node.TEXT_NODE || !hasScript(node.nodeValue ?? '') || preparedElements().has(element) || !element.querySelector('svg')) continue;
      warnedStranded = true;
      console.warn(`mermaid-stepper: a diagram with a script was drawn by a Mermaid that mermaid-stepper is not attached to, so it has no controls. The page may use a second copy of Mermaid. ${HOW_TO_ATTACH}`);
      return;
    }
  }
}
