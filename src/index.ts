export { install } from './intercept/install.js';
export type { InstallOptions } from './intercept/install.js';
export { parse } from './script/parse.js';
export { attach, get, players } from './registry.js';
export type { Player, PlayerState, PushStep, View } from './player/player.js';
export type {
  DiagramKind,
  Direction,
  Effect,
  ErrorKind,
  ItemDecl,
  LegendText,
  Mark,
  NodeValue,
  Options,
  ParseResult,
  Script,
  ScriptError,
  ScriptEvent,
  Step,
} from './script/types.js';

declare const __VERSION__: string;

/** The version of mermaid-stepper. */
export const version: string = __VERSION__;
