<script setup lang="ts">
// The way in for AI agents, in the first screen of the home page: the address of the MCP server, the line that adds it
// to Claude Code, the lines that install the skill, and the page that explains them. The text of the lines is plain
// text in the page, so an agent that reads the page gets it too; the buttons only copy it. The same lines are in the
// README, and a test keeps both equal to what the server and the plugin really are.
import { ref } from 'vue';

const MCP_URL = 'https://mermaid-stepper.koeda.me/mcp';
const MCP_ADD = `claude mcp add --transport http mermaid-stepper ${MCP_URL}`;
const SKILL_ADD = 'claude plugin marketplace add koedame/mermaid-stepper\nclaude plugin install mermaid-stepper@mermaid-stepper';

const copied = ref<'mcp' | 'skill' | 'failed' | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;

async function copy(which: 'mcp' | 'skill', text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    copied.value = which;
  } catch {
    copied.value = 'failed';
  }
  clearTimeout(timer);
  timer = setTimeout(() => (copied.value = null), 2500);
}
</script>

<template>
  <section class="ms-agents" aria-labelledby="ms-agents-title">
    <div class="ms-agents-head">
      <h2 id="ms-agents-title" class="ms-agents-title">For AI agents</h2>
      <p class="ms-agents-lead">A read-only MCP server (no sign-in) and the skill: read the documentation and check a script from your agent.</p>
      <a class="ms-agents-more" href="/reference/ai-agents">More for AI agents</a>
    </div>
    <div class="ms-agents-rows">
    <div class="ms-agents-row">
      <span class="ms-agents-label">MCP server <code>{{ MCP_URL }}</code></span>
      <pre class="ms-agents-code"><code>{{ MCP_ADD }}</code></pre>
      <button type="button" class="ms-agents-copy" @click="copy('mcp', MCP_ADD)">{{ copied === 'mcp' ? 'Copied' : 'Copy' }}<span class="ms-visually-hidden"> the line that adds the MCP server</span></button>
    </div>
    <div class="ms-agents-row">
      <span class="ms-agents-label">Skill for Claude Code</span>
      <pre class="ms-agents-code"><code>{{ SKILL_ADD }}</code></pre>
      <button type="button" class="ms-agents-copy" @click="copy('skill', SKILL_ADD)">{{ copied === 'skill' ? 'Copied' : 'Copy' }}<span class="ms-visually-hidden"> the lines that install the skill</span></button>
    </div>
    </div>
    <p v-if="copied === 'failed'" class="ms-agents-failed" role="status">The text could not be copied: select it by hand.</p>
  </section>
</template>
