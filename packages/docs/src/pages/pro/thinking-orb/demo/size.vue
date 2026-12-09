<docs lang="zh-CN">
`inline`（20px）与 `avatar`（64px）两档预设，也可以直接传像素数。小于 36px 时自动换用节点更少、更大的精简几何，而不是把大图等比缩小。
</docs>

<docs lang="en-US">
Two presets, `inline` (20px) and `avatar` (64px), or any pixel size. Below 36px the orb switches to a compact geometry with fewer, larger nodes instead of scaling the full one down.
</docs>

<script setup lang="ts">
import type { ThinkingOrbActivity } from "@antdv-next/x-pro";

import { ThinkingOrb } from "@antdv-next/x-pro";
import { ref } from "vue";

const activity = ref<ThinkingOrbActivity>("searching");
const options = [
  "thinking",
  "searching",
  "solving",
  "working",
  "connecting",
  "listening",
  "responding",
].map(value => ({ label: value, value }));
</script>

<template>
  <a-flex vertical gap="middle">
    <a-segmented v-model:value="activity" :options="options" />
    <a-flex align="center" gap="large">
      <ThinkingOrb :activity="activity" size="inline" />
      <ThinkingOrb :activity="activity" :size="32" />
      <ThinkingOrb :activity="activity" size="avatar" />
      <ThinkingOrb :activity="activity" :size="96" />
    </a-flex>
    <a-typography-text>
      <ThinkingOrb :activity="activity" size="inline" aria-hidden="true" />
      Inline with text: the agent is {{ activity }}…
    </a-typography-text>
  </a-flex>
</template>
