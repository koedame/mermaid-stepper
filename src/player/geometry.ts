import type { Box, DiagramEdge, Point } from '../diagram/read.js';
import { distanceToBox } from '../diagram/read.js';

export const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Slow at both ends. */
export const ease = (u: number): number => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);

export const centre = (b: Box): Point => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];

export function lengthOf(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return total;
}

/** The point at a fraction of the way along a polyline. */
export function pointAt(points: Point[], fraction: number): Point {
  let d = clamp01(fraction) * lengthOf(points);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d <= l || i === points.length - 1) {
      const u = l ? Math.min(1, d / l) : 0;
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
    }
    d -= l;
  }
  return (points[0] ?? [0, 0]) as Point;
}

/** Finds the edge between two nodes, in either direction. */
export function edgeBetween(edges: DiagramEdge[], a: string, b: string): { edge: DiagramEdge; forward: boolean } | null {
  const fw = edges.find((e) => e.from === a && e.to === b);
  if (fw) return { edge: fw, forward: true };
  const bw = edges.find((e) => e.from === b && e.to === a);
  return bw ? { edge: bw, forward: false } : null;
}

/**
 * The way from node `a` to node `b`: along Mermaid's edge when there is one (backwards too),
 * otherwise a straight line between the two nodes, outside both boxes.
 */
export function pathBetween(edges: DiagramEdge[], boxes: Map<string, Box>, a: string, b: string): Point[] {
  const found = edgeBetween(edges, a, b);
  if (found) return found.forward ? found.edge.points : found.edge.points.slice().reverse();
  const A = boxes.get(a) as Box;
  const B = boxes.get(b) as Box;
  const [ax, ay] = centre(A);
  const [bx, by] = centre(B);
  const points: Point[] = [];
  for (let k = 0; k <= 24; k++) points.push([ax + ((bx - ax) * k) / 24, ay + ((by - ay) * k) / 24]);
  const outside = points.filter((p) => distanceToBox(A, p) > 3 && distanceToBox(B, p) > 3);
  return outside.length > 1 ? outside : [points[0] as Point, points[24] as Point];
}

/**
 * Moves a path sideways so that an item keeps the height it has on its node while it travels:
 * the offset goes smoothly from `start` (at the beginning) to `end` (at the end).
 */
export function shift(points: Point[], start: Point, end: Point): Point[] {
  const total = lengthOf(points) || 1;
  let d = 0;
  return points.map((p, i) => {
    if (i > 0) {
      const q = points[i - 1] as Point;
      d += Math.hypot(p[0] - q[0], p[1] - q[1]);
    }
    const u = d / total;
    return [p[0] + start[0] + (end[0] - start[0]) * u, p[1] + start[1] + (end[1] - start[1]) * u];
  });
}
