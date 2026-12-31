<script lang="ts">
import type { PropType, VNode } from "vue";

import { defineComponent } from "vue";

const VNodeRenderer = defineComponent({
  name: "XmdVNodeRenderer",
  props: {
    node: {
      type: Object as PropType<VNode>,
      required: true,
    },
  },
  setup(props) {
    return () => props.node;
  },
});

const areShallowRecordEqual = (
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): boolean => {
  if (a === b) return true;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (let i = 0; i < aKeys.length; i++) {
    const key = aKeys[i];
    if (a[key] !== b[key]) return false;
  }
  return true;
};
</script>

<script setup lang="ts">
import type { Component } from "vue";

import { computed, h, ref, shallowRef, watch } from "vue";

import type { XMarkdownProps } from "./interface";

import DebugPanel from "./components/DebugPanel.vue";
import Section from "./components/Section.vue";
import TailIndicator from "./components/TailIndicator.vue";
import {
  useHighlightFade,
  useHighlightFadeSupported,
} from "./composables/useHighlightFade";
import { useStreamingCore } from "./composables/useStreaming";
import { useTail } from "./composables/useTail";
import { useTypewriter } from "./composables/useTypewriter";
import { Parser } from "./core/Parser";
import { VueRenderer } from "./core/VueRenderer";
import { resolveStreaming } from "./utils/streaming";

// The debug panel renders next to the root, not inside it (upstream returns a
// fragment too), so the root's attrs are inherited explicitly below.
defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<XMarkdownProps>(), {
  content: "",
  components: () => ({}),
  streaming: undefined,
  config: () => ({ gfm: true }),
  debug: false,
  protectCustomTagNewlines: true,
  escapeRawHtml: false,
  cjkFriendly: true,
  openLinksInNewTab: true,
  paragraphTag: "p",
});

// `streaming={true|false}` expands to a frozen preset object, so everything
// downstream keyed on the resolved option keeps a stable identity.
const streamingResolved = computed(() => resolveStreaming(props.streaming));

const contentRef = computed(() => props.content || "");
const componentsRef = computed(() => props.components);

// The typewriter runs first so that what reaches the streaming cache is
// always a prefix of the previous value.
const typewriterRef = computed(() => streamingResolved.value?.typewriter);
const hasNextChunkRef = computed(() => !!streamingResolved.value?.hasNextChunk);
const pacedContent = useTypewriter(contentRef, typewriterRef, hasNextChunkRef);

// The parser is created before the streaming core because the section
// splitter borrows its marked instance: a `#` line only starts a section when
// the *renderer's* marked reads it as a new top-level block, so `config`
// (including extension plugins such as LaTeX) can never drift from the split.
const parser = shallowRef(
  new Parser({
    openLinksInNewTab: props.openLinksInNewTab,
    paragraphTag: props.paragraphTag,
    protectCustomTags: props.protectCustomTagNewlines,
    escapeRawHtml: props.escapeRawHtml,
    cjkFriendly: props.cjkFriendly,
    config: props.config,
    components: props.components,
  }),
);

// An empty output renders nothing at all (no root wrapper, no debug panel),
// matching upstream's early `if (!output) return null`; the template guards
// both with `v-if="processedContent"`.
const { output: processedContent, sections } = useStreamingCore(
  pacedContent,
  streamingResolved,
  componentsRef,
  markdown => parser.value.lex(markdown),
);
const { tailContent, tailComponent, showTail } = useTail(streamingResolved);

const animationConfig = computed(
  () => streamingResolved.value?.animationConfig,
);
const markdownRoot = ref<HTMLElement | null>(null);
// `engine: 'highlight'` fades text in on the root without touching the DOM;
// where the API is missing (or broke at runtime) the DOM fade takes over.
const highlightFadeSupported = useHighlightFadeSupported();
const highlightFade = computed(
  () =>
    (streamingResolved.value?.enableAnimation ?? true) &&
    animationConfig.value?.engine === "highlight" &&
    highlightFadeSupported.value,
);
// The DOM engine re-wraps text that is already on screen when the markdown
// structure changes, restarting its fade, so it stands down while the
// highlight engine runs.
const domAnimation = computed(
  () =>
    (streamingResolved.value?.enableAnimation ?? true) && !highlightFade.value,
);
useHighlightFade(
  markdownRoot,
  computed(() => !!processedContent.value),
  highlightFade,
  hasNextChunkRef,
  computed(() => animationConfig.value?.fadeDuration ?? 200),
);

// One stable bridge component: its render reads the current tail config, so
// the `xmd-tail` node is patched in place when the tail content or component
// changes. Creating the bridge inside the `mergedComponents` computed would
// produce a fresh component type per recompute — and Vue remounts on type
// identity change — remounting the tail on every chunk for callers with an
// inline `:components` literal.
const TailBridge = defineComponent({
  name: "XmdTailBridge",
  setup() {
    return () =>
      h(tailComponent.value || TailIndicator, {
        content: tailContent.value ?? undefined,
      });
  },
});

// Keep `"xmd-tail": TailBridge` registered unconditionally (unless the caller
// explicitly provides a custom `"xmd-tail"` component while tail is off):
// toggling `showTail` on stream start/end then leaves `mergedComponents`
// unchanged instead of bumping `optionsVersion` and re-rendering all completed
// incremental sections. `<xmd-tail>` itself is only emitted when `injectTail`
// is true (already scoped to the last section).
const mergedComponents = computed<Record<string, Component>>(() => {
  const baseComponents = props.components;
  if (baseComponents?.["xmd-tail"] && !showTail.value) {
    return { ...baseComponents };
  }
  return {
    ...baseComponents,
    "xmd-tail": TailBridge,
  };
});

let lastSyncedComponents: Record<string, Component> = mergedComponents.value;

const renderer = shallowRef(
  new VueRenderer({
    components: lastSyncedComponents,
    componentsProps: props.componentsProps,
    enableAnimation: domAnimation.value,
    animateInsideComponents:
      streamingResolved.value?.animateInsideComponents ?? false,
    animationConfig: streamingResolved.value?.animationConfig,
  }),
);

const optionsVersion = ref(0);

const bumpOptionsVersion = () => {
  optionsVersion.value += 1;
};

const htmlOutput = computed(() => {
  void optionsVersion.value;
  // Sections are parsed one by one inside the Section components; the
  // whole-document parse is skipped while they are active.
  if (sections.value) {
    return "";
  }
  return parser.value.parse(processedContent.value, {
    injectTail: showTail.value,
  });
});

const vNode = computed(() => {
  void optionsVersion.value;
  return renderer.value.render(htmlOutput.value);
});

watch(
  () => [
    props.openLinksInNewTab,
    props.paragraphTag,
    props.protectCustomTagNewlines,
    props.escapeRawHtml,
    props.cjkFriendly,
  ],
  () => {
    parser.value.setOptions({
      openLinksInNewTab: props.openLinksInNewTab,
      paragraphTag: props.paragraphTag,
      protectCustomTags: props.protectCustomTagNewlines,
      escapeRawHtml: props.escapeRawHtml,
      cjkFriendly: props.cjkFriendly,
    });
    bumpOptionsVersion();
  },
);

watch(
  () => props.config,
  newConfig => {
    parser.value.setOptions({
      config: newConfig,
    });
    bumpOptionsVersion();
  },
  { deep: true },
);

watch(mergedComponents, newComponents => {
  if (areShallowRecordEqual(lastSyncedComponents, newComponents)) {
    return;
  }
  lastSyncedComponents = newComponents;
  renderer.value.setOptions({
    components: newComponents,
  });
  bumpOptionsVersion();
});

watch(
  () => props.componentsProps,
  newComponentsProps => {
    renderer.value.setOptions({
      componentsProps: newComponentsProps,
    });
    bumpOptionsVersion();
  },
  { deep: true },
);

// The renderer only reads the DOM-fade switch (which stands down while the
// highlight engine runs), animateInsideComponents and the animationConfig
// fields from `streaming`, so watch those scalars rather than the objects: an
// inline `:streaming="{ hasNextChunk, animationConfig: { ... } }"` literal (the
// documented usage) must not rebuild the renderer options — and with it every
// memoised section — per parent render. Watching the fields also picks up
// in-place mutation of a reactive animationConfig.
watch(
  [
    () => domAnimation.value,
    () => streamingResolved.value?.animateInsideComponents,
    () => streamingResolved.value?.animationConfig?.fadeDuration,
    () => streamingResolved.value?.animationConfig?.easing,
    () => streamingResolved.value?.animationConfig?.splitBy,
    () => streamingResolved.value?.animationConfig?.delimiters?.join("\u0000"),
    () => streamingResolved.value?.animationConfig?.maxSentenceChars,
  ],
  () => {
    const animationConfig = streamingResolved.value?.animationConfig;
    renderer.value.setOptions({
      enableAnimation: domAnimation.value,
      animateInsideComponents:
        streamingResolved.value?.animateInsideComponents ?? false,
      animationConfig: animationConfig ? { ...animationConfig } : undefined,
    });
    bumpOptionsVersion();
  },
);
</script>

<template>
  <div
    v-if="processedContent"
    ref="markdownRoot"
    v-bind="$attrs"
    :class="['x-markdown', className]"
    :style="style"
  >
    <template v-if="sections">
      <Section
        v-for="(section, index) in sections"
        :key="index"
        :content="section"
        :parser="parser"
        :renderer="renderer"
        :inject-tail="!!showTail && index === sections.length - 1"
        :options-version="optionsVersion"
      />
    </template>
    <VNodeRenderer v-else :node="vNode" />
  </div>
  <!--
    Outside the root, as upstream renders it: the highlight engine diffs the
    root's whole text, so inside it the panel's labels would fade in and every
    FPS/memory update would repaint over the following labels.
  -->
  <DebugPanel v-if="processedContent && debug" />
</template>
