// The playground's links (site/.vitepress/theme/share.ts): the source kept in the address fragment
// (#code=…), what the playground opens for a fragment, and the limits that keep a link from unpacking
// to more than a source can be. Anyone can write a fragment: one that starts as a link does gives its
// source or fails, and is never taken for a page opened without a link.
import { deflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { decodable } from '../../site/.vitepress/theme/address.js';
import { decodeSource, encodeSource, isLink, MAX_BYTES, MAX_LINK, MAX_SOURCE, openLink } from '../../site/.vitepress/theme/share.js';

const SOURCE = 'flowchart LR\n  a[Start] --> b[End]\n  %% @step Go\n  %% @do A a -> b\n';

/** A fragment that holds these bytes, compressed as the links of the examples are (site/.vitepress/examples.ts). */
const linkOf = (bytes: Uint8Array): string => `#code=${deflateRawSync(bytes).toString('base64url')}`;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a link that holds a source', () => {
  test('when the fragment was written by the playground, the playground opens the same source and says nothing', async () => {
    const hash = await encodeSource(SOURCE);
    expect(hash).toMatch(/^#code=[A-Za-z0-9_-]+$/);
    expect(await openLink(hash)).toEqual({ source: SOURCE, notice: '' });
  });

  test('when the fragment was written as the links of the examples are, the playground opens that source', async () => {
    const text = 'flowchart LR\n  a["Café ☕"] --> b\n  %% @step "Order ☕"\n';
    expect(await decodeSource(linkOf(Buffer.from(text, 'utf8')))).toBe(text);
  });

  test('when the source is as long as a diagram can be, the link opens it whole', async () => {
    const text = `flowchart LR\n${'%'.repeat(MAX_SOURCE - 13)}`;
    expect(text).toHaveLength(MAX_SOURCE);
    expect(await openLink(await encodeSource(text))).toEqual({ source: text, notice: '' });
  });
});

describe('an address with no link', () => {
  test.each(['', '#', '#intro'])('when the fragment is "%s", the playground shows the example and says nothing', async (hash) => {
    expect(await decodeSource(hash)).toBeNull();
    expect(await openLink(hash)).toEqual({ source: null, notice: '' });
  });
});

describe('a link that cannot be read', () => {
  test.each([
    ['its text is not base64url of whole bytes', '#code=A'],
    ['it has nothing after "#code="', '#code='],
    ['it has a character that links do not have', '#code=abc&x=1'],
    ['its bytes are not compressed', `#code=${Buffer.from('flowchart LR').toString('base64url')}`],
    ['its compressed text is cut short', (() => {
      const whole = deflateRawSync(Buffer.from(SOURCE.repeat(50), 'utf8'));
      return `#code=${whole.subarray(0, whole.length >> 1).toString('base64url')}`;
    })()],
    ['it unpacks to bytes that are not UTF-8', linkOf(Buffer.from([0x66, 0x6c, 0xff, 0xfe, 0x0a]))],
  ])('when %s, the playground shows the example with one line that says the link could not be read', async (_, hash) => {
    await expect(decodeSource(hash)).rejects.toThrow();
    const opened = await openLink(hash);
    expect(opened.source).toBeNull();
    // What is in the brackets is the browser's own message (Node gives none for compressed data it cannot read).
    expect(opened.notice).toMatch(/^This link could not be read \(.*\), so an example is shown instead\.$/);
    expect(opened.notice).not.toContain('\n');
  });

  test('when it unpacks to more characters than a diagram can have, the playground shows the example and says so', async () => {
    const hash = linkOf(Buffer.from('a'.repeat(MAX_SOURCE + 1), 'utf8'));
    await expect(decodeSource(hash)).rejects.toThrow('the link holds more than 50,000 characters');
    expect(await openLink(hash)).toEqual({
      source: null,
      notice: 'This link could not be read (the link holds more than 50,000 characters), so an example is shown instead.',
    });
  });
});

describe('a link that unpacks to too much', () => {
  test('when it unpacks to more bytes than a source can be, the unpacking stops soon after the limit, cancels the rest, and the link is not read', async () => {
    // 20 MB of one letter compress to some 20 kB: a short link that would unpack to a hundred times the limit.
    const whole = 20_000_000;
    const hash = linkOf(Buffer.alloc(whole, 'a'));
    expect(hash.length).toBeLessThan(50_000);
    let unpacked = 0;
    const read = ReadableStreamDefaultReader.prototype.read;
    vi.spyOn(ReadableStreamDefaultReader.prototype, 'read').mockImplementation(async function (this: ReadableStreamDefaultReader<Uint8Array>) {
      const result = await read.call(this);
      if (!result.done) unpacked += result.value.length;
      return result;
    });
    const cancel = vi.spyOn(ReadableStreamDefaultReader.prototype, 'cancel');

    await expect(decodeSource(hash)).rejects.toThrow('the link holds more text than a diagram can have');
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(unpacked).toBeGreaterThan(MAX_BYTES);
    expect(unpacked).toBeLessThan(MAX_BYTES * 2);

    expect(await openLink(hash)).toEqual({
      source: null,
      notice: 'This link could not be read (the link holds more text than a diagram can have), so an example is shown instead.',
    });
  });
});

/** A source with characters of more than one byte. */
const WRITTEN = 'flowchart LR\n  a[到着] --> b\n  %% @step Go: first → second\n  %% @do A a -> b\n';

describe('a link that can be read', () => {
  test('when a source is made into a link, reading the link gives the same source', async () => {
    for (const source of [WRITTEN, '', 'a', '\n\n  \n']) expect(await decodeSource(await encodeSource(source))).toBe(source);
  });

  test('when a source has as many characters as Mermaid draws, its link is read whole, also when each character takes three bytes', async () => {
    for (const character of ['a', '到']) {
      const source = character.repeat(MAX_SOURCE);
      expect((await decodeSource(await encodeSource(source))) === source, character).toBe(true);
    }
  });

  test('when the fragment is not a link of the playground, it holds no source and is no failure', async () => {
    for (const hash of ['', '#', '#top', '#codes', '#code', '#x#code=abcd']) expect(await decodeSource(hash), hash).toBeNull();
  });
});

describe('what a link cannot be read for', () => {
  test('when a link has a character that base64url does not have, reading it fails', async () => {
    const link = await encodeSource(WRITTEN);
    // What a link picks up on its way: punctuation after it, an encoded space, another alphabet, a second parameter.
    for (const broken of [`${link}.`, `${link})`, `${link}%20`, `${link}==`, `${link}&x=1`, link.replace('#code=', '#code=+/'), `${link}\n`, '#code=!!!']) {
      await expect(decodeSource(broken), JSON.stringify(broken)).rejects.toThrow();
    }
  });

  test('when a link has a length that base64url cannot have, reading it fails', async () => {
    await expect(decodeSource('#code=abcde')).rejects.toThrow();
  });

  test('when a link has nothing after "#code=", reading it fails', async () => {
    await expect(decodeSource('#code=')).rejects.toThrow();
  });

  test('when a link holds bytes that are not deflate data, reading it fails', async () => {
    await expect(decodeSource(`#code=${Buffer.from(WRITTEN).toString('base64url')}`)).rejects.toThrow();
  });

  test('when a link is cut short, reading it fails, wherever it is cut', async () => {
    const bytes = deflateRawSync(Buffer.from(WRITTEN));
    for (let end = 0; end < bytes.length; end++) {
      await expect(decodeSource(`#code=${bytes.subarray(0, end).toString('base64url')}`), `cut after ${end} of ${bytes.length} bytes`).rejects.toThrow();
    }
  });

  test('when a link holds text that is not UTF-8, reading it fails, and no character is put in the place of the bytes', async () => {
    for (const bytes of [[0xff, 0xfe, 0x41], [0x61, 0x80], [...Buffer.from('到').subarray(0, 2)], [0xed, 0xa0, 0x80]]) {
      await expect(decodeSource(linkOf(Uint8Array.from(bytes))), bytes.join(' ')).rejects.toThrow();
    }
  });

  test('when a link holds one character more than Mermaid draws, reading it fails', async () => {
    await expect(decodeSource(await encodeSource('a'.repeat(MAX_SOURCE + 1)))).rejects.toThrow();
  });
});

describe('a fragment that cannot be decoded', () => {
  test('when a fragment has a "%" that starts no encoded character, it is written so that it decodes to what it was', () => {
    for (const hash of ['#%', '#code=abc%', '#code=abc%E3%80', '#100%&more', '#%zz', '#a%20b%', '#%C3%28']) {
      expect(() => decodeURIComponent(hash), hash).toThrow();
      expect(decodeURIComponent(decodable(hash)), hash).toBe(hash);
      // A link stays a link, and one that cannot be read.
      expect(isLink(decodable(hash)), hash).toBe(isLink(hash));
    }
  });

  test('when a fragment can be decoded, it stays as it is written', () => {
    for (const hash of ['', '#', '#top', '#a%20b', '#%E5%88%B0', '#100%25', '#code=abc-_']) expect(decodable(hash)).toBe(hash);
  });

  test('when a link with such a "%" is read as it is then written, reading it fails', async () => {
    const link = await encodeSource(WRITTEN);
    for (const broken of [`${link}%`, `${link}%E3%80`, '#code=%']) await expect(decodeSource(decodable(broken)), broken).rejects.toThrow();
  });
});

describe('a link that is longer than a source can make one', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('when a link is longer than one to a diagram can be, reading it fails before any of it is unpacked', async () => {
    let unpackers = 0;
    const Own = DecompressionStream;
    vi.stubGlobal('DecompressionStream', class {
      constructor(format: CompressionFormat) {
        unpackers++;
        return new Own(format);
      }
    });
    await expect(decodeSource(`#code=${'A'.repeat(MAX_LINK + 1)}`)).rejects.toThrow();
    expect(unpackers).toBe(0);
    // At that length it is unpacked (and is no source).
    await expect(decodeSource(`#code=${'A'.repeat(MAX_LINK)}`)).rejects.toThrow();
    expect(unpackers).toBe(1);
  });

  test('when a source is the largest there can be and nothing in it repeats, its link is read, and is shorter than the longest by a tenth or more, also when it is not compressed at all', async () => {
    // Characters of three bytes each, by a sequence that does not repeat: nothing for a compressor to shorten but the bits that all of them have.
    let seed = 1;
    let source = '';
    while (source.length < MAX_SOURCE) {
      seed = (seed * 48271) % 2147483647;
      const code = 0x0800 + (seed % 0xf7ff);
      if (code < 0xd800 || code > 0xdfff) source += String.fromCharCode(code);
    }
    const bytes = Buffer.from(source);
    expect(bytes.length).toBe(3 * MAX_SOURCE);
    const stored = `#code=${deflateRawSync(bytes, { level: 0 }).toString('base64url')}`;
    for (const link of [await encodeSource(source), stored]) {
      expect(link.length).toBeLessThan(MAX_LINK * 0.9);
      expect((await decodeSource(link)) === source).toBe(true);
    }
  });
});

describe('a link that unpacks to far more than a source', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('when a short link unpacks to 50 million bytes, reading it fails with only a small part of them unpacked', async () => {
    // The platform's own decompression, with the bytes that come out of it counted.
    let unpacked = 0;
    const Own = DecompressionStream;
    vi.stubGlobal('DecompressionStream', class {
      readonly writable: WritableStream;
      readonly readable: ReadableStream;
      constructor(format: CompressionFormat) {
        const own = new Own(format);
        this.writable = own.writable;
        this.readable = own.readable.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, out) {
            unpacked += chunk.length;
            out.enqueue(chunk);
          },
        }));
      }
    });
    const total = 50_000_000;
    const link = linkOf(new Uint8Array(total));
    expect(link.length, 'the length of the link').toBeLessThan(100_000);
    await expect(decodeSource(link)).rejects.toThrow();
    expect(unpacked, 'bytes unpacked').toBeGreaterThan(0);
    expect(unpacked, `bytes unpacked of ${total}`).toBeLessThan(total / 50);
  });
});
