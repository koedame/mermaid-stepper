import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import { buildTimeline, TimelinePlayer } from '../../src/script/timeline.js';
import { Planner, planSteps, addEffects, usedEffects } from '../../src/player/plan.js';
import type { Script } from '../../src/script/types.js';

/** A script with moves, a copy, an ending, a note, and bars that run past the last step. */
const SOURCE = [
  'flowchart LR',
  '  a --> b --> c',
  '  %% @item A at=a',
  '  %% @step one',
  '  %% @do A -> b',
  '  %% @do busy b 3 working',
  '  %% @step two',
  '  %% @do busy c 10',
  '  %% @do note c hello',
  '  %% @step three',
  '  %% @do A -> c not a',
  '  %% @do B a -> b',
  '  %% @step four',
  '  %% @do copy A as C to a',
  '  %% @do busy a 2',
  '  %% @step five',
  '  %% @do end A',
  '  %% @do flag a done',
].join('\n');

function read(): Script {
  const { script } = parse(SOURCE);
  if (!script) throw new Error('no script');
  return script;
}

/** The script with only its first `count` steps. */
const first = (script: Script, count: number): Script => ({ ...script, steps: script.steps.slice(0, count) });

describe('adding a step to a script that is played out', () => {
  test('when steps are played and planned one at a time, after each the worlds, plans and bars are those of the script that has only those steps', () => {
    const script = read();
    expect(script.steps.length).toBe(5);
    const timeline = new TimelinePlayer({ ...script, steps: [] });
    const planner = new Planner();
    script.steps.forEach((step, k) => {
      const played = timeline.play(step);
      planner.add(played, timeline.worlds[k] as never, timeline.worlds[k + 1] as never);
      const whole = buildTimeline(first(script, k + 1));
      const planned = planSteps(whole.script, whole.worlds);
      expect(timeline.worlds, `worlds after ${k + 1} steps`).toEqual(whole.worlds);
      expect(planner.plans, `plans after ${k + 1} steps`).toEqual(planned.plans);
      expect(planner.busy, `bars after ${k + 1} steps`).toEqual(planned.busy);
      expect(timeline.errors, `mistakes after ${k + 1} steps`).toEqual(whole.errors);
    });
  });

  test('when a bar runs past the last step, it grows with each step added until it is whole, and no longer', () => {
    const script = read();
    const planner = new Planner();
    const timeline = new TimelinePlayer({ ...script, steps: [] });
    const counts: number[][] = [];
    script.steps.forEach((step, k) => {
      planner.add(timeline.play(step), timeline.worlds[k] as never, timeline.worlds[k + 1] as never);
      counts.push(planner.busy.map((b) => b.count));
    });
    // `busy b 3` from step 1, `busy c 10` from step 2, `busy a 2` from step 4.
    expect(counts).toEqual([[1], [2, 1], [3, 2], [3, 3, 1], [3, 4, 2]]);
  });

  test('when effects are added one step at a time, they are those of the whole script', () => {
    const script = read();
    const used = usedEffects({ ...script, steps: [] }, false);
    for (const step of script.steps) addEffects(used, step);
    expect([...used].sort()).toEqual([...usedEffects(script, false)].sort());
  });
});
