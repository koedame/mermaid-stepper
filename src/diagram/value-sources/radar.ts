import { pieces, radarWritten, RADAR_LINES, type Named } from '../kinds/radar.js';
import { sourceLines } from '../kinds/drawn.js';
import { inFull, NUMBER, numberOf, partOfKey, seriesOf, splitLines, type ValueSource } from '../value-source.js';

const NUMBER_ONLY = new RegExp(`^${NUMBER}$`, 'i');

interface Place {
  line: number;
  from: number;
  to: number;
}

interface Cells {
  byAxis: (Place | null)[];
  why: string | null;
}

function cellsOf(curve: Named, axes: Named[], all: string[], texts: Map<number, string>): Cells {
  const none = (why: string): Cells => ({ byAxis: [], why });
  const { line, from } = curve.at;
  const raw = all[line - 1] as string;
  if (!raw.startsWith(texts.get(line) as string)) return none(`the curve ${JSON.stringify(curve.id)} is written on the line of "radar-beta": write it on a line of its own`);
  const open = raw.indexOf('{', from);
  const shut = open < 0 ? -1 : raw.indexOf('}', open);
  if (open < 0 || shut < 0) return none(`the curve ${JSON.stringify(curve.id)} has no values in braces`);
  const byAxis: (Place | null)[] = axes.map(() => null);
  let start = open + 1;
  pieces(raw.slice(open + 1, shut)).forEach((item, k) => {
    const text = item.trimEnd();
    let cut = text.length;
    while (cut > 0 && !/[\s:]/.test(text[cut - 1] as string)) cut--;
    const token = text.slice(cut);
    const key = /^\s*([^\s:,]+)\s*:/.exec(item)?.[1];
    const axis = curve.values instanceof Map ? axes.findIndex((a) => a.id === key) : k;
    if (NUMBER_ONLY.test(token) && axis >= 0 && axis < axes.length) {
      const first = start + cut;
      byAxis[axis] = { line: line - 1, from: first, to: first + token.length };
    }
    start += item.length + 1;
  });
  return { byAxis, why: null };
}

export function radarSource(source: string): ValueSource | null {
  const written = radarWritten(source);
  const lines = sourceLines(source, /^radar-beta\b/, RADAR_LINES);
  if (!written || !lines) return null;
  const all = splitLines(source);
  const texts = new Map(lines.map((l) => [l.line, l.text]));
  const scale = { max: null as number | null, min: 0 };
  for (const { text } of lines) {
    const m = new RegExp(`^\\s*(max|min)\\s+(${NUMBER})\\s*$`, 'i').exec(text);
    if (m) scale[(m[1] as string).toLowerCase() as 'max' | 'min'] = Number(m[2]);
  }
  const cells = written.curves.map((c) => cellsOf(c, written.axes, all, texts));
  return {
    check(key, axis, value) {
      const { role, n } = partOfKey(key);
      if (role !== 'curve') return `a ${role} of a radar chart has no value of its own: name a curve, and the axis its value is on`;
      if (scale.max === null) return 'a radar chart needs a `max` (and a `min`, if not 0) in its source to change its values: without one the scale is drawn from the values, and every value changes the whole picture';
      const curve = written.curves[n - 1];
      if (!curve) return `the radar chart has ${written.curves.length} curve(s), and there is no curve ${n}`;
      if (value < scale.min || value > scale.max) return `${value} is outside the scale of the chart (${scale.min} to ${scale.max})`;
      const c = cells[n - 1] as Cells;
      if (c.why !== null) return c.why;
      if (axis < 1 || axis > written.axes.length) return `the chart has ${written.axes.length} axes, and there is no axis ${axis}`;
      if (c.byAxis[axis - 1] === null) return `the curve ${JSON.stringify(curve.id)} has no number for the axis ${JSON.stringify((written.axes[axis - 1] as Named).id)} to write over`;
      return null;
    },
    sourceWith(values) {
      const out = all.slice();
      const set = [...values]
        .flatMap(([key, value]) => {
          const place = cells[numberOf(key) - 1]?.byAxis[seriesOf(key) - 1];
          return place ? [{ ...place, value }] : [];
        })
        .sort((a, b) => b.line - a.line || b.from - a.from);
      for (const { line, from, to, value } of set) {
        const text = out[line] as string;
        out[line] = `${text.slice(0, from)}${inFull(value)}${text.slice(to)}`;
      }
      return out.join('\n');
    },
  };
}
