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
const READERS: Record<Exclude<DiagramKind, GraphKind>, (svg: SVGSVGElement, source: string) => DiagramMap | null> = {
  sequenceDiagram: readSequence,
  gantt: readGantt,
  journey: readJourney,
  timeline: readTimeline,
  gitGraph: readGitGraph,
  kanban: readKanban,
};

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
  swimlane: ['swimlane'],
  usecase: ['usecase'],
  agentflow: ['agentflow'],
  sequenceDiagram: ['sequence'],
  gantt: ['gantt'],
  journey: ['journey'],
  timeline: ['timeline'],
  gitGraph: ['gitGraph'],
  kanban: ['kanban'],
};

/**
 * Returns what Mermaid drew, read as a diagram of `kind` (a hand-made drawing in the shape of a
 * flowchart, with no kind written on it, is read as one), or `null` when no part could be found,
 * for example with a Mermaid version whose SVG has another shape, or when the drawing says it is
 * of another kind than the source.
 */
export function readDiagram(svg: SVGSVGElement, kind: DiagramKind = 'flowchart', source = ''): DiagramMap | null {
  const role = svg.getAttribute('aria-roledescription');
  if (role !== null && !ROLES[kind].includes(role)) return null;
  if (isGraphKind(kind)) return readGraph(svg, kind);
  return READERS[kind](svg, source);
}

/** True when the diagram has been laid out on screen (a node has a size). */
export function hasSize(map: DiagramMap): boolean {
  for (const n of map.nodes.values()) if (n.x1 - n.x0 > 0 && n.y1 - n.y0 > 0) return true;
  return false;
}
