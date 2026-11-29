/*
 * Reads what Mermaid drew. The shape of Mermaid's SVG is known only in the readers of `kinds/`,
 * one file for each kind (the kinds drawn as nodes and edges share one, `kinds/graph.ts`), which
 * all return the same map (`kinds/common.ts`): the parts a script can name, where items wait and
 * the lines they follow. The SVG is only read here, never changed.
 */

import type { DiagramKind } from '../script/types.js';
import type { DiagramMap } from './kinds/common.js';
import { isGraphKind, readGraph, type GraphKind } from './kinds/graph.js';
import { readSequence } from './kinds/sequence.js';
import { readGantt } from './kinds/gantt.js';
import { readJourney } from './kinds/journey.js';
import { readTimeline } from './kinds/timeline.js';
import { readGitGraph } from './kinds/gitGraph.js';
import { readKanban } from './kinds/kanban.js';

export type { Box, DiagramEdge, DiagramMap, DiagramNode, Link, Part, Point } from './kinds/common.js';
export { distanceToBox, ownElements } from './kinds/common.js';
export { DIAGRAM_POINTS, EDGE_POINTS, nodeIdOf } from './kinds/graph.js';

/** The readers of the kinds that are not drawn as nodes and edges. */
const READERS: Record<Exclude<DiagramKind, GraphKind>, (svg: SVGSVGElement) => DiagramMap | null> = {
  sequenceDiagram: readSequence,
  gantt: readGantt,
  journey: readJourney,
  timeline: readTimeline,
  gitGraph: readGitGraph,
  kanban: readKanban,
};

/**
 * Returns what Mermaid drew, read as a diagram of `kind` (a hand-made drawing in the shape of a
 * flowchart is read as one), or `null` when no part could be found, for example with a Mermaid
 * version whose SVG has another shape.
 */
export function readDiagram(svg: SVGSVGElement, kind: DiagramKind = 'flowchart'): DiagramMap | null {
  if (isGraphKind(kind)) return readGraph(svg, kind);
  return READERS[kind](svg);
}

/** True when the diagram has been laid out on screen (a node has a size). */
export function hasSize(map: DiagramMap): boolean {
  for (const n of map.nodes.values()) if (n.x1 - n.x0 > 0 && n.y1 - n.y0 > 0) return true;
  return false;
}
