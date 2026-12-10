<script setup lang="ts">
// Slidev turns a ```mermaid block into this component. A component of the project with the name of
// a built-in one replaces it, so the blocks of the slides stay ordinary Mermaid.
//
// Slidev's own Mermaid.vue puts the drawing into a shadow root, where mermaid-stepper cannot find
// the element that holds it, and it loads Mermaid as a module, so `window.mermaid` does not exist
// for the <script> build. This one draws into an ordinary element and passes install() the same
// build of Mermaid that Slidev bundles (`mermaid/dist/mermaid.esm.mjs`). `mermaid-stepper/mermaid`,
// which imports 'mermaid', does not load in Slidev's dev server (dayjs has no default export there).
import { useSlideContext } from '@slidev/client'
import lz from 'lz-string'
import mermaid from 'mermaid/dist/mermaid.esm.mjs'
import { get, install, parse } from 'mermaid-stepper'
import { onMounted, onUnmounted, ref, watch } from 'vue'

// codeLz is the source of the block; `clicks` and `scale` come from {clicks: true, scale: 0.6}.
const props = defineProps<{ codeLz: string, scale?: number, theme?: string, clicks?: boolean }>()

install(mermaid)

const id = `ms-${Math.random().toString(36).slice(2, 10)}`
const host = ref<HTMLElement>()
const error = ref<string | null>(null)
const { $clicksContext: clicks } = useSlideContext()
const stops: Array<() => void> = []

onMounted(async () => {
  try {
    const code = lz.decompressFromBase64(props.codeLz)
    // With `clicks`, tell Slidev how many clicks the slide needs, before anything is drawn.
    let range: any = null
    const total = parse(code).script?.steps.length ?? 0
    if (props.clicks && total > 0) {
      range = clicks.calculateSince('+1', total)
      if (range) {
        clicks.register(id, range)
        stops.push(() => clicks.unregister(id))
      }
    }
    mermaid.initialize({ startOnLoad: false, theme: props.theme ?? 'default' })
    const { svg, bindFunctions } = await mermaid.render(id, code)
    host.value!.innerHTML = svg
    bindFunctions?.(host.value!) // this puts the player on the diagram
    const player = get(host.value!)
    // Click n shows step n; before the first click the diagram is as it starts.
    if (player && range) stops.push(watch(range.currentOffset, (offset: number) => player.goto(Math.max(0, offset + 1)), { immediate: true }))
    if (props.scale) host.value!.style.cssText = `width:${props.scale * 100}%;margin:0 auto`
  } catch (e) {
    error.value = String(e)
    console.warn(e)
  }
})
onUnmounted(() => stops.forEach((stop) => stop()))
</script>

<template>
  <pre v-if="error">{{ error }}</pre>
  <div v-else ref="host" class="mermaid-stepper-host" />
</template>
