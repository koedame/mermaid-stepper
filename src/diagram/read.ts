/*
 * Reads what Mermaid drew. The shape of Mermaid's SVG is known only in the readers of `kinds/`,
 * one file for each kind (the kinds drawn as nodes and edges share one, `kinds/graph.ts`), which
 * all return the same map (`kinds/common.ts`): the parts a script can name, where items wait and
 * the lines they follow. The SVG is only read here, never changed.
 */

import type { DiagramKind } from '../script/types.js';
import { unasked, type DiagramMap, type Why } from './kinds/common.js';
import { isGraphKind, readGraph, type GraphKind } from './kinds/graph.js';
import { notesWritten, readSequence } from './kinds/sequence.js';
import { ganttWritten, readGantt } from './kinds/gantt.js';
import { readJourney } from './kinds/journey.js';
import { readTimeline } from './kinds/timeline.js';
import { readGitGraph } from './kinds/gitGraph.js';
import { readPie, pieWritten } from './kinds/pie.js';
import { readXychart } from './kinds/xychart.js';
import { readQuadrant, quadrantWritten } from './kinds/quadrant.js';
import { readRadar, radarWritten } from './kinds/radar.js';
import { readPacket, packetWritten } from './kinds/packet.js';
import { readVenn, vennWritten } from './kinds/venn.js';
import { readCynefin, cynefinWritten } from './kinds/cynefin.js';
import { readSankey, sankeyWritten } from './kinds/sankey.js';
import { readTreemap, treemapWritten } from './kinds/treemap.js';
import { readKanban } from './kinds/kanban.js';
import { readMindmap, writtenNodes } from './kinds/mindmap.js';
import { readTreeView } from './kinds/treeView.js';
import { readIshikawa } from './kinds/ishikawa.js';
import { readArchitecture, writtenGroups } from './kinds/architecture.js';
import { c4Written, readC4 } from './kinds/c4.js';
import { readEventModeling } from './kinds/eventmodeling.js';
import { readWardley, wardleyWritten } from './kinds/wardley.js';

export type { Box, DiagramEdge, DiagramMap, DiagramNode, Link, Part, Point } from './kinds/common.js';
export { distanceToBox, ownElements } from './kinds/common.js';
export { DIAGRAM_POINTS, EDGE_POINTS } from './kinds/common.js';
export { nodeIdOf } from './kinds/graph.js';

/**
 * How the parts of a kind are read: from the drawing (`read`), and, for a kind whose parts are
 * matched with what its source writes, from the source first (`written`), whose result `read` is
 * given (`null` without a source of the kind). A reader is never given the source itself: what it
 * takes from it is read by `written` alone, which the tests run on long hostile lines for every kind.
 * Both are given `why`, to say what of the source or the drawing kept them from reading it.
 */
export interface KindReader {
  read(svg: SVGSVGElement, written: unknown, why: Why): DiagramMap | null;
  written?: (source: string, why: Why) => unknown;
}

/** A reader of a kind from the drawing, given what `written` reads from the source. */
function kindReader<W>(read: (svg: SVGSVGElement, written: W | null, why: Why) => DiagramMap | null, written?: (source: string, why: Why) => W | null): KindReader {
  return { read: read as KindReader['read'], ...(written ? { written } : {}) };
}

/** The readers of the kinds that are not drawn as nodes and edges. */
const READERS: Record<Exclude<DiagramKind, GraphKind>, KindReader> = {
  sequenceDiagram: kindReader(readSequence, notesWritten),
  gantt: kindReader(readGantt, ganttWritten),
  journey: kindReader(readJourney),
  timeline: kindReader(readTimeline),
  gitGraph: kindReader(readGitGraph),
  pie: kindReader(readPie, pieWritten),
  xychart: kindReader(readXychart),
  quadrantChart: kindReader(readQuadrant, quadrantWritten),
  radar: kindReader(readRadar, radarWritten),
  packet: kindReader(readPacket, packetWritten),
  venn: kindReader(readVenn, vennWritten),
  cynefin: kindReader(readCynefin, cynefinWritten),
  sankey: kindReader(readSankey, sankeyWritten),
  treemap: kindReader(readTreemap, treemapWritten),
  kanban: kindReader(readKanban),
  mindmap: kindReader(readMindmap, writtenNodes),
  treeView: kindReader(readTreeView),
  ishikawa: kindReader(readIshikawa),
  architecture: kindReader(readArchitecture, writtenGroups),
  c4: kindReader(readC4, c4Written),
  eventmodeling: kindReader(readEventModeling),
  wardley: kindReader(readWardley, wardleyWritten),
};

/** What the reader of a kind reads from its source, or `null` for a kind whose reader reads none. */
export function sourceReaderOf(kind: DiagramKind): ((source: string) => unknown) | null {
  if (isGraphKind(kind)) return null;
  const { written } = READERS[kind];
  return written ? (source) => written(source, unasked) : null;
}

/**
 * The kinds Mermaid says it drew (the svg's aria-roledescription), for each kind a source starts:
 * a drawing that says it is another kind is not read.
 */
const ROLES: Record<DiagramKind, readonly string[]> = {
  flowchart: ['flowchart-v2', 'flowchart', 'flowchart-elk'],
  stateDiagram: ['stateDiagram', 'state'],
  classDiagram: ['class', 'classDiagram'],
  erDiagram: ['er', 'erDiagram'],
  requirementDiagram: ['requirement', 'requirementDiagram'],
  block: ['block'],
  swimlane: ['swimlane', 'flowchart'],
  usecase: ['usecase'],
  agentflow: ['agentflow'],
  sequenceDiagram: ['sequence'],
  gantt: ['gantt'],
  journey: ['journey'],
  timeline: ['timeline'],
  gitGraph: ['gitGraph'],
  pie: ['pie'],
  xychart: ['xychart'],
  quadrantChart: ['quadrantChart'],
  radar: ['radar'],
  packet: ['packet'],
  venn: ['venn'],
  cynefin: ['cynefin'],
  sankey: ['sankey'],
  treemap: ['treemap'],
  kanban: ['kanban'],
  mindmap: ['mindmap'],
  treeView: ['treeView'],
  ishikawa: ['ishikawa'],
  architecture: ['architecture'],
  c4: ['c4'],
  eventmodeling: ['eventmodeling'],
  wardley: ['wardley'],
};

/**
 * Returns what Mermaid drew, read as a diagram of `kind` (a hand-made drawing in the shape of a
 * flowchart, with no kind written on it, is read as one), or `null` when no part could be found,
 * for example with a Mermaid version whose SVG has another shape, or when the drawing says it is
 * of another kind than the source. A reader that finds the drawing but cannot match it with the
 * source says what did not match to `why` (the first reason given is the one that counts).
 */
export function readDiagram(svg: SVGSVGElement, kind: DiagramKind = 'flowchart', source = '', why: Why = unasked): DiagramMap | null {
  const role = svg.getAttribute('aria-roledescription');
  if (role !== null && !ROLES[kind].includes(role)) return null;
  if (isGraphKind(kind)) return readGraph(svg, kind);
  const reader = READERS[kind];
  return reader.read(svg, reader.written ? reader.written(source, why) : null, why);
}

/** True when the diagram has been laid out on screen (a node has a size). */
export function hasSize(map: DiagramMap): boolean {
  for (const n of map.nodes.values()) if (n.x1 - n.x0 > 0 && n.y1 - n.y0 > 0) return true;
  return false;
}
