---
title: ThinkingOrb
subtitle: 思考球
description: 一颗持续转动的点阵球，用同一种形态表达 Agent 正在思考、搜索、求解、执行、连接、聆听还是回应；切换阶段时图形保持连续。
order: 6
packageName: x-pro
---

## 何时使用 {#when-to-use}

- 需要让用户感到 Agent 仍在工作，并能大致分辨它处在哪个阶段时，例如思考过程（Thought Chain）进行中节点的行首图标、行内状态。
- 需要在同一位置连续表达多个阶段（思考 → 搜索 → 回应），并希望切换时图形身份保持连续时。
- 需要让状态在深色、浅色主题和不同尺寸下保持同一个视觉主体时。
- 不用于表达成功、失败、取消等终态：终态继续由 `ThoughtChain`、`Bubble` 或宿主界面表达。

## 代码演示 {#examples}

<demo src="./demo/activities.vue">七种 Activity</demo>
<demo src="./demo/size.vue">尺寸</demo>
<demo src="./demo/theme.vue">明暗主题与 Token</demo>
<demo src="./demo/thought-chain.vue">替换 Thought Chain 节点图标</demo>
<demo src="./demo/control.vue">暂停与速度</demo>
<demo src="./demo/playground.vue">简易 Playground</demo>

## 无障碍 {#accessibility}

- Canvas 默认带 `role="img"`，并按 Activity 生成本地化的 `aria-label`（如「正在思考」「正在搜索」），可用 `ariaLabel` 覆盖。
- 旁边已有可见的状态文字时，传入 `aria-hidden="true"` 即标记为装饰内容：此时使用 `role="presentation"`，不再输出标签。
- 组件不可聚焦，不承载交互；`paused` 不改变状态语义。
- 不通过颜色唯一表达状态：每种 Activity 都有独特的旋转方式与几何形态。
- 开启系统「减少动态效果」（`prefers-reduced-motion: reduce`）时不运行动画，直接绘制每种 Activity 的代表帧。

## API {#api}

### 属性 {#properties}

标注 ✓ 的属性支持通过 `XProProvider` 的 `thinkingOrb` 全局配置。

| 参数        | 说明                                                                                 | 类型                                                                                                 | 默认值                 | 版本 | 全局配置 |
| ----------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | ---------------------- | ---- | -------- |
| activity    | 当前持续活动                                                                         | `'thinking' \| 'searching' \| 'solving' \| 'working' \| 'connecting' \| 'listening' \| 'responding'` | `'thinking'`           | -    | ×        |
| size        | 尺寸；`inline` 为 20px，`avatar` 为 64px                                             | `'inline' \| 'avatar' \| number`                                                                     | `'avatar'`             | -    | ✓        |
| speed       | 动画速度倍率，限制在 0.25–4                                                          | `number`                                                                                             | Token `motionSpeed`    | -    | ✓        |
| density     | 点阵密度倍率，限制在 0.5–2；提高密度会增加点数并缩小点半径，点数仍受 24–320 上限约束 | `number`                                                                                             | `1`                    | -    | ✓        |
| dotColor    | 基础点阵颜色，覆盖 Token `dotColor`                                                  | `string`                                                                                             | Token `dotColor`       | -    | ×        |
| activeColor | 活动信号颜色，覆盖 Token `activeColor`                                               | `string`                                                                                             | Token `activeColor`    | -    | ×        |
| paused      | 暂停，并停在当前 Activity 的代表帧                                                   | `boolean`                                                                                            | `false`                | -    | ×        |
| ariaLabel   | 覆盖默认的无障碍文本                                                                 | `string`                                                                                             | 按 Activity 本地化生成 | -    | ×        |
| classes     | 语义化 className；仅根节点 `root`                                                    | `ThinkingOrbClassNamesType`                                                                          | -                      | -    | ✓        |
| styles      | 语义化 style；仅根节点 `root`                                                        | `ThinkingOrbStylesType`                                                                              | -                      | -    | ✓        |
| prefixCls   | 组件样式前缀                                                                         | `string`                                                                                             | -                      | -    | ×        |
| rootClass   | 根元素 class                                                                         | `string`                                                                                             | -                      | -    | ×        |

组件不提供事件和插槽。

### 方法 {#methods}

| 名称          | 说明                 | 类型                        | 版本 |
| ------------- | -------------------- | --------------------------- | ---- |
| nativeElement | 绘制用的 Canvas 元素 | `HTMLCanvasElement \| null` | -    |

## 主题变量（Design Token） {#design-token}

<ComponentTokenTable component="ThinkingOrb" provider="XProProvider"></ComponentTokenTable>
