<docs lang="zh-CN">
`paused` 冻结在当前 Activity 的代表帧，不改变状态语义；`speed` 是动画速度倍率，限制在 0.25–4。
</docs>

<docs lang="en-US">
`paused` freezes the orb on the current activity's representative frame without changing what it means; `speed` multiplies the animation speed and is clamped to 0.25–4.
</docs>

<script setup lang="ts">
import { ThinkingOrb } from "@antdv-next/x-pro";
import { ref } from "vue";

const paused = ref(false);
const speed = ref(1);
</script>

<template>
  <a-flex vertical gap="middle">
    <a-space wrap>
      <a-switch
        v-model:checked="paused"
        checked-children="Paused"
        un-checked-children="Running"
      />
      <span>Speed</span>
      <a-slider
        v-model:value="speed"
        :min="0.25"
        :max="4"
        :step="0.25"
        :style="{ width: '160px' }"
      />
      <span>{{ speed }}×</span>
    </a-space>
    <a-flex align="center" gap="large">
      <ThinkingOrb activity="solving" :paused="paused" :speed="speed" />
      <ThinkingOrb activity="listening" :paused="paused" :speed="speed" />
    </a-flex>
  </a-flex>
</template>
