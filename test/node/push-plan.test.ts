import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import { buildTimeline, TimelinePlayer, type World } from '../../src/script/timeline.js';
import { Planner, planSteps, addEffects, usedEffects } from '../../src/player/plan.js';
import type { Script } from '../../src/script/types.js';

/** A script with moves, a copy, an ending, a note, bars that run past the last step, and at each step a node with two items, whose order counts. */
const SOURCE = [
  'flowchart LR',
  '  a --> b --> c',
  '  %% @item A at=a',
  '  %% @item D at=c',
  '  %% @item E at=c',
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
  '  %% @do A copy C -> a',
  '  %% @do busy a 2',
  '  %% @step five',
  '  %% @do A end',
  '  %% @do flag a ok',
].join('\n');

function read(): Script {
  const { script, errors } = parse(SOURCE);
  // A line that cannot be read would leave its event out of every comparison below.
  if (!script || errors.length > 0) throw new Error(`the script has mistakes: ${JSON.stringify(errors)}`);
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

  test('when a step is played and planned, none of the steps and plans before it, and of the worlds before the last, is read again or changed', () => {
    const script = read();
    const timeline = new TimelinePlayer({ ...script, steps: [] });
    const planner = new Planner();
    /** Makes asking which entries a list has (`in`, `for … in`, Object.keys), which takes none of them, a failure too. */
    const counted = <T extends object>(list: T, what: string): T => {
      const asked = (): never => { throw new Error(`${what} are looked through`); };
      return new Proxy(list, { has: (own, key) => (/^\d+$/.test(String(key)) ? asked() : Reflect.has(own, key)), ownKeys: asked });
    };
    Object.assign(timeline, { worlds: counted(timeline.worlds, 'the worlds'), steps: counted(timeline.script.steps, 'the steps') });
    Object.assign(planner, { plans: counted(planner.plans, 'the plans') });
    /** Makes taking an entry of a list, or putting another in its place, a failure that names it: to read or to change what is in it, it has to be taken. */
    const seal = (list: readonly unknown[], k: number, what: string) => {
      const touched = (): never => { throw new Error(`${what} ${k} is read again or changed`); };
      Object.defineProperty(list, k, { get: touched, set: touched, configurable: true, enumerable: true });
    };
    /** Each world, plan and step as it was when it was made, by which a change made to it without taking it from its list is seen. */
    const made: { what: string; now: unknown; was: unknown }[] = [];
    const keep = (what: string, now: unknown) => made.push({ what, now, was: structuredClone(now) });
    const unchanged = (when: string) => { for (const m of made) expect(m.now, `${m.what}, ${when}`).toEqual(m.was); };
    keep('the world 0', timeline.worlds[0]);
    script.steps.forEach((step, k) => {
      const before = timeline.worlds[k] as never;
      const done = timeline.play(step);
      unchanged(`after step ${k} is played`);
      keep(`the step ${k}`, done);
      keep(`the world ${k + 1}`, timeline.worlds[k + 1]);
      planner.add(done, before, timeline.worlds[k + 1] as never);
      unchanged(`after step ${k} is planned`);
      keep(`the plan ${k}`, planner.plans[k]);
      seal(timeline.worlds, k, 'the world');
      seal(planner.plans, k, 'the plan');
      seal(timeline.script.steps, k, 'the step');
    });
    unchanged('at the end');
    for (const world of made.filter((m) => m.what.startsWith('the world'))) expect(Math.max(...[...(world.was as World).queues.values()].map((q) => q.length)), `${world.what}: items at one node`).toBeGreaterThan(1);
    expect(timeline.errors).toEqual([]);
    expect(planner.plans).toHaveLength(script.steps.length);
    // What the last step leaves is what the whole script leaves.
    expect(timeline.worlds[script.steps.length]).toEqual(buildTimeline(script).worlds[script.steps.length]);
    expect(planner.busy).toEqual(planSteps(script, buildTimeline(script).worlds).busy);
  });

  test('when effects are added one step at a time, they are those of the whole script', () => {
    const script = read();
    const used = usedEffects({ ...script, steps: [] }, false);
    for (const step of script.steps) addEffects(used, step);
    expect([...used].sort()).toEqual([...usedEffects(script, false)].sort());
  });
});

describe('the view a zoom sets', () => {
  const ZOOM = ['flowchart LR', '  a --> b --> c', '  %% @step one', '  %% @do zoom a b', '  %% @step two', '  %% @do focus c', '  %% @step three', '  %% @do zoom -'].join('\n');

  test('when a step zooms, the view holds in the steps after it until a "zoom -" sets the whole diagram again', () => {
    const { script, errors } = parse(ZOOM);
    expect(errors).toEqual([]);
    const { worlds } = buildTimeline(script!);
    expect(worlds.map((w) => w.zoom)).toEqual([[], ['a', 'b'], ['a', 'b'], []]);
  });

  test('when a step zooms, its plan names the parts, and a step that does not zoom has none; "zoom -" is an empty list', () => {
    const { script } = parse(ZOOM);
    const whole = buildTimeline(script!);
    const { plans } = planSteps(whole.script, whole.worlds);
    expect(plans.map((p) => p.zoomed)).toEqual([['a', 'b'], null, []]);
  });
});
