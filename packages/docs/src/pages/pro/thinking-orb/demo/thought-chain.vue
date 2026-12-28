<docs lang="zh-CN">
在一次真实的 Agent 对话中演示 ThinkingOrb：用户提出行程需求后，Thought Chain 依次展示理解、检索、规划和回答阶段；ThinkingOrb 只替换正在执行节点的图标，完成后的节点恢复为成功状态，回答生成后不再显示动态状态。
</docs>

<docs lang="en-US">
An Agent conversation shows ThinkingOrb in context. A user asks for a trip plan while the Thought Chain moves through understanding, searching, planning and responding. ThinkingOrb replaces only the running node's icon. Finished nodes return to their success state, and the moving indicator disappears once the answer is ready.
</docs>

<script setup lang="ts">
import type { ThoughtChainItemType } from "@antdv-next/x";
import type { ThinkingOrbActivity } from "@antdv-next/x-pro";

import {
  CheckCircleTwoTone,
  ClockCircleOutlined,
  ReloadOutlined,
} from "@antdv-next/icons";
import { ThinkingOrb } from "@antdv-next/x-pro";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

interface AgentPhase {
  activity: ThinkingOrbActivity;
  description: string;
  key: string;
  title: string;
}

const question =
  "帮我安排杭州周末两日游，预算 2000 元，喜欢自然风景和本地小吃。";

const phases: AgentPhase[] = [
  {
    key: "understand",
    activity: "thinking",
    title: "理解出行需求",
    description: "杭州 · 2 天 · 预算 ¥2,000",
  },
  {
    key: "search",
    activity: "searching",
    title: "查询天气与开放信息",
    description: "西湖、灵隐寺、九溪烟树",
  },
  {
    key: "plan",
    activity: "solving",
    title: "规划路线与预算",
    description: "比较交通、步行距离与用餐时间",
  },
  {
    key: "respond",
    activity: "responding",
    title: "生成行程建议",
    description: "按西湖与山林两条路线整理",
  },
];

const currentIndex = ref(0);
const isComplete = ref(false);
const currentPhase = computed(() => phases[currentIndex.value]!);

let timer: ReturnType<typeof setTimeout> | undefined;

function clearTimer() {
  if (timer !== undefined) {
    clearTimeout(timer);
    timer = undefined;
  }
}

function scheduleNextPhase() {
  timer = setTimeout(() => {
    if (currentIndex.value < phases.length - 1) {
      currentIndex.value += 1;
      scheduleNextPhase();
      return;
    }

    isComplete.value = true;
    timer = undefined;
  }, 2200);
}

function replay() {
  clearTimer();
  currentIndex.value = 0;
  isComplete.value = false;
  scheduleNextPhase();
}

onMounted(replay);
onBeforeUnmount(clearTimer);

const items = computed<ThoughtChainItemType[]>(() =>
  phases.map((phase, index) => ({
    key: phase.key,
    title: phase.title,
    description: phase.description,
    status:
      isComplete.value || index < currentIndex.value
        ? "success"
        : index === currentIndex.value
          ? "loading"
          : undefined,
  })),
);
</script>

<template>
  <a-card
    :styles="{ body: { padding: 0 } }"
    :style="{ width: 'min(100%, 620px)' }"
  >
    <section class="agent-demo" aria-label="Agent 旅行规划对话">
      <header class="agent-demo__header">
        <div class="agent-demo__identity">
          <span class="agent-demo__presence" aria-hidden="true"></span>
          <strong>Travel Agent</strong>
          <span>杭州行程助手</span>
        </div>
        <a-button type="text" size="small" @click="replay">
          <template #icon><ReloadOutlined /></template>
          重新演示
        </a-button>
      </header>

      <div class="agent-demo__body">
        <ax-bubble
          class="agent-demo__question"
          :content="question"
          placement="end"
          variant="filled"
        />

        <div class="agent-demo__response">
          <div class="agent-demo__meta">
            <span>Antdv Agent</span>
            <span>{{ isComplete ? "已完成" : "正在处理" }}</span>
          </div>

          <ax-thought-chain :items="items">
            <template #iconRender="{ status, index }">
              <ThinkingOrb
                v-if="status === 'loading'"
                :activity="currentPhase.activity"
                size="inline"
                aria-hidden="true"
              />
              <CheckCircleTwoTone
                v-else-if="status === 'success'"
                two-tone-color="#52c41a"
              />
              <ClockCircleOutlined
                v-else
                :style="{ color: 'var(--ant-color-text-quaternary)' }"
                :aria-label="`第 ${index + 1} 步等待执行`"
              />
            </template>
          </ax-thought-chain>
        </div>

        <Transition name="agent-answer">
          <div v-if="isComplete" class="agent-demo__answer" aria-live="polite">
            <strong>杭州周末两日游</strong>
            <p>
              <span>第 1 天</span>
              杨公堤 → 茅家埠 → 苏堤看夕阳，午餐选本地杭帮菜，晚上逛武林夜市。
            </p>
            <p>
              <span>第 2 天</span>
              灵隐寺 → 九溪烟树 → 龙井村，返程前吃一碗片儿川。
            </p>
            <p class="agent-demo__budget">
              预计花费 ¥1,450：住宿 ¥650、餐饮 ¥450、交通 ¥150、门票 ¥200，保留
              ¥550 机动。
            </p>
          </div>
        </Transition>
      </div>
    </section>
  </a-card>
</template>

<style scoped>
.agent-demo {
  overflow: hidden;
}

.agent-demo__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 56px;
  padding: 8px 12px 8px 20px;
  border-bottom: 1px solid var(--ant-color-border-secondary);
  background: var(--ant-color-fill-quaternary);
}

.agent-demo__identity {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  align-items: center;
}

.agent-demo__identity > span:last-child {
  color: var(--ant-color-text-secondary);
  font-size: 12px;
}

.agent-demo__presence {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--ant-color-success);
  box-shadow: 0 0 0 3px var(--ant-color-success-bg);
}

.agent-demo__body {
  display: flex;
  min-height: 430px;
  padding: 20px;
  flex-direction: column;
  gap: 20px;
}

.agent-demo__question {
  max-width: 84%;
  margin-inline-start: auto;
}

.agent-demo__response {
  padding: 16px;
  border: 1px solid var(--ant-color-border-secondary);
  border-radius: 16px;
  background: var(--ant-color-bg-container);
}

.agent-demo__meta {
  display: flex;
  justify-content: space-between;
  margin-bottom: 14px;
  color: var(--ant-color-text-secondary);
  font-size: 12px;
}

.agent-demo__meta > span:first-child {
  color: var(--ant-color-text);
  font-weight: 600;
}

.agent-demo__answer {
  padding: 14px 16px;
  border: 1px solid var(--ant-color-primary-border);
  border-radius: 14px;
  background: var(--ant-color-primary-bg);
}

.agent-demo__answer > strong {
  display: block;
  margin-bottom: 8px;
  color: var(--ant-color-text-heading);
}

.agent-demo__answer p {
  margin: 6px 0 0;
  color: var(--ant-color-text-secondary);
  line-height: 1.65;
}

.agent-demo__answer p > span {
  margin-inline-end: 8px;
  color: var(--ant-color-text);
  font-weight: 600;
}

.agent-demo__answer .agent-demo__budget {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--ant-color-border-secondary);
  color: var(--ant-color-text);
}

.agent-answer-enter-active,
.agent-answer-leave-active {
  transition:
    opacity 0.24s ease,
    transform 0.24s ease;
}

.agent-answer-enter-from,
.agent-answer-leave-to {
  opacity: 0;
  transform: translateY(6px);
}

@media (max-width: 520px) {
  .agent-demo__header {
    padding-inline-start: 14px;
  }

  .agent-demo__body {
    padding: 14px;
  }

  .agent-demo__question {
    max-width: 92%;
  }

  .agent-demo__response {
    padding: 12px;
  }
}
</style>
