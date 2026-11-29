// Takes pictures of the examples for checking by eye that items, notes and controls do not overlap.
// Usage: npm run build && npm run screenshots   (pictures go to screenshots/)
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = path.join(root, 'screenshots');
const versions = ['mermaid-11', 'mermaid-12'];
const examples = ['queue', 'approval', 'cpu', 'cache', 'class', 'er', 'requirement', 'block', 'swimlane', 'usecase', 'agentflow'];
/** Examples of kinds that only Mermaid 12 has. */
const since12 = new Set(['usecase', 'agentflow']);
const widths = [400, 1200];

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Adds the spacing option right after the first line. */
const wide = (s) => {
  const [head, ...rest] = s.split('\n');
  return [head, '  %% @option spacing wide', ...rest].join('\n');
};

function page(source) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>body { margin: 0; padding: 16px; font-family: system-ui, sans-serif; }</style></head><body>
<pre class="mermaid" id="d1">${escape(source)}</pre>
<script src="/mermaid.min.js"></script><script src="/mermaid-stepper.min.js"></script></body></html>`;
}

if (!existsSync(path.join(root, 'dist/mermaid-stepper.min.js'))) {
  console.error('Run "npm run build" first.');
  process.exit(1);
}

const browser = await chromium.launch();
for (const version of versions) {
  for (const width of widths) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const tab = await context.newPage();
    let html = '';
    await tab.route('**/*', (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: html });
      if (pathname === '/mermaid.min.js') return route.fulfill({ contentType: 'text/javascript', body: readFileSync(path.join(root, 'node_modules', version, 'dist/mermaid.min.js')) });
      if (pathname === '/mermaid-stepper.min.js') return route.fulfill({ contentType: 'text/javascript', body: readFileSync(path.join(root, 'dist/mermaid-stepper.min.js')) });
      return route.abort();
    });
    for (const name of examples) {
      if (since12.has(name) && version === 'mermaid-11') continue;
      const source = readFileSync(path.join(root, 'examples', `${name}.mmd`), 'utf8');
      for (const [variant, text] of [['', source], ['-wide', wide(source)]]) {
        html = page(text);
        await tab.goto('http://screenshots.test/');
        await tab.waitForFunction(() => window.mermaidStepper?.players.length === 1);
        // The step with the most items on the diagram, and the first step that chooses a path.
        const steps = await tab.evaluate((src) => {
          const p = window.mermaidStepper.players[0];
          let most = 1;
          let count = -1;
          for (let k = 1; k <= p.state.total; k++) {
            p.goto(k, 1);
            const n = document.querySelectorAll('[data-ms-item]:not([display="none"])').length;
            if (n > count) { count = n; most = k; }
          }
          const { script } = window.mermaidStepper.parse(src);
          const choose = script.steps.findIndex((s) => s.events.some((e) => e.type === 'move' && e.not.length > 0)) + 1;
          return [...new Set([most, choose].filter((k) => k > 0))];
        }, text);
        mkdirSync(path.join(out, version), { recursive: true });
        for (const step of steps) {
          for (const t of [0.45, 1]) {
            await tab.evaluate(([k, t]) => window.mermaidStepper.players[0].goto(k, t), [step, t]);
            const file = path.join(out, version, `${name}${variant}-w${width}-step${step}-t${t}.png`);
            await tab.locator('.ms-player').screenshot({ path: file });
            console.log(path.relative(root, file));
          }
        }
      }
    }
    await context.close();
  }
}
await browser.close();
