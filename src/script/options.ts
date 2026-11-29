import type { Options } from './types.js';

export const DEFAULT_OPTIONS: Readonly<Omit<Options, 't'>> = {
  mode: 'step',
  step: 0,
  group: 1,
  speed: 1,
  loop: 'off',
  view: 'anim',
  legend: 'closed',
  controls: 'on',
  stepMs: 1700,
  holdMs: 600,
  item: 60,
  spacing: 'keep',
};

/** The progress shown first when `t` is not set: mid-move for a still picture, the finished step otherwise. */
export function defaultProgress(mode: Options['mode']): number {
  return mode === 'static' ? 0.45 : 1;
}

/**
 * The settings a diagram opens with: the values the page enforces, then what its script wrote,
 * then the defaults given to `install`, then the built-in defaults.
 */
export function resolveOptions(written: Partial<Options>, defaults: Partial<Options> = {}, enforced: Partial<Options> = {}): Options {
  const merged = { ...DEFAULT_OPTIONS, ...defaults, ...written, ...enforced };
  return { ...merged, t: enforced.t ?? written.t ?? defaults.t ?? defaultProgress(merged.mode) };
}

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

/** Reads a decimal number, or returns `null` when the text is not one. */
export function toNumber(text: string): number | null {
  return NUMBER.test(text) ? Number(text) : null;
}

function choice<T extends string>(values: readonly T[]) {
  return (text: string): T | undefined => (values as readonly string[]).includes(text) ? (text as T) : undefined;
}

function range(min: number, max: number, integer: boolean) {
  return (text: string): number | undefined => {
    const n = toNumber(text);
    if (n === null || n < min || n > max || (integer && !Number.isInteger(n))) return undefined;
    return n;
  };
}

type Readers = { [K in keyof Options]: (text: string) => Options[K] | undefined };

const READERS: Readers = {
  mode: choice(['step', 'play', 'static'] as const),
  step: range(0, Number.MAX_SAFE_INTEGER, true),
  t: range(0, 1, false),
  group: range(1, Number.MAX_SAFE_INTEGER, true),
  speed: (text) => {
    const n = toNumber(text);
    return n === 0.5 || n === 1 || n === 2 ? n : undefined;
  },
  loop: choice(['on', 'off'] as const),
  view: choice(['anim', 'mermaid', 'overview'] as const),
  legend: choice(['closed', 'open', 'none'] as const),
  controls: choice(['on', 'off'] as const),
  stepMs: range(200, 20000, false),
  holdMs: range(0, 20000, false),
  item: range(24, 240, false),
  spacing: choice(['keep', 'wide'] as const),
};

/** The names `@option` accepts. */
export const OPTION_NAMES = Object.keys(READERS) as readonly (keyof Options)[];

export function isOptionName(name: string): name is keyof Options {
  return Object.prototype.hasOwnProperty.call(READERS, name);
}

/** Reads one option value. Returns `undefined` when the value is outside what the option accepts. */
export function readOption<K extends keyof Options>(name: K, text: string): Options[K] | undefined {
  return READERS[name](text);
}

/** Describes what an option accepts, for error messages. */
export function optionRange(name: keyof Options): string {
  switch (name) {
    case 'mode': return 'step, play or static';
    case 'step': return 'an integer of 0 or more';
    case 't': return 'a number from 0 to 1';
    case 'group': return 'an integer of 1 or more';
    case 'speed': return '0.5, 1 or 2';
    case 'loop': case 'controls': return 'on or off';
    case 'view': return 'anim, mermaid or overview';
    case 'legend': return 'closed, open or none';
    case 'stepMs': return 'a number from 200 to 20000';
    case 'holdMs': return 'a number from 0 to 20000';
    case 'item': return 'a number from 24 to 240';
    case 'spacing': return 'keep or wide';
  }
}
