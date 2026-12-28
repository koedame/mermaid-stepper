import { test as base, expect, type Page } from '@playwright/test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const ORIGIN = 'http://ms.test';

export interface SiteOptions {
  /** The npm alias of the Mermaid build served at /node_modules/mermaid/. */
  mermaid: string;
}

export interface Site {
  /** Serves `html` at `pathname` (default /index.html) and opens it. */
  open(html: string, options?: { pathname?: string; waitUntil?: 'load' | 'domcontentloaded' }): Promise<void>;
  /** Serves `body` at `pathname` (for extra modules a page imports). */
  serve(pathname: string, body: string, contentType?: string): void;
  /** Requests to anything other than this test site. They are blocked, and kept here. */
  blocked: string[];
  /** Console messages of the warning and error levels, and uncaught errors, so far. */
  readonly problems: string[];
  /**
   * Says which warnings and errors the test expects on the console (texts or matchers, in order).
   * When the test ends, the console must have shown exactly these: by default, none.
   */
  expectProblems(expected: unknown[]): void;
  /** Every console message. */
  console: { type: string; text: string }[];
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.mmd': 'text/plain; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
};

const cache = new Map<string, Buffer>();

function readCached(file: string): Buffer | null {
  const hit = cache.get(file);
  if (hit) return hit;
  if (!existsSync(file) || statSync(file).isDirectory()) return null;
  const body = readFileSync(file);
  // Mermaid and the built files do not change during a run; test pages are not cached.
  if (file.includes(`${path.sep}node_modules${path.sep}`)) cache.set(file, body);
  return body;
}

/** The folders of the repository the test site serves, by the path they are served at. */
const ROUTES: [string, (mermaid: string) => string][] = [
  ['/node_modules/mermaid/', (mermaid) => path.join(ROOT, 'node_modules', mermaid)],
  ...['dist', 'test-dist', 'examples', 'node_modules'].map((dir): [string, () => string] => [`/${dir}/`, () => path.join(ROOT, dir)]),
  // The script file of the last release, as published, to compare pictures with.
  ['/baseline/', () => path.join(ROOT, 'test/e2e/support/baseline')],
];

/**
 * Maps a path of the test site to a file in the repository: a file inside the folder its route
 * serves, however the path is written (an encoded "../" included), or none.
 */
function fileFor(pathname: string, mermaid: string): string | null {
  let p: string;
  try {
    p = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  for (const [prefix, folder] of ROUTES) {
    if (!p.startsWith(prefix)) continue;
    const base = folder(mermaid);
    const file = path.resolve(base, `.${path.sep}${p.slice(prefix.length)}`);
    return file.startsWith(base + path.sep) ? file : null;
  }
  return null;
}

export const test = base.extend<SiteOptions & { site: Site }>({
  mermaid: ['mermaid-12', { option: true }],
  site: async ({ page, mermaid }, use) => {
    const pages = new Map<string, { body: string; type: string }>();
    const problems: string[] = [];
    let expected: unknown[] = [];
    const site: Site = {
      blocked: [],
      problems,
      expectProblems(list) {
        expected = list;
      },
      console: [],
      serve(pathname, body, contentType = TYPES['.js'] as string) {
        pages.set(pathname, { body, type: contentType });
      },
      async open(html, options = {}) {
        const pathname = options.pathname ?? '/index.html';
        pages.set(pathname, { body: html, type: TYPES['.html'] as string });
        await page.goto(ORIGIN + pathname, { waitUntil: options.waitUntil ?? 'load' });
      },
    };
    page.on('console', (m) => {
      site.console.push({ type: m.type(), text: m.text() });
      // The browser's own notes are not the page's warnings: Firefox's about code as it reads it (ones
      // about the library's files still count), images in labels that the test site does not serve,
      // and scripts that Mermaid's sandboxed frame blocks.
      const text = m.text();
      if (text.startsWith('[JavaScript Warning: ') && !text.includes(`${ORIGIN}/dist/`) && !text.includes(`${ORIGIN}/test-dist/`)) return;
      if (/^Failed to load resource: the server responded with a status of 404/.test(text) && !/\/(test-)?dist\//.test(m.location().url)) return;
      if (text.startsWith("Blocked script execution in 'data:")) return;
      if (m.type() === 'warning' || m.type() === 'error') problems.push(`${m.type()}: ${m.text()}`);
    });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN) {
        site.blocked.push(url.href);
        return route.abort();
      }
      const inline = pages.get(url.pathname);
      if (inline !== undefined) return route.fulfill({ status: 200, contentType: inline.type, body: inline.body });
      const file = fileFor(url.pathname, mermaid);
      const body = file ? readCached(file) : null;
      if (!file || !body) return route.fulfill({ status: 404, body: 'not found' });
      return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] ?? 'application/octet-stream', body });
    });
    await use(site);
    // Whatever a test checks, nothing may throw on the page without being caught; and the console
    // shows exactly the warnings and errors the test expects, none unless it says which.
    expect(problems.filter((p) => p.startsWith('pageerror')), 'uncaught errors on the page').toEqual([]);
    expect(problems, 'warnings and errors on the console').toEqual(expected);
  },
});

export { expect };

/** Waits until Mermaid has processed every `.mermaid` element on the page. */
export async function waitForDiagrams(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const els = Array.from(document.querySelectorAll('.mermaid:not(svg)'));
    const rendering = (e: Element) => e.querySelector(':scope > [id^="dmermaid-"], :scope > [id^="imermaid-"]') && !e.querySelector('[aria-roledescription="error"]');
    return els.length > 0 && els.every((e) => e.getAttribute('data-processed') && !rendering(e) && (e.querySelector('svg') || e.querySelector('iframe')));
  });
}

/** Waits until Mermaid has started on every `.mermaid` element, whether or not it could draw it. */
export async function waitForProcessed(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const els = Array.from(document.querySelectorAll('.mermaid'));
    return els.length > 0 && els.every((e) => e.getAttribute('data-processed'));
  });
}

/** Waits for the page's own `window.done` flag (set by the page when its rendering code has finished). */
export async function waitForDone(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as unknown as { done?: boolean }).done === true);
}
