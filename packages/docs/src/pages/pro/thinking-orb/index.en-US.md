---
title: ThinkingOrb
description: A stable Canvas figure that shows what an agent is doing right now — thinking, searching, solving, working, connecting, listening or responding.
order: 5
packageName: x-pro
---

## When To Use {#when-to-use}

- When users should be able to tell what the agent is doing without reading a status line: chat avatars, inline status, the running node of a Thought Chain.
- When one spot has to show several phases in a row (thinking → searching → responding) and the figure should keep its identity across the switch.
- Not for terminal states such as success, failure or cancellation: keep using `ThoughtChain`, `Bubble` or the host UI for those.

## Examples {#examples}

<demo src="./demo/activities.vue">Seven activities</demo>
<demo src="./demo/size.vue">Size</demo>
<demo src="./demo/theme.vue">Light, dark and tokens</demo>
<demo src="./demo/bubble.vue">Streaming in a bubble</demo>
<demo src="./demo/thought-chain.vue">Thought Chain inline icon</demo>
<demo src="./demo/control.vue">Pause and speed</demo>

## Visual Concept {#visual-concept}

The figure is a "lattice": a ring of evenly spaced nodes, a central core and a faint skeleton ring. All seven activities share this structure and only change **how the signal moves through it**, so the figure keeps its identity when the state changes. Each activity is recognized by its shape; color only emphasizes the signal:

| Activity     | Recommended agent phase                       | Shape                                                                         |
| ------------ | --------------------------------------------- | ----------------------------------------------------------------------------- |
| `thinking`   | Reasoning, planning, analysing the question   | The core probes outward along a symmetric pair of spokes that take turns      |
| `searching`  | Search, retrieval, going through sources      | A horizontal scan line sweeps top to bottom and lights the nodes it passes    |
| `solving`    | Problem solving, constraints, combining plans | Nodes leave their slots in a tangle, then settle back one by one with a flash |
| `working`    | Tool calls, code execution, long tasks        | An arc of signal advances along the ring and lights the nodes it passes       |
| `connecting` | Connecting services, tools or sub-agents      | Nodes gather onto the ring, link into a loop, then connect to the core        |
| `listening`  | Waiting for voice or text input               | Ripples spread out from the ring and the nodes rise with them                 |
| `responding` | Streaming the answer                          | Nodes light and link in reading order while the core sends signal ahead       |

Principles:

- Motion is not random decoration: every figure is a deterministic function of time with no random numbers, and each 2–4s cycle loops seamlessly.
- A calm rhythm: no constant fast spinning, flashing or large glows, so it can stay on screen in enterprise UIs.
- Switching takes about 220ms: node positions and brightness interpolate while the old and new signals cross-fade; the base outline is always visible.
- Below 36px the orb uses a compact geometry with six heavier nodes that keeps each activity recognizable, instead of scaling the full one down.
- In RTL the circular structure is not mirrored; only the directional `responding` unfolds right to left.

## Accessibility {#accessibility}

- The canvas has `role="img"` and a localized `aria-label` per activity ("Thinking", "Searching", …), which `ariaLabel` overrides.
- When visible status text already sits next to it, pass `aria-hidden="true"` to mark it decorative: it then uses `role="presentation"` and drops the label.
- It is not focusable and has no interaction; `paused` does not change what it means.
- State is never conveyed by color alone: every activity has a distinct shape.
- Under `prefers-reduced-motion: reduce` it does not animate and draws each activity's representative frame instead.

## Performance {#performance}

- Drawn with Canvas 2D: no WebGL, SVG filters or animation libraries, and no new runtime dependency.
- All instances on a page share one `requestAnimationFrame` loop; a paused or reduced-motion orb with no transition in flight does not subscribe at all and draws only when something changes.
- Time stops advancing when the orb leaves the viewport (`IntersectionObserver`) or the page is hidden (`visibilitychange`), and resumes from the same phase.
- Each frame only paints the canvas, never writes reactive Vue state, reuses fixed-size buffers and creates no gradients.
- Device pixel ratio is capped at 2; size changes update the canvas through `ResizeObserver`.
- Animation follows real time, advancing at most 1/15s per frame, so a stall never fast-forwards it.
- SSR does not touch `window`, `document` or the canvas; drawing starts after mount.

## API {#api}

### Properties {#properties}

Properties marked ✓ can be configured globally through `thinkingOrb` on `XProProvider`.

| Property  | Description                                          | Type                                                                                                 | Default                | Version | Global |
| --------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------- | ------- | ------ |
| prefixCls | Style prefix                                         | `string`                                                                                             | -                      | -       | ×      |
| rootClass | Root element class                                   | `string`                                                                                             | -                      | -       | ×      |
| activity  | Current ongoing activity                             | `'thinking' \| 'searching' \| 'solving' \| 'working' \| 'connecting' \| 'listening' \| 'responding'` | `'thinking'`           | -       | ×      |
| size      | Size; `inline` defaults to 20px, `avatar` to 64px    | `'inline' \| 'avatar' \| number`                                                                     | `'avatar'`             | -       | ✓      |
| speed     | Animation speed multiplier, clamped to 0.25–4        | `number`                                                                                             | token `motionSpeed`    | -       | ✓      |
| paused    | Pause on the current activity's representative frame | `boolean`                                                                                            | `false`                | -       | ×      |
| ariaLabel | Override the default accessible label                | `string`                                                                                             | localized per activity | -       | ×      |

The component has no events or slots.

### Methods {#methods}

| Name          | Description            | Type                        | Version |
| ------------- | ---------------------- | --------------------------- | ------- |
| nativeElement | The canvas it draws on | `HTMLCanvasElement \| null` | -       |

## Design Token {#design-token}

<ComponentTokenTable component="ThinkingOrb" provider="XProProvider"></ComponentTokenTable>
