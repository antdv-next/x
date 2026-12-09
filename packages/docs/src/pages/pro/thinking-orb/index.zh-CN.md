---
title: ThinkingOrb
subtitle: 思考球
description: 用一颗 Canvas 绘制的点阵球表达 Agent 正在思考、搜索、求解、执行、连接、聆听和回应等持续活动。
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

### 图形 {#visual-figure}

ThinkingOrb 是一颗「点阵球」：**整颗球只有点**，没有中心核、骨架大圆、轮廓线或光晕。

- 点均匀铺满整个球面（斐波那契球面分布），两极不会聚集；点数随尺寸增减，20px 约 80 个点，64px 约 256 个点。
- 相机从略高于赤道的位置俯视，用正交投影；每种 Activity 自带一种**刚性整体旋转**，旋转只改变朝向，球体不会被拉伸或压扁。
- 七种 Activity 共用这颗球，只改变整体怎样转、点阵内部的亮区怎样迁移、点怎样离开或回到球面，所以切换状态时整体身份不变。

### 深度线索 {#visual-depth}

体积感完全靠点本身建立，不画圆环或核心来帮忙。三种线索同时成立：

- **近大远小**：越靠近观察者的点越大，正前方的点约是正后方的 3.8 倍。
- **近亮远淡**：越靠后的点越淡，后半球靠后的部分完全透明，不会糊成一圈灰边。
- **前后遮挡**：先画后半球、再画前半球，前面的点覆盖身后的点。

### Activity {#visual-activities}

每种状态靠**整体旋转 + 球面形态**区分，颜色只用于强调信号：

| Activity     | 推荐映射的 Agent 阶段        | 整体旋转 | 球面形态                                                               |
| ------------ | ---------------------------- | -------- | ---------------------------------------------------------------------- |
| `thinking`   | 模型推理、生成计划、分析问题 | 翻滚     | 三组不同方向的球面波叠加，亮斑自己浮现、分裂、消失                     |
| `searching`  | 搜索、检索、遍历资料         | 自转     | 环心绕球面大幅游走，同心环一圈圈向它收拢                               |
| `solving`    | 解题、约束求解、方案组合     | 自转     | 三条纬带整圈常亮，相邻两条的亮头反向流动，另有一条跨纬度的亮弧逆向扫过 |
| `working`    | 工具调用、代码执行、长任务   | 往复     | 点沿径向离开球面、错位并与近邻牵连，再按固定节拍逐个归位并闪一下       |
| `connecting` | 连接服务、工具、子 Agent     | 自转     | 两条反向推进的螺旋亮带同时绕球                                         |
| `listening`  | 等待用户语音或输入           | 往复     | 径向波纹从正面向四周扩散，点沿径向轻微起伏                             |
| `responding` | 流式生成、组织答案           | 自转     | 亮带沿经度持续流动（RTL 下反向）                                       |

三种整体旋转：

- **自转**（`spin`）：绕竖轴匀速转动，每圈约 7–21 秒。
- **往复**（`sway`）：在 ±30° 内来回偏航。
- **翻滚**（`tumble`）：绕一条缓慢进动的轴匀速翻滚，球面每一处都会转到正面，约 16.5 秒一圈。

### 设计原则 {#visual-principles}

- **确定性**：动画按每个实例的本地时间（秒）推进，所有图形都是时间的纯函数，不使用随机数，同一时刻总是画出同一帧；没有统一周期，也不要求首尾无缝衔接。
- **节奏克制**：整体旋转都是慢速的，没有闪烁或大面积发光，适合长时间停留在企业级界面中。
- **切换连续**：状态切换约 220ms（Token `motionDuration`）。点的位置、亮度与不透明度逐点插值，整体旋转按四元数插值、球体不会在过渡中变形，新旧连线交叉淡入淡出；本地时间连续推进，切换后不会跳回起点。
- **颜色不要太淡**：点阵球全靠点本身的对比度撑起体积感，所以 `dotColor` 默认取 `colorTextTertiary`，暗色主题下取更亮的 `colorTextSecondary`；自定义时太淡的颜色会让球变成一张灰盘。
- **20px 的能力边界**：小于 36px 时不画任何连线，只保证球体轮廓、深度层次与运动方向可辨；七种 Activity 的完整区分需要 40px 及以上（如 `avatar`）。需要在行内准确传达阶段时，请配合可见的状态文字。
- **RTL**：球体结构与整体旋转都不翻转，只有方向性的 `responding` 亮带反向流动。

## 无障碍 {#accessibility}

- Canvas 默认带 `role="img"`，并按 Activity 生成本地化的 `aria-label`（如「正在思考」「正在搜索」），可用 `ariaLabel` 覆盖。
- 旁边已有可见的状态文字时，传入 `aria-hidden="true"` 即标记为装饰内容：此时使用 `role="presentation"`，不再输出标签。
- 组件不可聚焦，不承载交互；`paused` 不改变状态语义。
- 不通过颜色唯一表达状态：每种 Activity 都有独特的旋转方式与几何形态。
- 开启系统「减少动态效果」（`prefers-reduced-motion: reduce`）时不运行动画，直接绘制每种 Activity 的代表帧。

## API {#api}

### 属性 {#properties}

标注 ✓ 的属性支持通过 `XProProvider` 的 `thinkingOrb` 全局配置。

| 参数      | 说明                                     | 类型                                                                                                 | 默认值                 | 版本 | 全局配置 |
| --------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------- | ---- | -------- |
| activity  | 当前持续活动                             | `'thinking' \| 'searching' \| 'solving' \| 'working' \| 'connecting' \| 'listening' \| 'responding'` | `'thinking'`           | -    | ×        |
| size      | 尺寸；`inline` 为 20px，`avatar` 为 64px | `'inline' \| 'avatar' \| number`                                                                     | `'avatar'`             | -    | ✓        |
| speed     | 动画速度倍率，限制在 0.25–4              | `number`                                                                                             | Token `motionSpeed`    | -    | ✓        |
| paused    | 暂停，并停在当前 Activity 的代表帧       | `boolean`                                                                                            | `false`                | -    | ×        |
| ariaLabel | 覆盖默认的无障碍文本                     | `string`                                                                                             | 按 Activity 本地化生成 | -    | ×        |
| prefixCls | 组件样式前缀                             | `string`                                                                                             | -                      | -    | ×        |
| rootClass | 根元素 class                             | `string`                                                                                             | -                      | -    | ×        |

组件不提供事件和插槽。

### 方法 {#methods}

| 名称          | 说明                 | 类型                        | 版本 |
| ------------- | -------------------- | --------------------------- | ---- |
| nativeElement | 绘制用的 Canvas 元素 | `HTMLCanvasElement \| null` | -    |

## 主题变量（Design Token） {#design-token}

<ComponentTokenTable component="ThinkingOrb" provider="XProProvider"></ComponentTokenTable>

## 性能 {#performance}

- 使用 Canvas 2D 绘制：三维旋转、正交投影与深度分桶都在引擎内用纯 TypeScript 完成，不依赖 WebGL、SVG filter 或第三方动画库，不增加运行时依赖；页面上同时挂载很多实例也不会受 WebGL context 数量上限影响。
- 页面上所有实例共享一个 `requestAnimationFrame` 循环；暂停、减少动态效果且没有过渡时完全不订阅时钟，只按需绘制一次。
- 离开视口（`IntersectionObserver`）或页面隐藏（`visibilitychange`）时本地时间停止推进，恢复后从停下的时刻继续。
- 每帧只绘制 Canvas，不写 Vue 响应式状态；帧数据复用定长缓冲区，整帧是 O(n)，不排序、不创建渐变对象。单帧绘制约 100–300 个点（20–64px），靠共享时钟、离屏暂停与 DPR 上限控制成本。
- Device Pixel Ratio 上限为 2；尺寸变化通过 `ResizeObserver` 更新 Canvas 像素尺寸。
- 动画按真实时间推进；单帧最多推进 1/15 秒，卡顿时不会通过跳帧把动画「快进」。
- SSR 首屏不访问 `window`、`document` 或 Canvas，挂载后才开始绘制。

## 实现细节 {#implementation}

::: details 点阵与投影公式

- **点阵**：第 `i` 个点的 `y = 1 - 2(i + 0.5) / n`，相邻点经度相差黄金角（约 137.5°）。点数 `n = clamp(round(size × 4), 24, 320)`。
- **点半径**：`(size / 64) ** 0.6 × 0.72 × sqrt(4 / density)`，随尺寸次线性缩放，并随密度回落以保持覆盖率稳定；任何点的投影半径都不小于 0.45px，否则会渲染成一层灰雾。
- **相机**：正交投影，固定仰角约 18°；`spin` 与 `sway` 在这个仰角上叠加绕竖轴的偏航，`tumble` 直接使用绕进动轴的旋转。
- **深度**：记 `d = (z + 1) / 2`（0 = 正后方，1 = 正前方，`z` 为旋转后的视深）。
  - 深度缩放：投影半径乘以 `0.5 + 1.4d`，正前方 1.9、正后方 0.5；
  - 深度明度：不透明度乘以 `max(0, (d - 0.3) / 0.7)`，后方 30% 深度以内完全透明。
- **每点不透明度**：最终不透明度 = 深度明度 × `frame.alpha`（默认 1）；`solving` 用它压暗纬带之间的点，让条纹从点阵里跳出来。

:::

::: details 绘制与切换

- 点按视深正负分成后、前两桶，先画后半球再画前半球。每个桶里先铺一层 `dotColor`，再叠一层 `activeColor`：信号强度只用活动色那层的不透明度表达，不在两种颜色之间逐点插值。同一层是同一种墨，混合结果与绘制顺序无关，所以不需要逐点深度排序；同一档不透明度的点合并成一条路径填充。
- 每种 Activity 是本地时间 `time`（秒）的纯函数，代表帧 `representative` 也是一个秒数；暂停和减少动态效果时都绘制这一帧，它必须单独就能辨认出 Activity。
- 状态切换时，新旧两帧按缓动权重混合：点的世界坐标、缩放、活动强度与不透明度线性插值；整体旋转转成四元数做最短路径的归一化插值（nlerp），结果仍是纯旋转。

| Activity     | 整体旋转                     | 代表帧（秒） |
| ------------ | ---------------------------- | ------------ |
| `thinking`   | 翻滚，0.38 rad/s，轴缓慢进动 | 3            |
| `searching`  | 自转，0.9 rad/s              | 0.6          |
| `solving`    | 自转，0.3 rad/s              | 0.2          |
| `working`    | 往复 ±30°，每 3.6 秒一个来回 | 2.4          |
| `connecting` | 自转，0.5 rad/s              | 1            |
| `listening`  | 往复 ±30°，每 2.6 秒一个来回 | 1            |
| `responding` | 自转，0.9 rad/s              | 1.2          |

:::
