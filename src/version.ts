const VERSION = /^(\d+)\.(\d+)\.(\d+)/;
const CARET = /^\^(\d+)\.(\d+)\.(\d+)$/;

/**
 * The major version of a Mermaid version that is outside the range of caret comparators
 * (`^11.16.1 || ^12.2.0`), or `null` when it is inside, or when either cannot be read.
 */
export function outsideRange(version: string, range: string): number | null {
  const found = VERSION.exec(version);
  if (!found) return null;
  const [major, minor, patch] = [Number(found[1]), Number(found[2]), Number(found[3])];
  for (const part of range.split('||')) {
    const caret = CARET.exec(part.trim());
    if (!caret) return null;
    if (major === Number(caret[1]) && (minor > Number(caret[2]) || (minor === Number(caret[2]) && patch >= Number(caret[3])))) return null;
  }
  return major;
}

/** The major version of the Mermaid that drew an SVG (`data-mermaid-version`), or `null` when it carries none. */
export function drawnByMajor(svg: Element): number | null {
  const found = VERSION.exec(svg.getAttribute('data-mermaid-version') ?? '');
  return found ? Number(found[1]) : null;
}
