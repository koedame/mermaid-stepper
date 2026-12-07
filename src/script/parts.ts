/*
 * How a script names the parts of a diagram, read word by word. A part is named by its ID, by the
 * text it shows in quotes (`"Make tea"`), or, in the kinds whose parts are numbered, by its number
 * in the order written (`#3`); where several parts can be listed (`focus`, `spotlight`, `zoom`, `show`, `hide` and
 * `@hide`), also by a range of numbers (`#3..#5`, `#3..`). Quotes and numbers are read only where
 * a part is named: everywhere else (labels, notes, the text of `busy`, item IDs) the words are
 * text, as before.
 *
 * A name is kept as written, in one spelling (see `PartName`): an ID as it is, a text in quotes
 * with `\"` and `\\` inside, a number as `#3`, a range as `#3..#5` or `#3..`.
 */
import type { PartName } from './types.js';
import type { KindSyntax } from './kinds.js';

/** A part name, read back from its spelling. */
export type ReadName =
  | { by: 'id'; id: string }
  | { by: 'text'; text: string }
  | { by: 'number'; n: number }
  | { by: 'range'; from: number; to: number | null };

/** Why a word cannot name a part. The caller turns it into a mistake of its line. */
export interface NameMistake {
  kind: 'bad-do' | 'bad-value' | 'unsupported-name';
  why: string;
}

const NUMBER = /^#[1-9]\d*$/;
const RANGE = /^#(\d+)\.\.(?:#(\d+))?$/;

/** The spelling of a text in quotes: `\` and `"` inside are written `\\` and `\"`. */
export function quote(text: string): PartName {
  return `"${text.replace(/[\\"]/g, (c) => `\\${c}`)}"`;
}

/** Reads a name back from its spelling, for a kind whose parts are numbered or not. */
export function readName(name: PartName, numbered: boolean): ReadName {
  if (name.length >= 2 && name.startsWith('"') && name.endsWith('"')) {
    return { by: 'text', text: name.slice(1, -1).replace(/\\([\\"])/g, '$1') };
  }
  if (numbered && NUMBER.test(name)) return { by: 'number', n: Number(name.slice(1)) };
  const range = numbered ? RANGE.exec(name) : null;
  if (range) return { by: 'range', from: Number(range[1]), to: range[2] === undefined ? null : Number(range[2]) };
  return { by: 'id', id: name };
}

/** White space collapsed to one space and trimmed: how texts are compared. */
export function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Reads the words of one script line from the left. A word is a run of characters other than
 * white space; where a part is named, a word that starts with `"` runs to the closing `"`.
 */
export class Words {
  private at = 0;

  constructor(private readonly text: string, private readonly kind: KindSyntax) {}

  private skip(): void {
    while (this.at < this.text.length && /\s/.test(this.text[this.at] as string)) this.at++;
  }

  /** True when nothing but white space is left. */
  done(): boolean {
    this.skip();
    return this.at >= this.text.length;
  }

  /** The next word, as it is, without reading it. */
  peek(): string | undefined {
    this.skip();
    if (this.at >= this.text.length) return undefined;
    // Searched from where the line is read up to, so that reading a long line stays linear.
    const space = /\s/g;
    space.lastIndex = this.at;
    const end = space.exec(this.text)?.index ?? this.text.length;
    return this.text.slice(this.at, end);
  }

  /** The next word, as it is. */
  word(): string | undefined {
    const w = this.peek();
    if (w !== undefined) this.at += w.length;
    return w;
  }

  /** The words that are left, as they are. */
  rest(): string[] {
    const words: string[] = [];
    for (let w = this.word(); w !== undefined; w = this.word()) words.push(w);
    return words;
  }

  /** What is left of the line, from the next word on, as it is written. */
  remainder(): string {
    this.skip();
    const rest = this.text.slice(this.at);
    this.at = this.text.length;
    return rest;
  }

  /** True when the next word starts a text in quotes. */
  quoted(): boolean {
    this.skip();
    return this.text[this.at] === '"';
  }

  /**
   * The next part name, or the mistake that keeps it from being one; `undefined` when no word is
   * left. `list` says whether several parts can be named here, so that a range can be written.
   * `prefix` is a part of the word before the name that is not the name (`at=` of `@item`).
   */
  part(list: boolean, prefix = ''): PartName | NameMistake | undefined {
    this.skip();
    if (this.at >= this.text.length) return undefined;
    this.at += prefix.length;
    if (this.text[this.at] === '"') return this.quote(prefix);
    const word = this.word() ?? '';
    return this.plain(word, list, prefix);
  }

  /** Reads a text in quotes from the opening `"`. */
  private quote(prefix: string): PartName | NameMistake {
    const start = this.at;
    let text = '';
    let k = start + 1;
    for (; k < this.text.length; k++) {
      const c = this.text[k] as string;
      if (c === '\\' && (this.text[k + 1] === '"' || this.text[k + 1] === '\\')) {
        text += this.text[k + 1];
        k++;
      } else if (c === '"') break;
      else text += c;
    }
    if (k >= this.text.length) {
      const first = this.text.slice(start).split(/\s/)[0] as string;
      this.at = this.text.length;
      return { kind: 'bad-do', why: `the quote that starts at ${prefix}${first} is not closed` };
    }
    this.at = k + 1;
    if (this.at < this.text.length && !/\s/.test(this.text[this.at] as string)) {
      this.word();
      return { kind: 'bad-do', why: `write a space after the closing quote of ${prefix}${this.text.slice(start, k + 1)}` };
    }
    if (collapse(text) === '') return { kind: 'bad-do', why: `${prefix}"${text}" names nothing: write the text between the quotes` };
    return quote(text);
  }

  /** Reads a name written without quotes: an ID, or a number or a range where parts are numbered. */
  private plain(word: string, list: boolean, prefix: string): PartName | NameMistake {
    const numbered = this.kind.numbered;
    if (numbered && word.startsWith('#')) {
      if (NUMBER.test(word)) return word;
      const range = RANGE.exec(word);
      if (range) {
        const from = range[1] as string;
        const to = range[2];
        for (const n of [from, to]) {
          if (n === undefined) continue;
          if (/^0+$/.test(n)) return { kind: 'bad-value', why: `"${word}": ${numbered.many} are numbered from 1` };
          if (n.startsWith('0')) return { kind: 'bad-value', why: `"${word}": write a number without a leading 0, as #${n.replace(/^0+/, '')}` };
        }
        if (to !== undefined && Number(from) > Number(to)) return { kind: 'bad-value', why: `"${word}": a range goes from the smaller number to the larger` };
        if (!list) return { kind: 'bad-do', why: `${prefix}${word} names several ${numbered.many}; only one can be named here` };
        return word;
      }
      if (/^#0+$/.test(word)) return { kind: 'bad-value', why: `"${word}": ${numbered.many} are numbered from 1` };
      if (/^#0\d+$/.test(word)) return { kind: 'bad-value', why: `"${word}": write the number without a leading 0, as #${word.slice(1).replace(/^0+/, '')}` };
      return { kind: 'bad-do', why: `"${word}" is not a number: write # and a whole number from 1, as in #3` };
    }
    if (!this.kind.ids) {
      const how = numbered ? ` or by its number (#1)` : '';
      return { kind: 'unsupported-name', why: `"${word}" is read as an ID, and the parts of ${this.kind.name} have none: write it in quotes (${quote(word)})${how}` };
    }
    return word;
  }
}

/** True for a mistake rather than a name. */
export function isMistake(value: PartName | NameMistake | undefined): value is NameMistake {
  return typeof value === 'object';
}
