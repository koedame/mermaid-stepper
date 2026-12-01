// The playground keeps its source in the address fragment (#code=…), so a link carries the diagram
// and nothing is sent to a server: the browser does not send the fragment. The text is compressed
// with raw deflate and written in base64url, as site/.vitepress/examples.ts writes the links of the
// examples.

/** Mermaid's own default limit, which mermaid-stepper uses too. */
export const MAX_SOURCE = 50_000;
/** A compressed link never needs to unpack to more than this; more is not a source. */
export const MAX_BYTES = MAX_SOURCE * 4;

function toBase64Url(bytes: Uint8Array): string {
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const plain = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(plain, (c) => c.charCodeAt(0));
}

export async function encodeSource(source: string): Promise<string> {
  const stream = new Blob([source]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return `#code=${toBase64Url(new Uint8Array(await new Response(stream).arrayBuffer()))}`;
}

/** The source in a `#code=` fragment, or `null` when the fragment holds none. Throws when it cannot be read. */
export async function decodeSource(hash: string): Promise<string | null> {
  const m = /^#code=([A-Za-z0-9_-]+)$/.exec(hash);
  if (!m) return null;
  const reader = new Blob([fromBase64Url(m[1] as string)]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new Error('the link holds more text than a diagram can have');
    }
    parts.push(value);
  }
  const text = new TextDecoder('utf-8', { fatal: true }).decode(await new Blob(parts).arrayBuffer());
  if (text.length > MAX_SOURCE) throw new Error(`the link holds more than ${MAX_SOURCE.toLocaleString('en-US')} characters`);
  return text;
}

/** What the playground opens with for an address fragment: its source, or `null` for the example shown on a plain visit, and a line to show (empty when there is nothing to say). */
export interface Opening {
  source: string | null;
  notice: string;
}

/** Reads the source of a fragment as the playground opens it: a link that cannot be read shows an example, with one line that says why. */
export async function openLink(hash: string): Promise<Opening> {
  try {
    return { source: await decodeSource(hash), notice: '' };
  } catch (error) {
    return { source: null, notice: `This link could not be read (${error instanceof Error ? error.message : String(error)}), so an example is shown instead.` };
  }
}
