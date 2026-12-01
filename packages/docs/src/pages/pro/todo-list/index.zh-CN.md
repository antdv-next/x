---
title: TodoList
subtitle: 任务清单
description: 面向 Agent 任务计划的折叠清单，用形变状态图标呈现每一步的进展，全部完成后自动收起，新任务到来时重新展开。
order: 4
packageName: x-pro
---

## 何时使用 {#when-to-use}

- 当 Agent 在执行前先给出任务计划，用户需要一眼看清「在做什么、做完多少、还剩什么」时。
- 当计划条目会随执行逐步更新状态（待处理 → 进行中 → 完成 / 取消），且需要状态切换有明确的视觉反馈时。
- 当计划可能很长、需要限高滚动，并在新增步骤时自动跟随时。
- 当面板应当「完成即收起」以让出空间，但用户手动收起后不应被新任务顶开时。

## 代码演示 {#examples}

面板与任务行的展开 / 收起均带过渡动画（高度 + 透明度），时长由组件 token `motionExpandDuration` / `motionCollapseDuration` 控制，并遵循系统的「减少动态效果」设置。

<demo src="./demo/basic.vue">基础用法</demo>
<demo src="./demo/status.vue">状态与进度</demo>
<demo src="./demo/streaming.vue">流式执行</demo>
<demo src="./demo/control.vue">受控展开</demo>
<demo src="./demo/slots.vue">自定义行内容</demo>
<demo src="./demo/tree.vue">树形任务与自定义节点</demo>
<demo src="./demo/semantic.vue">语义化样式</demo>

## 树形展开 {#tree-expansion}

任务 `id` 必须稳定，且在整棵树内唯一，而不是只在同一层唯一。如果数据只保证分支内唯一，请先用稳定的分支标识给 `id` 加前缀。

点击默认任务标题或使用箭头按钮都可切换展开状态；键盘通过箭头按钮操作。使用 `itemTitle` 插槽时，标题交互由插槽负责，点击不会自动切换展开状态。

## 状态 {#status}

每个条目有四种状态，共用一个 SVG，靠状态类切换形态：

- `pending`：虚线圆，表示尚未开始；
- `in-progress`：进度弧 + 无限旋转的外圈，`progress`（0–100）控制弧长；
- `completed`：对勾，靠 `stroke-dashoffset` 描绘出来；
- `cancelled`：叉号，同样描绘出来。

状态缺省补为 `pending`。头部图标不另造一套动画，而是复用同一套图标，状态由列表派生：有任一在跑即 `in-progress`，全部进入终态时按是否有完成取 `completed` 或 `cancelled`，其余为 `pending`。

## 自动折叠与展开 {#collapse}

这是本组件最需要留意的语义：

- **折叠的触发条件是「无事可做」，而不是「全部完成」。** 计数器显示的是 `completed / total`（只数成功），但折叠发生在每一项都进入终态时——`completed` **或** `cancelled`，且列表非空。一个「3 完成 + 1 取消」的计划会收起；若严格要求字面意义上的「全部 completed」，一个已跑完的计划会永远敞着。
- **空列表不触发折叠**：没有任务可做时不代表计划已完成。
- **挂载时就已无事可做的列表同样收起。** 第一次渲染时每一项都已是终态（例如重新打开一段已结束的会话），初始状态直接按收起处理，不会因为「挂载后没有发生状态变化」而一直敞着。宿主显式声明了 `defaultOpen`（含通过 `XProProvider` 声明）时，初始状态以宿主的声明为准。
- **自动展开只撤销「自己造成的」折叠。** 组件记录当前折叠是否由自动折叠发起；用户手动切换会清掉这个标记。因此用户主动收起面板后，新增任务不会把它顶开——否则宿主无法用这一属性表达「收起」的意图。
- `collapseOnComplete` 置为 `false` 可完全关闭这套行为。

## 滚动跟随 {#scroll-follow}

新增条目时容器平滑滚动到底部，让最新任务保持可见；删除条目不会把视口甩到底部。折叠状态下不滚动。开启 `prefers-reduced-motion` 时改为即时滚动。

## API {#api}

### 属性 {#properties}

标注 ✓ 的属性支持通过 `XProProvider` 全局配置。

| 参数                | 说明                                                       | 类型                     | 默认值     | 版本 | 全局配置 |
| ------------------- | ---------------------------------------------------------- | ------------------------ | ---------- | ---- | -------- |
| prefixCls           | 组件样式前缀                                               | `string`                 | -          | -    | ×        |
| rootClass           | 组件根元素 class                                           | `string`                 | -          | -    | ×        |
| items               | 任务条目                                                   | `TodoItem[]`             | -          | -    | ×        |
| title               | 头部标题                                                   | `string`                 | `'To-dos'` | -    | ✓        |
| open                | 是否展开，受控，支持 `v-model:open`                        | `boolean`                | -          | -    | ✓        |
| defaultOpen         | 初始展开状态，非受控                                       | `boolean`                | `true`     | -    | ✓        |
| collapseOnComplete  | 全部任务进入终态后是否自动折叠                             | `boolean`                | `true`     | -    | ✓        |
| maxHeight           | 任务列表最大高度，单位 px，超出后滚动                      | `number`                 | `248`      | -    | ✓        |
| expandedKeys        | 展开的任务行 id，受控，支持 `v-model:expandedKeys`         | `string[]`               | -          | -    | ×        |
| defaultExpandedKeys | 初始展开的任务行 id，非受控                                | `string[]`               | -          | -    | ×        |
| indentSize          | 每展开一层子内容的左缩进，单位 px                          | `number`                 | `20`       | -    | ×        |
| recursiveCount      | 计数与折叠判定是否递归纳入子任务                           | `boolean`                | `false`    | -    | ×        |
| classes             | 用于自定义组件内部各语义化结构的 class，支持对象或函数     | `TodoListClassNamesType` | -          | -    | ✓        |
| styles              | 用于自定义组件内部各语义化结构的行内 style，支持对象或函数 | `TodoListStylesType`     | -          | -    | ✓        |

### TodoItem {#todo-item}

| 字段       | 说明                                           | 类型                                                       | 默认值      |
| ---------- | ---------------------------------------------- | ---------------------------------------------------------- | ----------- |
| id         | 整棵任务树内唯一的稳定标识                     | `string`                                                   | -           |
| title      | 任务标题                                       | `string`                                                   | -           |
| status     | 任务状态                                       | `'pending' \| 'in-progress' \| 'completed' \| 'cancelled'` | `'pending'` |
| progress   | 任务进度，取值 0–100，仅 `in-progress` 下渲染  | `number`                                                   | -           |
| detail     | 行尾的紧凑元信息，例如耗时或文件数             | `string`                                                   | -           |
| children   | 子任务；非空时该行可展开并递归渲染子清单       | `TodoItem[]`                                               | -           |
| expandable | 是否显示展开入口；缺省由 `children` 或插槽决定 | `boolean`                                                  | -           |
| payload    | 自定义节点数据，原样交给插槽，组件不解释       | `unknown`                                                  | -           |

### 事件 {#events}

| 事件                | 说明                             | 类型                       | 版本 |
| ------------------- | -------------------------------- | -------------------------- | ---- |
| openChange          | 面板展开状态变化时触发           | `(open: boolean) => void`  | -    |
| update:open         | 配合 `v-model:open` 使用         | `(open: boolean) => void`  | -    |
| expandedKeysChange  | 展开的任务行集合变化时触发       | `(keys: string[]) => void` | -    |
| update:expandedKeys | 配合 `v-model:expandedKeys` 使用 | `(keys: string[]) => void` | -    |

### 插槽 {#slots}

| 插槽           | 说明                                         | 类型                                                                                              | 版本 |
| -------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---- |
| header         | 自定义头部标题                               | `(slotProps: { open: boolean, completed: number, total: number, status: TodoItemStatus }) => any` | -    |
| itemTitle      | 自定义任务行标题，优先于 prop                | `(slotProps: { item: TodoItem, index: number, status: TodoItemStatus, depth: number }) => any`    | -    |
| itemDetail     | 自定义任务行详情，优先于 prop                | `(slotProps: { item: TodoItem, index: number, status: TodoItemStatus, depth: number }) => any`    | -    |
| itemExtra      | 自定义展开区内容，优先于默认子清单渲染       | `(slotProps: TodoItemExtraSlotProps) => any`                                                      | -    |
| itemExpandIcon | 自定义行展开图标（仅视觉），点击仍由组件处理 | `(slotProps: TodoItemExpandIconSlotProps) => any`                                                 | -    |

### 方法 {#methods}

组件 `ref` 会暴露以下实例能力：

| 名称            | 说明                | 参数                                                | 版本 |
| --------------- | ------------------- | --------------------------------------------------- | ---- |
| setOpen         | 设置面板展开状态    | `(open: boolean) => void`                           | -    |
| scrollToEnd     | 滚动到底部          | `(options?: { behavior?: ScrollBehavior }) => void` | -    |
| open            | 当前面板是否展开    | `boolean`                                           | -    |
| expandedKeys    | 当前展开的任务行 id | `string[]`                                          | -    |
| setExpandedKeys | 设置展开的任务行    | `(keys: string[]) => void`                          | -    |
| expandAll       | 展开所有可展开的行  | `() => void`                                        | -    |
| collapseAll     | 收起所有任务行      | `() => void`                                        | -    |
| nativeElement   | 组件根元素          | `HTMLElement \| null`                               | -    |
| viewportElement | 滚动容器            | `HTMLElement \| null`                               | -    |

## 语义化 DOM {#semantic-dom}

<demo src="./demo/_semantic.vue" simplify></demo>
