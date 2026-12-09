<docs lang="zh-CN">
`inline`（20px）与 `avatar`（64px）两档预设，也可以直接传像素数。点数按 `clamp(round(size × 4 × density), 24, 320)` 随尺寸与密度变化（默认密度 1 时，20px 约 80 个点、64px 约 256 个点），点半径次线性缩放且不小于 0.45px，而不是把大图等比缩小；小于 36px 时不画连线，20px 只保证球体轮廓与运动方向可辨，七种 Activity 的完整区分需要 40px 及以上。
</docs>

<docs lang="en-US">
Two presets, `inline` (20px) and `avatar` (64px), or any pixel size. The dot count follows `clamp(round(size × 4 × density), 24, 320)` (about 80 dots at 20px and 256 at 64px at the default density 1) and dot radii scale sub-linearly with a 0.45px floor, instead of scaling one image down; below 36px no links are drawn, and at 20px it keeps the outline and direction of motion readable, while telling all seven activities apart needs 40px or more.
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
