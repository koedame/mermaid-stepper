<script setup lang="ts">
// The gallery: every example, grouped by the kind of subject it shows.
import { computed } from 'vue';
import { withBase } from 'vitepress';
import { data as examples } from '../../../examples/examples.data';

const groups = computed(() => {
  const out: { shape: string; items: typeof examples }[] = [];
  for (const e of examples) {
    const group = out.find((g) => g.shape === e.shape);
    if (group) group.items.push(e);
    else out.push({ shape: e.shape, items: [e] });
  }
  return out;
});

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
</script>

<template>
  <div class="ms-gallery">
    <section v-for="group in groups" :key="group.shape" class="ms-gallery-group">
      <h2 :id="slug(group.shape)" tabindex="-1">
        {{ group.shape }}
        <a class="header-anchor" :href="`#${slug(group.shape)}`" :aria-label="`Permalink to ${group.shape}`">&#8203;</a>
      </h2>
      <ul class="ms-gallery-list">
        <li v-for="e in group.items" :key="e.id" class="ms-gallery-card">
          <a :href="withBase(`/examples/${e.id}`)" class="ms-gallery-title">{{ e.title }}</a>
          <p class="ms-gallery-claim">{{ e.claim }}</p>
          <p class="ms-gallery-meta">{{ e.kind }} · {{ e.steps }} steps</p>
        </li>
      </ul>
    </section>
  </div>
</template>
