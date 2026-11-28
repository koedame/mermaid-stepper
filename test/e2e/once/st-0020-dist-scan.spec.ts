import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect, ROOT } from '../support/fixtures';

test('ST-0020: when the built files are searched, they contain no call that sends a request and no URL other than the license notice and SVG/XML namespaces', () => {
  const dir = path.join(ROOT, 'dist');
  const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
  expect(files.sort()).toEqual(['index.js', 'mermaid-stepper.min.js', 'mermaid.js']);
  for (const f of files) {
    const text = readFileSync(path.join(dir, f), 'utf8');
    for (const call of ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'EventSource', 'import(']) {
      expect(text.includes(call), `${f}: ${call}`).toBe(false);
    }
    const urls = text.match(/https?:\/\/[^\s"'`)]+/g) ?? [];
    for (const url of urls) {
      expect(url === 'https://github.com/koedame/mermaid-stepper' || url.startsWith('http://www.w3.org/'), `${f}: ${url}`).toBe(true);
    }
  }
});
