/*
 * Reads a sequence diagram. Mermaid 13 draws g.participant[data-id] (the life line line.actor-line,
 * g.actor-top and g.actor-bottom in it), g.message[data-id="m:<from>><to>"] (its text.messageText,
 * its line or path, the arrowhead and the number's circle and text in it), g.fragment (loop, alt…)
 * and g.notes > g; the other kinds of part are drawn as below. In Mermaid 11.16 to 12.4 it is drawn as:
 *
 *   participant  [data-et=participant][data-id=<ID>] (the top box; a <g>, or g.actor-man for the
 *                figures), its life line line[data-et=life-line][data-id=<ID>], and, when actors are
 *                mirrored, a bottom box with the class "actor-bottom" (with no data-id; some carry
 *                name=<ID>, a database or a queue none), found here by its x on the life line
 *   message      line or path (to itself) [data-et=message][data-from=<ID>][data-to=<ID>], right
 *                after its text: one text.messageText per line; with autonumber, followed by a
 *                line with the number's marker and text.sequenceNumber. Messages come in the order
 *                written.
 *   note         g[data-et=note], in the order written
 *
 * Activations (hidden with their participant), frames (loop, alt…) and boxes around participants
 * are not parts. `#n` counts
 * messages. An item rides a message: it waits on the receiver's life line, at the height the
 * arrow ends. While it rides, the frames round the message, the title of the section of an alt or
 * par it is in, and the activation bar its arrow ends at are lit (parts of their own, which a
 * script cannot name, so a script that rides nothing lights nothing more than before). A message is drawn only while both its participants are, and a note while the
 * participants it is written beside or over are (read from the source; when the notes there are
 * not those drawn, the participant whose life line is nearest).
 */

import { boxer, centre, drawnText, endsOf, keyOf, ownElements, partsMap, pointsAlong, shapesIn, sortBy, union, type Box, type DiagramMap, type Part, type Point, type Ride, type Rides } from './common.js';
import { sourceLines } from './drawn.js';

/** The two ends of a message of Mermaid 13, from its data-id ("m:B>A", "m:B>A#2"): the sender and the receiver, as the participants it names are known. */
function endsNamed(dataId: string | null, known: (id: string) => boolean): [string, string] | null {
  const m = /^m:(.*?)(?:#\d+)?$/s.exec(dataId ?? '');
  if (!m) return null;
  const text = m[1] as string;
  for (let at = text.indexOf('>'); at >= 0; at = text.indexOf('>', at + 1)) {
    const [from, to] = [text.slice(0, at), text.slice(at + 1)];
    if (known(from) && known(to)) return [from, to];
  }
  return null;
}

const isMessageText = (e: Element | null): boolean => e instanceof SVGTextElement && e.classList.contains('messageText');

/** The start of a note in the source: `Note right of A: …`, `note over A,B: …`; the participants come next, up to the colon. */
const NOTE = /^\s*note\s+(?:left\s+of|right\s+of|over)\s/i;

/** The participants each note of the source is written beside or over, in the order written; `null` without a source. */
export function notesWritten(source: string): string[][] | null {
  const lines = sourceLines(source, /^sequenceDiagram\b/);
  if (!lines) return null;
  return lines.flatMap(({ text }) => {
    const m = NOTE.exec(text);
    const colon = m ? text.indexOf(':', m[0].length) : -1;
    return colon < 0 ? [] : [text.slice((m as RegExpExecArray)[0].length, colon).split(',').map((id) => id.trim())];
  });
}

/** How far (in the units of the drawing) the end of an arrow may be from an activation bar's top or bottom and still be at it. */
const BAR_SLACK = 3;

interface FrameOf {
  box: Box;
  key: string;
  /** The titled sections of it, from the top down. */
  sections: { y0: number; y1: number; key: string }[];
  /** The frame it is inside, found while the messages are read from the top down. */
  parent: FrameOf | null;
}

interface BarOf {
  box: Box;
  key: string;
}

/** A message that an item can ride, asked where its arrow ends. */
export interface RideQuery {
  key: string;
  /** The key of the participant the arrow ends at. */
  to: string;
  y: number;
}

/**
 * The parts lit with the messages items ride: the frames (`g[data-et=control-structure]`: loop, alt,
 * opt, par, critical, break), each section's title, and the activation bars. `holders` answers, once
 * for all the messages, which of them hold each one: the frames round it and the title of its
 * section, and the innermost bar of the participant its arrow ends at. Reading takes time in
 * proportion to the number of parts (the messages are swept from the top down, with a stack of the
 * frames and of the bars they are inside), and the keys of a message are listed only when asked.
 */
function litWithRides(svg: SVGSVGElement, box: (el: SVGGraphicsElement) => Box, ownerOf: (b: Box) => string | null): { parts: Part[]; holders: (queries: RideQuery[]) => Map<string, () => string[]> } {
  const parts: Part[] = [];
  const counts = new Map<string, number>();
  const add = (role: string, shapes: SVGGraphicsElement[], b: Box): string => {
    const n = (counts.get(role) ?? 0) + 1;
    counts.set(role, n);
    const key = keyOf(role, n);
    parts.push({ key, role, id: null, text: null, number: null, place: false, element: shapes[0] as SVGGraphicsElement, box: b, outline: shapes, with: [], within: [] });
    return key;
  };
  const frames: FrameOf[] = [];
  for (const g of ownElements<SVGGElement>(svg, 'g[data-et="control-structure"], g.fragment')) {
    const lines = shapesIn(g, 'line.loopLine');
    if (lines.length < 4) continue;
    const boxes = lines.map(box);
    let top = Infinity;
    let bottom = -Infinity;
    for (const b of boxes) {
      top = Math.min(top, b.y0);
      bottom = Math.max(bottom, b.y1);
    }
    // The sides and the top and bottom; a line across the inside divides the frame into sections.
    const isBorder = (b: Box): boolean => b.y1 - b.y0 > 1 || b.y0 <= top + 1 || b.y0 >= bottom - 1;
    const sides = lines.filter((_, k) => isBorder(boxes[k] as Box));
    const dividers = boxes.filter((b) => !isBorder(b)).map((b) => b.y0).sort((a, b) => a - b);
    const label = shapesIn(g, 'polygon.labelBox');
    const outer = union(boxes);
    const key = add('frame', [...sides, ...label], outer);
    const sections: FrameOf['sections'] = [];
    if (dividers.length > 0) {
      // The text of each section's title, by where it is between the dividers (a bare `else` has none, a title may be of several lines).
      const edges = [top, ...dividers, bottom];
      const titles = shapesIn(g, 'text.loopText, text.sectionTitle').map((t) => ({ t, at: box(t) })).sort((a, b) => a.at.y0 - b.at.y0);
      let k = 0;
      let group: { t: SVGGraphicsElement; at: Box }[] = [];
      const close = () => {
        if (group.length > 0) sections.push({ y0: edges[k] as number, y1: edges[k + 1] as number, key: add('section', group.map((e) => e.t), union(group.map((e) => e.at))) });
        group = [];
      };
      for (const title of titles) {
        const y = (title.at.y0 + title.at.y1) / 2;
        while (k < edges.length - 2 && y >= (edges[k + 1] as number)) {
          close();
          k++;
        }
        group.push(title);
      }
      close();
    }
    frames.push({ box: outer, key, sections, parent: null });
  }
  const bars = ownElements<SVGRectElement>(svg, 'rect[class^="activation"]').map((r) => {
    const b = box(r);
    return { box: b, key: add('bar', [r], b), owner: ownerOf(b) };
  });
  frames.sort((a, b) => a.box.y0 - b.box.y0 || b.box.y1 - a.box.y1);
  bars.sort((a, b) => a.box.y0 - b.box.y0 || b.box.y1 - a.box.y1);

  const holders = (queries: RideQuery[]): Map<string, () => string[]> => {
    const innermost = new Map<string, FrameOf | null>();
    const bar = new Map<string, BarOf | null>();
    const sweep = [...queries].sort((a, b) => a.y - b.y);
    const open: FrameOf[] = [];
    let next = 0;
    for (const q of sweep) {
      while (open.length > 0 && (open[open.length - 1] as FrameOf).box.y1 < q.y) open.pop();
      for (; next < frames.length && (frames[next] as FrameOf).box.y0 <= q.y; next++) {
        const f = frames[next] as FrameOf;
        if (f.box.y1 < q.y) continue;
        f.parent = open[open.length - 1] ?? null;
        open.push(f);
      }
      innermost.set(q.key, open[open.length - 1] ?? null);
    }
    // The bars of each participant nest, so the innermost one at a height is found with a stack too.
    const byOwner = new Map<string, { bars: typeof bars; queries: RideQuery[] }>();
    for (const q of queries) {
      const entry = byOwner.get(q.to) ?? { bars: [], queries: [] };
      entry.queries.push(q);
      byOwner.set(q.to, entry);
    }
    for (const b of bars) if (b.owner !== null) byOwner.get(b.owner)?.bars.push(b);
    for (const { bars: own, queries: asked } of byOwner.values()) {
      const stack: BarOf[] = [];
      let i = 0;
      for (const q of [...asked].sort((a, b) => a.y - b.y)) {
        while (stack.length > 0 && (stack[stack.length - 1] as BarOf).box.y1 + BAR_SLACK < q.y) stack.pop();
        for (; i < own.length && (own[i] as BarOf).box.y0 - BAR_SLACK <= q.y; i++) {
          if ((own[i] as BarOf).box.y1 + BAR_SLACK >= q.y) stack.push(own[i] as BarOf);
        }
        bar.set(q.key, stack[stack.length - 1] ?? null);
      }
    }
    const out = new Map<string, () => string[]>();
    for (const q of queries) {
      let keys: string[] | null = null;
      out.set(q.key, () => {
        if (keys) return keys;
        keys = [];
        for (let f = innermost.get(q.key) ?? null; f; f = f.parent) {
          if (q.y < f.box.y0 || q.y > f.box.y1) continue;
          keys.push(f.key);
          // The sections are from the top down: the last one that starts at or above the height.
          let lo = 0;
          let hi = f.sections.length - 1;
          while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if ((f.sections[mid] as FrameOf['sections'][number]).y0 <= q.y) lo = mid;
            else hi = mid - 1;
          }
          const section = f.sections[lo];
          if (section && section.y0 <= q.y && q.y <= section.y1) keys.push(section.key);
        }
        const held = bar.get(q.key);
        if (held) keys.push(held.key);
        return keys;
      });
    }
    return out;
  };
  return { parts, holders };
}

export function readSequence(svg: SVGSVGElement, written: string[][] | null): DiagramMap | null {
  const box = boxer(svg);
  const lifeLines = new Map<string, SVGLineElement>();
  for (const l of ownElements<SVGLineElement>(svg, 'line[data-et="life-line"], g.participant > line.actor-line')) {
    const id = l.getAttribute('data-id');
    if (id !== null && !lifeLines.has(id)) lifeLines.set(id, l);
  }
  const lineX = (id: string): number | null => {
    const l = lifeLines.get(id);
    return l ? Number(l.getAttribute('x1')) : null;
  };

  // Participants: the top boxes, numbered left to right (the order they are declared or first used).
  const participants: Part[] = [];
  const seen = new Set<string>();
  for (const g of ownElements<SVGGraphicsElement>(svg, '[data-et="participant"], g.participant[data-id]')) {
    const id = g.getAttribute('data-id');
    if (id === null || seen.has(id)) continue;
    seen.add(id);
    const holdsAll = g.classList.contains('participant');
    const top = holdsAll ? g.querySelector<SVGGraphicsElement>(':scope > .actor-top') ?? g : g;
    const label = Array.from(top.querySelectorAll('text')).filter((t) => !t.closest('foreignObject'));
    const life = lifeLines.get(id);
    participants.push({
      key: '', role: 'participant', id, text: label.map((t) => drawnText(t)).filter((t) => t !== '').join(' ') || null, number: null, place: false,
      element: top, box: box(top), outline: shapesIn(g, 'rect, path, circle, line, polygon').filter((s) => !s.closest('text') && !s.classList.contains('actor-line')), with: life && !holdsAll ? [g, life] : [g], within: [],
    });
  }
  if (participants.length === 0) return null;
  sortBy(participants, (p) => lineX(p.id as string) ?? centre(p.box)[0]);
  participants.forEach((p, k) => { p.key = keyOf('participant', k + 1); });
  const byId = new Map(participants.map((p) => [p.id as string, p]));

  // The bottom boxes: the outermost element with the class actor-bottom, with the <g> right under the svg that holds it and its text.
  const byX = (x: number): Part | null => {
    let best: Part | null = null;
    let bestD = Infinity;
    for (const p of participants) {
      const d = Math.abs((lineX(p.id as string) ?? centre(p.box)[0]) - x);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  };
  for (const b of ownElements<SVGGraphicsElement>(svg, '.actor-bottom')) {
    if (b.parentElement?.closest('.actor-bottom') || b.closest('g.participant')) continue;
    const holder = b.parentElement instanceof SVGGElement && b.parentNode?.parentNode === svg ? b.parentElement : b;
    const named = b.getAttribute('name');
    const p = (named !== null ? byId.get(named) : null) ?? byX(centre(box(holder))[0]);
    if (p && !p.with.includes(holder)) {
      p.with.push(holder);
      p.outline.push(...(holder instanceof SVGGElement ? shapesIn(holder, 'rect, path, circle, line, polygon') : [holder]));
    }
  }

  // The activation bars of a participant (rect.activation<level>, with nothing naming it: the one
  // whose life line runs through its middle) are hidden with it; they are not parts.
  for (const r of ownElements<SVGRectElement>(svg, 'rect[class^="activation"]')) byX(centre(box(r))[0])?.with.push(r);

  // Messages, in the order written, each with the text before it and its number after it.
  const messages: Part[] = [];
  const lit = litWithRides(svg, box, (b) => byX(centre(b)[0])?.key ?? null);
  const asked: RideQuery[] = [];
  const holders = new Map<string, () => string[]>();
  const lives = new Map<string, number>();
  for (const p of participants) {
    const x = lineX(p.id as string);
    if (x !== null && Number.isFinite(x)) lives.set(p.key, x);
  }
  const rides = new Map<string, Ride>();
  const among = ownElements(svg, '[data-et="message"]').length;
  const known = (id: string): boolean => byId.has(id);
  for (const m of ownElements<SVGGeometryElement>(svg, '[data-et="message"], g.message > :is(line, path)[class^="messageLine"]')) {
    const holder = m.parentElement instanceof SVGGElement && m.parentElement.classList.contains('message') ? m.parentElement : null;
    const texts: SVGTextElement[] = [];
    const parts: SVGGraphicsElement[] = [m];
    let named: [string, string] | null = null;
    if (holder) {
      texts.push(...Array.from(holder.querySelectorAll<SVGTextElement>(':scope > text.messageText')));
      parts.push(...(Array.from(holder.children) as SVGGraphicsElement[]).filter((e) => e !== m));
      named = endsNamed(holder.getAttribute('data-id'), known);
    } else {
      for (let e = m.previousElementSibling; isMessageText(e); e = e?.previousElementSibling ?? null) texts.unshift(e as SVGTextElement);
      parts.push(...texts);
      for (let e = m.nextElementSibling; e; e = e.nextElementSibling) {
        const numberMark = e instanceof SVGLineElement && !e.hasAttribute('data-et') && /sequencenumber/.test(e.getAttribute('marker-start') ?? '');
        const numberText = e instanceof SVGTextElement && e.classList.contains('sequenceNumber');
        if (!numberMark && !numberText) break;
        parts.push(e as SVGGraphicsElement);
      }
    }
    const fromId = named ? named[0] : m.getAttribute('data-from');
    const toId = named ? named[1] : m.getAttribute('data-to');
    const ends = [fromId, toId].map((id) => (id === null ? undefined : byId.get(id)?.key)).filter((k): k is string => k !== undefined);
    // The round mark of its number (autonumber) is drawn on the line: the outline goes round it.
    const clear = parts.filter((e) => e instanceof SVGTextElement && e.classList.contains('sequenceNumber')).map((t) => {
      const b = box(t);
      const [x, y] = centre(b);
      const r = Math.max(b.x1 - b.x0, b.y1 - b.y0) / 2 + 4;
      return { x0: x - r, y0: y - r, x1: x + r, y1: y + r };
    });
    const n = messages.length + 1;
    const key = keyOf('message', n);
    // An item rides it when both its participants are known and its two ends can be measured.
    const sender = byId.get(fromId ?? '');
    const receiver = byId.get(toId ?? '');
    const [start, end] = endsOf(svg, m);
    if (sender && receiver && start && end) {
      const rest: Point = [lives.get(receiver.key) ?? end[0], end[1]];
      const along = m instanceof SVGLineElement ? null : pointsAlong(svg, m, 12, among);
      // A path with no length (only a hostile drawing has one) goes straight from its start to its end.
      const points = (): Point[] => {
        const found = along?.() ?? [start, end];
        return found.length >= 2 ? found : [start, end];
      };
      asked.push({ key, to: receiver.key, y: end[1] });
      rides.set(key, { from: sender.key, to: receiver.key, points, rest, extras: () => holders.get(key)?.() ?? [] } satisfies Ride);
    }
    messages.push({
      key, role: 'message', id: null, text: texts.map((t) => drawnText(t)).join(' ') || null, number: n, place: rides.has(key),
      element: m, box: union(parts.map(box)), outline: [m], with: parts, within: [...new Set(ends)], ...(clear.length > 0 ? { clear } : {}),
    });
  }

  for (const [key, keys] of lit.holders(asked)) holders.set(key, keys);

  // Notes, in the order written, each drawn while the participants it is beside or over are.
  const drawnNotes = ownElements<SVGGElement>(svg, 'g[data-et="note"], g.notes > g');
  const beside = written !== null && written.length === drawnNotes.length ? written : null;
  const notes: Part[] = drawnNotes.map((g, k) => {
    const b = box(g);
    const by = beside ? (beside[k] as string[]).map((id) => byId.get(id)?.key).filter((key): key is string => key !== undefined) : [];
    const nearest = by.length > 0 ? null : byX(centre(b)[0]);
    return {
      key: keyOf('note', k + 1), role: 'note', id: null, text: Array.from(g.querySelectorAll('text')).map((t) => drawnText(t)).join(' ') || null, number: null, place: false,
      element: g, box: b, outline: shapesIn(g, ':scope > rect, :scope > path'), with: [g], within: nearest ? [nearest.key] : [...new Set(by)],
    };
  });

  for (const p of participants) p.place = lives.has(p.key);
  const ridden: Rides = { messages: rides, lives, extras: lit.parts };
  return partsMap([...participants, ...messages, ...notes], rides.size > 0 ? { rides: ridden } : {});
}
