<script setup lang="ts">
// What an address with no page shows (the host answers it with 404.html and status 404).
import { withBase } from 'vitepress';
</script>

<template>
  <main class="ms-not-found">
    <h1>Page not found</h1>
    <p>There is no page at this address.</p>
    <ul>
      <li><a :href="withBase('/')">Home</a></li>
      <li><a :href="withBase('/guide/getting-started')">Getting started</a></li>
      <li><a :href="withBase('/syntax/')">Syntax</a></li>
      <li><a :href="withBase('/examples/')">Examples</a></li>
    </ul>
  </main>
</template>
