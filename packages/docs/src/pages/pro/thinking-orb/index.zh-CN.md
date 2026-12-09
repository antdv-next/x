---
title: ThinkingOrb
subtitle: 思考球
description: 用一颗 Canvas 绘制的球面星格表达 Agent 正在思考、搜索、求解、执行、连接、聆听和回应等持续活动。
order: 5
packageName: x-pro
---

## 何时使用 {#when-to-use}

- 需要让用户不读状态文字也能大致判断 Agent 正在做什么时，例如聊天头像、行内状态、Thought Chain 的进行中节点。
- 需要在同一位置连续表达多个阶段（思考 → 搜索 → 回应），并希望切换时图形身份保持连续时。
- 不用于表达成功、失败、取消等终态：终态继续由 `ThoughtChain`、`Bubble` 或宿主界面表达。

## 代码演示 {#examples}

<demo src="./demo/activities.vue">七种 Activity</demo>
<demo src="./demo/size.vue">尺寸</demo>
<demo src="./demo/theme.vue">明暗主题与 Token</demo>
<demo src="./demo/bubble.vue">消息气泡中的流式生成</demo>
<demo src="./demo/thought-chain.vue">Thought Chain 行内图标</demo>
<demo src="./demo/control.vue">暂停与速度</demo>

## 视觉概念 {#visual-concept}

ThinkingOrb 的图形称为「球面星格」：一个由节点、中心核和骨架大圆构成的**球体**。

- **节点**均匀分布在单位球面上：头像及更大尺寸用 12 个（正二十面体顶点），小尺寸用 6 个（正八面体顶点）。
- **中心核**位于球心；**骨架**是赤道和两条正交经线三条极淡的大圆，从略高于赤道约 18° 的视角看过去，它们投影为椭圆。
- 三种深度线索同时成立：前半球的节点遮挡后半球，中心核遮挡其后的一切（**前后遮挡**）；节点越靠前越大，前后半径比约 1.67（**深度缩放**）；后半球的节点与线条向背景淡出（**深度明度**）。
- 整颗球只在 ±30° 内缓慢往复偏航，不做匀速整圈自转。

七种 Activity 共用这颗球，只改变**信号在球面上的流动方式**，因此切换状态时整体身份不变；每种状态靠球面上的几何形态区分，颜色只用于强调信号：

| Activity     | 推荐映射的 Agent 阶段        | 球面形态                                                               |
| ------------ | ---------------------------- | ---------------------------------------------------------------------- |
| `thinking`   | 模型推理、生成计划、分析问题 | 中心核沿一条对径轴向两侧同时试探，信号穿出球面处点亮节点，轴依次轮转   |
| `searching`  | 搜索、检索、遍历资料         | 一条纬度带自北向南扫过球面（一圈移动的椭圆），带内节点被点亮           |
| `solving`    | 解题、约束求解、方案组合     | 节点沿径向离开球面、错位并互相牵连，再逐个归位并闪一下                 |
| `working`    | 工具调用、代码执行、长任务   | 一段弧信号沿一条倾斜的大圆轨道绕球推进，经过的节点依次点亮             |
| `connecting` | 连接服务、工具、子 Agent     | 节点从球外沿径向汇聚到球面，沿相邻边连成闭环，最后接通中心             |
| `listening`  | 等待用户语音或输入           | 波纹从球面沿赤道面向外扩散，节点沿径向轻微起伏                         |
| `responding` | 流式生成、组织答案           | 一条经线按书写方向扫过球面，节点依次点亮并相连，中心核向终止侧送出信号 |

设计原则：

- 动效不是随机装饰：所有图形都是时间的确定函数，不使用随机数，同一时刻总是画出同一帧；每个周期 2.4–3.6 秒，首尾无缝衔接。
- 节奏克制：没有持续高速旋转、闪烁或大面积发光，适合长时间停留在企业级界面中。
- 状态切换约 220ms：节点位置、亮度与偏航角连续插值，新旧信号交叉淡入淡出，过程中球体轮廓始终可见。
- **20px 的能力边界**：小于 36px 时换用 6 个节点、只保留赤道与外轮廓的精简球体，只保证球体轮廓、深度层次与运动方向可辨；七种 Activity 的完整区分需要 40px 及以上（如 `avatar`）。需要在行内准确传达阶段时，请配合可见的状态文字。
- RTL 下球体结构不翻转，只有方向性的 `responding` 随书写方向从右向左扫过。

## 无障碍 {#accessibility}

- Canvas 默认带 `role="img"`，并按 Activity 生成本地化的 `aria-label`（如「正在思考」「正在搜索」），可用 `ariaLabel` 覆盖。
- 旁边已有可见的状态文字时，传入 `aria-hidden="true"` 即标记为装饰内容：此时使用 `role="presentation"`，不再输出标签。
- 组件不可聚焦，不承载交互；`paused` 不改变状态语义。
- 不通过颜色唯一表达状态：每种 Activity 都有独特的几何形态。
- 开启系统「减少动态效果」（`prefers-reduced-motion: reduce`）时不运行动画，直接绘制每种 Activity 的代表帧。

## 性能 {#performance}

- 使用 Canvas 2D 绘制：三维旋转、正交投影与深度排序都在引擎内用纯 TypeScript 完成，不依赖 WebGL、SVG filter 或第三方动画库，不增加运行时依赖；页面上同时挂载很多实例也不会受 WebGL context 数量上限影响。
- 页面上所有实例共享一个 `requestAnimationFrame` 循环；暂停、减少动态效果且没有过渡时完全不订阅时钟，只按需绘制一次。
- 离开视口（`IntersectionObserver`）或页面隐藏（`visibilitychange`）时停止时间推进，恢复后从原相位继续。
- 每帧只绘制 Canvas，不写 Vue 响应式状态；帧数据与深度排序都复用定长缓冲区（插入排序），不创建渐变对象。
- Device Pixel Ratio 上限为 2；尺寸变化通过 `ResizeObserver` 更新 Canvas 像素尺寸。
- 动画按真实时间推进；单帧最多推进 1/15 秒，卡顿时不会通过跳帧把动画「快进」。
- SSR 首屏不访问 `window`、`document` 或 Canvas，挂载后才开始绘制。

## API {#api}

### 属性 {#properties}

标注 ✓ 的属性支持通过 `XProProvider` 的 `thinkingOrb` 全局配置。

| 参数      | 说明                                         | 类型                                                                                                 | 默认值                 | 版本 | 全局配置 |
| --------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------- | ---- | -------- |
| prefixCls | 组件样式前缀                                 | `string`                                                                                             | -                      | -    | ×        |
| rootClass | 根元素 class                                 | `string`                                                                                             | -                      | -    | ×        |
| activity  | 当前持续活动                                 | `'thinking' \| 'searching' \| 'solving' \| 'working' \| 'connecting' \| 'listening' \| 'responding'` | `'thinking'`           | -    | ×        |
| size      | 尺寸，`inline` 默认 20px，`avatar` 默认 64px | `'inline' \| 'avatar' \| number`                                                                     | `'avatar'`             | -    | ✓        |
| speed     | 动画速度倍率，限制在 0.25–4                  | `number`                                                                                             | Token `motionSpeed`    | -    | ✓        |
| paused    | 暂停并冻结在当前 Activity 的代表帧           | `boolean`                                                                                            | `false`                | -    | ×        |
| ariaLabel | 覆盖默认的无障碍文本                         | `string`                                                                                             | 按 Activity 本地化生成 | -    | ×        |

组件不提供事件和插槽。

### 方法 {#methods}

| 名称          | 说明                 | 类型                        | 版本 |
| ------------- | -------------------- | --------------------------- | ---- |
| nativeElement | 绘制用的 Canvas 元素 | `HTMLCanvasElement \| null` | -    |

## 主题变量（Design Token） {#design-token}

<ComponentTokenTable component="ThinkingOrb" provider="XProProvider"></ComponentTokenTable>
