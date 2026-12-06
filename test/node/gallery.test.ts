import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse';
import type { DiagramKind } from '../../src/script/types';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** The ids the gallery of the website lists, in its order (the website's build reads the same list). */
function listed(): string[] {
  const text = readFileSync(path.join(ROOT, 'site/.vitepress/examples.ts'), 'utf8');
  const order = text.slice(text.indexOf('export const ORDER'), text.indexOf('];', text.indexOf('export const ORDER')));
  return [...order.matchAll(/^\s*\['([^']+)',/gm)].map((m) => m[1] as string);
}

describe('the gallery of the website', () => {
  test('when the example files are listed, the gallery lists every one once, and no other', () => {
    // The website's build stops with the same mistake; this finds it before then.
    const files = ['examples', 'site/examples'].flatMap((d) => readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith('.mmd')).map((f) => f.replace(/\.mmd$/, '')));
    expect([...listed()].sort()).toEqual([...files].sort());
  });

  test('when the sequence examples are listed, the ones with items follow the first', () => {
    expect(listed().filter((id) => id.startsWith('sequence'))).toEqual(['sequence', 'sequence-login', 'sequence-alt']);
  });

  test('when the examples are grouped by the type of diagram they draw, each of the 31 types has at least two, each with no mistake, a title and a claim', () => {
    const kinds: DiagramKind[] = ['flowchart', 'stateDiagram', 'classDiagram', 'erDiagram', 'requirementDiagram', 'block', 'swimlane', 'usecase', 'agentflow', 'sequenceDiagram', 'gantt', 'journey', 'timeline', 'gitGraph', 'pie', 'xychart', 'quadrantChart', 'radar', 'packet', 'venn', 'cynefin', 'sankey', 'treemap', 'kanban', 'mindmap', 'treeView', 'ishikawa', 'architecture', 'c4', 'eventmodeling', 'wardley'];
    const found = new Map<DiagramKind, string[]>();
    for (const dir of ['examples', 'site/examples']) {
      for (const f of readdirSync(path.join(ROOT, dir)).filter((n) => n.endsWith('.mmd'))) {
        const { script, errors } = parse(readFileSync(path.join(ROOT, dir, f), 'utf8'));
        expect(errors, `${dir}/${f}`).toEqual([]);
        expect(script?.title, `${dir}/${f} title`).toBeTruthy();
        expect(script?.claim, `${dir}/${f} claim`).toBeTruthy();
        found.set(script!.kind, [...(found.get(script!.kind) ?? []), f]);
      }
    }
    expect([...found.keys()].sort()).toEqual([...kinds].sort());
    for (const k of kinds) expect(found.get(k)!.length, `${k}: ${found.get(k)!.join(', ')}`).toBeGreaterThanOrEqual(2);
  });
});
