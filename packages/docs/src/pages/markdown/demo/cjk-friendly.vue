<script setup lang="ts">
import { XMarkdown } from "@antdv-next/x-markdown";
import { Flex, Switch, Typography, theme } from "antdv-next";
import { computed, ref } from "vue";

const { Text } = Typography;
const { theme: currentTheme } = theme.useToken();
const isDark = computed(() => currentTheme.value.id === 1);
const markdownClass = computed(() =>
  isDark.value ? "x-markdown-dark" : "x-markdown-light",
);

const cjkFriendly = ref(true);

const markdown = `
1. **步骤一：**安装依赖，**注意（必读）**版本要求
2. 参见**[文档](https://x.antdv-next.com)**获取更多说明
3. 日本語の**「強調」**です，~~已废弃。~~请改用新接口
`;
</script>

<template>
  <Flex vertical :gap="16">
    <Flex align="center" :gap="8">
      <Switch v-model:checked="cjkFriendly" size="small" />
      <Text code>cjkFriendly</Text>
    </Flex>
    <XMarkdown
      :class-name="markdownClass"
      :content="markdown"
      :cjk-friendly="cjkFriendly"
    />
  </Flex>
</template>

<docs lang="zh-CN">
`**重点：**请注意` 这类紧跟中日韩文字的加粗、斜体、删除线默认生效，可切换 `cjkFriendly` 对比 marked 默认规则。
</docs>

<docs lang="en-US">
Bold, italic, and strikethrough work right next to CJK text by default (e.g. `**重点：**请注意`); toggle `cjkFriendly` to compare with marked's default emphasis rules.
</docs>
