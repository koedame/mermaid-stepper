import { shapeOf, type ValueSource } from '../diagram/values.js';
import type { World } from '../script/timeline.js';

export type Redraw = (id: string, text: string) => Promise<string>;

export interface Frame {
  root: SVGSVGElement;
  source: string;
  shape: string;
}

export function valuesKey(world: World): string {
  return [...world.values].map(([k, v]) => `${k}=${v}`).sort().join(';');
}

function frameOf(markup: string, tmpId: string, liveId: string, source: string): Frame {
  const doc = new DOMParser().parseFromString(markup.split(tmpId).join(liveId), 'image/svg+xml');
  const found = doc.documentElement;
  if (found.localName !== 'svg' || doc.querySelector('parsererror')) throw new Error('Mermaid did not return a drawing this library can read');
  if (doc.querySelector('script, foreignObject')) throw new Error('Mermaid drew a script or a foreignObject, which this library does not copy');
  for (const el of doc.querySelectorAll('*')) {
    if (/^(animate|set)$/i.test(el.localName)) throw new Error('Mermaid drew an animate or set element, which this library does not copy');
    for (const attr of el.attributes) {
      const name = attr.name.toLowerCase();
      const isLink = name === 'href' || name.endsWith(':href');
      if (name.startsWith('on') || (isLink && /^javascript:/i.test(attr.value.replace(/[\u0000-\u0020]/g, '')))) {
        throw new Error('Mermaid drew an event handler or a javascript: link, which this library does not copy');
      }
    }
  }
  const root = document.importNode(found, true) as unknown as SVGSVGElement;
  return { root, source, shape: shapeOf(root) };
}

let drawn = 0;

export class Frames {
  readonly original: Frame;
  private readonly found = new Map<string, Frame>();
  private readonly broken = new Set<string>();
  private pending = 0;
  private stopped = false;

  constructor(
    svg: SVGSVGElement,
    source: string,
    private readonly values: ValueSource,
    private readonly redraw: Redraw,
  ) {
    const root = svg.cloneNode(true) as SVGSVGElement;
    this.original = { root, source, shape: shapeOf(root) };
    this.found.set('', this.original);
    this.liveId = svg.id;
  }

  private readonly liveId: string;

  get ready(): boolean {
    return this.pending === 0;
  }

  frameFor(world: World): Frame {
    return this.found.get(valuesKey(world)) ?? this.original;
  }

  stop(): void {
    this.stopped = true;
  }

  async load(worlds: readonly World[], onFrame: (key: string, error: Error | null) => void): Promise<void> {
    const wanted = new Map<string, ReadonlyMap<string, number>>();
    for (const w of worlds) {
      const key = valuesKey(w);
      if (!this.found.has(key) && !this.broken.has(key) && !wanted.has(key)) wanted.set(key, w.values);
    }
    this.pending += wanted.size;
    for (const [key, values] of wanted) {
      if (this.stopped) return;
      try {
        const source = this.values.sourceWith(values);
        const tmpId = `${this.liveId}-ms-v${++drawn}`;
        const markup = await this.redraw(tmpId, source);
        if (this.stopped) return;
        this.found.set(key, frameOf(markup, tmpId, this.liveId, source));
        this.pending--;
        onFrame(key, null);
      } catch (error) {
        this.pending--;
        this.broken.add(key);
        onFrame(key, error instanceof Error ? error : new Error(String(error)));
      }
    }
  }

  fail(key: string): void {
    this.found.delete(key);
    this.broken.add(key);
  }
}
