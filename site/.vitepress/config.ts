import { fileURLToPath } from 'node:url';
import { defineConfig, type HeadConfig } from 'vitepress';
import { finishBuild } from './build-end.ts';
import { siteMarkdown } from './markdown.ts';
import { addScriptColours, scriptColourCheck, scriptLanguages } from './script-colours.ts';
import { jsonLd, pageAddress, pageStructuredData, socialHead } from './seo.js';
import { NPM_URL, PACKAGE, REPO_URL, SITE_URL, TAGLINE } from './site.ts';
import { thirdPartyNotices } from './third-party.ts';

const src = (file: string) => fileURLToPath(new URL(`../../src/${file}`, import.meta.url));

/** The data the home page gives search engines about the library. */
const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareSourceCode',
  name: 'mermaid-stepper',
  description: TAGLINE,
  url: `${SITE_URL}/`,
  codeRepository: REPO_URL,
  programmingLanguage: ['TypeScript', 'JavaScript'],
  runtimePlatform: 'Web browser',
  license: 'https://opensource.org/license/mit',
  version: PACKAGE.version,
  author: { '@type': 'Organization', name: 'koedame' },
};

export default defineConfig({
  lang: 'en',
  title: 'mermaid-stepper',
  description: TAGLINE,
  cleanUrls: true,
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    // Google Search reads no SVG icon: it needs a raster one (PNG or ICO) of 48 px or more in a square, so it gets a PNG
    // next to the SVG. The browsers keep the SVG for their tabs; iOS takes the touch icon.
    ['link', { rel: 'icon', type: 'image/png', sizes: '192x192', href: '/icon-192.png' }],
    ['link', { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' }],
    ['meta', { name: 'theme-color', content: '#2c6cb0' }],
  ],
  sitemap: { hostname: SITE_URL },
  markdown: {
    config: siteMarkdown,
    // The script lines of a ```mermaid block have colours of their own (script-colours.ts).
    languages: scriptLanguages,
    shikiSetup: addScriptColours,
    codeTransformers: [scriptColourCheck()],
  },
  vite: {
    // The licence texts of the packages in the scripts, written to /third-party-notices.txt.
    plugins: [thirdPartyNotices()],
    // The site runs the library from its source, the same code the npm package is built from.
    resolve: { alias: { 'mermaid-stepper': src('index.ts') } },
    define: {
      __VERSION__: JSON.stringify(PACKAGE.version),
      __MERMAID_RANGE__: JSON.stringify(PACKAGE.peerDependencies.mermaid),
    },
    server: { fs: { allow: ['..'] } },
    // Mermaid's ELK layout (1.5 MB) is one chunk, loaded only for a diagram that asks for that layout.
    build: { chunkSizeWarningLimit: 1600 },
  },
  transformPageData(page) {
    // The page of each example takes its title and description from the example's @title and @claim.
    const params = page.params as { title?: string; claim?: string; prev?: object; next?: object } | undefined;
    if (params?.title) {
      page.title = params.title;
      page.description = params.claim ?? page.description;
      page.frontmatter = { ...page.frontmatter, prev: params.prev, next: params.next };
    }
  },
  transformHead({ pageData }) {
    const head: HeadConfig[] = [];
    if (pageData.isNotFound) return [['meta', { name: 'robots', content: 'noindex' }]];
    head.push(['link', { rel: 'canonical', href: `${SITE_URL}${pageAddress(pageData.relativePath)}` }]);
    const facts = {
      relativePath: pageData.relativePath,
      title: pageData.title,
      description: pageData.description,
      titleTemplate: typeof pageData.frontmatter.titleTemplate === 'string' ? pageData.frontmatter.titleTemplate : undefined,
    };
    head.push(...socialHead(facts));
    // The Markdown version of the page, written beside it by build-end.ts.
    head.push(['link', { rel: 'alternate', type: 'text/markdown', href: `${SITE_URL}/${pageData.relativePath}` }]);
    const data = pageData.relativePath === 'index.md' ? structuredData : pageStructuredData(facts);
    head.push(['script', { type: 'application/ld+json' }, jsonLd(data)]);
    return head;
  },
  buildEnd: finishBuild,
  themeConfig: {
    siteTitle: 'mermaid-stepper',
    logo: { src: '/favicon.svg', alt: '' },
    nav: [
      { text: 'Guide', link: '/guide/getting-started', activeMatch: '^/guide/' },
      { text: 'Syntax', link: '/syntax/', activeMatch: '^/syntax/' },
      { text: 'Diagrams', link: '/diagrams/flowchart', activeMatch: '^/diagrams/' },
      { text: 'Examples', link: '/examples/', activeMatch: '^/examples/' },
      { text: 'Playground', link: '/playground' },
      { text: 'Reference', link: '/reference/api', activeMatch: '^/reference/' },
      {
        text: `v${PACKAGE.version}`,
        items: [
          { text: 'Changelog', link: '/reference/changelog' },
          { text: 'npm', link: NPM_URL },
        ],
      },
    ],
    sidebar: [
      {
        text: 'Guide',
        items: [
          { text: 'Getting started', link: '/guide/getting-started' },
          { text: 'Your first diagram', link: '/guide/first-diagram' },
          { text: 'Designing a diagram', link: '/guide/design' },
          { text: 'Using it on a site', link: '/guide/integrations' },
          { text: 'How it works', link: '/guide/how-it-works' },
        ],
      },
      {
        text: 'Syntax',
        items: [
          { text: 'Script lines', link: '/syntax/' },
          { text: 'Directives', link: '/syntax/directives' },
          { text: 'Events', link: '/syntax/events' },
          { text: 'Naming parts', link: '/syntax/naming' },
          { text: 'Legend', link: '/syntax/legend' },
          { text: 'Mistakes', link: '/syntax/mistakes' },
          { text: 'Limits', link: '/syntax/limits' },
        ],
      },
      {
        text: 'Diagrams',
        // One page per diagram type. A type that becomes supported gets a page here.
        items: [
          { text: 'Flowchart', link: '/diagrams/flowchart' },
          { text: 'State diagram', link: '/diagrams/state' },
          { text: 'Class diagram', link: '/diagrams/class' },
          { text: 'ER diagram', link: '/diagrams/er' },
          { text: 'Requirement diagram', link: '/diagrams/requirement' },
          { text: 'Block diagram', link: '/diagrams/block' },
          { text: 'Swimlane', link: '/diagrams/swimlane' },
          { text: 'Use case diagram', link: '/diagrams/usecase' },
          { text: 'Agentflow', link: '/diagrams/agentflow' },
          { text: 'Sequence diagram', link: '/diagrams/sequence' },
          { text: 'Gantt chart', link: '/diagrams/gantt' },
          { text: 'User journey', link: '/diagrams/journey' },
          { text: 'Timeline', link: '/diagrams/timeline' },
          { text: 'Git graph', link: '/diagrams/gitgraph' },
          { text: 'Pie chart', link: '/diagrams/pie' },
          { text: 'XY chart', link: '/diagrams/xychart' },
          { text: 'Quadrant chart', link: '/diagrams/quadrant' },
          { text: 'Radar chart', link: '/diagrams/radar' },
          { text: 'Packet diagram', link: '/diagrams/packet' },
          { text: 'Venn diagram', link: '/diagrams/venn' },
          { text: 'Cynefin diagram', link: '/diagrams/cynefin' },
          { text: 'Sankey diagram', link: '/diagrams/sankey' },
          { text: 'Treemap', link: '/diagrams/treemap' },
          { text: 'Kanban', link: '/diagrams/kanban' },
          { text: 'Mindmap', link: '/diagrams/mindmap' },
          { text: 'Tree view', link: '/diagrams/treeview' },
          { text: 'Ishikawa diagram', link: '/diagrams/ishikawa' },
          { text: 'Architecture diagram', link: '/diagrams/architecture' },
          { text: 'C4 diagram', link: '/diagrams/c4' },
          { text: 'Event modeling', link: '/diagrams/eventmodeling' },
          { text: 'Wardley map', link: '/diagrams/wardley' },
          { text: 'All diagram types', link: '/diagrams/other' },
        ],
      },
      {
        text: 'Examples',
        items: [
          { text: 'Gallery', link: '/examples/' },
          { text: 'Playground', link: '/playground' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'API', link: '/reference/api' },
          { text: 'Options', link: '/reference/options' },
          { text: 'Accessibility', link: '/reference/accessibility' },
          { text: 'Security', link: '/reference/security' },
          { text: 'Third-party notices', link: '/reference/third-party' },
          { text: 'Supported versions and limitations', link: '/reference/limitations' },
          { text: 'For AI agents', link: '/reference/ai-agents' },
          { text: 'Changelog', link: '/reference/changelog' },
        ],
      },
    ],
    outline: { level: [2, 3] },
    socialLinks: [
      { icon: 'github', link: REPO_URL, ariaLabel: 'mermaid-stepper on GitHub' },
      { icon: 'npm', link: NPM_URL, ariaLabel: 'mermaid-stepper on npm' },
    ],
    search: { provider: 'local' },
    externalLinkIcon: true,
    footer: {
      message:
        'mermaid-stepper is not affiliated with, endorsed by, or sponsored by the Mermaid project or Mermaid Chart Inc. ' +
        'Mermaid Chart Inc. has registered or applied for the trademarks MERMAID CHART and MERMAID in the United States.',
      copyright: `Released under the <a href="${REPO_URL}/blob/main/LICENSE">MIT License</a>. © 2026 koedame · <a href="/reference/third-party">Third-party notices</a> · <a href="${REPO_URL}">GitHub</a> · <a href="${NPM_URL}">npm</a>`,
    },
  },
});
