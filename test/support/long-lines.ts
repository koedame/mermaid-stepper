// Long lines of hostile shapes, for the tests that check that reading a source takes time in
// proportion to its length: a pattern that can match a line in many ways (a run of spaces that two
// parts of it can share, say) takes seconds on one of these. Every such test reads them with
// `slowGrowth`, which looks at how the time grows with the length of the line.

/** How long each line is. */
export const LONG = 40_000;

/**
 * Lines of about `n` characters: runs of white space (with a line separator after them or after a
 * letter, which "." does not match), of one letter, of brackets and quotes that are never closed,
 * of digits, colons, dashes and the like, and of the words and marks the grammars of Mermaid's
 * diagrams use. The lines of each length come in the same order, shape by shape.
 */
export function lineShapes(n: number): string[] {
  return [
    ' '.repeat(n) + 'x',
    ' '.repeat(n) + '\u2028 x y',
    ' '.repeat(n) + 'x\u2028y',
    ' '.repeat(n) + 'x\u2029y',
    ' '.repeat(n) + '\u2029 x y',
    '\u2028'.repeat(n),
    '\u2029 '.repeat(n / 2),
    '\t'.repeat(n) + 'x',
    'a'.repeat(n) + '!',
    'a '.repeat(n / 2) + '!',
    'in '.repeat(n / 3) + '!',
    '1'.repeat(n) + 'x',
    '('.repeat(n),
    ')'.repeat(n),
    '['.repeat(n),
    '{'.repeat(n),
    '"'.repeat(n),
    "'".repeat(n),
    '`'.repeat(n),
    '-'.repeat(n),
    '_'.repeat(n),
    ':'.repeat(n),
    ' :'.repeat(n / 2),
    ','.repeat(n),
    '#'.repeat(n),
    '%'.repeat(n),
    '%%{'.repeat(n / 3),
    '-> '.repeat(n / 3) + '"',
    "+'".repeat(n / 2),
    '<br>'.repeat(n / 4),
  ];
}

/** The CPU time `read(line)` takes, in milliseconds, the best of `tries`. */
function cpuMs(read: (line: string) => unknown, line: string, tries: number): number {
  let best = Infinity;
  for (let k = 0; k < tries; k++) {
    const t0 = process.cpuUsage();
    read(line);
    const t = process.cpuUsage(t0);
    best = Math.min(best, (t.user + t.system) / 1000);
  }
  return best;
}

/** The lengths each shape is read at, shortest first. */
const LENGTHS = [1_000, 4_000, 16_000, LONG];
/** Milliseconds added to each time before two are compared, so that times too short to measure do not make a ratio. */
const FLOOR = 2;

/**
 * The shortest time at which a cost that grows as the square of the length goes over the limit of
 * the ratio, from one length to the next `r` times as long: the limit is `2r`, the square grows
 * `r²` times, and `FLOOR` is added to both times. Below it, a ratio over the limit is a pause of the
 * machine, or a cost that grows faster still, which shows at the next length.
 */
function squareFloor(r: number): number {
  return (FLOOR * (2 * r - 1)) / (1 - 2 / r);
}

/**
 * The lines `read` takes longer than in proportion to their length on: each shape after each of
 * `heads`, read at 1,000, 4,000, 16,000 and 40,000 characters. A shape is slow when its time grows
 * by more than twice the ratio of the lengths from one length to the next, at a time a cost that
 * grows as the square of the length can be over that at (28 ms at 4,000 and 16,000 characters,
 * 40 ms at 40,000; CPU time; a time that looks slow is measured again with the time before it,
 * three times each and then, if it still looks slow, five times each, and the best is kept). No
 * number of milliseconds decides it alone: a slow machine is slower at every length alike, and a
 * cost that grows faster than the length shows in the ratio. Each is listed with its times and how
 * it starts.
 * A slow shape is not read at the longer lengths, so that one that grows as a cube does not run
 * for minutes.
 *
 * With `noise`, a time shorter than that many milliseconds is not compared with the one before
 * it: for a reading that runs many patterns, the engine compiling one of them again can add tens
 * of milliseconds to any run, which makes the ratio of two short times say nothing. A pattern that
 * grows as the square of the line still takes far longer than that well before 40,000 characters.
 */
export function slowGrowth(read: (line: string) => unknown, heads: readonly string[], { noise = 0 }: { noise?: number } = {}): string[] {
  const shapes = LENGTHS.map(lineShapes);
  const slow: string[] = [];
  for (const head of heads) {
    for (let j = 0; j < (shapes[0] as string[]).length; j++) {
      const times: number[] = [];
      for (let i = 0; i < LENGTHS.length; i++) {
        const line = `${head}${(shapes[i] as string[])[j] as string}`;
        const r = (LENGTHS[i] as number) / (LENGTHS[i - 1] as number);
        const grows = (ms: number) => ms >= Math.max(noise, squareFloor(r)) && (ms + FLOOR) / ((times[i - 1] as number) + FLOOR) > 2 * r;
        const tooSlow = (ms: number) => i > 0 && grows(ms);
        let ms = cpuMs(read, line, 1);
        // A pause of the machine (another job, the collector, which counts in the CPU time of the
        // process) can make a few times long: both times of the ratio are measured again, and the
        // best kept.
        for (const tries of [3, 5]) {
          if (!tooSlow(ms)) break;
          if (i > 0) times[i - 1] = Math.min(times[i - 1] as number, cpuMs(read, `${head}${(shapes[i - 1] as string[])[j] as string}`, tries));
          ms = Math.min(ms, cpuMs(read, line, tries));
        }
        times.push(ms);
        if (tooSlow(ms)) {
          slow.push(`${times.map((t) => `${t.toFixed(1)} ms`).join(', ')} at ${LENGTHS.slice(0, times.length).join(', ')} characters: ${JSON.stringify(line.slice(0, 24))}…`);
          break;
        }
      }
    }
  }
  return slow;
}
