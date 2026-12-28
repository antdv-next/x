---
title: ThinkingOrb
description: A slowly turning dot-lattice sphere that shows whether an agent is thinking, searching, solving, working, connecting, listening or responding, and keeps one continuous figure as the phase changes.
order: 6
packageName: x-pro
---

## When To Use {#when-to-use}

- When users should feel that the agent is still working and get a rough sense of the phase: the leading icon of a running Thought Chain node, inline status.
- When one spot has to show several phases in a row (thinking → searching → responding) and the figure should keep its identity across the switch.
- When the status should keep one visual subject across light and dark themes and across sizes.
- Not for terminal states such as success, failure or cancellation: keep using `ThoughtChain`, `Bubble` or the host UI for those.

## Examples {#examples}

<demo src="./demo/activities.vue">Seven activities</demo>
<demo src="./demo/size.vue">Size</demo>
<demo src="./demo/theme.vue">Light, dark and tokens</demo>
<demo src="./demo/thought-chain.vue">Execution state in an Agent conversation</demo>
<demo src="./demo/control.vue">Pause and speed</demo>
<demo src="./demo/playground.vue">Simple playground</demo>

## Accessibility {#accessibility}

- The canvas has `role="img"` and a localized `aria-label` per activity ("Thinking", "Searching", …), which `ariaLabel` overrides.
- When visible status text already sits next to it, pass `aria-hidden="true"` to mark it decorative: it then uses `role="presentation"` and drops the label.
- It is not focusable and has no interaction; `paused` does not change what it means.
- State is never conveyed by color alone: every activity has its own rotation and shape.
- Under `prefers-reduced-motion: reduce` it does not animate and draws each activity's representative frame instead.

## API {#api}

### Properties {#properties}

Properties marked ✓ can be configured globally through `thinkingOrb` on `XProProvider`.

| Property    | Description                                                                                                                          | Type                                                                                                 | Default                | Version | Global |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | ---------------------- | ------- | ------ |
| activity    | Current ongoing activity                                                                                                             | `'thinking' \| 'searching' \| 'solving' \| 'working' \| 'connecting' \| 'listening' \| 'responding'` | `'thinking'`           | -       | ×      |
| size        | Size; `inline` is 20px, `avatar` is 64px                                                                                             | `'inline' \| 'avatar' \| number`                                                                     | `'avatar'`             | -       | ✓      |
| speed       | Animation speed multiplier, clamped to 0.25–4                                                                                        | `number`                                                                                             | token `motionSpeed`    | -       | ✓      |
| density     | Lattice density multiplier, clamped to 0.5–2; raises the dot count and shrinks the dot radius, with the count still capped at 24–320 | `number`                                                                                             | `1`                    | -       | ✓      |
| dotColor    | Base lattice color, overrides the `dotColor` token                                                                                   | `string`                                                                                             | token `dotColor`       | -       | ×      |
| activeColor | Signal color, overrides the `activeColor` token                                                                                      | `string`                                                                                             | token `activeColor`    | -       | ×      |
| paused      | Pause on the current activity's representative frame                                                                                 | `boolean`                                                                                            | `false`                | -       | ×      |
| ariaLabel   | Override the default accessible label                                                                                                | `string`                                                                                             | localized per activity | -       | ×      |
| classes     | Semantic class names; only `root` on the single node                                                                                 | `ThinkingOrbClassNamesType`                                                                          | -                      | -       | ✓      |
| styles      | Semantic styles; only `root` on the single node                                                                                      | `ThinkingOrbStylesType`                                                                              | -                      | -       | ✓      |
| prefixCls   | Style prefix                                                                                                                         | `string`                                                                                             | -                      | -       | ×      |
| rootClass   | Root element class                                                                                                                   | `string`                                                                                             | -                      | -       | ×      |

The component has no events or slots.

### Methods {#methods}

| Name          | Description            | Type                        | Version |
| ------------- | ---------------------- | --------------------------- | ------- |
| nativeElement | The canvas it draws on | `HTMLCanvasElement \| null` | -       |

## Design Token {#design-token}

<ComponentTokenTable component="ThinkingOrb" provider="XProProvider"></ComponentTokenTable>
