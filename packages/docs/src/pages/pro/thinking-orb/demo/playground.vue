<docs lang="zh-CN">
一个精简的 playground：组合 Activity、尺寸、速度、点阵密度与两种颜色。颜色只作用于当前实例，不改动全局 Token。
</docs>

<docs lang="en-US">
A compact playground: combine activity, size, speed, lattice density and the two colors. The colors apply to this instance only and do not change global tokens.
</docs>

<script setup lang="ts">
import type { ThinkingOrbActivity } from "@antdv-next/x-pro";

import { ThinkingOrb } from "@antdv-next/x-pro";
import { reactive } from "vue";

const activities: ThinkingOrbActivity[] = [
  "thinking",
  "searching",
  "solving",
  "working",
  "connecting",
  "listening",
  "responding",
];

interface PlaygroundState {
  activity: ThinkingOrbActivity;
  size: number;
  speed: number;
  density: number;
  dotColor: string;
  activeColor: string;
  paused: boolean;
}

const defaults: PlaygroundState = {
  activity: "thinking",
  size: 80,
  speed: 1,
  density: 1,
  dotColor: "#8c8c8c",
  activeColor: "#1677ff",
  paused: false,
};

const state = reactive<PlaygroundState>({ ...defaults });
const reset = () => Object.assign(state, defaults);
// ColorPicker 回调可能给字符串，也可能给 Color 实例；组件只接受字符串。
const setColor = (
  key: "dotColor" | "activeColor",
  value: string | { toHexString: () => string },
) => {
  state[key] = typeof value === "string" ? value : value.toHexString();
};
</script>

<template>
  <a-flex wrap align="flex-start" gap="large">
    <a-flex
      vertical
      align="center"
      justify="center"
      :style="{ width: '200px', minHeight: '180px' }"
    >
      <ThinkingOrb
        :activity="state.activity"
        :size="state.size"
        :speed="state.speed"
        :density="state.density"
        :dot-color="state.dotColor"
        :active-color="state.activeColor"
        :paused="state.paused"
        aria-hidden="true"
      />
      <a-typography-text type="secondary">{{
        state.activity
      }}</a-typography-text>
    </a-flex>

    <a-flex vertical gap="small" :style="{ width: '320px' }">
      <a-flex align="center" gap="small">
        <span :style="{ width: '64px' }">activity</span>
        <a-select
          v-model:value="state.activity"
          :options="activities.map(value => ({ value, label: value }))"
          :style="{ flex: 1 }"
        />
      </a-flex>
      <a-flex align="center" gap="small">
        <span :style="{ width: '64px' }">size</span>
        <a-slider
          v-model:value="state.size"
          :min="20"
          :max="160"
          :step="4"
          :style="{ flex: 1 }"
        />
        <span :style="{ width: '48px', textAlign: 'right' }">
          {{ state.size }}px
        </span>
      </a-flex>
      <a-flex align="center" gap="small">
        <span :style="{ width: '64px' }">speed</span>
        <a-slider
          v-model:value="state.speed"
          :min="0.25"
          :max="4"
          :step="0.25"
          :style="{ flex: 1 }"
        />
        <span :style="{ width: '48px', textAlign: 'right' }">
          {{ state.speed }}×
        </span>
      </a-flex>
      <a-flex align="center" gap="small">
        <span :style="{ width: '64px' }">density</span>
        <a-slider
          v-model:value="state.density"
          :min="0.5"
          :max="2"
          :step="0.1"
          :style="{ flex: 1 }"
        />
        <span :style="{ width: '48px', textAlign: 'right' }">
          {{ state.density.toFixed(1) }}×
        </span>
      </a-flex>
      <a-flex align="center" gap="small">
        <span :style="{ width: '64px' }">dotColor</span>
        <a-color-picker
          :value="state.dotColor"
          size="small"
          @change="value => setColor('dotColor', value)"
        />
        <span>activeColor</span>
        <a-color-picker
          :value="state.activeColor"
          size="small"
          @change="value => setColor('activeColor', value)"
        />
      </a-flex>
      <a-flex align="center" gap="small">
        <span :style="{ width: '64px' }">paused</span>
        <a-switch v-model:checked="state.paused" size="small" />
        <a-button size="small" :style="{ marginLeft: 'auto' }" @click="reset">
          Reset
        </a-button>
      </a-flex>
    </a-flex>
  </a-flex>
</template>
