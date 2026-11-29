import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, test } from 'vitest';
import { codeBlocks } from '../support/markdown.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const skill = readFileSync(path.join(ROOT, 'skills/mermaid-stepper/SKILL.md'), 'utf8');

// The folder is inside this package, so `import … from 'mermaid-stepper'` in it finds the built package itself.
mkdirSync(path.join(ROOT, 'test-dist'), { recursive: true });
const work = mkdtempSync(path.join(ROOT, 'test-dist', 'check-script-'));

afterAll(() => rmSync(work, { recursive: true, force: true }));

/** Runs the skill's check script on a source, the way the skill tells an agent to. */
function check(source: string): { status: number | null; out: string } {
  const [block] = codeBlocks(skill).filter((b) => b.lang === 'js' && b.source.includes("from 'mermaid-stepper'") && b.source.includes('parse('));
  writeFileSync(path.join(work, 'check.mjs'), block?.source ?? '');
  writeFileSync(path.join(work, 'diagram.mmd'), source);
  const run = spawnSync(process.execPath, ['check.mjs', 'diagram.mmd'], { cwd: work, encoding: 'utf8' });
  return { status: run.status, out: `${run.stdout}${run.stderr}` };
}

describe('ST-0027: the check script in the skill', () => {
  test('ST-0027: when the skill is read, it has exactly one check script that imports parse from the package', () => {
    const blocks = codeBlocks(skill).filter((b) => b.lang === 'js' && b.source.includes("from 'mermaid-stepper'") && b.source.includes('parse('));
    expect(blocks).toHaveLength(1);
  });

  test('ST-0027: when the check script is run on an example, it exits with 0 and reports no mistakes', () => {
    const { status, out } = check(readFileSync(path.join(ROOT, 'examples/queue.mmd'), 'utf8'));
    expect(out).not.toMatch(/line \d+:/);
    expect(status, out).toBe(0);
  });

  test('ST-0027: when the check script is run on a script with a mistake, it exits with 1 and prints the line and the kind', () => {
    const { status, out } = check(['flowchart LR', '  a --> b', '  %% @step Go', '  %% @do A a => b'].join('\n'));
    expect(out).toContain('line 4: bad-do');
    expect(status, out).toBe(1);
  });
});
