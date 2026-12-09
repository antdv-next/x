<docs lang="zh-CN">
七种 Activity：同一套节点、中心核与骨架圆，只改变信号的流动方式。每种状态靠形态区分，而不是靠颜色。
</docs>

<docs lang="en-US">
The seven activities share one set of nodes, a core and a skeleton ring; only the way the signal moves changes. Each state is told apart by its shape, not by its color.
</docs>

<script setup lang="ts">
import type { ThinkingOrbActivity } from "@antdv-next/x-pro";

import { ThinkingOrb } from "@antdv-next/x-pro";

const activities: ThinkingOrbActivity[] = [
  "thinking",
  "searching",
  "solving",
  "working",
  "connecting",
  "listening",
  "responding",
];
</script>

<template>
  <a-flex wrap gap="large">
    <a-flex
      v-for="activity in activities"
      :key="activity"
      vertical
      align="center"
      gap="small"
      :style="{ width: '88px' }"
    >
      <ThinkingOrb :activity="activity" aria-hidden="true" />
      <a-typography-text type="secondary">{{ activity }}</a-typography-text>
    </a-flex>
  </a-flex>
</template>
