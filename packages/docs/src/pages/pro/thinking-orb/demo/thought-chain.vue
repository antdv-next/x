<docs lang="zh-CN">
作为 Thought Chain `loading` 节点的行内图标：进行中的节点用对应 Activity 表达在做什么，完成的节点仍用 Thought Chain 自带的终态图标。
</docs>

<docs lang="en-US">
As the inline icon of a Thought Chain `loading` node: the running node shows what it is doing through an activity, while finished nodes keep Thought Chain's own terminal icons.
</docs>

<script setup lang="ts">
import { ThinkingOrb } from "@antdv-next/x-pro";
import { h } from "vue";

const items = [
  { key: "plan", title: "Plan the answer", status: "success" as const },
  {
    key: "search",
    title: "Search the knowledge base",
    description: "12 documents scanned",
    status: "loading" as const,
    icon: h(ThinkingOrb, {
      activity: "searching",
      size: "inline",
      "aria-hidden": "true",
    }),
  },
  {
    key: "tool",
    title: "Call the pricing tool",
    status: "loading" as const,
    icon: h(ThinkingOrb, {
      activity: "working",
      size: "inline",
      "aria-hidden": "true",
    }),
  },
];
</script>

<template>
  <ax-thought-chain :items="items" />
</template>
