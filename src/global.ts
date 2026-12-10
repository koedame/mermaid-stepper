/*
 * The <script> build. Loaded after Mermaid, it attaches to `window.mermaid` and exposes the API
 * as `window.mermaidStepper`.
 */
import { install } from './index.js';
import { watchReplacement } from './detached.js';

export * from './index.js';

const found = (globalThis as { mermaid?: unknown }).mermaid;
if (found === undefined) {
  console.warn('mermaid-stepper: Mermaid was not found on the page. Load mermaid-stepper after Mermaid, or call mermaidStepper.install(mermaid).');
} else {
  install(found);
  watchReplacement();
  const drawn = typeof document === 'undefined' ? 0 : document.querySelectorAll('[data-processed]').length;
  if (drawn > 0) {
    // Their sources are gone, so whether any of them had a script cannot be told.
    console.warn(`mermaid-stepper: loaded too late: Mermaid had already drawn ${drawn} diagram(s), and they cannot be animated even if they have a script. Load mermaid-stepper right after Mermaid.`);
  }
}
