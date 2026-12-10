import { treemapWritten, type Row } from '../kinds/treemap.js';
import { sourceLines } from '../kinds/drawn.js';
import { inFull, numberOf, partOfKey, splitLines, type ValueSource } from '../value-source.js';

/** A leaf with its value: what comes before the number on its line (the name and the ":" or ","), the number, and what comes after (a class). */
const WRITTEN = /^(\s*(?:"[^"]*"|'[^']*')\s*[:,]\s*)([\d.,][\d_.,]*)(\s*(?::::\s*[\w-]+\s*)?)$/;

/** The leaves of a treemap in the order written, as the parts of the drawing number them. */
function leavesOf(roots: Row[]): Row[] {
  const out: Row[] = [];
  const walk = (r: Row) => (r.children.length === 0 ? out.push(r) : r.children.forEach(walk));
  roots.forEach(walk);
  return out.sort((a, b) => a.order - b.order);
}

/** The values of the leaves of a treemap (`null` when the treemap is not read). A section's value is the sum of what is in it. */
export function treemapSource(source: string): ValueSource | null {
  const roots = treemapWritten(source);
  if (!roots || !sourceLines(source, /^treemap(?:-beta)?\b/, { descriptions: true })) return null;
  const all = splitLines(source);
  const leaves = leavesOf(roots);
  return {
    check(key, _series, value) {
      const { role, n } = partOfKey(key);
      if (role !== 'leaf') return `a ${role} of a treemap has no value of its own (it is the sum of what is in it): name a leaf`;
      const leaf = leaves[n - 1];
      if (!leaf) return `the treemap has ${leaves.length} leaf(s), and there is no leaf ${n}`;
      if (value < 0) return 'a leaf of a treemap cannot be negative';
      if (!leaf.valued) return `the leaf ${JSON.stringify(leaf.name)} is a section with nothing in it and no value written: write ": <number>" after it in the source`;
      if (!WRITTEN.test(all[leaf.line - 1] as string)) return `the leaf ${JSON.stringify(leaf.name)} is not written alone on its line, as "name": number`;
      return null;
    },
    sourceWith(values) {
      const out = all.slice();
      for (const [key, value] of values) {
        const leaf = leaves[numberOf(key) - 1];
        const m = leaf ? WRITTEN.exec(out[leaf.line - 1] as string) : null;
        if (leaf && m) out[leaf.line - 1] = `${m[1]}${inFull(value)}${m[3]}`;
      }
      return out.join('\n');
    },
  };
}
