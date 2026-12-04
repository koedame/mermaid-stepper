// The colours of the parts of a script line on the website (the `--ms-hl-<kind>` variables and the `.ms-hl-<kind>` rules of its
// style sheet): readable on the code background in both themes, not told apart by hue alone, and bold for the parts that are bold.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { BOLD, KINDS, type Kind } from '../../site/.vitepress/theme/script-highlight.js';

const css = readFileSync(fileURLToPath(new URL('../../site/.vitepress/theme/style.css', import.meta.url)), 'utf8');

/** The code background of the website's default theme: light, and dark. */
const CODE_BACKGROUND = { light: '#f6f6f7', dark: '#161618' } as const;

/** The declarations of every rule with this selector (written on its own, at the start of a line), as a map from property to value. */
function rule(selector: string): Record<string, string> {
  const text = css.split('\n').join(' ');
  const out: Record<string, string> = {};
  for (let at = text.indexOf(`${selector} {`); at >= 0; at = text.indexOf(`${selector} {`, at + 1)) {
    if (at > 0 && !/[\s}/]/.test(text[at - 1]!)) continue;
    const body = text.slice(text.indexOf('{', at) + 1, text.indexOf('}', at));
    for (const d of body.split(';')) {
      const [name, value] = d.split(/:(.*)/s).map((x) => x.trim());
      if (name && value) out[name] = value;
    }
  }
  expect(Object.keys(out).length, `a rule for ${selector}`).toBeGreaterThan(0);
  return out;
}

/** The colour of each kind in one theme, with `var(--ms-hl-text)` and the like worked out. */
function colours(theme: 'light' | 'dark'): Record<Kind, string> {
  const declared = rule(theme === 'light' ? ':root' : '.dark');
  const own = (kind: Kind): string => {
    const value = declared[`--ms-hl-${kind}`] ?? rule(':root')[`--ms-hl-${kind}`]!;
    const via = /^var\(--ms-hl-([a-z]+)\)$/.exec(value)?.[1];
    return via ? own(via as Kind) : value;
  };
  return Object.fromEntries(KINDS.map((k) => [k, own(k)])) as Record<Kind, string>;
}

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]; return (hi + 0.05) / (lo + 0.05); };

describe('the colours of a script line on the website', () => {
  for (const theme of ['light', 'dark'] as const) {
    test(`when each part of a script line is read on the ${theme} code background, its colour keeps a contrast of at least 4.5:1`, () => {
      const c = colours(theme);
      for (const kind of KINDS) expect(c[kind], `the colour of ${kind}`).toMatch(/^#[0-9a-f]{6}$/);
      for (const kind of KINDS) expect(contrast(c[kind], CODE_BACKGROUND[theme]), `${kind} on the ${theme} code background`).toBeGreaterThanOrEqual(4.5);
    });
  }

  test('when the directive, the IDs and the text are compared in each theme, their colours differ in lightness, not only in hue: the directive is the lightest on the light background and the darkest on the dark one', () => {
    for (const theme of ['light', 'dark'] as const) {
      const c = colours(theme);
      const [directive, item, node, text] = [c.directive, c.item, c.node, c.text].map(luminance) as [number, number, number, number];
      const sign = theme === 'light' ? 1 : -1;
      expect(sign * (directive - item), `${theme}: directive and item IDs`).toBeGreaterThanOrEqual(0.04);
      expect(sign * (directive - node), `${theme}: directive and node IDs`).toBeGreaterThanOrEqual(0.04);
      expect(sign * (directive - text), `${theme}: directive and text`).toBeGreaterThanOrEqual(0.04);
      // The IDs and the text are told apart from each other too.
      expect(Math.abs(item - text), `${theme}: item IDs and text`).toBeGreaterThanOrEqual(0.04);
      expect(Math.abs(node - text), `${theme}: node IDs and text`).toBeGreaterThanOrEqual(0.04);
    }
  });

  test('when the style sheet is read, the directive and the name of a step are bold, and no other part of a script line is', () => {
    expect([...BOLD].sort()).toEqual(['directive', 'name']);
    for (const kind of KINDS) {
      expect(rule(`.ms-hl-${kind}`)['font-weight'], `font-weight of ${kind}`).toBe(BOLD.has(kind) ? '700' : undefined);
    }
  });
});
