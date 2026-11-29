// What a page tells a search engine, a chat app and an AI that reads it: the Open Graph and X card
// meta tags, and the structured data (JSON-LD) of the page. Pure functions: config.ts puts the result in
// each page's <head>, and build-end.ts checks the built pages for it (seo-check.ts).
/** A tag for the <head>, as VitePress takes it: its name and attributes. */
type HeadConfig = [tag: 'meta', attributes: Record<string, string>];
import { SITE_URL } from './site.js';

/** The picture shown in a shared link (site/public/images/og.png, made by scripts/og-image.mjs). */
export const OG_IMAGE_PATH = '/images/og.png';
export const OG_IMAGE_URL = `${SITE_URL}${OG_IMAGE_PATH}`;
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;
export const OG_IMAGE_ALT = 'A flowchart of a queue in front of a worker, stepped through, under the name mermaid-stepper';

/** Each section of the site: the folder of its pages, its name, and the page its breadcrumb points to. */
export const SECTIONS: { folder: string; name: string; landing: string }[] = [
  { folder: 'guide', name: 'Guide', landing: '/guide/getting-started' },
  { folder: 'syntax', name: 'Syntax', landing: '/syntax/' },
  { folder: 'diagrams', name: 'Diagrams', landing: '/diagrams/flowchart' },
  { folder: 'examples', name: 'Examples', landing: '/examples/' },
  { folder: 'reference', name: 'Reference', landing: '/reference/api' },
];

export interface PageFacts {
  /** The file of the page under site/, such as `guide/getting-started.md`. */
  relativePath: string;
  /** The page's own title, without the site's name. */
  title: string;
  description: string;
  /** What follows the title in <title>, for a page that sets it (the home page). */
  titleTemplate?: string;
}

/** The address of a page as the host serves it (clean addresses: /guide/getting-started, /syntax/). */
export function pageAddress(relativePath: string): string {
  return `/${relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '')}`;
}

/** The title a page has in <title>, and in a shared link. */
export function fullTitle(page: PageFacts): string {
  return page.relativePath === 'index.md' ? `mermaid-stepper | ${page.titleTemplate ?? 'Step-by-step animation for Mermaid diagrams'}` : `${page.title} | mermaid-stepper`;
}

/** The Open Graph and X card tags of a page. */
export function socialHead(page: PageFacts): HeadConfig[] {
  const home = page.relativePath === 'index.md';
  const url = `${SITE_URL}${pageAddress(page.relativePath)}`;
  const title = fullTitle(page);
  return [
    ['meta', { property: 'og:type', content: home ? 'website' : 'article' }],
    ['meta', { property: 'og:site_name', content: 'mermaid-stepper' }],
    ['meta', { property: 'og:title', content: title }],
    ['meta', { property: 'og:description', content: page.description }],
    ['meta', { property: 'og:url', content: url }],
    ['meta', { property: 'og:image', content: OG_IMAGE_URL }],
    ['meta', { property: 'og:image:type', content: 'image/png' }],
    ['meta', { property: 'og:image:width', content: String(OG_IMAGE_WIDTH) }],
    ['meta', { property: 'og:image:height', content: String(OG_IMAGE_HEIGHT) }],
    ['meta', { property: 'og:image:alt', content: OG_IMAGE_ALT }],
    ['meta', { property: 'og:locale', content: 'en_US' }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ['meta', { name: 'twitter:title', content: title }],
    ['meta', { name: 'twitter:description', content: page.description }],
    ['meta', { name: 'twitter:image', content: OG_IMAGE_URL }],
    ['meta', { name: 'twitter:image:alt', content: OG_IMAGE_ALT }],
  ];
}

const PUBLISHER = { '@type': 'Organization', name: 'koedame' };

/**
 * The structured data of a page other than the home page: what kind of page it is, and where it sits in
 * the site (its breadcrumb). Only what is true of the page: no dates, ratings or counts.
 */
export function pageStructuredData(page: PageFacts): object {
  const url = `${SITE_URL}${pageAddress(page.relativePath)}`;
  const section = SECTIONS.find((s) => page.relativePath.startsWith(`${s.folder}/`));
  const crumbs: { name: string; url: string }[] = [{ name: 'mermaid-stepper', url: `${SITE_URL}/` }];
  if (section && `${SITE_URL}${section.landing}` !== url) crumbs.push({ name: section.name, url: `${SITE_URL}${section.landing}` });
  crumbs.push({ name: page.title, url });
  const kind = page.relativePath === 'playground.md' ? 'WebPage' : page.relativePath === 'examples/index.md' ? 'CollectionPage' : 'TechArticle';
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': kind,
        ...(kind === 'TechArticle' ? { headline: page.title } : { name: page.title }),
        description: page.description,
        url,
        inLanguage: 'en',
        isPartOf: { '@type': 'WebSite', name: 'mermaid-stepper', url: `${SITE_URL}/` },
        publisher: PUBLISHER,
        ...(kind === 'TechArticle' ? { author: PUBLISHER } : {}),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.url })),
      },
    ],
  };
}

/** JSON for a <script> element: `<` is escaped so that nothing in a title can close the element. */
export function jsonLd(data: object): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
