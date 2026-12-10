import type { DiagramKind } from '../script/types.js';
import { sourceLines } from './kinds/drawn.js';

export interface ValueSource {
  check(n: number, series: number, value: number): string | null;
  sourceWith(values: ReadonlyMap<string, number>): string;
}

export { valueKey } from '../script/timeline.js';

const seriesOf = (key: string): number => Number(key.slice(0, key.indexOf(':')));
const numberOf = (key: string): number => Number(key.slice(key.lastIndexOf(':') + 1));

function inFull(n: number): string {
  const s = String(n);
  return /e/i.test(s) ? n.toFixed(12).replace(/0+$/, '').replace(/\.$/, '') : s;
}

const NUMBER = '[-+]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:e[-+]?\\d+)?';
const splitLines = (source: string): string[] => source.replace(/\r\n?/g, '\n').split('\n');

function pieSource(source: string): ValueSource | null {
  const body = sourceLines(source, /^pie\b/, { descriptions: true });
  if (!body) return null;
  const alone = new RegExp(`^(\\s*"(?:[^"\\\\]|\\\\.)*"\\s*:\\s*)(${NUMBER})(\\s*)$`, 'i');
  const labelled = new RegExp(`^\\s*"((?:[^"\\\\]|\\\\.)*)"\\s*:\\s*${NUMBER}\\s*$`, 'i');
  const all = splitLines(source);
  const seen = new Set<string>();
  const sections: number[] = [];
  for (const { text, line } of body) {
    const m = labelled.exec(text);
    if (!m) continue;
    const label = (m[1] as string).replace(/\\(.)/g, '$1');
    if (seen.has(label)) continue;
    seen.add(label);
    sections.push(line - 1);
  }
  return {
    check(n, _series, value) {
      if (n < 1 || n > sections.length) return `the pie chart has ${sections.length} section(s), and there is no slice ${n}`;
      if (value < 0) return 'a section of a pie chart cannot be negative';
      if (!alone.test(all[sections[n - 1] as number] as string)) return `section ${n} is not written alone on its line, as "label" : number`;
      return null;
    },
    sourceWith(values) {
      const out = all.slice();
      for (const [key, value] of values) {
        const at = sections[numberOf(key) - 1];
        const m = at === undefined ? null : alone.exec(out[at] as string);
        if (m && at !== undefined) out[at] = `${m[1]}${inFull(value)}${m[3]}`;
      }
      return out.join('\n');
    },
  };
}

const PLAIN = /^-?\d+(?:\.\d+)?$/;

function rangeOf(text: string): [number, number] | null {
  if (!/^\s*y-axis\b/i.test(text)) return null;
  const arrow = text.indexOf('-->');
  if (arrow < 0) return null;
  const low = text.slice(0, arrow).trim().split(/\s+/).pop() as string;
  const high = text.slice(arrow + 3).trim();
  return PLAIN.test(low) && PLAIN.test(high) ? [Number(low), Number(high)] : null;
}

function xySource(source: string): ValueSource | null {
  const body = sourceLines(source, /^xychart(?:-beta)?\b/, { inline: true });
  if (!body) return null;
  const all = splitLines(source);
  const statement = /^(\s*(?:bar|line)\b[^[\]]*\[)([^\]]*)(\].*)$/i;
  const series: { line: number; count: number }[] = [];
  let range: [number, number] | null = null;
  for (const { text, line } of body) {
    const m = /^\s*(?:bar|line)\b/i.test(text) ? statement.exec(all[line - 1] ?? '') : null;
    if (m) {
      series.push({ line: line - 1, count: (m[2] as string).split(',').length });
      continue;
    }
    const found = rangeOf(text);
    if (found) range = found;
  }
  return {
    check(n, s, value) {
      if (!range) return 'an XY chart needs a range on its y-axis ("y-axis 0 --> 100") to change its values: without one the axis is drawn from the values, and every value changes the whole picture';
      const st = series[s - 1];
      if (!st) return `the chart has ${series.length} bar and line statement(s), and there is no series ${s}`;
      if (n < 1 || n > st.count) return `series ${s} writes ${st.count} value(s), and there is no column ${n}`;
      if (value < Math.min(...range) || value > Math.max(...range)) return `${value} is outside the range of the y-axis (${range[0]} to ${range[1]})`;
      return null;
    },
    sourceWith(values) {
      const out = all.slice();
      for (const [key, value] of values) {
        const st = series[seriesOf(key) - 1];
        const m = st ? statement.exec(out[st.line] as string) : null;
        if (!st || !m) continue;
        const items = (m[2] as string).split(',');
        const n = numberOf(key) - 1;
        const raw = items[n];
        if (raw === undefined) continue;
        items[n] = `${/^\s*/.exec(raw)?.[0] ?? ''}${inFull(value)}${/\s*$/.exec(raw)?.[0] ?? ''}`;
        out[st.line] = `${m[1]}${items.join(',')}${m[3]}`;
      }
      return out.join('\n');
    },
  };
}

export function valueSourceOf(kind: DiagramKind, source: string): ValueSource | null {
  if (kind === 'pie') return pieSource(source);
  if (kind === 'xychart') return xySource(source);
  return null;
}

const NUM_G = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
const hasNumber = (s: string): boolean => new RegExp(NUM_G.source, 'i').test(s);
const shape = (s: string): string => s.replace(NUM_G, '#');
const round = (n: number): number => Math.round(n * 1000) / 1000;

function mix(a: string, b: string, u: number): string {
  const to = b.match(NUM_G) ?? [];
  let k = 0;
  return a.replace(NUM_G, (from) => String(round(Number(from) + (Number(to[k++]) - Number(from)) * u)));
}

const TURN = 2 * Math.PI;

function angle(x: number, y: number): number {
  const a = Math.atan2(x, -y);
  return a < 0 ? a + TURN : a;
}

function wedge(d: string): { from: number; to: number; r: number } | null {
  const m = d.match(NUM_G)?.map(Number);
  if (!m || m.length < 9) return null;
  const from = angle(m[0] as number, m[1] as number);
  let to = angle(m[7] as number, m[8] as number);
  if (to <= from + 1e-9) to += TURN;
  return { from, to, r: m[2] as number };
}

function wedgeAt(from: number, to: number, r: number): string {
  const at = (a: number) => `${round(r * Math.sin(a))},${round(-r * Math.cos(a))}`;
  const end = Math.min(to, from + TURN - 1e-3);
  return `M${at(from)}A${r},${r},0,${end - from > Math.PI ? 1 : 0},1,${at(end)}L0,0Z`;
}

function drawn(root: Element): Element[] {
  return Array.from(root.querySelectorAll('*')).filter((e) => !e.closest('.ms-overlay'));
}

export function shapeOf(root: Element): string {
  return drawn(root).map((e) => `${e.tagName}.${e.getAttribute('class') ?? ''}`).join(' ');
}

function mixed(el: Element, name: string, p: string, q: string, u: number): string {
  if (name === 'd' && el.matches('path.pieCircle')) {
    const w0 = wedge(p);
    const w1 = wedge(q);
    if (w0 && w1) return wedgeAt(w0.from + (w1.from - w0.from) * u, w0.to + (w1.to - w0.to) * u, w0.r);
  }
  return mixValue(p, q, u);
}

export function mixValue(p: string, q: string, u: number): string {
  if (hasNumber(p) && shape(p) === shape(q)) return mix(p, q, u);
  return u < 0.5 ? p : q;
}

export function mixDrawings(live: Element, from: Element, to: Element, u: number): void {
  const l = drawn(live);
  const a = drawn(from);
  const b = drawn(to);
  if (a.length !== l.length || b.length !== l.length) return;
  l.forEach((el, i) => {
    const x = a[i] as Element;
    const y = b[i] as Element;
    for (const name of new Set([...x.getAttributeNames(), ...y.getAttributeNames()])) {
      if (name === 'class' || name === 'id') continue;
      const p = x.getAttribute(name);
      const q = y.getAttribute(name);
      const next = p === q ? p : p === null || q === null ? (u < 0.5 ? p : q) : mixed(el, name, p, q, u);
      if (next === null) el.removeAttribute(name);
      else if (el.getAttribute(name) !== next) el.setAttribute(name, next);
    }
    if (el.children.length === 0 && x.textContent !== y.textContent) el.textContent = u < 0.5 ? x.textContent : y.textContent;
  });
}
