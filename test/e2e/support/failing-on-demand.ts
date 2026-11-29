// Used only by the test build whose overlay and parser fail where the page asks, through `window.__msFail`.
import { Overlay as RealOverlay, type Scene } from '../../../src/player/overlay.js';

export interface FailOn {
  /** Building the overlay throws. */
  overlay?: boolean;
  /** Drawing this step throws. */
  draw?: number;
  /** Drawing this step throws once it is drawn (with the parts it hides marked). */
  drawnThenFail?: number;
  /** Reading a source that contains this text throws. */
  parse?: string;
}

export const failOn = (): FailOn => (globalThis as { __msFail?: FailOn }).__msFail ?? {};

export class Overlay extends RealOverlay {
  constructor(svg: SVGSVGElement, scene: Scene, scope: string) {
    if (failOn().overlay) throw new Error('building the overlay failed (test build)');
    super(svg, scene, scope);
  }

  override draw(step: number, t: number, overview: number | null = null): void {
    if (failOn().draw === step) throw new Error(`drawing step ${step} failed (test build)`);
    super.draw(step, t, overview);
    if (failOn().drawnThenFail === step) throw new Error(`drawing step ${step} failed once it was drawn (test build)`);
  }
}

export type { Scene };
