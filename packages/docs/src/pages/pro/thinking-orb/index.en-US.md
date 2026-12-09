---
title: ThinkingOrb
description: A spherical lattice drawn on Canvas that shows what an agent is doing right now — thinking, searching, solving, working, connecting, listening or responding.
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

The figure is a "spherical lattice": a **sphere** made of nodes, a central core and skeleton great circles.

- **Nodes** are spread evenly over a unit sphere: 12 at avatar size and up (the vertices of an icosahedron), 6 at small sizes (the vertices of an octahedron).
- The **core** sits at the center; the **skeleton** is three faint great circles — the equator and two perpendicular meridians — seen from about 18° above the equator, so they project as ellipses.
- Three depth cues hold at once: front nodes cover back nodes and the core covers everything behind it (**occlusion**); nodes grow toward the viewer, with a front-to-back radius ratio of about 1.67 (**depth scaling**); back nodes and lines fade toward the background (**depth fading**).
- The whole sphere only sways back and forth within ±30° of yaw; it never spins round at a constant rate.

All seven activities share this sphere and only change **how the signal moves over it**, so the figure keeps its identity when the state changes. Each activity is recognized by its shape on the sphere; color only emphasizes the signal:

| Activity     | Recommended agent phase                       | Shape on the sphere                                                                                     |
| ------------ | --------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `thinking`   | Reasoning, planning, analysing the question   | The core probes both ways along an antipodal axis, lighting nodes where it exits; axes take turns       |
| `searching`  | Search, retrieval, going through sources      | A latitude band sweeps from north to south (a moving ellipse) and lights the nodes inside it            |
| `solving`    | Problem solving, constraints, combining plans | Nodes leave the surface radially in a tangle, then settle back one by one with a flash                  |
| `working`    | Tool calls, code execution, long tasks        | An arc of signal travels round a tilted great-circle orbit and lights the nodes it passes               |
| `connecting` | Connecting services, tools or sub-agents      | Nodes gather radially onto the sphere, link along neighbouring edges into a loop, then reach the core   |
| `listening`  | Waiting for voice or text input               | Ripples spread outward from the sphere in the equatorial plane while nodes rise and fall radially       |
| `responding` | Streaming the answer                          | A meridian sweeps across in reading order, lighting and linking nodes while the core sends signal ahead |

Principles:

- Motion is not random decoration: every figure is a deterministic function of time with no random numbers, and each 2.4–3.6s cycle loops seamlessly.
- A calm rhythm: no constant fast spinning, flashing or large glows, so it can stay on screen in enterprise UIs.
- Switching takes about 220ms: node positions, brightness and yaw interpolate while the old and new signals cross-fade; the sphere's outline is always visible.
- **What 20px can do**: below 36px the orb switches to a compact sphere with six nodes, only the equator and an outline. It keeps the sphere's outline, depth and direction of motion readable, but telling all seven activities apart needs 40px or more (such as `avatar`). Pair inline orbs with visible status text when the exact phase matters.
- In RTL the sphere is not mirrored; only the directional `responding` sweeps right to left.

## Accessibility {#accessibility}

- The canvas has `role="img"` and a localized `aria-label` per activity ("Thinking", "Searching", …), which `ariaLabel` overrides.
- When visible status text already sits next to it, pass `aria-hidden="true"` to mark it decorative: it then uses `role="presentation"` and drops the label.
- It is not focusable and has no interaction; `paused` does not change what it means.
- State is never conveyed by color alone: every activity has a distinct shape.
- Under `prefers-reduced-motion: reduce` it does not animate and draws each activity's representative frame instead.

## Performance {#performance}

- Drawn with Canvas 2D: 3D rotation, orthographic projection and depth sorting run in plain TypeScript inside the engine, with no WebGL, SVG filters or animation libraries and no new runtime dependency, so many instances on one page never hit the browser's WebGL context limit.
- All instances on a page share one `requestAnimationFrame` loop; a paused or reduced-motion orb with no transition in flight does not subscribe at all and draws only when something changes.
- Time stops advancing when the orb leaves the viewport (`IntersectionObserver`) or the page is hidden (`visibilitychange`), and resumes from the same phase.
- Each frame only paints the canvas, never writes reactive Vue state, reuses fixed-size buffers (including an insertion sort for depth order) and creates no gradients.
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
