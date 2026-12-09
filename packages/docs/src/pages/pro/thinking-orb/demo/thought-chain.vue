<docs lang="zh-CN">
把思考过程（Thought Chain）中进行中节点的行首图标替换成 ThinkingOrb：通过 `#iconRender` 插槽在 `loading` 节点渲染当前 Activity，节点本身的状态、颜色与文案保持不变；已完成的节点继续显示自己的状态图标。
</docs>

<docs lang="en-US">
Replace the leading icon of the running Thought Chain node with ThinkingOrb. The `#iconRender` slot renders the current activity for `loading` nodes while the node keeps its own status, color and text; finished nodes keep their status icons.
</docs>

<script setup lang="ts">
import type { ThoughtChainItemType } from "@antdv-next/x";

import { CheckCircleTwoTone } from "@antdv-next/icons";
import { ThinkingOrb } from "@antdv-next/x-pro";
import { computed, onBeforeUnmount, ref } from "vue";

const steps = [
  { activity: "thinking", title: "正在思考", description: "分析问题与约束" },
  {
    activity: "searching",
    title: "正在检索",
    description: "在知识库中查找资料",
  },
  { activity: "working", title: "正在执行", description: "调用工具并处理结果" },
  { activity: "responding", title: "正在生成", description: "组织并输出回答" },
] as const;

const step = ref(0);
const current = computed(() => steps[step.value]!);

const timer = setInterval(() => {
  step.value = (step.value + 1) % steps.length;
}, 2200);
onBeforeUnmount(() => clearInterval(timer));

const items = computed<ThoughtChainItemType[]>(() => [
  {
    key: "context",
    title: "读取上下文",
    description: "status: success",
    status: "success",
  },
  {
    key: "running",
    title: current.value.title,
    description: current.value.description,
    status: "loading",
  },
]);
</script>

<template>
  <ax-thought-chain :items="items">
    <template #iconRender="{ status, index }">
      <ThinkingOrb
        v-if="status === 'loading'"
        :activity="current.activity"
        size="inline"
        aria-hidden="true"
      />
      <CheckCircleTwoTone
        v-else-if="status === 'success'"
        two-tone-color="#52c41a"
      />
      <span v-else>{{ index + 1 }}</span>
    </template>
  </ax-thought-chain>
</template>
