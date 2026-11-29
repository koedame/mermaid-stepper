/*
 * The parts that are the background of a drawing: the quadrants of a quadrant chart and the
 * domains of a Cynefin diagram. They can be lit, and items can go there, but they cannot be shown
 * or hidden. They are named by their texts (these kinds have no IDs), which the source gives, so a
 * line that shows or hides one is a mistake found before the diagram is drawn, and the steps after
 * it are not read as though the part were hidden. (The player refuses one named any other way.)
 */
import type { DiagramKind, Script, ScriptError } from './types.js';
import { collapse, readName } from './parts.js';
import { syntaxOf } from './kinds.js';

/** The domains of every Cynefin diagram, as Mermaid writes their names. */
const DOMAINS = ['Complex', 'Complicated', 'Chaotic', 'Clear', 'Confusion'];

/** The texts of the background parts of a kind, read from the lines after its first, and what they are called; `null` for a kind with none. */
function backgroundOf(kind: DiagramKind, body: string[]): { role: string; texts: Set<string> } | null {
  if (kind === 'cynefin') return { role: 'domains', texts: new Set(DOMAINS) };
  if (kind !== 'quadrantChart') return null;
  const texts = new Set<string>();
  for (const line of body) {
    const m = /^\s*quadrant-[1-4]\s(.*)$/.exec(line);
    if (m) texts.add(collapse((m[1] as string).trim().replace(/^"(.*)"$/s, '$1')));
  }
  return { role: 'quadrants', texts };
}

/** Leaves out the `@hide` lines and the `show` and `hide` events that name a background part, with a mistake for each. */
export function dropBackground(script: Script, body: string[], errors: ScriptError[]): Script {
  const background = backgroundOf(script.kind, body);
  if (!background || background.texts.size === 0) return script;
  const syntax = syntaxOf(script.kind);
  const keeps = (parts: string[], line: number | null, what: string): boolean => {
    for (const name of parts) {
      const read = readName(name, syntax.numbered !== null);
      if (read.by !== 'text' || !background.texts.has(collapse(read.text))) continue;
      errors.push({ kind: 'unsupported-event', line, message: `${what} ${name} cannot be shown or hidden: the ${background.role} of ${syntax.name} are its background` });
      return false;
    }
    return true;
  };
  return {
    ...script,
    hidden: script.hidden.filter((h) => keeps(h.parts, h.line, '@hide:')),
    steps: script.steps.map((s) => ({ ...s, events: s.events.filter((e) => (e.type !== 'show' && e.type !== 'hide') || keeps(e.parts, e.line, `@do ${e.type}:`)) })),
  };
}
