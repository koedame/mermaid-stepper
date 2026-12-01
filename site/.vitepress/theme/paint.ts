// The coloured copy of the source that the playground's editor shows. The textarea on top keeps the
// text, the caret, the selection, the input methods, pasting and undoing, but draws its letters
// transparent; this layer under it draws the same text, in the same font and places, with the script
// colours (script-highlight.ts). Only the lines in view (and a few on each side, window.ts) are made,
// and of those only the ones that changed are made again, so typing stays quick in a long source. The
// lines out of view are a space of the height they have, so that the copy is as tall as the textarea's
// text. The text is set as text, never parsed as HTML.
import { highlightLine, uncolouredLines, type Span } from './script-highlight.js';
import type { Lines, Metrics } from './window.js';

export class SourcePaint {
  private text = '';
  private lines: string[] = [];
  /** The made lines, by their number in the source. */
  private made = new Map<number, HTMLElement>();
  /** The lines that are not coloured whatever they hold (the front matter, the data blocks of an event model). */
  private plain: boolean[] = [];
  private drawn: Lines = { first: 0, last: 0 };
  private wanted: Lines = { first: 0, last: 0 };
  private metrics: Metrics = { line: 20, top: 12 };

  constructor(private readonly root: HTMLElement) {}

  /** The lines now made. */
  get shown(): Lines {
    return this.drawn;
  }

  /** The number of lines of the source shown. */
  get total(): number {
    return this.lines.length;
  }

  /** Shows `text`, making again only the lines in view that differ from what is shown. */
  paint(text: string): void {
    if (text === this.text) return;
    this.text = text;
    const lines = text.split('\n');
    const plain = uncolouredLines(lines);
    let start = 0;
    let oldEnd = this.lines.length;
    let newEnd = lines.length;
    while (start < oldEnd && start < newEnd && this.lines[start] === lines[start]) start++;
    while (oldEnd > start && newEnd > start && this.lines[oldEnd - 1] === lines[newEnd - 1]) {
      oldEnd--;
      newEnd--;
    }
    // The made lines that are the same lines, as they are now numbered: those after the change moved by
    // the lines added or removed. A line that went into or out of the front matter or a data block (when
    // one opens, closes or grows) is made again.
    const delta = newEnd - oldEnd;
    const kept = new Map<number, HTMLElement>();
    for (const [n, el] of this.made) {
      const now = n < start ? n : n >= oldEnd ? n + delta : -1;
      if (now >= 0 && plain[now] === this.plain[n]) kept.set(now, el);
      else el.remove();
    }
    this.made = kept;
    this.lines = lines;
    this.plain = plain;
    this.show(this.wanted);
  }

  /** Makes the lines `want` (the lines in view and some on each side), and takes away the ones out of it. */
  show(want: Lines): void {
    const first = Math.min(want.first, this.lines.length);
    const last = Math.min(want.last, this.lines.length);
    this.wanted = { first, last };
    for (const [n, el] of this.made) {
      if (n < first || n >= last) {
        el.remove();
        this.made.delete(n);
      }
    }
    // Lines in order: one already in place stays, the others are put before the next line that is.
    let next: ChildNode | null = this.root.firstChild;
    for (let n = first; n < last; n++) {
      let el = this.made.get(n);
      if (el === undefined) {
        const line = this.lines[n] as string;
        el = lineElement(line, this.plain[n] ? [] : highlightLine(line));
        this.made.set(n, el);
      }
      if (el === next) next = next.nextSibling;
      else this.root.insertBefore(el, next);
    }
    this.drawn = { first, last };
    this.root.style.paddingTop = `${first * this.metrics.line}px`;
    this.root.style.paddingBottom = `${(this.lines.length - last) * this.metrics.line}px`;
  }

  /** Takes the height of a line from the textarea, which sets the height of the space for the lines out of view. */
  measure(metrics: Metrics): void {
    this.metrics = metrics;
    this.show(this.wanted);
  }

  /** Moves the text as the textarea scrolls. */
  scrollTo(left: number, top: number): void {
    this.root.style.transform = `translate(${-left}px, ${-top}px)`;
  }
}

/** One line, with a part for each coloured span, and the line break after it. */
function lineElement(text: string, spans: Span[]): HTMLElement {
  const el = document.createElement('span');
  let pos = 0;
  for (const span of spans) {
    if (span.start > pos) el.append(text.slice(pos, span.start));
    const part = document.createElement('span');
    part.className = `ms-hl-${span.kind}`;
    part.textContent = text.slice(span.start, span.end);
    el.append(part);
    pos = span.end;
  }
  el.append(`${text.slice(pos)}\n`);
  return el;
}
