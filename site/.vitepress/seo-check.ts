// The check of the built pages for what search engines, chat apps and AI need (seo.ts writes it):
// every page but the 404 has the Open Graph and X card tags, the address in og:url is the page's canonical
// address, the picture they name is a real 1200x630 opaque PNG under 1 MB, no page but the 404 asks not to be
// indexed, and no two pages share a title or a description.
import { OG_IMAGE_HEIGHT, OG_IMAGE_URL, OG_IMAGE_WIDTH } from './seo.js';
import { SITE_URL } from './site.js';

export interface BuiltPage {
  /** The built file, such as `guide/getting-started.html`. */
  file: string;
  html: string;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** The picture of a shared link must stay under this size: chat apps and X skip a larger one. */
export const OG_IMAGE_MAX_BYTES = 1_000_000;

function decode(text: string): string {
  return text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

/** The content of `<meta property|name="…" content="…">`, or null when the page has none. */
export function metaContent(html: string, attribute: 'property' | 'name', key: string): string | null {
  const found = new RegExp(`<meta ${attribute}="${key}" content="([^"]*)">`).exec(html);
  return found ? decode(found[1] ?? '') : null;
}

function canonicalOf(html: string): string | null {
  const found = /<link rel="canonical" href="([^"]*)">/.exec(html);
  return found ? decode(found[1] ?? '') : null;
}

/** The address of the page a built file is served at (cleanUrls: /guide/getting-started, /syntax/). */
function addressOf(file: string): string {
  return `${SITE_URL}/${file.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '')}`;
}

const REQUIRED_META: [attribute: 'property' | 'name', key: string][] = [
  ['property', 'og:title'],
  ['property', 'og:description'],
  ['property', 'og:url'],
  ['property', 'og:type'],
  ['property', 'og:site_name'],
  ['property', 'og:image'],
  ['name', 'twitter:card'],
  ['name', 'twitter:image'],
];

/** What is wrong with the file of the shared picture (an empty list when it is fine). */
export function imageProblems(file: Buffer | null): string[] {
  if (file === null) return [`${OG_IMAGE_URL} is not in the build`];
  const problems: string[] = [];
  if (!file.subarray(0, 8).equals(PNG_SIGNATURE)) return [`${OG_IMAGE_URL} is not a PNG`];
  if (file.length >= OG_IMAGE_MAX_BYTES) problems.push(`${OG_IMAGE_URL} is ${file.length} bytes, not under ${OG_IMAGE_MAX_BYTES}`);
  const width = file.readUInt32BE(16);
  const height = file.readUInt32BE(20);
  if (width !== OG_IMAGE_WIDTH || height !== OG_IMAGE_HEIGHT) problems.push(`${OG_IMAGE_URL} is ${width}x${height}, not ${OG_IMAGE_WIDTH}x${OG_IMAGE_HEIGHT}`);
  // Colour type 4 (grey) and 6 (colour) carry an alpha channel; a transparent picture shows black in some apps.
  const colourType = file[25];
  if (colourType === 4 || colourType === 6) problems.push(`${OG_IMAGE_URL} has an alpha channel (colour type ${colourType}); it must be opaque`);
  return problems;
}

/** What is missing or wrong in the built pages; `image` is the content of the shared picture, null when the build has none. */
export function seoProblems(pages: BuiltPage[], image: Buffer | null): string[] {
  const problems: string[] = [];
  const titles = new Map<string, string>();
  const descriptions = new Map<string, string>();
  for (const { file, html } of pages) {
    const robots = metaContent(html, 'name', 'robots');
    if (file === '404.html') {
      if (robots === null || !/noindex/.test(robots)) problems.push(`${file}: no noindex`);
      continue;
    }
    if (robots !== null && /noindex/.test(robots)) problems.push(`${file}: asks not to be indexed (noindex)`);
    for (const [attribute, key] of REQUIRED_META) {
      if (!metaContent(html, attribute, key)) problems.push(`${file}: no ${key}`);
    }
    if (metaContent(html, 'name', 'twitter:card') !== 'summary_large_image') problems.push(`${file}: twitter:card is not summary_large_image`);
    if (metaContent(html, 'property', 'og:image') !== OG_IMAGE_URL) problems.push(`${file}: og:image is not ${OG_IMAGE_URL}`);
    const canonical = canonicalOf(html);
    if (canonical !== addressOf(file)) problems.push(`${file}: canonical is ${canonical}, not ${addressOf(file)}`);
    if (metaContent(html, 'property', 'og:url') !== canonical) problems.push(`${file}: og:url (${metaContent(html, 'property', 'og:url')}) is not the canonical address (${canonical})`);
    const title = decode(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '');
    const description = metaContent(html, 'name', 'description') ?? '';
    if (metaContent(html, 'property', 'og:description') !== description) problems.push(`${file}: og:description differs from the description`);
    const sameTitle = titles.get(title);
    if (sameTitle !== undefined) problems.push(`${file}: the title "${title}" is also the title of ${sameTitle}`);
    else titles.set(title, file);
    const sameDescription = descriptions.get(description);
    if (sameDescription !== undefined) problems.push(`${file}: the description is also the description of ${sameDescription}`);
    else descriptions.set(description, file);
    const data = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    if (data.length === 0) problems.push(`${file}: no structured data (JSON-LD)`);
    for (const [, body = ''] of data) {
      try {
        JSON.parse(body);
      } catch {
        problems.push(`${file}: the structured data is not JSON`);
      }
    }
  }
  problems.push(...imageProblems(image));
  return problems;
}
