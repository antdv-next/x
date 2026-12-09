<docs lang="zh-CN">
颜色跟随最近的 `XProProvider` / `ConfigProvider`：切换暗色算法即自动换色，也可以通过组件 Token `dotColor`、`activeColor` 定制。
</docs>

<docs lang="en-US">
Colors follow the nearest `XProProvider` / `ConfigProvider`: switching to the dark algorithm recolors the orb automatically, and the `dotColor` / `activeColor` component tokens customize it.
</docs>

<script setup lang="ts">
import { ThinkingOrb, XProProvider } from "@antdv-next/x-pro";
import { theme } from "antdv-next";
import { computed, ref } from "vue";

const dark = ref(true);
const custom = ref(false);

const themeConfig = computed(() => ({
  algorithm: dark.value ? theme.darkAlgorithm : theme.defaultAlgorithm,
  components: custom.value
    ? { ThinkingOrb: { activeColor: "#13c2c2", dotColor: "#8c8c8c" } }
    : undefined,
}));
</script>

<template>
  <a-flex vertical gap="middle">
    <a-space>
      <a-switch
        v-model:checked="dark"
        checked-children="Dark"
        un-checked-children="Light"
      />
      <a-checkbox v-model:checked="custom">Custom tokens</a-checkbox>
    </a-space>
    <XProProvider :theme="themeConfig">
      <a-card :style="{ maxWidth: '360px' }">
        <a-flex align="center" gap="middle">
          <ThinkingOrb activity="connecting" />
          <ThinkingOrb activity="working" />
          <ThinkingOrb activity="responding" size="inline" />
        </a-flex>
      </a-card>
    </XProProvider>
  </a-flex>
</template>
