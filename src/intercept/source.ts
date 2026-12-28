import type { DiagramKind, Direction } from '../script/types.js';
import { frontMatterEnd } from '../script/preprocess.js';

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
    // A loop, not Math.min(...): a long source has more lines than a call can take arguments.
    let min = Infinity;
    for (const m of matches) min = Math.min(min, m.match(/[\t ]/g)?.length ?? 0);
    s = s.replace(new RegExp(`\n[\t ]{${min}}`, 'g'), '\n');
  }
  return s.replace(/^\r?\n/, '');
}

/** The source Mermaid will read from an element: its markup, entities decoded, dedented and trimmed. */
export function elementSource(element: Element): string {
  return dedent(decodeSerialized(element.innerHTML)).trim().replace(/<br\s*\/?>/gi, '<br/>');
}

/** Gaps between nodes, as Mermaid's `nodeSpacing` (between nodes side by side) and `rankSpacing` (between ranks). */
type Gaps = { nodeSpacing: number; rankSpacing: number };

/**
 * The Mermaid settings that widen one kind of diagram, from its gaps for its direction. The
 * flowchart's gaps are those of the diagrams that keep Mermaid's default of 50 and 50; ER diagrams
 * start wider (140 and 80), so they get as much more as a flowchart does, and agentflows 100 and
 * 100 either way. Mermaid lays class and
 * requirement diagrams out with the flowchart's spacing in Mermaid 11 and the state diagram's in
 * 12. A swimlane keeps its own layout of lanes, and a block diagram its grid: only their gaps grow.
 */
const SPACING: Record<DiagramKind, ((gaps: Gaps, vertical: boolean) => object) | null> = {
  flowchart: (g) => ({ layout: 'dagre', flowchart: g, state: g }),
  stateDiagram: (g) => ({ layout: 'dagre', flowchart: g, state: g }),
  classDiagram: (g) => ({ layout: 'dagre', flowchart: g, state: g, class: g }),
  requirementDiagram: (g) => ({ layout: 'dagre', flowchart: g, state: g, requirement: g }),
  erDiagram: (_g, vertical) => ({ layout: 'dagre', er: vertical ? { nodeSpacing: 190, rankSpacing: 100 } : { nodeSpacing: 160, rankSpacing: 130 } }),
  swimlane: (g) => ({ flowchart: g }),
  usecase: (g) => ({ layout: 'dagre', usecase: g }),
  // Mermaid 12 lays agentflows out with ELK by default, with ranks further apart than dagre's 70.
  agentflow: () => ({ layout: 'dagre', agentflow: { nodeSpacing: 100, rankSpacing: 100 } }),
  block: () => ({ block: { padding: 40 } }),
  // These kinds place their parts on rows, columns or a time axis rather than with spacing between nodes: they keep Mermaid's.
  sequenceDiagram: null,
  gantt: null,
  journey: null,
  timeline: null,
  gitGraph: null,
  pie: null,
  xychart: null,
  quadrantChart: null,
  radar: null,
  packet: null,
  venn: null,
  cynefin: null,
  sankey: null,
  treemap: null,
  kanban: null,
  // These kinds place their parts by a layout of their own (a tree, a map, a grid of lanes), with no gaps to widen.
  mindmap: null,
  treeView: null,
  ishikawa: null,
  architecture: null,
  c4: null,
  eventmodeling: null,
  wardley: null,
};

const SPACING_LINE = /^\s*%%\s*@option\s+spacing\s+wide\s*$/;

/** The line number (from 1) of the `@option spacing wide` line in a source, or `null` when there is none. */
export function wideSpacingLine(source: string): number | null {
  const index = source.split('\n').findIndex((line) => SPACING_LINE.test(line));
  return index < 0 ? null : index + 1;
}

/** True when `spacing wide` changes how a kind is drawn. */
export function hasWideSpacing(kind: DiagramKind): boolean {
  return SPACING[kind] !== null;
}

/**
 * Adds a directive that gives this one diagram wider gaps between nodes, with a layout whose
 * spacing settings apply (dagre) where the kind has a choice of layouts. Mermaid reads front
 * matter only at the very top, so the line goes right after it when there is one.
 */
export function withWideSpacing(source: string, kind: DiagramKind, direction: Direction): string {
  const vertical = direction === 'TB' || direction === 'BT';
  const gaps = vertical ? { nodeSpacing: 100, rankSpacing: 70 } : { nodeSpacing: 70, rankSpacing: 100 };
  const spacing = SPACING[kind];
  if (spacing === null) return source;
  const line = `%%{init: ${JSON.stringify(spacing(gaps, vertical))}}%%`;
  const lines = source.split('\n');
  const end = frontMatterEnd(lines);
  lines.splice(end + 1, 0, line);
  return lines.join('\n');
}
