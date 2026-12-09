<docs lang="zh-CN">
七种 Activity：同一颗只由点构成的点阵球，只改变点阵内部亮区的迁移方式与点的径向运动。每种状态靠球面上的形态区分，而不是靠颜色。
</docs>

<docs lang="en-US">
The seven activities share one sphere made only of dots; only the way bright regions move through the lattice and how dots move radially changes. Each state is told apart by its shape on the sphere, not by its color.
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
