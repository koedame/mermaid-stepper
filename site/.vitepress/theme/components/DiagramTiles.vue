<script setup lang="ts">
// The tiles under the hero of the home page: one diagram of each of twelve kinds, each leading to the
// page of its kind, so that a visitor sees at once that it is not only flowcharts.
//
// A tile is drawn when it comes near the screen, one at a time. Once drawn it shows one still frame;
// it plays when the reader points at it or moves to it with the keyboard, and otherwise one tile
// at a time plays by itself, so that the page never moves in more than one place. With reduced motion
// nothing plays by itself or on hover: the still frames are the picture, and the link is the way in.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useData, withBase } from 'vitepress';
import { data as tiles } from '../../../diagram-tiles.data';
import { draw, load } from '../mermaid';

type Handle = { goto: (step: number, t?: number) => void; play: () => void; pause: () => void; state: { playing: boolean; total: number } };

/** Added to the script of a tile: no controls and no legend in a picture this small, and a pace that takes a few seconds, not a minute. */
const TILE_OPTIONS = '\n  %% @option controls off\n  %% @option legend none\n  %% @option speed 2\n  %% @option stepMs 1000\n  %% @option holdMs 300\n';
/** The longest a tile plays by itself in one go, in ms. */
const LONGEST_PASS = 14000;

const { isDark } = useData();
const hosts = ref<HTMLElement[]>([]);
const status = ref<('waiting' | 'drawn' | 'failed')[]>(tiles.map(() => 'waiting'));
const handles: (Handle | undefined)[] = [];
/** The frame a tile rests on: far enough into the script for something to be happening. */
const restStep = (i: number): number => Math.max(1, Math.ceil((tiles[i]?.steps ?? 1) * 0.6));
let mounted = false;
let observeDrawing: IntersectionObserver | undefined;
let observeShowing: IntersectionObserver | undefined;
const near = new Set<number>();
const shown = new Set<number>();
let pointed: number | null = null;
let active: number | null = null;
let token = 0;
let drawing = false;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const reduced = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Draws one tile, and waits for its player. */
async function drawTile(i: number): Promise<void> {
  const host = hosts.value[i];
  const tile = tiles[i];
  if (!host || !tile) return;
  const ready = new Promise<boolean>((resolve) => {
    host.addEventListener('mermaid-stepper:ready', () => resolve(true), { once: true });
    host.addEventListener('mermaid-stepper:error', () => resolve(false), { once: true });
    setTimeout(() => resolve(false), 8000);
  });
  try {
    const stepper = await draw(host, tile.source + TILE_OPTIONS, isDark.value, 0);
    const found = await ready;
    const player = stepper.get(host) as unknown as Handle | undefined;
    if (!found || !player) throw new Error('no player');
    handles[i] = player;
    player.goto(restStep(i));
    status.value[i] = 'drawn';
  } catch {
    status.value[i] = 'failed';
  }
}

/** Draws the tiles that are near the screen, in order, one at a time with a breath between them. */
async function drawNear(): Promise<void> {
  if (drawing) return;
  drawing = true;
  try {
    for (;;) {
      const next = [...near].filter((i) => status.value[i] === 'waiting').sort((a, b) => a - b)[0];
      if (next === undefined || !mounted) return;
      await drawTile(next);
      await sleep(60);
    }
  } finally {
    drawing = false;
  }
}

function rest(i: number): void {
  const player = handles[i];
  if (!player) return;
  player.pause();
  player.goto(restStep(i));
}

/** Plays tile `i` from its start; `repeat` plays it again until something else takes over. */
async function playTile(i: number, repeat: boolean): Promise<void> {
  const player = handles[i];
  if (!player) return;
  const mine = ++token;
  if (active !== null && active !== i) rest(active);
  active = i;
  player.goto(0);
  player.play();
  let started = performance.now();
  while (mine === token && mounted) {
    await sleep(250);
    if (mine !== token) return;
    if (!player.state.playing) {
      if (!repeat) break;
      await sleep(900);
      if (mine !== token) return;
      player.goto(0);
      player.play();
      started = performance.now();
    } else if (!repeat && (performance.now() - started > LONGEST_PASS || !shown.has(i) || document.hidden)) {
      break;
    }
  }
  if (mine === token) {
    rest(i);
    active = null;
  }
}

function point(i: number): void {
  pointed = i;
  if (!reduced() && status.value[i] === 'drawn') void playTile(i, true);
}
function leave(i: number): void {
  if (pointed !== i) return;
  pointed = null;
  if (active === i) {
    token++;
    rest(i);
    active = null;
  }
}

/** The tile after the one that played last, among the drawn tiles that are on the screen. */
let last = -1;
function nextTile(): number | null {
  for (let step = 1; step <= tiles.length; step++) {
    const i = (last + step) % tiles.length;
    if (status.value[i] === 'drawn' && shown.has(i)) return i;
  }
  return null;
}

async function cycle(): Promise<void> {
  while (mounted) {
    await sleep(500);
    if (!mounted) return;
    if (reduced() || document.hidden || pointed !== null) continue;
    const i = nextTile();
    if (i === null) continue;
    last = i;
    await playTile(i, false);
    if (mounted) await sleep(700);
  }
}

onMounted(() => {
  mounted = true;
  observeDrawing = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const i = hosts.value.indexOf(entry.target as HTMLElement);
      if (i < 0) continue;
      if (entry.isIntersecting) near.add(i);
      else near.delete(i);
    }
    void drawNear();
  }, { rootMargin: '800px 0px' });
  observeShowing = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const i = hosts.value.indexOf(entry.target as HTMLElement);
      if (i < 0) continue;
      if (entry.isIntersecting) shown.add(i);
      else shown.delete(i);
    }
  }, { threshold: 0.6 });
  for (const host of hosts.value) {
    observeDrawing.observe(host);
    observeShowing.observe(host);
  }
  void load().then(() => cycle());
});

onBeforeUnmount(() => {
  mounted = false;
  token++;
  observeDrawing?.disconnect();
  observeShowing?.disconnect();
});

// A new theme draws every tile again, those that were drawn first.
watch(isDark, () => {
  token++;
  active = null;
  for (let i = 0; i < tiles.length; i++) {
    if (status.value[i] === 'drawn') {
      status.value[i] = 'waiting';
      handles[i] = undefined;
    }
  }
  void drawNear();
});
</script>

<template>
  <section class="ms-types" aria-labelledby="ms-types-title">
    <h2 id="ms-types-title" class="ms-types-title">Not only flowcharts: 31 kinds of diagram</h2>
    <p class="ms-types-lead">The same comment lines animate every type Mermaid draws, apart from info, ZenUML and railroad diagrams. Here are twelve of them, one playing at a time. Point at one to watch it, or open its page.</p>
    <ul class="ms-types-grid">
      <li
        v-for="(tile, i) in tiles"
        :key="tile.id"
        class="ms-tile"
        :class="`is-${status[i]}`"
        @pointerenter="point(i)"
        @pointerleave="leave(i)"
        @focusin="point(i)"
        @focusout="leave(i)"
      >
        <div :ref="(el) => { if (el) hosts[i] = el as HTMLElement; }" class="ms-tile-diagram" aria-hidden="true"></div>
        <a class="ms-tile-link" :href="withBase(tile.page)">
          <span class="ms-tile-name">{{ tile.name }}</span>
          <span class="ms-tile-title">{{ tile.title }}</span>
        </a>
      </li>
    </ul>
    <p class="ms-types-more"><a :href="withBase('/diagrams/other')">See all 31 diagram types</a></p>
  </section>
</template>
