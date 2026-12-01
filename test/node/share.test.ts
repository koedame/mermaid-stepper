// The playground's links (site/.vitepress/theme/share.ts): the source kept in the address fragment
// (#code=…), what the playground opens for a fragment, and the limits that keep a link from unpacking
// to more than a source can be.
import { deflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { decodeSource, encodeSource, MAX_BYTES, MAX_SOURCE, openLink } from '../../site/.vitepress/theme/share.js';

const SOURCE = 'flowchart LR\n  a[Start] --> b[End]\n  %% @step Go\n  %% @do A a -> b\n';

/** A fragment that holds these bytes, compressed as the links of the examples are (site/.vitepress/examples.ts). */
const linkOf = (bytes: Buffer): string => `#code=${deflateRawSync(bytes).toString('base64url')}`;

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
  test.each(['', '#', '#code=', '#intro', '#code=abc&x=1'])('when the fragment is "%s", the playground shows the example and says nothing', async (hash) => {
    expect(await decodeSource(hash)).toBeNull();
    expect(await openLink(hash)).toEqual({ source: null, notice: '' });
  });
});

describe('a link that cannot be read', () => {
  test.each([
    ['its text is not base64url of whole bytes', '#code=A'],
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
