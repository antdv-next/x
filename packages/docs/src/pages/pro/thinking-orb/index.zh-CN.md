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

ThinkingOrb 的图形是一颗「点阵球」：**整颗球只有点**，没有中心核、骨架大圆、轮廓线或光晕。

- 点沿**斐波那契球面**均匀分布（`y = 1 - 2(i + 0.5) / n`，相邻点经度相差约 137.5°），不是经纬网格，两极不会聚集。
- 点数随尺寸变化：`clamp(round(size × 4), 24, 320)`，20px 约 80 个点，64px 约 256 个点，任何尺寸都不少于 24 个。
- 点半径随尺寸次线性缩放，并随密度回落以保持覆盖率稳定：`(size / 64) ** 0.6 × 0.72 × sqrt(4 / density)`；任何点的半径都不小于 0.45px，否则会渲染成一层灰雾。
- 相机为正交投影，从略高于赤道约 18° 的视角看过去；整颗球只在 ±30° 内缓慢往复偏航，不做匀速整圈自转。
- **体积感完全靠点的密度、大小和明暗建立，不画圆环或核心来帮忙。** 三种深度线索同时成立：
  - **深度缩放**：记 `d = (z + 1) / 2`（0 = 正后方，1 = 正前方），点的投影半径乘以 `0.5 + 1.4d`，正前方是基础半径的 1.9 倍；
  - **深度明度**：不透明度为 `max(0, (d - 0.3) / 0.7)`，后方 30% 深度以内完全透明，后半球不会糊成灰边；
  - **前后遮挡**：点按视深正负分成后、前两桶，先画后半球、再画前半球，前半球的点覆盖身后的点。
- 每个桶里先铺一层 `dotColor`，再叠一层 `activeColor`：信号强度只用活动色那层的不透明度表达，不在两种颜色之间逐点插值。同一层是同一种墨，混合结果与绘制顺序无关，所以不需要逐点深度排序。

七种 Activity 共用这颗球，只改变**点阵内部的亮区怎样迁移、点怎样离开或回到球面**，因此切换状态时整体身份不变；每种状态靠球面上的几何形态区分，颜色只用于强调信号：

| Activity     | 推荐映射的 Agent 阶段        | 球面形态                                                               |
| ------------ | ---------------------------- | ---------------------------------------------------------------------- |
| `thinking`   | 模型推理、生成计划、分析问题 | 一对对径亮区交替亮起，从一点扩开成一片再收拢，试探轴成对轮转           |
| `searching`  | 搜索、检索、遍历资料         | 一条纬度带自北向南扫过球面（一圈移动的椭圆），带内的点被点亮           |
| `solving`    | 解题、约束求解、方案组合     | 点沿径向离开球面、错位并与近邻牵连，再按固定节拍逐个归位并闪一下       |
| `working`    | 工具调用、代码执行、长任务   | 一段弧信号沿一条倾斜大圆推进，经过的点依次点亮并拖出尾迹               |
| `connecting` | 连接服务、工具、子 Agent     | 点从球外沿径向汇聚到球面，一圈点按最近邻依次连成闭环，环内随之亮起     |
| `listening`  | 等待用户语音或输入           | 径向波纹从正面向四周扩散（投影为同心圆，随深度衰减），点沿径向轻微起伏 |
| `responding` | 流式生成、组织答案           | 一条经线按书写方向扫过前半球，线上的点由北向南相连，身后留下亮带       |

设计原则：

- 动效不是随机装饰：所有图形都是时间的确定函数，不使用随机数，同一时刻总是画出同一帧；每个周期 2.4–3.6 秒，首尾无缝衔接。
- 节奏克制：没有持续高速旋转、闪烁或大面积发光，适合长时间停留在企业级界面中。
- 状态切换约 220ms：点的位置、亮度与偏航角连续插值，新旧连线交叉淡入淡出，过程中点阵始终完整可见。
- 点阵球全靠点本身的对比度撑起体积感，所以 `dotColor` 默认取 `colorTextTertiary`，暗色主题下取更亮的 `colorTextSecondary`；自定义时不要用太淡的颜色，否则球会变成一张灰盘。
- **20px 的能力边界**：小于 36px 时不画任何连线，只保证球体轮廓、深度层次与运动方向可辨；七种 Activity 的完整区分需要 40px 及以上（如 `avatar`）。需要在行内准确传达阶段时，请配合可见的状态文字。
- RTL 下球体结构不翻转，只有方向性的 `responding` 随书写方向从右向左扫过。

## 无障碍 {#accessibility}

- Canvas 默认带 `role="img"`，并按 Activity 生成本地化的 `aria-label`（如「正在思考」「正在搜索」），可用 `ariaLabel` 覆盖。
- 旁边已有可见的状态文字时，传入 `aria-hidden="true"` 即标记为装饰内容：此时使用 `role="presentation"`，不再输出标签。
- 组件不可聚焦，不承载交互；`paused` 不改变状态语义。
- 不通过颜色唯一表达状态：每种 Activity 都有独特的几何形态。
- 开启系统「减少动态效果」（`prefers-reduced-motion: reduce`）时不运行动画，直接绘制每种 Activity 的代表帧。

## 性能 {#performance}

- 使用 Canvas 2D 绘制：三维旋转、正交投影与深度分桶都在引擎内用纯 TypeScript 完成，不依赖 WebGL、SVG filter 或第三方动画库，不增加运行时依赖；页面上同时挂载很多实例也不会受 WebGL context 数量上限影响。
- 页面上所有实例共享一个 `requestAnimationFrame` 循环；暂停、减少动态效果且没有过渡时完全不订阅时钟，只按需绘制一次。
- 离开视口（`IntersectionObserver`）或页面隐藏（`visibilitychange`）时停止时间推进，恢复后从原相位继续。
- 每帧只绘制 Canvas，不写 Vue 响应式状态；帧数据复用定长缓冲区；点只按视深正负分成前后两桶、同一档不透明度的点合并成一条路径填充，整帧是 O(n)，不排序、不创建渐变对象。单帧绘制约 100–300 个点（20–64px），靠共享时钟、离屏暂停与 DPR 上限控制成本。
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
