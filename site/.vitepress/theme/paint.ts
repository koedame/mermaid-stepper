// The coloured copy of the source that the playground's editor shows. The textarea on top keeps the
// text, the caret, the selection, the input methods, pasting and undoing, but draws its letters
// transparent; this layer under it draws the same text, in the same font and places, with the script
// colours (script-highlight.ts). Only the lines that changed are drawn again, so typing stays quick in
// a long source. The text is set as text, never parsed as HTML.
import { frontMatterLines, highlightLine, type Span } from './script-highlight.js';

export class SourcePaint {
  private text = '';
  private lines: string[] = [];
  private elements: HTMLElement[] = [];
  private front = 0;

  constructor(private readonly root: HTMLElement) {}

  /** Shows `text`, drawing again only the lines that differ from what is shown. */
  paint(text: string): void {
    if (text === this.text) return;
    this.text = text;
    const lines = text.split('\n');
    const front = frontMatterLines(lines);
    let start = 0;
    let oldEnd = this.lines.length;
    let newEnd = lines.length;
    // Lines inside the front matter are not coloured, so when it grows or shrinks every line is drawn again.
    if (front === this.front) {
      while (start < oldEnd && start < newEnd && this.lines[start] === lines[start]) start++;
      while (oldEnd > start && newEnd > start && this.lines[oldEnd - 1] === lines[newEnd - 1]) {
        oldEnd--;
        newEnd--;
      }
    }
    const fresh: HTMLElement[] = [];
    for (let i = start; i < newEnd; i++) fresh.push(lineElement(lines[i] as string, i < front ? [] : highlightLine(lines[i] as string)));
    const next = this.elements[oldEnd] ?? null;
    for (let i = start; i < oldEnd; i++) this.elements[i]?.remove();
    const added = document.createDocumentFragment();
    for (const el of fresh) added.append(el);
    this.root.insertBefore(added, next);
    this.elements = [...this.elements.slice(0, start), ...fresh, ...this.elements.slice(oldEnd)];
    this.lines = lines;
    this.front = front;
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
