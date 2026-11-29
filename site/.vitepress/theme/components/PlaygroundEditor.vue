<script setup lang="ts">
// The playground: a source on the left, the diagram it makes on the right, and the mistakes in its
// script under the diagram. The source is kept in the address fragment, so the address can be shared.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useData } from 'vitepress';
import { data as examples } from '../../../examples/examples.data';
import { draw, load, withoutScript } from '../mermaid';
import { decodeSource, encodeSource, MAX_SOURCE } from '../share';

interface Mistake {
  kind: string;
  line: number | null;
  message: string;
}

const START = 'queue';
const { isDark } = useData();

const source = ref('');
const picked = ref('');
const view = ref<'script' | 'plain'>('script');
const host = ref<HTMLElement | null>(null);
const editor = ref<HTMLTextAreaElement | null>(null);
const gutter = ref<HTMLElement | null>(null);
const mistakes = ref<Mistake[]>([]);
const steps = ref<number | null>(null);
const hasScript = ref(false);
const drawError = ref('');
const linkError = ref('');
const copied = ref('');
const ready = ref(false);

const lineCount = computed(() => Math.max(1, source.value.split('\n').length));
const tooLong = computed(() => source.value.length > MAX_SOURCE);

let latest = 0;
let drawTimer: ReturnType<typeof setTimeout> | undefined;
let hashTimer: ReturnType<typeof setTimeout> | undefined;
let lastHash = '';
/** The source the page opened with. */
let opened = '';
let stepperModule: Awaited<ReturnType<typeof load>>['stepper'] | undefined;

/** The mistakes of the drawn diagram: those of its player, or those listed under a diagram that stayed static. */
function drawnMistakes(el: HTMLElement, stepper: Awaited<ReturnType<typeof load>>['stepper']): Mistake[] | null {
  const player = stepper.get(el);
  if (player) return player.errors.map((e) => ({ kind: e.kind, line: e.line, message: e.message }));
  const items = el.querySelectorAll<HTMLElement>('[data-ms-part="errors"] li');
  if (items.length === 0) return null;
  return [...items].map((li) => ({
    kind: li.dataset.msKind ?? '',
    line: li.dataset.msLine ? Number(li.dataset.msLine) : null,
    message: (li.textContent ?? '').replace(/^Line \d+: /, ''),
  }));
}

/** Takes the mistakes from the drawn diagram, which knows more than parse() (the node IDs, for one). */
function updateMistakes(): void {
  const el = host.value;
  if (!el || !stepperModule || view.value !== 'script') return;
  const found = drawnMistakes(el, stepperModule);
  if (found) mistakes.value = found;
}

async function render(): Promise<void> {
  const el = host.value;
  if (!el) return;
  const run = ++latest;
  const { stepper } = await load();
  stepperModule = stepper;
  const text = source.value;
  const parsed = stepper.parse(text);
  if (run !== latest) return;
  hasScript.value = parsed.script !== null;
  steps.value = parsed.script ? parsed.script.steps.length : null;
  mistakes.value = parsed.errors.map((e) => ({ kind: e.kind, line: e.line, message: e.message }));
  drawError.value = '';
  if (tooLong.value) {
    el.replaceChildren();
    return;
  }
  const update = () => {
    if (run === latest) updateMistakes();
  };
  try {
    await draw(el, view.value === 'plain' ? withoutScript(text) : text, isDark.value);
    requestAnimationFrame(() => requestAnimationFrame(update));
  } catch (error) {
    if (run !== latest) return;
    el.replaceChildren();
    drawError.value = error instanceof Error ? error.message : String(error);
  }
}

function scheduleDraw(delay = 300): void {
  clearTimeout(drawTimer);
  drawTimer = setTimeout(() => void render(), delay);
}

function scheduleHash(): void {
  clearTimeout(hashTimer);
  hashTimer = setTimeout(async () => {
    // The example shown on a plain visit leaves the address as it is, until something changes.
    if (tooLong.value || (location.hash === '' && source.value === opened)) return;
    lastHash = await encodeSource(source.value);
    history.replaceState(history.state, '', `${location.pathname}${location.search}${lastHash}`);
  }, 500);
}

function pick(id: string): void {
  const example = examples.find((e) => e.id === id);
  if (!example) return;
  source.value = example.source;
  picked.value = id;
}

async function readHash(): Promise<void> {
  if (location.hash === lastHash && lastHash !== '') return;
  linkError.value = '';
  try {
    const text = await decodeSource(location.hash);
    if (text === null) {
      pick(START);
      return;
    }
    source.value = text;
    picked.value = examples.find((e) => e.source === text)?.id ?? '';
  } catch (error) {
    linkError.value = `This link could not be read (${error instanceof Error ? error.message : String(error)}), so an example is shown instead.`;
    pick(START);
  }
}

function goToLine(line: number | null): void {
  const area = editor.value;
  if (!area || line === null) return;
  const lines = source.value.split('\n');
  const start = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
  area.focus();
  area.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
  const lineHeight = parseFloat(getComputedStyle(area).lineHeight) || 20;
  area.scrollTop = Math.max(0, (line - 3) * lineHeight);
}

function syncGutter(): void {
  if (gutter.value && editor.value) gutter.value.scrollTop = editor.value.scrollTop;
}

async function copyLink(): Promise<void> {
  try {
    if (!tooLong.value) {
      lastHash = await encodeSource(source.value);
      history.replaceState(history.state, '', `${location.pathname}${location.search}${lastHash}`);
    }
    await navigator.clipboard.writeText(location.href);
    copied.value = 'Link copied';
  } catch {
    copied.value = 'The link could not be copied. Copy the address from the address bar instead.';
  }
  setTimeout(() => (copied.value = ''), 4000);
}

function onHashChange(): void {
  void readHash();
}

watch(source, () => {
  scheduleDraw();
  scheduleHash();
});
watch(view, () => scheduleDraw(0));
watch(isDark, () => scheduleDraw(0));
watch(picked, (id) => {
  if (id && examples.find((e) => e.id === id)?.source !== source.value) pick(id);
});

onMounted(async () => {
  // A player tells when it is ready and when mistakes are added later (from push(), say).
  host.value?.addEventListener('mermaid-stepper:ready', updateMistakes);
  host.value?.addEventListener('mermaid-stepper:error', updateMistakes);
  await readHash();
  opened = source.value;
  ready.value = true;
  await nextTick();
  scheduleDraw(0);
  window.addEventListener('hashchange', onHashChange);
});
onBeforeUnmount(() => {
  clearTimeout(drawTimer);
  clearTimeout(hashTimer);
  window.removeEventListener('hashchange', onHashChange);
  latest++;
});
</script>

<template>
  <div class="ms-playground">
    <div class="ms-playground-bar">
      <label class="ms-playground-field">
        <span>Example</span>
        <select v-model="picked">
          <option value="" disabled>Your own source</option>
          <option v-for="e in examples" :key="e.id" :value="e.id">{{ e.title }}</option>
        </select>
      </label>
      <fieldset class="ms-playground-view">
        <legend>Show</legend>
        <label><input v-model="view" type="radio" value="script"> With the script</label>
        <label><input v-model="view" type="radio" value="plain"> Mermaid alone</label>
      </fieldset>
      <button type="button" class="ms-button" @click="copyLink">Copy link</button>
      <span class="ms-playground-copied" role="status">{{ copied }}</span>
    </div>
    <p v-if="linkError" class="ms-playground-alert" role="alert">{{ linkError }}</p>

    <div class="ms-playground-panes">
      <div class="ms-playground-editor">
        <label for="ms-playground-source" class="ms-playground-label">Source</label>
        <div class="ms-playground-code">
          <pre ref="gutter" class="ms-playground-gutter" aria-hidden="true"><span v-for="n in lineCount" :key="n">{{ n }}</span></pre>
          <textarea
            id="ms-playground-source"
            ref="editor"
            v-model="source"
            spellcheck="false"
            autocapitalize="off"
            autocomplete="off"
            wrap="off"
            :disabled="!ready"
            @scroll="syncGutter"
          ></textarea>
        </div>
        <p class="ms-playground-hint">The source is kept in the address of this page, so the address can be shared. It is not sent anywhere.</p>
      </div>

      <div class="ms-playground-preview">
        <p class="ms-playground-status" role="status">
          <template v-if="tooLong">The source is longer than {{ MAX_SOURCE.toLocaleString('en-US') }} characters, which Mermaid does not draw.</template>
          <template v-else-if="view === 'plain'">Mermaid alone: every <code>%% @</code> line is left out, as any other Mermaid tool shows the source.</template>
          <template v-else-if="hasScript">{{ steps }} {{ steps === 1 ? 'step' : 'steps' }}. Step through it with the controls, or focus the diagram and use the arrow keys.</template>
          <template v-else>No script: without a <code>%% @</code> line, Mermaid draws the diagram as it is.</template>
        </p>
        <div ref="host" class="ms-playground-diagram"></div>
        <p v-if="drawError" class="ms-playground-alert" role="alert">Mermaid could not draw this source: {{ drawError }}</p>
        <section class="ms-playground-mistakes" aria-labelledby="ms-playground-mistakes">
          <h2 id="ms-playground-mistakes">Mistakes in the script</h2>
          <p v-if="mistakes.length === 0">None.</p>
          <ol v-else>
            <li v-for="(m, i) in mistakes" :key="i">
              <button v-if="m.line !== null" type="button" class="ms-playground-line" @click="goToLine(m.line)">Line {{ m.line }}</button>
              <code>{{ m.kind }}</code> {{ m.message }}
            </li>
          </ol>
        </section>
      </div>
    </div>
  </div>
</template>
