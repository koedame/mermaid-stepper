// What the website tells search engines, chat apps and AI (site/.vitepress/seo.ts), and the check of the built
// pages for it (seo-check.ts, run by the build): the Open Graph and X card tags, the structured data, the shared
// picture and the pages that must stay out of the index.
import { deflateSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { fullTitle, jsonLd, OG_IMAGE_URL, pageAddress, pageStructuredData, socialHead } from '../../site/.vitepress/seo.js';
import { imageProblems, metaContent, seoProblems } from '../../site/.vitepress/seo-check.js';

const SITE = 'https://mermaid-stepper.koeda.me';

/** A page as the build writes it, from the facts the config gives; `change` edits the head before it is closed. */
function built(relativePath: string, title: string, description: string, change: (head: string) => string = (h) => h) {
  const facts = { relativePath, title, description };
  const meta = socialHead(facts).map(([, a]) => `<meta ${Object.entries(a as Record<string, string>).map(([k, v]) => `${k}="${v}"`).join(' ')}>`).join('');
  const address = `${SITE}${pageAddress(relativePath)}`;
  const head = `<title>${fullTitle(facts)}</title><meta name="description" content="${description}"><link rel="canonical" href="${address}">${meta}` +
    `<script type="application/ld+json">${jsonLd(pageStructuredData(facts))}</script>`;
  const file = relativePath.replace(/\.md$/, '.html');
  return { file, html: `<html lang="en"><head>${change(head)}</head><body></body></html>` };
}

/** A PNG header with the given size and colour type: enough for the check, which reads only the header. */
function png(width: number, height: number, colourType: number, padding = 0): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = colourType;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]), header, deflateSync(Buffer.alloc(padding))]);
}
const GOOD_IMAGE = png(1200, 630, 2);
const NOT_FOUND = { file: '404.html', html: '<html><head><title>404</title><meta name="robots" content="noindex"></head></html>' };

describe('the social tags of a page', () => {
  test('when a page is built, its card names its own title, description and canonical address, and the shared picture by an absolute address', () => {
    const tags = socialHead({ relativePath: 'guide/getting-started.md', title: 'Getting started', description: 'Load it.' });
    const html = tags.map(([, a]) => `<meta ${Object.entries(a as Record<string, string>).map(([k, v]) => `${k}="${v}"`).join(' ')}>`).join('');
    expect(metaContent(html, 'property', 'og:title')).toBe('Getting started | mermaid-stepper');
    expect(metaContent(html, 'property', 'og:description')).toBe('Load it.');
    expect(metaContent(html, 'property', 'og:url')).toBe(`${SITE}/guide/getting-started`);
    expect(metaContent(html, 'property', 'og:image')).toBe(OG_IMAGE_URL);
    expect(OG_IMAGE_URL.startsWith('https://')).toBe(true);
    expect(metaContent(html, 'name', 'twitter:card')).toBe('summary_large_image');
  });

  test('when the page is the home page, its type is website and its address ends in a slash, and any other page is an article', () => {
    const home = socialHead({ relativePath: 'index.md', title: 'mermaid-stepper', description: 'd', titleTemplate: 'Step-by-step animation for Mermaid diagrams' });
    expect(home.find(([, a]) => (a as Record<string, string>).property === 'og:type')?.[1]).toMatchObject({ content: 'website' });
    expect(home.find(([, a]) => (a as Record<string, string>).property === 'og:url')?.[1]).toMatchObject({ content: `${SITE}/` });
    expect(fullTitle({ relativePath: 'index.md', title: 'mermaid-stepper', description: 'd', titleTemplate: 'Step-by-step animation for Mermaid diagrams' })).toBe('mermaid-stepper | Step-by-step animation for Mermaid diagrams');
    const other = socialHead({ relativePath: 'syntax/index.md', title: 'Script lines', description: 'd' });
    expect(other.find(([, a]) => (a as Record<string, string>).property === 'og:type')?.[1]).toMatchObject({ content: 'article' });
    expect(other.find(([, a]) => (a as Record<string, string>).property === 'og:url')?.[1]).toMatchObject({ content: `${SITE}/syntax/` });
  });
});

describe('the structured data of a page', () => {
  const graph = (relativePath: string, title: string) => (pageStructuredData({ relativePath, title, description: 'd' }) as { '@graph': Record<string, unknown>[] })['@graph'];

  test('when a page is in a section, its breadcrumb is the site, the section and the page, in that order, each with an absolute address', () => {
    const crumbs = (graph('diagrams/pie.md', 'Pie chart')[1] as { itemListElement: { position: number; name: string; item: string }[] }).itemListElement;
    expect(crumbs.map((c) => [c.position, c.name, c.item])).toEqual([
      [1, 'mermaid-stepper', `${SITE}/`],
      [2, 'Diagrams', `${SITE}/diagrams/flowchart`],
      [3, 'Pie chart', `${SITE}/diagrams/pie`],
    ]);
  });

  test('when the page is the landing page of its section, the section is not listed twice in the breadcrumb', () => {
    const crumbs = (graph('syntax/index.md', 'Script lines')[1] as { itemListElement: { name: string }[] }).itemListElement;
    expect(crumbs.map((c) => c.name)).toEqual(['mermaid-stepper', 'Script lines']);
  });

  test('when a page is a guide, a syntax or a reference page, it is a TechArticle; the playground and the gallery are not', () => {
    expect(graph('guide/design.md', 'Designing')[0]).toMatchObject({ '@type': 'TechArticle', headline: 'Designing' });
    expect(graph('playground.md', 'Playground')[0]).toMatchObject({ '@type': 'WebPage' });
    expect(graph('examples/index.md', 'Examples')[0]).toMatchObject({ '@type': 'CollectionPage' });
  });

  test('when a title holds a "<", the JSON for the script element cannot close the element', () => {
    expect(jsonLd({ title: '</script><b>' })).not.toContain('<');
  });
});

describe('the check of the built pages', () => {
  const page = (path: string, title = `Title of ${path}`, description = `Description of ${path}.`) => built(path, title, description);

  test('when every page has its tags, a good picture is in the build and the 404 is not indexed, nothing is reported', () => {
    expect(seoProblems([page('index.md'), page('guide/a.md'), page('guide/b.md'), NOT_FOUND], GOOD_IMAGE)).toEqual([]);
  });

  test('when a page has no og:title, the page is named with the tag it lacks', () => {
    const bad = built('guide/a.md', 'A', 'a.', (h) => h.replace(/<meta property="og:title"[^>]*>/, ''));
    expect(seoProblems([bad, NOT_FOUND], GOOD_IMAGE)).toContain('guide/a.html: no og:title');
  });

  test('when the og:url is not the canonical address, the page is reported', () => {
    const bad = built('guide/a.md', 'A', 'a.', (h) => h.replace(/(property="og:url" content=")[^"]*/, '$1https://mermaid-stepper.koeda.me/elsewhere'));
    expect(seoProblems([bad, NOT_FOUND], GOOD_IMAGE).join('\n')).toMatch(/guide\/a\.html: og:url .* is not the canonical address/);
  });

  test('when the canonical address is not the address the file is served at, the page is reported', () => {
    const bad = built('guide/a.md', 'A', 'a.', (h) => h.replace(/(rel="canonical" href=")[^"]*/, '$1https://mermaid-stepper.koeda.me/guide/other'));
    expect(seoProblems([bad, NOT_FOUND], GOOD_IMAGE).join('\n')).toContain('canonical is https://mermaid-stepper.koeda.me/guide/other, not https://mermaid-stepper.koeda.me/guide/a');
  });

  test('when two pages have the same title or the same description, the second is reported for each', () => {
    const problems = seoProblems([built('guide/a.md', 'Same', 'Same text.'), built('guide/b.md', 'Same', 'Same text.'), NOT_FOUND], GOOD_IMAGE);
    expect(problems).toContain('guide/b.html: the title "Same | mermaid-stepper" is also the title of guide/a.html');
    expect(problems).toContain('guide/b.html: the description is also the description of guide/a.html');
  });

  test('when a page other than the 404 asks not to be indexed, or the 404 does not, both are reported', () => {
    const noindex = built('guide/a.md', 'A', 'a.', (h) => `${h}<meta name="robots" content="noindex">`);
    expect(seoProblems([noindex, NOT_FOUND], GOOD_IMAGE)).toContain('guide/a.html: asks not to be indexed (noindex)');
    expect(seoProblems([page('guide/a.md'), { file: '404.html', html: '<title>404</title>' }], GOOD_IMAGE)).toContain('404.html: no noindex');
  });

  test('when the structured data is not JSON, or a page has none, the page is reported', () => {
    const broken = built('guide/a.md', 'A', 'a.', (h) => h.replace(/(ld\+json">)[^<]*/, '$1{not json'));
    expect(seoProblems([broken, NOT_FOUND], GOOD_IMAGE)).toContain('guide/a.html: the structured data is not JSON');
    const none = built('guide/b.md', 'B', 'b.', (h) => h.slice(0, h.indexOf('<script type="application/ld+json">')));
    expect(seoProblems([none, NOT_FOUND], GOOD_IMAGE)).toContain('guide/b.html: no structured data (JSON-LD)');
  });
});

describe('the shared picture', () => {
  test('when the picture is 1200x630, opaque and small, nothing is reported', () => {
    expect(imageProblems(GOOD_IMAGE)).toEqual([]);
  });

  test('when the build has no picture, it is reported', () => {
    expect(imageProblems(null)).toEqual([`${OG_IMAGE_URL} is not in the build`]);
  });

  test('when the picture is not 1200x630, its size is reported', () => {
    expect(imageProblems(png(1200, 600, 2))).toEqual([`${OG_IMAGE_URL} is 1200x600, not 1200x630`]);
  });

  test('when the picture has an alpha channel, it is reported as not opaque', () => {
    expect(imageProblems(png(1200, 630, 6)).join('\n')).toContain('has an alpha channel');
  });

  test('when the picture is 1 MB or more, it is reported', () => {
    const big = Buffer.concat([png(1200, 630, 2), Buffer.alloc(1_000_000)]); // padding after the header: only the size matters
    expect(imageProblems(big).join('\n')).toContain('not under 1000000');
  });

  test('when the file is not a PNG, it is reported', () => {
    expect(imageProblems(Buffer.from('GIF89a......................................'))).toEqual([`${OG_IMAGE_URL} is not a PNG`]);
  });
});
