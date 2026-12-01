import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import { buildTimeline, type Parts } from '../../src/script/timeline.js';

/*
 * An item rides a message of a sequence diagram: three participants (A, B, C) and four messages,
 * as the timeline knows them once the drawing is read. The parts are known by the names written.
 *   #1 A->B   #2 B->C   #3 B->B   #4 A->C
 */
const SENDERS: Record<string, { from: string; to: string }> = {
  '#1': { from: 'A', to: 'B' },
  '#2': { from: 'B', to: 'C' },
  '#3': { from: 'B', to: 'B' },
  '#4': { from: 'A', to: 'C' },
};
const DRAWING: Parts = {
  within: (part) => (SENDERS[part] ? [SENDERS[part].from, SENDERS[part].to] : []),
  name: (part) => part,
  byName: false,
  ride: (part) => SENDERS[part] ?? null,
};

const SOURCE = ['sequenceDiagram', '  A->>B: one', '  B->>C: two', '  B->>B: three', '  A->>C: four'];

function play(...lines: string[]) {
  const { script, errors } = parse([...SOURCE, ...lines].join('\n'));
  expect(errors).toEqual([]);
  return buildTimeline(script!, DRAWING);
}
const at = (t: ReturnType<typeof play>, step: number, item: string) => t.worlds[step]?.items.get(item)?.node;

describe('an item rides a message', () => {
  test('when an item that is not on the diagram goes to a message, it appears at the sender and ends at the message', () => {
    const t = play('%% @step s', '%% @do P -> #2');
    expect(t.errors).toEqual([]);
    expect(at(t, 1, 'P')).toBe('#2');
    expect(t.script.steps[0]?.events).toHaveLength(1);
  });

  test('when an item goes from one message to the next that starts where it came to, it goes on', () => {
    const t = play('%% @step s', '%% @do P -> #1', '%% @step t', '%% @do P -> #3', '%% @step u', '%% @do P -> #2');
    expect(t.errors).toEqual([]);
    expect([1, 2, 3].map((k) => at(t, k, 'P'))).toEqual(['#1', '#3', '#2']);
  });

  test('when an item goes to a message its participant does not send, it is wrong-sender and the event is dropped', () => {
    const t = play('%% @step s', '%% @do P -> #1', '%% @step t', '%% @do P -> #4');
    expect(t.errors.map((e) => [e.kind, e.line])).toEqual([['wrong-sender', 9]]);
    expect(t.errors[0]?.message).toBe('#4 is sent by A, but "P" is at B: an item rides a message only from the participant it is at');
    expect(at(t, 2, 'P')).toBe('#1');
  });

  test('when the participant written before the arrow is not the sender, it is wrong-sender; when it is, the item appears there', () => {
    const wrong = play('%% @step s', '%% @do P C -> #1');
    expect(wrong.errors.map((e) => e.kind)).toEqual(['wrong-sender']);
    expect(wrong.worlds[1]?.items.has('P')).toBe(false);
    const right = play('%% @step s', '%% @do P A -> #1');
    expect(right.errors).toEqual([]);
    expect(at(right, 1, 'P')).toBe('#1');
  });

  test('when an item rides a message hidden by @hide, the message is shown at that step and stays shown', () => {
    const t = play('%% @hide #2 #3', '%% @step s', '%% @do P -> #2', '%% @step t', '%% @do Q -> #3');
    expect(t.errors).toEqual([]);
    expect([...(t.worlds[0]?.hidden ?? [])].sort()).toEqual(['#2', '#3']);
    expect([...(t.worlds[1]?.hidden ?? [])]).toEqual(['#3']);
    expect([...(t.worlds[2]?.hidden ?? [])]).toEqual([]);
  });

  test('when a message is hidden because its participant is, riding it is hidden-part', () => {
    const t = play('%% @hide C', '%% @step s', '%% @do P -> #2');
    expect(t.errors.map((e) => e.kind)).toEqual(['hidden-part']);
  });

  test('when an item takes a message and does not take another, the other may be hidden, and stays as it was', () => {
    const t = play('%% @hide #4', '%% @step s', '%% @do P -> #1 not #4');
    expect(t.errors).toEqual([]);
    expect([...(t.worlds[1]?.hidden ?? [])]).toEqual(['#4']);
  });

  test('when the message an item does not take is sent by another participant, it is wrong-sender', () => {
    const t = play('%% @step s', '%% @do P -> #1 not #2');
    expect(t.errors.map((e) => e.kind)).toEqual(['wrong-sender']);
  });

  test('when an item rides a message and comes back, it stays where it was; when it was not on the diagram, it stays at the sender', () => {
    const t = play('%% @step s', '%% @do P -> #1', '%% @step t', '%% @do P ~> #3', '%% @step u', '%% @do Q ~> #2');
    expect(t.errors).toEqual([]);
    expect([at(t, 2, 'P'), at(t, 3, 'Q')]).toEqual(['#1', 'B']);
  });

  test('when an item is copied onto a message, the copy is on the message and the item stays; the item must be at the sender', () => {
    const t = play('%% @step s', '%% @do P -> #1', '%% @step t', '%% @do P copy W -> #3', '%% @step u', '%% @do P copy X -> #4');
    expect(t.errors.map((e) => [e.kind, e.line])).toEqual([['wrong-sender', 11]]);
    expect([at(t, 2, 'P'), at(t, 2, 'W')]).toEqual(['#1', '#3']);
  });

  test('when an item goes to a participant, it goes there from where it is, and then rides from there', () => {
    const t = play('%% @step s', '%% @do P -> #1', '%% @step t', '%% @do P -> C', '%% @step u', '%% @do P -> #2');
    expect(t.errors.map((e) => e.kind)).toEqual(['wrong-sender']);
    expect(at(t, 2, 'P')).toBe('C');
  });

  test('when the script is read without its drawing, an item that goes to a message is not an unknown-item', () => {
    const { script, errors } = parse([...SOURCE, '%% @step s', '%% @do P -> #2', '%% @do Q -> #3'].join('\n'));
    expect(errors).toEqual([]);
    expect(script?.steps[0]?.events).toHaveLength(2);
  });
});

describe('an item that cannot ride leaves nothing behind', () => {
  test('when a ride fails on the path it does not take, the item is not put on the diagram', () => {
    const t = play('%% @step s', '%% @do P -> #1 not #2', '%% @step t', '%% @do P A -> #1');
    expect(t.errors.map((e) => [e.kind, e.line])).toEqual([['wrong-sender', 7]]);
    expect(t.worlds[1]?.items.has('P')).toBe(false);
    expect(at(t, 2, 'P')).toBe('#1');
  });

  test('when a ride of a hidden message fails, the message stays hidden', () => {
    const t = play('%% @hide #4', '%% @step s', '%% @do P -> #1', '%% @step t', '%% @do P -> #4');
    expect(t.errors.map((e) => e.kind)).toEqual(['wrong-sender']);
    expect([...(t.worlds[2]?.hidden ?? [])]).toEqual(['#4']);
  });

  test('when the path it does not take is the message it rides, it is a mistake', () => {
    const { errors } = parse([...SOURCE, '%% @step s', '%% @do P -> #1 not #1'].join('\n'));
    expect(errors.map((e) => e.kind)).toEqual(['bad-do']);
  });

  test('when the path it does not take is not a message, it is a mistake and the item is not put on the diagram', () => {
    const t = play('%% @step s', '%% @do P -> #1 not C');
    expect(t.errors.map((e) => e.kind)).toEqual(['bad-do']);
    expect(t.worlds[1]?.items.has('P')).toBe(false);
  });

  test('when the script is read without its drawing, a participant is not taken for a message', () => {
    const { script, errors } = parse([...SOURCE, '%% @hide B', '%% @step s', '%% @do P -> B', '%% @step t', '%% @do show B'].join('\n'));
    expect(errors.map((e) => e.kind)).toEqual(['hidden-part']);
    expect(script?.steps[1]?.events).toHaveLength(1);
  });
});
