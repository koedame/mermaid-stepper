// What the playground's source and its address do to each other (site/.vitepress/theme/playground-state.ts).
// First the rules one by one, as the five faults they mend were found; then every order in which changes
// and the answers to reading and making a link can come, tried one after the other (reading and making a
// link take a moment, so a change can come in between, in any order).
import { describe, expect, test } from 'vitest';
import { initial, step, type Effect, type Input, type State } from '../../site/.vitepress/theme/playground-state.js';

const EXAMPLE = 'flowchart LR\n  the --> example\n';
const TEXT_A = 'flowchart LR\n  a --> b\n';
const TEXT_B = 'flowchart LR\n  b --> c\n';
const MINE = 'flowchart LR\n  mine --> yours\n';

/** The links of this test: what a fragment holds is written in it, so that nothing has to be compressed. */
const LINKS: Record<string, string | null> = { '#code=A': TEXT_A, '#code=B': TEXT_B, '#code=bad': null };
const NOTICE = 'This link could not be read, so an example is shown instead.';
function decode(hash: string): string | null {
  if (hash.startsWith('#code=T:')) return hash.slice('#code=T:'.length);
  return LINKS[hash] ?? null;
}
const linkOf = (text: string): string => `#code=T:${text}`;
const opening = (hash: string) => {
  const source = decode(hash);
  return source === null ? { source: null, notice: NOTICE } : { source, notice: '' };
};

/** The page's side of it: keeps the state, and answers what the page is asked to do when told to. */
class Page {
  state: State = initial(EXAMPLE);
  address: string;
  /** What the page was asked to do and has not yet done: each can come back at any time. */
  pending: Effect[] = [];
  /** The addresses the page itself wrote. */
  written: string[] = [];
  constructor(hash: string) {
    this.address = hash;
    this.send({ kind: 'address', hash });
  }
  send(input: Input): void {
    const out = step(this.state, input);
    this.state = out.state;
    for (const effect of out.effects) {
      if (effect.kind === 'replace') {
        this.address = effect.hash;
        this.written.push(effect.hash);
      } else this.pending.push(effect);
    }
  }
  /** Someone else changes the address: a person opens a link, follows a link to a heading, goes back. */
  go(hash: string): void {
    this.address = hash;
    this.send({ kind: 'address', hash });
  }
  type(text: string): this {
    this.send({ kind: 'person', text });
    return this;
  }
  /** What an effect gives back when it is done. */
  static answer(effect: Effect): Input {
    switch (effect.kind) {
      case 'read':
        return { kind: 'read', epoch: effect.epoch, opening: opening(effect.hash) };
      case 'wait':
        return { kind: 'settle', epoch: effect.epoch };
      case 'encode':
        return { kind: 'encoded', epoch: effect.epoch, hash: linkOf(effect.text) };
      case 'replace':
        throw new Error('done at once');
    }
  }
  /** Lets the pending effects come back, the first first, until there are none. */
  settle(): this {
    while (this.pending.length > 0) this.send(Page.answer(this.pending.shift()!));
    return this;
  }
  /** Lets the pending effects come back, the last first. */
  settleBackwards(): this {
    while (this.pending.length > 0) this.send(Page.answer(this.pending.pop()!));
    return this;
  }
}

describe('a link that cannot be read', () => {
  test('when a page opens with it, the example and a notice are shown and the address is not written', () => {
    const page = new Page('#code=bad').settle();
    expect(page.state).toMatchObject({ phase: 'ready', text: EXAMPLE, origin: 'example', notice: NOTICE });
    expect(page.address).toBe('#code=bad');
    expect(page.written).toEqual([]);
  });

  test('when the page is opened again with it, the notice is told again', () => {
    new Page('#code=bad').settle();
    const again = new Page('#code=bad').settle();
    expect(again.state.notice).toBe(NOTICE);
  });

  test('when the fragment is no link at all, the example is shown with no notice and the address is not written', () => {
    for (const hash of ['#x%E3%81%82', '#top', '']) {
      const page = new Page(hash).settle();
      expect(page.state).toMatchObject({ phase: 'ready', text: EXAMPLE, notice: '' });
      expect(page.written, hash).toEqual([]);
    }
  });

  test('when a person writes after it, the address is given the source they wrote, and the notice goes', () => {
    const page = new Page('#code=bad').settle();
    page.type(MINE);
    expect(page.state.notice).toBe('');
    page.settle();
    expect(page.address).toBe(linkOf(MINE));
  });

  test('when the address changes to it while a source is written, the example and the notice are shown and the address stays', () => {
    const page = new Page('').settle();
    page.type(MINE);
    page.go('#code=bad');
    page.settle();
    expect(page.state).toMatchObject({ text: EXAMPLE, notice: NOTICE });
    expect(page.address).toBe('#code=bad');
  });
});

describe('a fragment that is no link, followed while a source is written', () => {
  test('when a person has written a source and follows a link to a heading, the source stays and the address holds it again', () => {
    const page = new Page('').settle();
    page.type(MINE).settle();
    page.go('#a-heading');
    expect(page.state.text).toBe(MINE);
    page.settle();
    expect(page.state.text).toBe(MINE);
    expect(page.address).toBe(linkOf(MINE));
  });

  test('when the source came with a link and a heading is followed, the source stays and nothing is written', () => {
    const page = new Page('#code=A').settle();
    page.go('#a-heading');
    page.settle();
    expect(page.state).toMatchObject({ text: TEXT_A, origin: 'link' });
    expect(page.written).toEqual([]);
  });

  test('when the example is shown and a heading is followed, the example stays and nothing is written', () => {
    const page = new Page('').settle();
    page.go('#a-heading');
    page.settle();
    expect(page.state.text).toBe(EXAMPLE);
    expect(page.written).toEqual([]);
  });

  test('when a notice is shown and a heading is followed, the notice goes', () => {
    const page = new Page('#code=bad').settle();
    page.go('#a-heading');
    expect(page.state.notice).toBe('');
  });
});

describe('a link that can be read, then another change', () => {
  test('when a link that can be read is followed by one that cannot, before the first is read, the example and one notice are shown', () => {
    for (const settle of ['settle', 'settleBackwards'] as const) {
      const page = new Page('').settle();
      page.go('#code=A');
      page.go('#code=bad');
      page[settle]();
      expect(page.state).toMatchObject({ text: EXAMPLE, notice: NOTICE });
    }
  });

  test('when a link that cannot be read is followed by one that can, before the first is read, its source is shown and there is no notice', () => {
    for (const settle of ['settle', 'settleBackwards'] as const) {
      const page = new Page('').settle();
      page.go('#code=bad');
      page.go('#code=A');
      page[settle]();
      expect(page.state).toMatchObject({ text: TEXT_A, notice: '' });
    }
  });

  test('when the address changes while the first address is read, the source of the second is shown', () => {
    for (const settle of ['settle', 'settleBackwards'] as const) {
      const page = new Page('#code=A');
      expect(page.state.phase).toBe('loading');
      page.go('#code=B');
      page[settle]();
      expect(page.state).toMatchObject({ phase: 'ready', text: TEXT_B });
    }
  });

  test('when a person writes while a link is read, what they wrote is shown, and the address is given it', () => {
    for (const settle of ['settle', 'settleBackwards'] as const) {
      const page = new Page('').settle();
      page.go('#code=A');
      page.type(MINE);
      page[settle]();
      expect(page.state.text).toBe(MINE);
      expect(page.address).toBe(linkOf(MINE));
    }
  });
});

describe('the address is written after a source is written', () => {
  test('when nothing was written, the address is not written', () => {
    const page = new Page('').settle();
    expect(page.written).toEqual([]);
  });

  test('when a person writes a source and stops, the address holds it', () => {
    const page = new Page('').settle();
    page.type(MINE).settle();
    expect(page.address).toBe(linkOf(MINE));
  });

  test('when a person writes again while the first is waited for, only the last is written', () => {
    const page = new Page('').settle();
    page.type(MINE);
    page.type(TEXT_A);
    page.settle();
    expect(page.written).toEqual([linkOf(TEXT_A)]);
  });

  test('when the address changes while the link is made, the link is not put in the address', () => {
    for (const settle of ['settle', 'settleBackwards'] as const) {
      const page = new Page('').settle();
      page.type(MINE);
      // The wait is over and the link is being made.
      page.send(Page.answer(page.pending.shift()!));
      expect(page.pending.map((e) => e.kind)).toEqual(['encode']);
      page.go('#code=B');
      page[settle]();
      expect(page.address).toBe('#code=B');
      expect(page.state.text).toBe(TEXT_B);
      expect(page.written).toEqual([]);
    }
  });

  test('when the source changes while the link is made, the link of the earlier source is not put in the address', () => {
    const page = new Page('').settle();
    page.type(MINE);
    page.send(Page.answer(page.pending.shift()!));
    const making = page.pending.shift()!;
    page.type(TEXT_A);
    page.send(Page.answer(making));
    expect(page.written).toEqual([]);
    page.settle();
    expect(page.written).toEqual([linkOf(TEXT_A)]);
  });

  test('when the source is too long to be drawn, the address is not written', () => {
    const page = new Page('').settle();
    page.type('a'.repeat(50_001));
    expect(page.pending).toEqual([]);
  });

  test('when the page is left, nothing that was asked of it is done', () => {
    const page = new Page('').settle();
    page.type(MINE);
    page.send({ kind: 'left' });
    page.go('#code=A');
    page.settle();
    expect(page.written).toEqual([]);
    expect(page.state.phase).toBe('gone');
  });

  test('when a link is made for the address while the first link is read, nothing is written', () => {
    const page = new Page('#code=A');
    page.send({ kind: 'encoded', epoch: page.state.epoch, hash: linkOf('x') });
    expect(page.written).toEqual([]);
  });
});

// Every order. A world is the page, its address, and what is yet to come back; from it, one of the
// answers comes back, or one of the changes happens (a few at most). Wherever nothing is yet to come back,
// the source, the address and the notice have to agree.
describe('every order in which changes and answers can come', () => {
  const ADDRESSES = ['#code=A', '#code=B', '#code=bad', '#top', ''];
  const WRITES = [MINE, TEXT_A];
  const CHANGES = 7;

  interface Task {
    effect: Effect;
    /** Made for a button that copies the link, which tries again when the source changed meanwhile. */
    copy?: boolean;
  }
  interface World {
    state: State;
    address: string;
    tasks: Task[];
    changes: number;
  }
  /**
   * Two worlds are the same when they differ only in how many changes came before: epochs are only compared, so
   * they are kept as being the one now or an earlier one (which stays earlier), and what an earlier one holds is left out.
   */
  const key = (w: World): string => {
    const tasks = w.tasks.map((t) => (!('epoch' in t.effect) || t.effect.epoch === w.state.epoch ? JSON.stringify({ ...t, effect: { ...t.effect, epoch: 'now' } }) : JSON.stringify({ kind: t.effect.kind, copy: t.copy ?? false })));
    return JSON.stringify([{ ...w.state, epoch: 0 }, w.address, tasks.sort(), w.changes]);
  };

  function fail(why: string, world: World): never {
    throw new Error(`${why}\n${JSON.stringify(world, null, 1)}`);
  }

  /** Does what an effect asks, as the page does. */
  function perform(world: World, effects: Effect[], from: Task | null, before: State): World {
    const next = { ...world, tasks: [...world.tasks] };
    for (const effect of effects) {
      if (effect.kind === 'replace') {
        if (decode(effect.hash) !== next.state.text) fail('a link of another source was put in the address', next);
        if (next.state.phase !== 'ready') fail('the address was written before it was read', next);
        if (next.state.origin !== 'person' && !from?.copy) fail('the address was written with no change of a person', next);
        if (before.phase === 'gone') fail('the address was written after the page was left', next);
        next.address = effect.hash;
      } else next.tasks.push({ effect });
    }
    return next;
  }

  function apply(world: World, input: Input, from: Task | null): World {
    const before = world.state;
    const out = step(before, input);
    if (before.phase === 'gone' && out.effects.length > 0) fail('a page that was left did something', world);
    return perform({ ...world, state: out.state }, out.effects, from, before);
  }

  /** The ways a world goes on: an answer comes back, or a change happens. */
  function next(world: World): World[] {
    const worlds: World[] = [];
    world.tasks.forEach((task, i) => {
      const rest = { ...world, tasks: world.tasks.filter((_, j) => j !== i) };
      const { effect } = task;
      if (effect.kind === 'encode' && task.copy && effect.epoch !== rest.state.epoch) {
        // The button tries again with the source now on show.
        worlds.push(startCopy(rest));
        return;
      }
      worlds.push(apply(rest, Page.answer(effect), task));
    });
    if (world.changes > 0) {
      const spent = { ...world, changes: world.changes - 1 };
      for (const hash of ADDRESSES) worlds.push(apply({ ...spent, address: hash }, { kind: 'address', hash }, null));
      for (const text of WRITES) worlds.push(apply(spent, { kind: 'person', text }, null));
      if (world.state.phase === 'ready') worlds.push(startCopy(spent));
      worlds.push(apply(spent, { kind: 'left' }, null));
    }
    return worlds;
  }

  function startCopy(world: World): World {
    const { epoch, text } = world.state;
    return { ...world, tasks: [...world.tasks, { effect: { kind: 'encode', epoch, text }, copy: true }] };
  }

  /** What has to hold wherever nothing is yet to come back. */
  function agree(w: World): void {
    const { state, address } = w;
    if (state.phase === 'gone') return;
    if (state.phase !== 'ready') fail('the address was not read', w);
    const held = decode(address);
    if (held !== null && state.text !== held) fail('the address holds a source other than the one shown', w);
    if (address === '#code=bad' && (state.text !== EXAMPLE || state.notice === '')) fail('a link that cannot be read is not told, or its example is not shown', w);
    if (state.notice !== '' && address !== '#code=bad') fail('a notice stays for an address that is not a link that cannot be read', w);
    if (state.origin === 'person' && held !== state.text) fail('a source that a person wrote is not in the address', w);
  }

  test('wherever nothing is yet to come back, the source, the address and the notice agree', () => {
    const seen = new Set<string>();
    let quiet = 0;
    const visit = (world: World): void => {
      const k = key(world);
      if (seen.has(k)) return;
      seen.add(k);
      if (world.tasks.length === 0) {
        agree(world);
        quiet++;
      }
      for (const w of next(world)) visit(w);
    };
    for (const hash of ADDRESSES) {
      const state = initial(EXAMPLE);
      const world = apply({ state, address: hash, tasks: [], changes: CHANGES }, { kind: 'address', hash }, null);
      visit(world);
    }
    // A guard against a search that looks at nothing.
    expect(seen.size).toBeGreaterThan(100_000);
    expect(quiet).toBeGreaterThan(300);
  }, 60_000);
});
