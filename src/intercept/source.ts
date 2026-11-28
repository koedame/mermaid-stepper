import type { Direction } from '../script/types.js';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00a0' };

/** Undoes the escapes the HTML serializer writes into `innerHTML` (and nothing else). */
export function decodeSerialized(html: string): string {
  return html.replace(/&(amp|lt|gt|quot|nbsp);/g, (_, name: string) => ENTITIES[name] as string);
}

/**
 * Removes the indentation common to all lines, as Mermaid does before reading the text of
 * an element (the same steps as the `ts-dedent` package Mermaid uses, for one string).
 */
export function dedent(text: string): string {
  let s = text.replace(/\r?\n([\t ]*)$/, '');
  const matches = s.match(/\n([\t ]+|(?!\s).)/g);
  if (matches) {
    const min = Math.min(...matches.map((m) => m.match(/[\t ]/g)?.length ?? 0));
    s = s.replace(new RegExp(`\n[\t ]{${min}}`, 'g'), '\n');
  }
  return s.replace(/^\r?\n/, '');
}

/** The source Mermaid will read from an element: its markup, entities decoded, dedented and trimmed. */
export function elementSource(element: Element): string {
  return dedent(decodeSerialized(element.innerHTML)).trim().replace(/<br\s*\/?>/gi, '<br/>');
}

/**
 * Adds a directive that gives this one diagram a layout whose spacing settings apply (dagre)
 * and wider gaps between nodes. Mermaid reads front matter only at the very top, so the line
 * goes right after it when there is one.
 */
export function withWideSpacing(source: string, direction: Direction): string {
  const vertical = direction === 'TB' || direction === 'BT';
  const gaps = vertical ? { nodeSpacing: 100, rankSpacing: 70 } : { nodeSpacing: 70, rankSpacing: 100 };
  const line = `%%{init: ${JSON.stringify({ layout: 'dagre', flowchart: gaps, state: gaps })}}%%`;
  const lines = source.split('\n');
  let at = 0;
  if ((lines[0] ?? '').trim() === '---') {
    const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
    if (end > 0) at = end + 1;
  }
  lines.splice(at, 0, line);
  return lines.join('\n');
}

/** True when a source sets Mermaid's config itself, with a directive or in its front matter. */
export function hasOwnConfig(source: string): boolean {
  if (source.includes('%%{')) return true;
  const lines = source.split('\n');
  if ((lines[0] ?? '').trim() !== '---') return false;
  for (let i = 1; i < lines.length && (lines[i] ?? '').trim() !== '---'; i++) {
    if (/^\s*config\s*:/.test(lines[i] ?? '')) return true;
  }
  return false;
}
