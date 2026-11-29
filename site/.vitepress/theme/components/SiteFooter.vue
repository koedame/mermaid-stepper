<script setup lang="ts">
// The footer of the pages with a sidebar, where the theme leaves its own out. Same text as the
// theme's footer (themeConfig.footer). Not a <footer>: the theme's links to the previous and next
// page are one already, and a page has one footer landmark.
import { useData } from 'vitepress';

const { theme } = useData();
</script>

<template>
  <section v-if="theme.footer" class="ms-footer" aria-label="About this site">
    <p v-if="theme.footer.message" v-html="theme.footer.message"></p>
    <p v-if="theme.footer.copyright" v-html="theme.footer.copyright"></p>
  </section>
</template>
