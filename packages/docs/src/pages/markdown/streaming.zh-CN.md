---
title: 流式渲染
order: 4
---

处理 **LLM 流式返回的 Markdown**：语法补全和缓存、动画以及尾缀。

## 代码演示 {#examples}

<demo src="./demo/streaming-preset.vue" description="左边不做流式处理，右边 :streaming=&quot;isStreaming&quot;。用 slow 档看差别">流式预设对比</demo>
<demo src="./demo/streaming-format.vue">语法处理</demo>
<demo src="./demo/streaming-animation.vue">渲染控制</demo>

## API

### streaming

`streaming` 接受布尔值或对象。传布尔值即预设：`true` 表示流式进行中，等同 `hasNextChunk: true` 并打开 `incremental`、`incompleteMarkdown: 'complete'`、`typewriter`；`false` 表示流已结束，按最终内容渲染。把应用里现成的 `isStreaming` 直接传进来即可：`<XMarkdown :content="content" :streaming="isStreaming" />`。传对象则逐项控制，对象形式的行为和默认值没有变化。

| 参数                           | 说明                                                                                                                                                                                                                                                                                        | 类型                                                                   | 默认值                                         |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------- |
| hasNextChunk                   | 是否还有后续 chunk                                                                                                                                                                                                                                                                          | `boolean`                                                              | `false`                                        |
| incremental                    | 按标题切段，每个 chunk 只重新解析、渲染正在增长的最后一段。传对象可设置 `minSectionChars`（短于该长度的段并入下一段）和 `keepSectionsOnEnd`（默认 `true`：流结束后各段保持不变、已挂载的自定义组件不重新挂载；`false`：流结束时回到整篇一次性渲染，用了带全局状态的 marked 扩展时请关掉）   | `boolean \| { minSectionChars?: number; keepSectionsOnEnd?: boolean }` | `false`                                        |
| incompleteMarkdown             | 未写完的语法如何显示：`placeholder` 扣住或显示占位组件；`complete` 把写到一半的强调、行内代码、链接文字、列表项当作完整文本立刻显示                                                                                                                                                         | `'placeholder' \| 'complete'`                                          | `'placeholder'`                                |
| incompleteMarkdownComponentMap | 未完成语法的组件映射，对某个语法显式配置后以占位组件为准                                                                                                                                                                                                                                    | `Partial<Record<Exclude<StreamCacheTokenType, 'text'>, string>>`       | `{}`                                           |
| typewriter                     | 打字机效果：新到的内容按 chunk 节奏匀速放出，而不是整块出现                                                                                                                                                                                                                                 | `boolean \| TypewriterConfig`                                          | `false`                                        |
| enableAnimation                | 是否启用淡入动画                                                                                                                                                                                                                                                                            | `boolean`                                                              | `true`                                         |
| animationConfig                | 动画参数                                                                                                                                                                                                                                                                                    | `AnimationConfig`                                                      | `{ fadeDuration: 200, easing: 'ease-in-out' }` |
| animateInsideComponents        | `enableAnimation` 时，自定义组件（`components`）内部的文字是否也淡入。开启后这些组件默认插槽中的文字会变为 `AnimationText` 组件节点，直接读取插槽文本（如 `slots.default()[0].children`）的组件需自行处理；`code` 组件内的文字始终保持字符串，CodeHighlighter、Mermaid 等代码块渲染不受影响 | `boolean`                                                              | `false`                                        |
| tail                           | 是否启用尾部指示器                                                                                                                                                                                                                                                                          | `boolean \| TailConfig`                                                | `false`                                        |

> `incremental` 只在顶格 ATX 标题前切分，且该行必须被**渲染器所用的同一个 marked 实例**判定为新的顶层块：切分器用相同的 `config`（含扩展插件）对当前段做一次 lex，而不是自己复刻块级语法，因此不会在围栏代码、HTML 块、列表、引用块或缩进代码内部切分。浏览器与 DOMPurify 会重新解释的原始块（`<pre>`、注释、`<?`、`<!`、`<![CDATA[`）以及 `$$` / `\[` 公式在闭合前不参与切分。**「没有切分」都是有意为之**：拒绝切分只会少复用一段，而多切一段会改变渲染结果。文档里出现链接引用定义或脚注定义、或自定义组件标签跨越切点时不切分。`$$` 公式的块规则以自带的 Latex 插件为准（插件需要闭合定界符才能识别该块，无法从前缀判断），若渲染时未注册该插件，`$$` 包裹的内容只是普通 Markdown，此类内容包住代码围栏时请关闭 `incremental`。各段渲染在同一个根节点里，DOM 与整篇一次渲染完全一致。

### TypewriterConfig

| 属性             | 说明                                                                                                                              | 类型                   | 默认值                                    |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ----------------------------------------- |
| unit             | 放出单位。`char` 逐字；`sentence` 攒到分隔符一起放出（围栏代码、行内代码里的分隔符不算，换行总是分隔符）                          | `'char' \| 'sentence'` | `'char'`                                  |
| delimiters       | 句子分隔符                                                                                                                        | `string[]`             | `['。', '！', '？', '.', '!', '?', '\n']` |
| minCps           | 最低速度（字/秒），速度随 chunk 到达节奏自适应                                                                                    | `number`               | `24`                                      |
| maxCps           | 最高速度（字/秒）                                                                                                                 | `number`               | `3000`                                    |
| pauseMs          | `unit` 为 `char` 时放出分隔符后的停顿（毫秒）                                                                                     | `number`               | `0`                                       |
| maxSentenceChars | `unit` 为 `sentence` 时，自上一个分隔符起最多攒多少个字符；超过后退回逐字放出直到下一个分隔符，防止长 URL、单行 JSON 长时间不显示 | `number`               | `120`                                     |

> 放出的永远是 `content` 的前缀，且不会切在一个 emoji（含 👨‍👩‍👧‍👦、🇨🇳、👍🏽、❤️ 这类多码点序列）或带变音符号的字符中间；`hasNextChunk` 变为 `false` 时立即放完。

### TailConfig

| 属性      | 说明                               | 类型        | 默认值 |
| --------- | ---------------------------------- | ----------- | ------ |
| content   | 尾部显示的内容                     | `string`    | `'▋'`  |
| component | 自定义尾部组件，优先级高于 content | `Component` | -      |

### AnimationConfig

| 属性             | 说明                                                                                                                                                                                                               | 类型                    | 默认值                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------- | ----------------------------------------- |
| fadeDuration     | 动画时长（毫秒）                                                                                                                                                                                                   | `number`                | `200`                                     |
| easing           | 缓动函数                                                                                                                                                                                                           | `string`                | `'ease-in-out'`                           |
| splitBy          | 淡入单位。`chunk` 每次新到的文本单独淡入；`sentence` 并入当前句子，到分隔符才开始下一个淡入单元。与 `typewriter` 同时使用时选 `sentence`                                                                           | `'chunk' \| 'sentence'` | `'chunk'`                                 |
| delimiters       | `splitBy` 为 `sentence` 时的分隔符                                                                                                                                                                                 | `string[]`              | `['。', '！', '？', '.', '!', '?', '\n']` |
| maxSentenceChars | `splitBy` 为 `sentence` 时一个淡入单元最多容纳的字符数，超过后新到的文本另起一个单元                                                                                                                               | `number`                | `120`                                     |
| engine           | 淡入的实现方式。`dom` 把文本包进 `<span>` 做 CSS 动画；`highlight` 用 CSS Custom Highlight API 渐变新到文字的颜色，不改动 DOM，Markdown 结构变化时已显示的文字不会重新淡入，详见 [Highlight 淡入](#highlight-淡入) | `'dom' \| 'highlight'`  | `'dom'`                                   |

> 尾部默认显示 `▋`。可通过 `content` 自定义字符，或通过 `component` 传入自定义 Vue 组件实现动画、延迟显示等效果。
>
> ```ts
> // 自定义尾部组件示例
> import { defineComponent, h, ref } from "vue";
>
> const DelayedTail = defineComponent({
>   props: { content: String },
>   setup(props) {
>     const visible = ref(false);
>     setTimeout(() => {
>       visible.value = true;
>     }, 2000);
>
>     return () => (visible.value ? h("span", props.content) : null);
>   },
> });
> ```

### Highlight 淡入

`animationConfig.engine: 'highlight'` 用 [CSS Custom Highlight API](https://developer.mozilla.org/zh-CN/docs/Web/API/CSS_Custom_Highlight_API) 实现淡入：新到的文字通过 `::highlight()` 从透明渐变到原本的颜色，不包 `<span>`、不改动 DOM。流式过程中 `**加` 变成加粗、段落变成列表这类结构变化不会让已显示的文字重新淡入，解决 `dom` 方式在这些时刻的闪烁。

- MDN 文档：[CSS Custom Highlight API](https://developer.mozilla.org/zh-CN/docs/Web/API/CSS_Custom_Highlight_API)、[color-mix()](https://developer.mozilla.org/zh-CN/docs/Web/CSS/color_value/color-mix)
- 浏览器兼容性：[caniuse](https://caniuse.com/mdn-api_highlight)
- 最低支持版本：Chrome / Edge 111、Safari 17.2、Firefox 140（取 Highlight API 与 `color-mix()` 中较高者），高于 XMarkdown 的[兼容环境](/markdown#兼容环境)
- 默认启用：否，需设置 `enableAnimation: true` 与 `animationConfig.engine: 'highlight'`

```vue
<XMarkdown
  :content="content"
  :streaming="{
    hasNextChunk,
    enableAnimation: true,
    animationConfig: { engine: 'highlight', fadeDuration: 200 },
  }"
/>
```

兼容与降级：

- 运行时按能力检测（`CSS.highlights`、`Highlight`、`color-mix()`、`::highlight()` 选择器），不判断浏览器版本，WebView 等 UA 不可靠的环境也能得到正确结果。不满足时自动退回 `dom` 淡入，页面照常渲染。
- 运行中出错（如注册高亮失败）会停止该方式并退回 `dom` 淡入，不会抛错影响渲染。
- 服务端渲染输出 `dom` 方式的结构，客户端在 hydration 后再切换，不会出现 hydration 不一致。
- 系统开启「减少动态效果」（`prefers-reduced-motion: reduce`）时不淡入。

使用限制：

- 只淡入 `hasNextChunk` 为 `true` 期间到达的文字；`easing`、`splitBy`、`delimiters`、`maxSentenceChars` 只对 `dom` 生效，`fadeDuration` 两种方式都生效。
- `::highlight()` 只能改变颜色，图片、表格边框、列表符号、彩色 emoji、渐变文字等不会淡入，直接显示。
- 流式期间按元素缓存文字颜色，期间切换主题时正在淡入的文字可能短暂沿用旧颜色。

### debug

| 属性  | 说明                 | 类型      | 默认值  |
| ----- | -------------------- | --------- | ------- |
| debug | 是否启用性能监控面板 | `boolean` | `false` |

> ⚠️ **debug** 仅限开发环境使用，生产环境请关闭以避免性能开销与信息泄露。

## 支持的不完整语法

| TokenType     | 示例                     |
| ------------- | ------------------------ |
| `link`        | `[text](https://example` |
| `image`       | `![alt](https://img...`  |
| `emphasis`    | `**text`                 |
| `inline-code` | `` `npm install ``       |
| `table`       | `\| col1 \| col2 \|`     |
| `html`        | `<div class="`           |

## 最小配置示例

```vue
<script setup>
import { XMarkdown } from "@antdv-next/x-markdown";
import { ref } from "vue";

const content = ref("");
const streaming = ref({
  hasNextChunk: true,
  enableAnimation: true,
  tail: true,
  incompleteMarkdownComponentMap: {
    link: "link-loading",
    image: "image-loading",
  },
});
</script>

<template>
  <XMarkdown
    :content="content"
    :streaming="streaming"
    :components="components"
  />
</template>
```

## 自定义组件的重渲染

每次解析都会给自定义组件传一个新的 `domNode`，而 Vue 没有 `React.memo` 那样的 props 比较函数，也无法跳过带 slot 组件的更新，所以流式期间自定义组件随每个 chunk 重渲染是预期行为。控制成本的正确姿势：

- **`incremental`（推荐）**：已结束的段整体不再重渲染，只剩正在增长的最后一段参与每个 chunk 的解析与渲染，容器型组件（`table`、自定义标签）同样受益；
- **把昂贵操作移出渲染路径**：以 `XCodeHighlighter` 为例，重新高亮由 `watch(content / language / theme)` 驱动，文本没变就不会重新 tokenize，重渲染本身只是重建 vnode，开销可忽略；
- `components`、`config`、`streaming` 等对象请在组件外部固定（模块常量或 `computed`），内联字面量会让解析器配置频繁变更。

## FAQ

### `hasNextChunk` 可以一直是 `true` 吗？

不建议。最后一个 chunk 到达后应切换为 `false`，否则未完成语法会持续停留在占位状态。用布尔形式时把 `isStreaming` 直接传给 `streaming` 就不会漏。
