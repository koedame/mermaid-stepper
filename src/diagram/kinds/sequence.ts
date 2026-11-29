/*
 * Reads a sequence diagram. In Mermaid 11.16 to 12.4 it is drawn as:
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
 * messages. A message is drawn only while both its participants are, and a note while the
 * participants it is written beside or over are (read from the source; when the notes there are
 * not those drawn, the participant whose life line is nearest).
 */

import { boxer, centre, drawnText, keyOf, ownElements, partsMap, shapesIn, sortBy, union, type DiagramMap, type Part } from './common.js';
import { sourceLines } from './drawn.js';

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

export function readSequence(svg: SVGSVGElement, written: string[][] | null): DiagramMap | null {
  const box = boxer(svg);
  const lifeLines = new Map<string, SVGLineElement>();
  for (const l of ownElements<SVGLineElement>(svg, 'line[data-et="life-line"]')) {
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
  for (const g of ownElements<SVGGraphicsElement>(svg, '[data-et="participant"]')) {
    const id = g.getAttribute('data-id');
    if (id === null || seen.has(id)) continue;
    seen.add(id);
    const label = Array.from(g.querySelectorAll('text')).filter((t) => !t.closest('foreignObject'));
    const life = lifeLines.get(id);
    participants.push({
      key: '', role: 'participant', id, text: label.map((t) => drawnText(t)).filter((t) => t !== '').join(' ') || null, number: null, place: false,
      element: g, box: box(g), outline: shapesIn(g, 'rect, path, circle, line, polygon').filter((s) => !s.closest('text')), with: life ? [g, life] : [g], within: [],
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
    if (b.parentElement?.closest('.actor-bottom')) continue;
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
  for (const m of ownElements<SVGGeometryElement>(svg, '[data-et="message"]')) {
    const texts: SVGTextElement[] = [];
    for (let e = m.previousElementSibling; isMessageText(e); e = e?.previousElementSibling ?? null) texts.unshift(e as SVGTextElement);
    const parts: SVGGraphicsElement[] = [m, ...texts];
    for (let e = m.nextElementSibling; e; e = e.nextElementSibling) {
      const numberMark = e instanceof SVGLineElement && !e.hasAttribute('data-et') && /sequencenumber/.test(e.getAttribute('marker-start') ?? '');
      const numberText = e instanceof SVGTextElement && e.classList.contains('sequenceNumber');
      if (!numberMark && !numberText) break;
      parts.push(e as SVGGraphicsElement);
    }
    const ends = [m.getAttribute('data-from'), m.getAttribute('data-to')].map((id) => (id === null ? undefined : byId.get(id)?.key)).filter((k): k is string => k !== undefined);
    // The round mark of its number (autonumber) is drawn on the line: the outline goes round it.
    const clear = parts.filter((e) => e instanceof SVGTextElement && e.classList.contains('sequenceNumber')).map((t) => {
      const b = box(t);
      const [x, y] = centre(b);
      const r = Math.max(b.x1 - b.x0, b.y1 - b.y0) / 2 + 4;
      return { x0: x - r, y0: y - r, x1: x + r, y1: y + r };
    });
    const n = messages.length + 1;
    messages.push({
      key: keyOf('message', n), role: 'message', id: null, text: texts.map((t) => drawnText(t)).join(' ') || null, number: n, place: false,
      element: m, box: union(parts.map(box)), outline: [m], with: parts, within: [...new Set(ends)], ...(clear.length > 0 ? { clear } : {}),
    });
  }

  // Notes, in the order written, each drawn while the participants it is beside or over are.
  const drawnNotes = ownElements<SVGGElement>(svg, 'g[data-et="note"]');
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

  return partsMap([...participants, ...messages, ...notes]);
}
