<docs lang="zh-CN">
在消息气泡中表达流式生成：生成前用 `thinking`，开始输出后切到 `responding`，结束后移除或换成终态头像。
</docs>

<docs lang="en-US">
Streaming in a chat bubble: `thinking` before the first token, `responding` while text streams in, then remove the orb or swap in a terminal avatar when it finishes.
</docs>

<script setup lang="ts">
import type { ThinkingOrbActivity } from "@antdv-next/x-pro";

import { ThinkingOrb } from "@antdv-next/x-pro";
import { onBeforeUnmount, ref } from "vue";

const fullText =
  "ThinkingOrb keeps one stable silhouette while the signal inside it changes, so the user can tell at a glance whether the agent is still thinking or already answering.";

const text = ref("");
const activity = ref<ThinkingOrbActivity | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;

function stop() {
  if (timer) {
    clearTimeout(timer);
    timer = undefined;
  }
}

function start() {
  stop();
  text.value = "";
  activity.value = "thinking";
  timer = setTimeout(function stream() {
    activity.value = "responding";
    text.value = fullText.slice(0, text.value.length + 4);
    if (text.value.length < fullText.length) {
      timer = setTimeout(stream, 60);
    } else {
      activity.value = null;
    }
  }, 1600);
}

start();
onBeforeUnmount(stop);
</script>

<template>
  <a-flex vertical gap="middle">
    <ax-bubble :content="text || '…'">
      <template #avatar>
        <ThinkingOrb v-if="activity" :activity="activity" :size="32" />
        <a-avatar v-else size="small">AI</a-avatar>
      </template>
    </ax-bubble>
    <div>
      <a-button size="small" @click="start">Replay</a-button>
    </div>
  </a-flex>
</template>
