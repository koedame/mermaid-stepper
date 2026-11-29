// The node IDs a script names, and whether a diagram's code has them: parse() cannot check node
// IDs (that needs the drawing), so the documentation tests look for each one in the diagram code.
import type { Script } from '../../src/script/types.js';

/** Every node ID a script names. */
export function scriptNodes(script: Script): string[] {
  const nodes = [...script.caps.map((c) => c.node), ...script.notes.map((n) => n.node), ...script.items.flatMap((d) => (d.at === null ? [] : [d.at]))];
  for (const e of script.steps.flatMap((s) => s.events)) {
    if (e.type === 'move') nodes.push(...(e.from === null ? [] : [e.from]), e.to, ...e.not);
    else if (e.type === 'bounce') nodes.push(...(e.from === null ? [] : [e.from]), e.via, ...(e.to === null ? [] : [e.to]));
    else if (e.type === 'at') nodes.push(e.node);
    else if (e.type === 'copy') nodes.push(e.to);
    else if (e.type === 'busy' || e.type === 'flag' || e.type === 'note') nodes.push(e.node);
  }
  return nodes;
}

/** True when `id` is written as a whole word in the lines of the diagram that are not comments. */
export function inDiagram(source: string, id: string): boolean {
  const code = source.split('\n').filter((l) => !/^\s*%%/.test(l)).join('\n');
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w])${escaped}(?![\\w])`).test(code);
}
