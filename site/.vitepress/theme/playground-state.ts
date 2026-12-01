// What the playground's source and its address (#code=…) do to each other, as a function with no page in it.
//
// Three things change, each from another side: the address (a person opens a link, follows a link to a
// heading, goes back), the source (a person types or picks an example), and the time (a link is read, a
// link is made, the wait after the last key is over). Reading and making a link take a moment, so a change
// can come while one is going on. All of that is one rule here: every change of the address or of the
// source starts a new `epoch`, and what comes back from an earlier one (a link read, a link made, a wait)
// is let go. So the last change decides, and a source and the address never end up in two states.
//
// The states, and what takes one to the next (a row is a state, a column is what comes):
//
//                  address: a link   address: no link     person types or picks      a wait is over
//   loading        read it           the example, ready   the source is theirs       -
//   ready          read it           the source stays     the source is theirs       make a link, if
//                                    (a person's: the                                the source is
//                                    address gets it)                                still the same
//
//   a link read:   its source (or the example and a notice), if no change came since
//   a link made:   put into the address, if no change came since
//
// The address of an example shown for a link that cannot be read is left as it is until a person changes
// the source (the link may be mended; and the notice is told again when the page is opened again).

import { MAX_SOURCE, isLink, type Opening } from './share';

/** Where the source on show came from. */
export type Origin = 'example' | 'link' | 'person';

export interface State {
  /** `loading` until the address is read the first time (the textarea is not to be written in), `gone` once the page is left. */
  phase: 'loading' | 'ready' | 'gone';
  /** The example a plain visit shows, and shows for a link that cannot be read. */
  example: string;
  text: string;
  origin: Origin;
  /** The line about a link that could not be read, for the address as it stands (empty: nothing to say). */
  notice: string;
  /** Counts the changes of the address and of the source. */
  epoch: number;
  /** A person's source is waiting to be written into the address. */
  writing: boolean;
  /** A link of the address is being read: the address is not the source on show yet, and is not to be written over. */
  reading: boolean;
}

export type Input =
  /** The address is that of the page when it opens, or has been changed by something other than the page. */
  | { kind: 'address'; hash: string }
  | { kind: 'read'; epoch: number; opening: Opening }
  /** A person typed, or picked an example: the source is now this. */
  | { kind: 'person'; text: string }
  /** The wait that follows a change of a person's source is over. */
  | { kind: 'settle'; epoch: number }
  | { kind: 'encoded'; epoch: number; hash: string }
  | { kind: 'left' };

export type Effect =
  | { kind: 'read'; epoch: number; hash: string }
  | { kind: 'wait'; epoch: number }
  | { kind: 'encode'; epoch: number; text: string }
  | { kind: 'replace'; hash: string };

export interface Step {
  state: State;
  effects: Effect[];
}

export function initial(example: string): State {
  return { phase: 'loading', example, text: '', origin: 'example', notice: '', epoch: 0, writing: false, reading: false };
}

/** Whether the address is to hold this source: a source that is too long is not drawn, and is not kept. */
const keepable = (text: string): boolean => text.length <= MAX_SOURCE;

export function step(state: State, input: Input): Step {
  if (state.phase === 'gone') return { state, effects: [] };
  switch (input.kind) {
    case 'left':
      return { state: { ...state, phase: 'gone', writing: false }, effects: [] };

    case 'address': {
      const epoch = state.epoch + 1;
      if (isLink(input.hash)) return { state: { ...state, epoch, writing: false, reading: true }, effects: [{ kind: 'read', epoch, hash: input.hash }] };
      // An address that is no link (a plain visit, a heading of the page) has nothing to read: the source stays.
      // Only the first time, with nothing shown yet, the example is.
      if (state.phase === 'loading') return { state: { ...state, phase: 'ready', text: state.example, origin: 'example', notice: '', epoch, writing: false, reading: false }, effects: [] };
      const writing = state.origin === 'person' && keepable(state.text);
      return { state: { ...state, notice: '', epoch, writing, reading: false }, effects: writing ? [{ kind: 'wait', epoch }] : [] };
    }

    case 'read': {
      if (input.epoch !== state.epoch) return { state, effects: [] };
      const epoch = state.epoch + 1;
      const { source, notice } = input.opening;
      const shown = source === null
        ? { text: state.example, origin: 'example' as const, notice }
        : { text: source, origin: 'link' as const, notice: '' };
      return { state: { ...state, ...shown, phase: 'ready', epoch, writing: false, reading: false }, effects: [] };
    }

    case 'person': {
      const epoch = state.epoch + 1;
      const writing = keepable(input.text);
      return {
        state: { ...state, phase: 'ready', text: input.text, origin: 'person', notice: '', epoch, writing, reading: false },
        effects: writing ? [{ kind: 'wait', epoch }] : [],
      };
    }

    case 'settle':
      if (input.epoch !== state.epoch || !state.writing) return { state, effects: [] };
      return { state, effects: [{ kind: 'encode', epoch: state.epoch, text: state.text }] };

    case 'encoded':
      // A link made for a source that is no longer the one on show, or while the address is yet to be read, is not put in.
      if (input.epoch !== state.epoch || state.phase !== 'ready' || state.reading) return { state, effects: [] };
      return { state: { ...state, notice: '', writing: false }, effects: [{ kind: 'replace', hash: input.hash }] };
  }
}
