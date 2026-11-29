<script setup lang="ts">
// The part of an example's page above its diagram: the claim, what kind of diagram it is, and
// where to take the source.
import { computed } from 'vue';
import { withBase } from 'vitepress';
import { data as examples } from '../../../examples/examples.data';

const props = defineProps<{ id: string }>();
const example = computed(() => examples.find((e) => e.id === props.id));
const REPO = 'https://github.com/koedame/mermaid-stepper';
</script>

<template>
  <div v-if="example" class="ms-example">
    <p class="ms-example-claim">{{ example.claim }}</p>
    <p class="ms-example-meta">
      <span>{{ example.kind }}</span>
      <span>{{ example.shape }}</span>
      <span>{{ example.steps }} steps</span>
    </p>
    <p class="ms-example-actions">
      <a class="ms-button" :href="withBase(`/playground${example.hash}`)">Open in the playground</a>
      <a :href="`${REPO}/blob/main/${example.file}`">{{ example.file }} on GitHub</a>
    </p>
  </div>
</template>
