// The examples of the gallery and the playground: the ones in the repository's examples/ folder
// (they are also in the npm package) and the ones written for the site in site/examples/.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { parse } from '../../src/script/parse.js';
import type { DiagramKind } from '../../src/script/types.js';
import { ROOT } from './site.ts';

export interface Example {
  /** The file name without `.mmd`; the page is /examples/<id>. */
  id: string;
  /** Where the source lives, from the repository root. */
  file: string;
  source: string;
  title: string;
  claim: string;
  /** The name of its diagram type: `Flowchart`, `Class diagram`… */
  kind: string;
  /** The kind of subject, from the table of shapes in "Designing a diagram". */
  shape: string;
  steps: number;
}

const FOLDERS = ['examples', 'site/examples'];

/**
 * The gallery, in order, with the kind of subject each example is (the shapes of "Designing a
 * diagram"). Every example file must be listed, and every listed one must exist.
 */
export const ORDER: [id: string, shape: string][] = [
  ['http', 'Hand-over'],
  ['tcp', 'Hand-over'],
  ['git', 'Transformation'],
  ['queue', 'Build-up and draw-down'],
  ['approval', 'States'],
  ['login', 'States'],
  ['order', 'States'],
  ['cache', 'Decision'],
  ['load-balancer', 'Decision'],
  ['retry', 'Failure and recovery'],
  ['circuit-breaker', 'Failure and recovery'],
  ['cpu', 'Loop'],
  ['ci', 'Loop'],
  ['class', 'Other diagram types'],
  ['class-events', 'Other diagram types'],
  ['class-payment', 'Other diagram types'],
  ['er', 'Other diagram types'],
  ['er-integrity', 'Other diagram types'],
  ['er-library', 'Other diagram types'],
  ['requirement', 'Other diagram types'],
  ['requirement-coverage', 'Other diagram types'],
  ['requirement-derive', 'Other diagram types'],
  ['block', 'Other diagram types'],
  ['block-pipeline', 'Other diagram types'],
  ['block-tiers', 'Other diagram types'],
  ['swimlane', 'Other diagram types'],
  ['swimlane-onboarding', 'Other diagram types'],
  ['swimlane-support', 'Other diagram types'],
  ['usecase', 'Other diagram types'],
  ['usecase-atm', 'Other diagram types'],
  ['usecase-library', 'Other diagram types'],
  ['agentflow', 'Other diagram types'],
  ['agentflow-approval', 'Other diagram types'],
  ['agentflow-research', 'Other diagram types'],
  ['sequence', 'Other diagram types'],
  ['sequence-login', 'Other diagram types'],
  ['sequence-alt', 'Other diagram types'],
  ['gantt', 'Other diagram types'],
  ['gantt-bugfix', 'Other diagram types'],
  ['gantt-launch', 'Other diagram types'],
  ['journey', 'Other diagram types'],
  ['journey-onboarding', 'Other diagram types'],
  ['journey-returns', 'Other diagram types'],
  ['timeline', 'Other diagram types'],
  ['timeline-metro', 'Other diagram types'],
  ['timeline-recall', 'Other diagram types'],
  ['gitgraph', 'Other diagram types'],
  ['gitgraph-hotfix', 'Other diagram types'],
  ['gitgraph-release', 'Other diagram types'],
  ['pie', 'Other diagram types'],
  ['pie-budget', 'Other diagram types'],
  ['pie-devices', 'Other diagram types'],
  ['pie-value', 'Other diagram types'],
  ['xychart', 'Other diagram types'],
  ['xychart-bugs', 'Other diagram types'],
  ['xychart-sales', 'Other diagram types'],
  ['quadrant', 'Other diagram types'],
  ['quadrant-channels', 'Other diagram types'],
  ['quadrant-triage', 'Other diagram types'],
  ['radar', 'Other diagram types'],
  ['radar-laptops', 'Other diagram types'],
  ['radar-skills', 'Other diagram types'],
  ['radar-value', 'Other diagram types'],
  ['packet', 'Other diagram types'],
  ['packet-ipv4', 'Other diagram types'],
  ['packet-udp', 'Other diagram types'],
  ['venn', 'Other diagram types'],
  ['venn-holiday', 'Other diagram types'],
  ['cynefin', 'Other diagram types'],
  ['cynefin-checklist', 'Other diagram types'],
  ['cynefin-flaky-run', 'Other diagram types'],
  ['sankey', 'Other diagram types'],
  ['sankey-grid', 'Other diagram types'],
  ['sankey-value', 'Other diagram types'],
  ['sankey-visitors', 'Other diagram types'],
  ['treemap', 'Other diagram types'],
  ['treemap-cloud-bill', 'Other diagram types'],
  ['treemap-disk', 'Other diagram types'],
  ['treemap-value', 'Other diagram types'],
  ['kanban', 'Other diagram types'],
  ['kanban-support', 'Other diagram types'],
  ['kanban-wip', 'Other diagram types'],
  ['mindmap', 'Other diagram types'],
  ['mindmap-dinner', 'Other diagram types'],
  ['mindmap-review', 'Other diagram types'],
  ['treeview', 'Other diagram types'],
  ['treeview-build', 'Other diagram types'],
  ['treeview-failing-check', 'Other diagram types'],
  ['ishikawa', 'Other diagram types'],
  ['ishikawa-backup', 'Other diagram types'],
  ['ishikawa-slow-page', 'Other diagram types'],
  ['architecture', 'Other diagram types'],
  ['architecture-failover', 'Other diagram types'],
  ['architecture-upload', 'Other diagram types'],
  ['c4', 'Other diagram types'],
  ['c4-password-reset', 'Other diagram types'],
  ['c4-payment', 'Other diagram types'],
  ['eventmodeling', 'Other diagram types'],
  ['eventmodeling-lanes', 'Other diagram types'],
  ['eventmodeling-seats', 'Other diagram types'],
  ['wardley', 'Other diagram types'],
  ['wardley-newsletter', 'Other diagram types'],
  ['wardley-print-shop', 'Other diagram types'],
];

const KIND_NAMES: Record<DiagramKind, string> = {
  flowchart: 'Flowchart',
  stateDiagram: 'State diagram',
  classDiagram: 'Class diagram',
  erDiagram: 'ER diagram',
  requirementDiagram: 'Requirement diagram',
  block: 'Block diagram',
  swimlane: 'Swimlane',
  usecase: 'Use case diagram',
  agentflow: 'Agentflow',
  sequenceDiagram: 'Sequence diagram',
  gantt: 'Gantt chart',
  journey: 'User journey',
  timeline: 'Timeline',
  gitGraph: 'Git graph',
  pie: 'Pie chart',
  xychart: 'XY chart',
  quadrantChart: 'Quadrant chart',
  radar: 'Radar chart',
  packet: 'Packet diagram',
  venn: 'Venn diagram',
  cynefin: 'Cynefin diagram',
  sankey: 'Sankey diagram',
  treemap: 'Treemap',
  kanban: 'Kanban',
  mindmap: 'Mindmap',
  treeView: 'Tree view',
  ishikawa: 'Ishikawa diagram',
  architecture: 'Architecture diagram',
  c4: 'C4 diagram',
  eventmodeling: 'Event modeling',
  wardley: 'Wardley map',
};

export function loadExamples(): Example[] {
  const found = new Map<string, Example>();
  for (const folder of FOLDERS) {
    for (const name of readdirSync(path.join(ROOT, folder)).filter((f) => f.endsWith('.mmd')).sort()) {
      const id = name.replace(/\.mmd$/, '');
      const file = `${folder}/${name}`;
      const source = readFileSync(path.join(ROOT, file), 'utf8').replace(/\n+$/, '');
      const { script, errors } = parse(source);
      if (!script || errors.length > 0) {
        throw new Error(`${file}: an example needs a script without mistakes:\n${errors.map((e) => `  line ${e.line ?? '-'}: ${e.kind}: ${e.message}`).join('\n')}`);
      }
      if (!script.title || !script.claim) throw new Error(`${file}: an example needs @title and @claim`);
      if (found.has(id)) throw new Error(`${file}: two examples are called "${id}"`);
      const shape = ORDER.find(([listed]) => listed === id)?.[1] ?? '';
      found.set(id, { id, file, source, title: script.title, claim: script.claim, kind: KIND_NAMES[script.kind], shape, steps: script.steps.length });
    }
  }
  const ids = ORDER.map(([id]) => id);
  const unlisted = [...found.keys()].filter((id) => !ids.includes(id));
  const missing = ids.filter((id) => !found.has(id));
  if (unlisted.length > 0 || missing.length > 0) {
    throw new Error(`site/.vitepress/examples.ts: ORDER must list every example once (not listed: ${unlisted.join(', ') || 'none'}; no file: ${missing.join(', ') || 'none'})`);
  }
  return ids.map((id) => found.get(id)!);
}

/**
 * The address fragment the playground reads a source from: `#code=` and the source, compressed
 * with raw deflate and written in base64url. The playground's own links are made the same way.
 */
export function playgroundHash(source: string): string {
  return `#code=${deflateRawSync(Buffer.from(source, 'utf8')).toString('base64url')}`;
}
