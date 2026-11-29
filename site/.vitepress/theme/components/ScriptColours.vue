<script setup lang="ts">
// The key to the colours of script lines, on the first page of the syntax: a sample of each kind on
// the background of the code, and what it is. The Markdown version of the page leaves it out.
import { withBase } from 'vitepress';
import { KEY } from '../script-highlight';
</script>

<template>
  <div class="ms-key">
    <p>In the sources on this site and in the <a :href="withBase('/playground')">playground</a>, each part of a script line has its own colour:</p>
    <dl>
      <div v-for="row in KEY" :key="row.meaning">
        <dt>
          <code v-for="[kind, text] in row.samples" :key="text"><span :class="`ms-hl-${kind}`">{{ text }}</span></code>
        </dt>
        <dd>{{ row.meaning }}</dd>
      </div>
    </dl>
  </div>
</template>
