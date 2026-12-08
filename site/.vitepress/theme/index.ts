// The default theme without its web font (the site uses the system's fonts), with the parts the
// site adds: live diagrams, the playground, the gallery, the key to the colours of script lines and a
// footer on the pages with a sidebar.
import DefaultTheme from 'vitepress/theme-without-fonts';
import type { Theme } from 'vitepress';
import { h } from 'vue';
import { keepAddressDecodable, keepRoutesDecodable } from './address.js';
import AgentEntry from './components/AgentEntry.vue';
import DiagramTiles from './components/DiagramTiles.vue';
import ExampleGallery from './components/ExampleGallery.vue';
import ExamplePage from './components/ExamplePage.vue';
import MermaidDiagram from './components/MermaidDiagram.vue';
import NotFoundPage from './components/NotFoundPage.vue';
import PlaygroundEditor from './components/PlaygroundEditor.vue';
import ScriptColours from './components/ScriptColours.vue';
import SiteFooter from './components/SiteFooter.vue';
import './style.css';

// Before the router is made (see there).
if (!import.meta.env.SSR) keepAddressDecodable();

export default {
  extends: DefaultTheme,
  Layout: () => h(DefaultTheme.Layout, null, { 'doc-after': () => h(SiteFooter), 'not-found': () => h(NotFoundPage) }),
  enhanceApp({ app, router }) {
    keepRoutesDecodable(router);
    app.component('MermaidDiagram', MermaidDiagram);
    app.component('PlaygroundEditor', PlaygroundEditor);
    app.component('ScriptColours', ScriptColours);
    app.component('AgentEntry', AgentEntry);
    app.component('DiagramTiles', DiagramTiles);
    app.component('ExampleGallery', ExampleGallery);
    app.component('ExamplePage', ExamplePage);
  },
} satisfies Theme;
