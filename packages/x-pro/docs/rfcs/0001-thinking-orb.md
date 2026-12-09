# RFC: ThinkingOrb 组件

- Status: Proposed
- Date: 2026-12-09
- Target package: `@antdv-next/x-pro`
- Working component name: `ThinkingOrb`
- Reference prototype: [thinking-orb-preview.html](./thinking-orb-preview.html)

## 1. Summary

在 `@antdv-next/x-pro` 中新增 `ThinkingOrb`，用于表达 Agent 正在思考、搜索、求解、工作、连接、聆听和回应等持续活动。

组件使用 Canvas 2D 绘制，视觉语言需要独立设计。参考 HTML 用于说明产品方向、交互方式和状态语义，不作为像素级复刻目标，也不要求最终图形沿用其中的八面体结构。

## 2. Motivation

现有 Agent 界面通常使用旋转 Loading、普通文本或通用 Loading 图标表达处理中状态。这些形式难以区分 Agent 当前正在执行的具体活动，也无法形成一致的产品识别。

`ThinkingOrb` 需要提供以下价值：

- 用一个稳定的视觉主体承载多种 Agent 活动。
- 让用户无需阅读状态文字也能大致判断 Agent 正在做什么。
- 与 Antdv Next 的 Token、主题、无障碍和 SSR 约束保持一致。
- 在聊天头像、行内状态、Thought Chain 和流式内容中复用。

## 3. Goals

- 提供独立可安装的 Vue 3 组件 `ThinkingOrb`。
- 支持七种持续活动状态。
- 支持 `inline`、`avatar` 和自定义像素尺寸。
- 自动跟随 `XProProvider` / `ConfigProvider` 的明暗主题和组件 Token。
- 在 20px 尺寸下保持状态可辨识。
- 尊重 `prefers-reduced-motion`，离开视口和页面隐藏时停止绘制。
- 不增加新的运行时依赖。
- 提供完整类型、Locale、文档、示例和测试。

## 4. Non-goals

- 不在首版实现 WebGL、Shader、Three.js 或胶体/流体材质。
- 不负责成功、失败、取消等终态图标。终态继续由 `ThoughtChain`、`Bubble` 或宿主界面表达。
- 不内置音频分析、麦克风访问或语音 SDK。
- 不提供点击、拖拽、焦点和键盘交互，组件仅表达状态。
- 不直接复制竞品源码或其动画参数。

## 5. Activity Model

首版固定以下七个 Activity。中文名称可以在文档中调整，类型名保持稳定。

| Activity     | 建议语义                     | 用户感知                     |
| ------------ | ---------------------------- | ---------------------------- |
| `thinking`   | 模型推理、生成计划、分析问题 | 内部信号正在形成             |
| `searching`  | 搜索、检索、遍历资料         | 扫描经过结构并点亮节点       |
| `solving`    | 解题、约束求解、方案组合     | 结构尝试重组并逐渐归位       |
| `working`    | 工具调用、代码执行、长任务   | 信号沿固定路径持续推进       |
| `connecting` | 连接服务、工具、子 Agent     | 分散节点汇聚并建立连接       |
| `listening`  | 等待用户语音或输入           | 波纹或结构对等待状态作出响应 |
| `responding` | 流式生成、组织答案           | 信号沿明确方向连续展开       |

视觉设计可以根据这一语义重新定义每种 Activity 的动画。状态之间必须能够快速区分，但不能依赖不同颜色作为唯一区分方式。

## 6. Public API

```ts
export type ThinkingOrbActivity =
  | "thinking"
  | "searching"
  | "solving"
  | "working"
  | "connecting"
  | "listening"
  | "responding";

export interface ThinkingOrbProps {
  prefixCls?: string;
  rootClass?: string;
  activity?: ThinkingOrbActivity;
  size?: "inline" | "avatar" | number;
  speed?: number;
  paused?: boolean;
  ariaLabel?: string;
  class?: unknown;
  style?: unknown;
}
```

### Props

| Prop                      | Type                             | Default          | Notes                              |
| ------------------------- | -------------------------------- | ---------------- | ---------------------------------- |
| `activity`                | `ThinkingOrbActivity`            | `thinking`       | 当前持续活动                       |
| `size`                    | `'inline' \| 'avatar' \| number` | `avatar`         | `inline` 默认 20，`avatar` 默认 64 |
| `speed`                   | `number`                         | `1`              | 动画速度倍率，限制在合理范围       |
| `paused`                  | `boolean`                        | `false`          | 冻结在可识别的代表帧               |
| `ariaLabel`               | `string`                         | 按 Activity 生成 | 覆盖默认无障碍文本                 |
| `prefixCls` / `rootClass` | `string`                         | 包级默认         | 与 x-pro 其他组件保持一致          |

### Exposed Ref

```ts
export interface ThinkingOrbRef {
  nativeElement: HTMLCanvasElement | null;
}
```

### Events and Slots

首版不提供事件和插槽，保持状态指示器的单一职责。

## 7. Visual Direction

最终设计需要满足以下原则：

- 有一个稳定、可记忆的基础轮廓，切换 Activity 时整体身份保持连续。
- 七种动画具有明确差异，同时不能变成七套互不相关的装饰。
- 视觉节奏克制，适合企业级 Agent 界面长时间展示。
- 保持单色或低彩度，主色只用于强调当前活动信号。
- 不使用持续高速旋转、强烈闪烁、霓虹或大面积发光。
- 动画应表达一种过程，不使用随机噪点填补画面。
- 状态切换使用约 180–260ms 的连续过渡，避免整颗图形瞬间消失。
- 动画周期建议为 2–4 秒，单一周期结束后能够无缝重复。
- 20px 尺寸使用降级视图，可减少节点、线条和轨迹，但必须保留 Activity 的辨识特征。
- 所有视觉逻辑应由时间函数确定，避免不可复现的随机结果。

实施者可以改变基础几何、节点数量、连线方式、运动路径和视觉节奏。最终方案需要明确说明原创视觉概念，以及它与参考 HTML 和各竞品动效的差异。

## 8. Theme and Tokens

组件不提供独立的 `theme="light|dark"` Prop，直接继承最近的主题上下文。

建议新增以下 Component Token：

| Token            | Purpose                      |
| ---------------- | ---------------------------- |
| `sizeInline`     | 行内尺寸，默认 20            |
| `sizeAvatar`     | 头像尺寸，默认 64            |
| `dotColor`       | 基础节点和骨架颜色           |
| `activeColor`    | 活动信号、扫描面和连接线颜色 |
| `motionSpeed`    | 默认动画速度倍率             |
| `motionDuration` | 状态切换过渡时长             |

实现要求：

- 使用 x-pro 现有 `useToken`、`useBaseConfig`、`useCSSVarCls` 和 `genStyleHooks` 模式。
- Canvas 绘制使用解析后的真实 Token 值，CSS 样式使用 CSS 变量。
- RTL 下不改变圆形结构的物理方向，但方向性动画需要确认是否应翻转。
- 不依赖 `zeroRuntime` 提供组件样式。

## 9. Architecture

建议目录：

```text
packages/x-pro/src/thinking-orb/
├── index.tsx
├── types.ts
├── engine/
│   ├── geometry.ts
│   ├── activities.ts
│   ├── paint.ts
│   └── types.ts
├── hooks/
│   └── useOrbRenderer.ts
└── style/
    ├── index.ts
    └── token.ts
```

职责划分：

- `index.tsx` 处理 Vue Props、主题、Locale、ARIA、生命周期和根节点。
- `engine/` 使用纯 TypeScript 描述几何、活动状态和绘制，不依赖 Vue。
- `useOrbRenderer.ts` 管理共享时钟、尺寸、DPR、状态过渡、离屏暂停和清理。
- `style/` 只处理布局、隐藏文本、主题变量容器和组件 Token。

需要同步更新：

- `packages/x-pro/src/index.ts`
- `packages/x-pro/src/config-provider/define.ts`
- `packages/x-pro/src/config-provider/context.ts` 所需的配置类型
- `packages/x-pro/src/locale/en_US.ts`
- `packages/x-pro/src/locale/zh_CN.ts`
- `packages/x-pro/src/locale/types.ts`
- `packages/x-pro/README.md`
- 文档站 `packages/docs/src/pages/pro/thinking-orb/`

## 10. Rendering and Lifecycle

- 使用 Canvas 2D，不引入 WebGL、SVG filter 或第三方动画库。
- Device Pixel Ratio 上限为 2。
- 每帧只绘制 Canvas，不修改 Vue 响应式状态。
- 多个实例共享同一个时间源或调度机制，避免每实例独立维护不同相位。
- 尺寸变化通过 `ResizeObserver` 更新 Canvas 像素尺寸。
- 使用 `IntersectionObserver` 在离开视口时暂停。
- 监听 `visibilitychange`，页面隐藏时暂停。
- 组件卸载时移除监听、Observer 和动画任务。
- SSR 首屏不访问 `window`、`document` 或 Canvas。
- `prefers-reduced-motion` 下不运行动画，直接绘制每个 Activity 的代表帧。

## 11. Accessibility

- Canvas 默认设置 `role="img"`。
- 根据 Activity 使用本地化默认标签，例如“正在思考”“正在搜索”。
- `ariaLabel` 可以覆盖默认标签。
- 当宿主已经在旁边提供可见状态文字时，允许通过属性和 ARIA 设置将 Canvas 标记为装饰内容。
- Canvas 内部不承载可聚焦内容。
- `paused` 不改变状态语义。
- 不通过颜色唯一表达状态。

## 12. Performance

- 不增加运行时依赖。
- 避免每帧创建大量临时对象和渐变对象。
- 小尺寸实例减少几何采样和活动轨迹数量。
- 页面隐藏、离屏和 `paused` 时停止时间推进。
- 构建后记录 `@antdv-next/x-pro` 的体积变化。
- 在低性能设备上优先保持时间稳定性，不通过跳帧加速动画。

## 13. Documentation

至少提供以下中英文示例：

1. 七种 Activity 展示。
2. `inline` 与 `avatar` 尺寸对比。
3. 明暗主题和 Token 定制。
4. 消息气泡中的流式生成状态。
5. Thought Chain `loading` 节点中的行内图标。
6. 暂停与速度控制。

文档需要包含：

- 何时使用。
- Activity 与真实 Agent 阶段的推荐映射。
- API 和 Token 表。
- 无障碍说明。
- 性能策略。
- 视觉效果不是随机装饰的使用原则。

## 14. Test Plan

### Unit tests

- Package 根入口正确导出组件和类型。
- 默认 Activity 为 `thinking`。
- 七种 Activity 均可渲染并产生不同代表帧。
- `size="inline"` 与 `size="avatar"` 使用对应的实际尺寸。
- 自定义像素尺寸正常设置 Canvas 尺寸。
- DPR 上限为 2。
- `aria-label` 使用 Locale 默认值，并可由 Prop 覆盖。
- 主题 Token 变化后颜色参数更新。
- 卸载后 Observer、监听器和 RAF 被清理。

### Browser behavior

- `paused` 后连续帧像素保持一致。
- 页面隐藏和移出视口后停止时间推进。
- 恢复可见后从当前相位继续。
- 状态切换过程中不出现空白帧。
- `prefers-reduced-motion` 下使用静态代表帧。
- 浅色和深色主题均保持可辨识。
- 20px 与 64px 不产生横向溢出。

### Repository validation

```bash
vp run --filter @antdv-next/x-pro type-check
vp run --filter @antdv-next/x-pro build
vp test
vp check
```

如果全量 `vp check` 受仓库既有问题影响，需要明确说明失败项与本次改动的关联。

## 15. Acceptance Criteria

- `ThinkingOrb` 可从 `@antdv-next/x-pro` 直接导入。
- 七种 Activity 在一个共同视觉体系下具有明确差异。
- 视觉方案是原创设计，没有直接复制竞品动画或源码。
- 20px 和 64px 都是可用设计，而非简单等比缩放。
- 深浅主题由 Provider 自动驱动。
- 状态切换、暂停、速度、减少动态效果和离屏暂停正常工作。
- 组件不增加新的 runtime dependency。
- 中英文文档、示例和测试完整。
- 类型检查、构建和目标测试通过。
