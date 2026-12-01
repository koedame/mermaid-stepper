<script setup lang="ts">
// The playground: a source on the left, the diagram it makes on the right, and the mistakes in its
// script under the diagram. The source is kept in the address fragment, so the address can be shared.
// The source is shown with the colours of the code blocks: the textarea draws its text transparent,
// over a coloured copy (paint.ts), and the lines with a mistake are marked by their numbers. While an
// input method composes text, the textarea shows its own text, so the composition looks as the system
// draws it (some draw it on a background, which would hide the copy under it). The numbers and the copy
// are made for the lines in view and some on each side, not for all of them (window.ts), so a source of
// many lines costs a key no more than a short one.
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useData } from 'vitepress';
import { data as examples } from '../../../examples/examples.data';
import { draw, load, withoutScript } from '../mermaid';
import { SourcePaint } from '../paint';
import { around, countLines, covers, inView, type Lines, type Metrics } from '../window';
import { initial, step, type Effect, type Input, type State } from '../playground-state';
import { encodeSource, MAX_SOURCE, openLink } from '../share';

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
const painted = ref<HTMLElement | null>(null);
const mistakes = ref<Mistake[]>([]);
const steps = ref<number | null>(null);
const hasScript = ref(false);
const drawError = ref('');
const linkError = ref('');
const copied = ref('');
const composing = ref(false);
const ready = ref(false);

const metrics = reactive<Metrics>({ line: 20, top: 12 });
const lineCount = computed(() => countLines(source.value));
/** The lines that have their numbers made, and the numbers of them. */
const numbered = ref<Lines>({ first: 0, last: 0 });
const numbers = computed(() => {
  const last = Math.min(numbered.value.last, lineCount.value);
  return Array.from({ length: Math.max(0, last - numbered.value.first) }, (_, i) => numbered.value.first + i + 1);
});
/** The room the numbers need, from the number of digits of the last: the gutter does not change its width as the numbers scroll. */
const gutterStyle = computed(() => ({ minWidth: `max(3.2em, calc(${String(lineCount.value).length}ch + 17px))` }));
const spaceStyle = computed(() => ({
  paddingTop: `${numbered.value.first * metrics.line}px`,
  paddingBottom: `${Math.max(0, lineCount.value - Math.min(numbered.value.last, lineCount.value)) * metrics.line}px`,
}));
const tooLong = computed(() => source.value.length > MAX_SOURCE);
/** The lines that have a mistake listed. */
const mistakeLines = computed(() => new Set(mistakes.value.flatMap((m) => (m.line === null ? [] : [m.line]))));

let latest = 0;
let drawTimer: ReturnType<typeof setTimeout> | undefined;
let hashTimer: ReturnType<typeof setTimeout> | undefined;
/** What the source and the address do to each other is decided in playground-state.ts; this page does what it asks. */
let state: State = initial(examples.find((e) => e.id === START)?.source ?? '');
/** The page the playground is on. While another page is loaded, the address is already that of the other. */
let home = '';
const here = (): string => location.pathname.replace(/\.html$/, '');
let stepperModule: Awaited<ReturnType<typeof load>>['stepper'] | undefined;
let paint: SourcePaint | undefined;
let resizing: ResizeObserver | undefined;
/** How the editor is scrolled and measures, kept from the events that tell it (so that typing reads nothing from the page's layout). */
let scrolled = 0;
let height = 720;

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

/** Tells the state of the source and the address what happened, and does what it asks in return. */
function send(input: Input): void {
  const out = step(state, input);
  const wasReady = state.phase === 'ready';
  state = out.state;
  if (source.value !== state.text) source.value = state.text;
  linkError.value = state.notice;
  ready.value = state.phase === 'ready';
  if (state.phase === 'ready' && !wasReady) void nextTick().then(() => scheduleDraw(0));
  for (const effect of out.effects) perform(effect);
}

function perform(effect: Effect): void {
  switch (effect.kind) {
    case 'read':
      void openLink(effect.hash).then((opening) => {
        if (opening.source !== null) picked.value = examples.find((e) => e.source === opening.source)?.id ?? '';
        else picked.value = START;
        send({ kind: 'read', epoch: effect.epoch, opening });
      });
      break;
    case 'wait':
      clearTimeout(hashTimer);
      hashTimer = setTimeout(() => send({ kind: 'settle', epoch: effect.epoch }), 500);
      break;
    case 'encode':
      void encodeSource(effect.text).then((hash) => send({ kind: 'encoded', epoch: effect.epoch, hash }), () => {});
      break;
    case 'replace':
      if (here() === home) history.replaceState(history.state, '', `${location.pathname}${location.search}${effect.hash}`);
      break;
  }
}

function pick(id: string): void {
  const example = examples.find((e) => e.id === id);
  if (!example) return;
  source.value = example.source;
  picked.value = id;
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

/** Makes the numbers and the coloured text again when the lines in view are no longer inside what is made. */
function showLines(): void {
  if (!paint) return;
  const total = paint.total;
  const view = inView(scrolled, height, total, metrics);
  if (covers(paint.shown, view, total) && covers(numbered.value, view, total)) return;
  const want = around(view, total);
  numbered.value = want;
  paint.show(want);
}

/** The line numbers and the coloured text follow the textarea as it scrolls. */
function syncScroll(): void {
  const area = editor.value;
  if (!area) return;
  scrolled = area.scrollTop;
  showLines();
  syncGutter();
  paint?.scrollTo(area.scrollLeft, area.scrollTop);
}

function syncGutter(): void {
  if (gutter.value && editor.value) gutter.value.scrollTop = editor.value.scrollTop;
}

/** Takes what a line measures from the textarea's style, and how tall it is. */
function measure(): void {
  const area = editor.value;
  if (!area) return;
  const style = getComputedStyle(area);
  metrics.line = parseFloat(style.lineHeight) || 20;
  metrics.top = parseFloat(style.paddingTop) || 0;
  height = area.clientHeight || height;
  paint?.measure({ line: metrics.line, top: metrics.top });
  showLines();
}

/** Colours what the textarea holds at each input, also while an input method is composing (when the source is not updated yet). */
function onInput(): void {
  if (!editor.value) return;
  paint?.paint(editor.value.value);
  showLines();
}

function onComposition(event: CompositionEvent): void {
  composing.value = event.type === 'compositionstart';
  onInput();
}

async function copyLink(): Promise<void> {
  try {
    let link = location.href;
    if (!tooLong.value) {
      // The link of the source on show: made again if the source changes (or an address is read) while it is made.
      let made: { epoch: number; hash: string };
      do {
        const epoch = state.epoch;
        made = { epoch, hash: await encodeSource(state.text) };
      } while (made.epoch !== state.epoch);
      // While an address is read, it is the address that is the link to copy, and the source on show is not yet its source.
      if (!state.reading) {
        send({ kind: 'encoded', ...made });
        link = `${location.origin}${location.pathname}${location.search}${made.hash}`;
      }
    }
    await navigator.clipboard.writeText(link);
    copied.value = 'Link copied';
  } catch {
    copied.value = 'The link could not be copied. Copy the address from the address bar instead.';
  }
  setTimeout(() => (copied.value = ''), 4000);
}

function onHashChange(): void {
  if (here() === home) send({ kind: 'address', hash: location.hash });
}

watch(source, (text) => {
  // A source put in from an example or a link: the textarea gets it after this, and may scroll.
  if (editor.value?.value !== text) {
    paint?.paint(text);
    showLines();
    void nextTick(syncScroll);
  }
  scheduleDraw();
  // A source that is not the one the state has was written by a person, or picked as an example.
  if (text !== state.text) send({ kind: 'person', text });
});
// The gutter's own scrolling follows once its numbers and the space around them are made.
watch([numbered, lineCount], syncGutter, { flush: 'post' });
watch(view, () => scheduleDraw(0));
watch(isDark, () => scheduleDraw(0));
watch(picked, (id) => {
  if (id && examples.find((e) => e.id === id)?.source !== source.value) pick(id);
});

onMounted(() => {
  home = here();
  // A player tells when it is ready and when mistakes are added later (from push(), say).
  host.value?.addEventListener('mermaid-stepper:ready', updateMistakes);
  host.value?.addEventListener('mermaid-stepper:error', updateMistakes);
  if (painted.value) paint = new SourcePaint(painted.value);
  if (editor.value) {
    resizing = new ResizeObserver(measure);
    resizing.observe(editor.value);
  }
  measure();
  window.addEventListener('hashchange', onHashChange);
  send({ kind: 'address', hash: location.hash });
});
onBeforeUnmount(() => {
  clearTimeout(drawTimer);
  clearTimeout(hashTimer);
  send({ kind: 'left' });
  window.removeEventListener('hashchange', onHashChange);
  resizing?.disconnect();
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
      <button type="button" class="ms-button" :disabled="!ready" @click="copyLink">Copy link</button>
      <span class="ms-playground-copied" role="status">{{ copied }}</span>
    </div>
    <p v-if="linkError" class="ms-playground-alert" role="alert">{{ linkError }}</p>

    <div class="ms-playground-panes">
      <div class="ms-playground-editor">
        <label for="ms-playground-source" class="ms-playground-label">Source</label>
        <div class="ms-playground-code" :class="{ 'is-composing': composing }">
          <pre ref="gutter" class="ms-playground-gutter" aria-hidden="true" :style="gutterStyle"><div :style="spaceStyle"><span v-for="n in numbers" :key="n" :class="{ 'is-mistake': mistakeLines.has(n) }">{{ n }}</span></div></pre>
          <div class="ms-playground-input">
            <div class="ms-playground-paint" aria-hidden="true"><div ref="painted"></div></div>
            <textarea
              id="ms-playground-source"
              ref="editor"
              v-model="source"
              spellcheck="false"
              autocapitalize="off"
              autocomplete="off"
              wrap="off"
              :disabled="!ready"
              @input="onInput"
              @compositionstart="onComposition"
              @compositionend="onComposition"
              @scroll="syncScroll"
            ></textarea>
          </div>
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
