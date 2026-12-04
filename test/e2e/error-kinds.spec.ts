import { test, expect, waitForProcessed } from './support/fixtures';
import { scriptPage, type AddOn } from './support/pages';
import { afterFirstLine, PAIR, withLines } from './support/examples';
import { after, agentflow } from './support/script-misplaced';

interface Case {
  kind: string;
  /** Builds the source from the example; returns it with the line of the mistake (null when it has none). */
  make: (source: string, diagram: 'flowchart' | 'state') => { source: string; line: number | null };
  animated: boolean;
  /** What the library says on the console besides the list (none when left out). */
  console?: RegExp[];
  addOn?: AddOn;
  init?: Record<string, unknown>;
}

const appended = (source: string, ...lines: string[]) => {
  const s = withLines(source, ...lines);
  return { source: s, line: s.split('\n').length };
};
const second = (source: string, line: string) => ({ source: afterFirstLine(source, line), line: 2 });

const CASES: Case[] = [
  { kind: 'unknown-directive', animated: true, make: (s) => appended(s, '  %% @nonsense here') },
  { kind: 'do-before-step', animated: true, make: (s) => second(s, '  %% @dur 2') },
  { kind: 'bad-do', animated: true, make: (s) => appended(s, '  %% @do A =>') },
  { kind: 'bad-value', animated: true, make: (s) => appended(s, '  %% @option speed 3') },
  { kind: 'unknown-node', animated: true, make: (s) => appended(s, '  %% @note zzz text') },
  { kind: 'unknown-item', animated: true, make: (s, d) => appended(s, `  %% @do NOBODY -> ${d === 'flowchart' ? 'q' : 'mgr'}`) },
  { kind: 'trailing-script', animated: false, make: (s, d) => second(s, d === 'flowchart' ? '  src --> q %% @do A -> q' : '  draft --> mgr %% @do r -> mgr') },
  { kind: 'directive-in-script', animated: false, make: (s) => second(s, '  %% @title %%{init: {"theme": "dark"}}%%') },
  { kind: 'bare-comment', animated: false, make: (s) => second(s, '%%') },
  { kind: 'script-in-front-matter', animated: false, make: (s) => ({ source: `---\ntitle: In front\n%% @title Inside the front matter\n---\n${s}`, line: 3 }) },
  { kind: 'script-in-directive', animated: false, make: (s) => ({ source: afterFirstLine(s, '%%{', '  init: {"theme": "dark"}', '  %% @title Inside the directive', '}%%'), line: 4 }) },
  // An agentflow is the only diagram where Mermaid cannot read "%%@" at the start of a line; the source is the same for both examples.
  { kind: 'script-without-space', animated: false, make: () => ({ source: after(agentflow(), ['%%@step Go']), line: 2 }) },
  { kind: 'unsupported-diagram', animated: false, make: () => ({ source: 'info\n  %% @step Ask\n  %% @do focus "Dogs"', line: null }) },
  { kind: 'over-limit', animated: false, make: (s) => { const lines = Array.from({ length: 501 }, (_, i) => `  %% @step extra ${i}`); const out = withLines(s, ...lines); return { source: out, line: out.split('\n').length - (501 - 1 - (500 - (s.match(/@step/g) ?? []).length)) }; } },
  { kind: 'unreadable-diagram', animated: false, console: [/^warning: mermaid-stepper: could not find the nodes/], make: (_s, d) => ({ source: d === 'flowchart' ? 'flowchart LR\n  %% @step Nothing' : 'stateDiagram-v2\n  %% @step Nothing', line: null }) },
  { kind: 'sandboxed', animated: false, init: { securityLevel: 'sandbox' }, make: (s) => ({ source: s, line: null }) },
  { kind: 'internal', animated: false, addOn: 'faulty', console: [/^error: mermaid-stepper: something went wrong while attaching to the diagram "d1"/], make: (s) => ({ source: s, line: null }) },
];

for (const [name, example] of PAIR) {
  const diagram = name.startsWith('queue') ? 'flowchart' : 'state';
  for (const c of CASES) {
    test(`when ${name} has one ${c.kind} mistake, exactly that one is listed with its line and a message, and the diagram is ${c.animated ? 'still animated' : 'left static'}`, async ({ page, site }) => {
      const { source, line } = c.make(example, diagram);
      await site.open(scriptPage({ diagrams: [source], harness: true, addOn: c.addOn ?? 'sync', ...(c.init ? { init: c.init } : {}) }));
      await waitForProcessed(page);
      await expect.poll(() => page.evaluate(() => window.__T.shownErrors('d1').length)).toBeGreaterThan(0);
      const shown = await page.evaluate(() => window.__T.shownErrors('d1'));
      expect(shown.map((e) => [e.kind, e.line])).toEqual([[c.kind, line]]);
      expect(shown[0]?.text.trim().length).toBeGreaterThan(0);
      const player = await page.evaluate(() => {
        const p = window.mermaidStepper.get(document.getElementById('d1'));
        return p ? p.errors : null;
      });
      if (c.animated) {
        expect(player).toEqual([{ kind: c.kind, line, message: expect.stringMatching(/\S/) }]);
        expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(1);
      } else {
        expect(player).toBeNull();
        expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
      }
      site.expectProblems((c.console ?? []).map((r) => expect.stringMatching(r)));
    });
  }
}
