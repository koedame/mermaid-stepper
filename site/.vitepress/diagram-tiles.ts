// The tiles under the hero of the home page: one example of each of twelve kinds of diagram, each with
// the page of its kind.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { loadExamples } from './examples.ts';
import { ROOT } from './site.ts';

export interface DiagramTile {
  /** The example that is drawn, and the page of the kind it is a kind of. */
  id: string;
  /** The name of the kind, as in the list of diagram types: `Sequence diagram`. */
  name: string;
  /** The page of the kind: /diagrams/<kind>. */
  page: string;
  /** The title of the example, which is the picture's caption. */
  title: string;
  steps: number;
  source: string;
}

/**
 * In order: the first row is what a visitor knows best. The kind is named by the page of its kind, so
 * a tile cannot lead to a page that is not there; the example is one whose script plays on its own page.
 */
const TILES: [id: string, name: string, page: string][] = [
  ['queue', 'Flowchart', 'flowchart'],
  ['sequence-login', 'Sequence diagram', 'sequence'],
  ['order', 'State diagram', 'state'],
  ['class', 'Class diagram', 'class'],
  ['gantt', 'Gantt chart', 'gantt'],
  ['gitgraph', 'Git graph', 'gitgraph'],
  ['pie', 'Pie chart', 'pie'],
  ['sankey', 'Sankey diagram', 'sankey'],
  ['er', 'ER diagram', 'er'],
  ['xychart', 'XY chart', 'xychart'],
  ['mindmap', 'Mindmap', 'mindmap'],
  ['kanban', 'Kanban board', 'kanban'],
];

export function loadTiles(): DiagramTile[] {
  const examples = new Map(loadExamples().map((e) => [e.id, e]));
  return TILES.map(([id, name, page]) => {
    const example = examples.get(id);
    if (!example) throw new Error(`site/.vitepress/diagram-tiles.ts: the tile "${name}" has no example called "${id}"`);
    if (!existsSync(path.join(ROOT, 'site', 'diagrams', `${page}.md`))) throw new Error(`site/.vitepress/diagram-tiles.ts: the tile "${name}" leads to /diagrams/${page}, which is not a page`);
    return { id, name, page: `/diagrams/${page}`, title: example.title, steps: example.steps, source: example.source };
  });
}
