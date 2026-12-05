<script setup lang="ts">
// A ```mermaid block of a page: the diagram, drawn in the browser with mermaid-stepper, and its
// source under it. It is drawn again when the theme changes, at the step the reader was on.
// `size` is the room the figure takes once drawn, at a phone and at a desktop width (see markdown.ts), kept for it until it is drawn.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useData } from 'vitepress';
import { draw, load } from '../mermaid';

// expectMistakes: an example of a mistake, which the library is meant to list under the diagram.
const props = withDefaults(defineProps<{ code: string; sourceOpen?: boolean; expectMistakes?: boolean; figureKey?: string; size?: [number, number, number, number] }>(), { sourceOpen: true, expectMistakes: false });
const { isDark } = useData();
const source = computed(() => decodeURIComponent(props.code));
const host = ref<HTMLElement | null>(null);
const status = ref<'drawing' | 'drawn' | 'failed'>('drawing');
const problem = ref('');
let mounted = false;
let latest = 0;

async function render(): Promise<void> {
  const el = host.value;
  if (!el) return;
  const run = ++latest;
  const { stepper } = await load();
  const step = stepper.get(el)?.state.step ?? 0;
  if (step > 0) {
    el.addEventListener('mermaid-stepper:ready', () => stepper.get(el)?.goto(step), { once: true });
  }
  try {
    await draw(el, source.value, isDark.value);
    if (run === latest && mounted) status.value = 'drawn';
  } catch (error) {
    if (run !== latest || !mounted) return;
    status.value = 'failed';
    problem.value = error instanceof Error ? error.message : String(error);
  }
}

onMounted(() => {
  mounted = true;
  void render();
});
onBeforeUnmount(() => {
  mounted = false;
});
watch(isDark, () => void render());
</script>

<template>
  <figure
    class="ms-figure"
    :class="`is-${status}`"
    :data-expect-mistakes="expectMistakes ? '' : undefined"
    :data-figure-key="figureKey"
    :style="size ? { '--ms-w1': size[0], '--ms-h1': size[1], '--ms-w2': size[2], '--ms-h2': size[3] } : undefined"
  >
    <div ref="host" class="ms-figure-diagram" :aria-busy="status === 'drawing'"></div>
    <p v-if="status === 'failed'" class="ms-figure-problem" role="alert">Mermaid could not draw this diagram: {{ problem }}</p>
    <details class="ms-figure-source" :open="sourceOpen">
      <summary>Source</summary>
      <slot />
    </details>
  </figure>
</template>
