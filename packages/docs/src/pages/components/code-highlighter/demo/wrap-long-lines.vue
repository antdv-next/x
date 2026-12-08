<script setup lang="ts">
import { ref } from "vue";

const code = `const message = { id: "msg-1", role: "assistant", content: "A long single line never arrives as one silent block.", createdAt: Date.now() };
const answer = "a short line stays a single row";`;

const wrapLongLines = ref(true);
</script>

<template>
  <div style="margin-bottom: 16px">
    <label style="display: flex; align-items: center; gap: 6px">
      <input v-model="wrapLongLines" type="checkbox" />
      自动换行
    </label>
  </div>
  <ax-code-highlighter
    :content="code"
    language="typescript"
    :show-line-numbers="false"
    :wrap-long-lines="wrapLongLines"
  />
</template>

<docs lang="zh-CN">
通过 `wrapLongLines` 让长行软换行，不再出现横向滚动。它与行号列互斥：行号列每个逻辑行占一个固定高度的格子，无法跟随软换行，所以 `wrapLongLines` 为 `true` 时不渲染行号（本示例因此关闭了 `showLineNumbers`）。
</docs>

<docs lang="en-US">
`wrapLongLines` soft-wraps long lines instead of scrolling horizontally. It is mutually exclusive with the line-number gutter: the gutter holds one fixed-height row per logical line and cannot follow a wrapped line, so no gutter is rendered while it is on (this example turns `showLineNumbers` off for that reason).
</docs>
