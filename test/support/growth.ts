// How the cost of reading something grows with its size: measured at two sizes, the cost may grow
// at most twice as fast as the size, so that a cost that grows with the square of the size (or
// faster) fails, whatever the speed of the machine. A few units are added to each cost before the
// two are compared, so that costs too small to measure make no ratio.

/** The CPU time `run` takes, in milliseconds: the best of `tries`, after one run the engine compiles the code in. */
export function cpuMs(run: () => unknown, tries = 3): number {
  run();
  let best = Infinity;
  for (let k = 0; k < tries; k++) {
    const t0 = process.cpuUsage();
    run();
    const t = process.cpuUsage(t0);
    best = Math.min(best, (t.user + t.system) / 1000);
  }
  return best;
}

/** A cost measured at a small and a large size, and whether it grew no faster than twice the size. */
export interface Growth {
  small: number;
  large: number;
  /** How many times the cost grew (with `floor` added to both). */
  ratio: number;
  /** Twice the ratio of the sizes. */
  limit: number;
  /** A line to show in a failed assertion. */
  said: string;
}

/** How a cost measured at `small` and at `large` grew: `a` and `b` are the two costs; `floor` is added to both before they are compared. */
export function growthOf(a: number, b: number, small: number, large: number, floor = 2): Growth {
  const ratio = (b + floor) / (a + floor);
  const limit = 2 * (large / small);
  return { small: a, large: b, ratio, limit, said: `${a.toFixed(1)} at ${small}, ${b.toFixed(1)} at ${large}: ${ratio.toFixed(1)} times, at most ${limit}` };
}

/** Measures `cost` at `small` and `large`, and how it grows; `floor` is added to both costs before they are compared. */
export function growth(cost: (n: number) => number, small: number, large: number, floor = 2): Growth {
  return growthOf(cost(small), cost(large), small, large, floor);
}
