---
title: ThinkingOrb
description: A dot-lattice sphere drawn on Canvas that shows what an agent is doing right now — thinking, searching, solving, working, connecting, listening or responding.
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

### Figure {#visual-figure}

ThinkingOrb is a "dot-lattice sphere": **the whole sphere is made of dots only** — no core, no skeleton great circles, no outline and no glow.

- Dots cover the sphere evenly (a Fibonacci sphere), so nothing bunches up at the poles. The count follows the size: about 80 dots at 20px and 256 at 64px.
- The camera looks down from slightly above the equator with an orthographic projection. Each activity carries its own **rigid whole-sphere rotation**, which only changes orientation: the sphere is never stretched or flattened.
- All seven activities share this sphere and only change how it turns, how the bright regions move across the lattice, and how dots leave or return to the surface, so the figure keeps its identity across a switch.

### Depth Cues {#visual-depth}

Volume comes from the dots alone — no rings or core help out. Three cues hold at once:

- **Near is bigger**: dots closer to the viewer are larger; a dot at the very front is about 3.8× the size of one at the very back.
- **Far is fainter**: dots fade towards the back, and the rear of the back hemisphere is fully transparent, so it never blurs into a grey rim.
- **Occlusion**: the back hemisphere is drawn first and the front one over it, so front dots cover the dots behind them.

### Activities {#visual-activities}

Each state is told apart by **its whole-sphere rotation plus the form on the sphere**; color only emphasizes the signal:

| Activity     | Suggested agent phase                          | Rotation | Form on the sphere                                                                                                                                           |
| ------------ | ---------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `thinking`   | Reasoning, planning, analyzing                 | Tumble   | Three spherical waves in different directions overlap; bright patches emerge, split and fade on their own                                                    |
| `searching`  | Searching, retrieving, browsing sources        | Spin     | A ring center wanders widely over the sphere while concentric rings keep closing in on it                                                                    |
| `solving`    | Solving, constraint search, combining options  | Spin     | Three latitude bands stay lit all the way round, neighbouring bands' bright heads flow in opposite directions, and a cross-latitude arc sweeps the other way |
| `working`    | Tool calls, code execution, long-running tasks | Sway     | Dots leave the surface radially, shift and tether to their neighbours, then snap back one by one on a fixed beat with a flash                                |
| `connecting` | Connecting to services, tools or sub-agents    | Spin     | Two bright spiral bands advance in opposite directions around the sphere                                                                                     |
| `listening`  | Waiting for voice or user input                | Sway     | Radial ripples spread out from the front, and dots rise and fall slightly along the radius                                                                   |
| `responding` | Streaming output, composing the answer         | Spin     | A bright band keeps flowing along the longitude (reversed in RTL)                                                                                            |

The three rotations:

- **Spin** (`spin`): turns at a constant rate around the vertical axis, about 7–21 s per revolution.
- **Sway** (`sway`): yaws back and forth within ±30°.
- **Tumble** (`tumble`): turns steadily around a slowly precessing axis, so every part of the sphere comes to the front; about 16.5 s per revolution.

### Design Principles {#visual-principles}

- **Deterministic**: animation follows each instance's local time in seconds. Every frame is a pure function of that time with no random numbers, so the same moment always draws the same frame. There is no shared period and no seamless-loop requirement.
- **Calm rhythm**: every rotation is slow, with no flashing or large glows, so it can stay on screen in enterprise UIs.
- **Continuous switching**: a switch takes about 220ms (token `motionDuration`). Dot positions, brightness and opacity interpolate per dot, the whole-sphere rotation interpolates through a quaternion so the sphere never deforms mid-switch, and old and new links cross-fade. Local time keeps advancing, so a switch never snaps back to the start.
- **Keep colors visible**: the sphere relies on the contrast of the dots themselves, so `dotColor` defaults to `colorTextTertiary`, and to the brighter `colorTextSecondary` in dark themes. Very faint custom colors turn the sphere into a grey disc.
- **What 20px can do**: below 36px no links are drawn. The orb keeps the sphere's outline, depth and direction of motion readable, but telling all seven activities apart needs 40px or more (such as `avatar`). Pair inline orbs with visible status text when the exact phase matters.
- **RTL**: neither the sphere nor its rotation is mirrored; only the directional `responding` band flows the other way.

## Accessibility {#accessibility}

- The canvas has `role="img"` and a localized `aria-label` per activity ("Thinking", "Searching", …), which `ariaLabel` overrides.
- When visible status text already sits next to it, pass `aria-hidden="true"` to mark it decorative: it then uses `role="presentation"` and drops the label.
- It is not focusable and has no interaction; `paused` does not change what it means.
- State is never conveyed by color alone: every activity has its own rotation and shape.
- Under `prefers-reduced-motion: reduce` it does not animate and draws each activity's representative frame instead.

## API {#api}

### Properties {#properties}

Properties marked ✓ can be configured globally through `thinkingOrb` on `XProProvider`.

| Property  | Description                                          | Type                                                                                                 | Default                | Version | Global |
| --------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------- | ------- | ------ |
| activity  | Current ongoing activity                             | `'thinking' \| 'searching' \| 'solving' \| 'working' \| 'connecting' \| 'listening' \| 'responding'` | `'thinking'`           | -       | ×      |
| size      | Size; `inline` is 20px, `avatar` is 64px             | `'inline' \| 'avatar' \| number`                                                                     | `'avatar'`             | -       | ✓      |
| speed     | Animation speed multiplier, clamped to 0.25–4        | `number`                                                                                             | token `motionSpeed`    | -       | ✓      |
| paused    | Pause on the current activity's representative frame | `boolean`                                                                                            | `false`                | -       | ×      |
| ariaLabel | Override the default accessible label                | `string`                                                                                             | localized per activity | -       | ×      |
| prefixCls | Style prefix                                         | `string`                                                                                             | -                      | -       | ×      |
| rootClass | Root element class                                   | `string`                                                                                             | -                      | -       | ×      |

The component has no events or slots.

### Methods {#methods}

| Name          | Description            | Type                        | Version |
| ------------- | ---------------------- | --------------------------- | ------- |
| nativeElement | The canvas it draws on | `HTMLCanvasElement \| null` | -       |

## Design Token {#design-token}

<ComponentTokenTable component="ThinkingOrb" provider="XProProvider"></ComponentTokenTable>

## Performance {#performance}

- Drawn with Canvas 2D: 3D rotation, orthographic projection and depth bucketing run in plain TypeScript inside the engine, with no WebGL, SVG filters or animation libraries and no new runtime dependency, so many instances on one page never hit the browser's WebGL context limit.
- All instances on a page share one `requestAnimationFrame` loop; a paused or reduced-motion orb with no transition in flight does not subscribe at all and draws only when something changes.
- Local time stops advancing when the orb leaves the viewport (`IntersectionObserver`) or the page is hidden (`visibilitychange`), and resumes from the moment it stopped.
- Each frame only paints the canvas, never writes reactive Vue state, reuses fixed-size buffers and creates no gradients; a frame is O(n) with no sorting. A frame draws about 100–300 dots (20–64px); the shared clock, off-screen pausing and the DPR cap keep that cheap.
- Device pixel ratio is capped at 2; size changes update the canvas through `ResizeObserver`.
- Animation follows real time, advancing at most 1/15s per frame, so a stall never fast-forwards it.
- SSR does not touch `window`, `document` or the canvas; drawing starts after mount.

## Implementation Details {#implementation}

::: details Lattice and projection formulas

- **Lattice**: dot `i` has `y = 1 - 2(i + 0.5) / n`, and consecutive dots are a golden angle (about 137.5°) apart in longitude. The count is `n = clamp(round(size × 4), 24, 320)`.
- **Dot radius**: `(size / 64) ** 0.6 × 0.72 × sqrt(4 / density)` — sub-linear in size and scaled back with density so coverage stays stable. No projected dot is ever smaller than 0.45px, which would render as a grey haze.
- **Camera**: orthographic with a fixed pitch of about 18°. `spin` and `sway` add a yaw around the vertical axis on top of that pitch; `tumble` uses its rotation around the precessing axis directly.
- **Depth**: let `d = (z + 1) / 2` (0 = straight behind, 1 = straight in front, `z` being the rotated view depth).
  - Depth scaling: the projected radius is multiplied by `0.5 + 1.4d` — 1.9 at the front, 0.5 at the back;
  - Depth fading: opacity is multiplied by `max(0, (d - 0.3) / 0.7)`, fully transparent within the rearmost 30% of depth.
- **Per-dot opacity**: final opacity = depth fading × `frame.alpha` (default 1). `solving` uses it to dim the dots between bands so the stripes stand out from the lattice.

:::

::: details Painting and switching

- Dots are split into a back and a front bucket by the sign of their depth, and the back is drawn first. Each bucket gets a layer of `dotColor`, then a layer of `activeColor`: signal strength is only the opacity of the active layer, never a per-dot blend between the two colors. One layer is one ink, so the result does not depend on drawing order and no per-dot depth sort is needed; dots sharing an opacity level are filled as one path.
- Each activity is a pure function of its local time `time` in seconds, and its representative frame `representative` is a time in seconds too. Paused and reduced-motion orbs both draw that frame, so it must identify the activity on its own.
- During a switch the old and new frames are mixed by an eased weight: world positions, scale, signal strength and opacity interpolate linearly, while the whole-sphere rotations are converted to quaternions and blended along the shortest path (nlerp), so the result is still a pure rotation.

| Activity     | Whole-sphere rotation                      | Representative frame (s) |
| ------------ | ------------------------------------------ | ------------------------ |
| `thinking`   | Tumble, 0.38 rad/s, slowly precessing axis | 3                        |
| `searching`  | Spin, 0.9 rad/s                            | 0.6                      |
| `solving`    | Spin, 0.3 rad/s                            | 0.2                      |
| `working`    | Sway ±30°, one cycle every 3.6 s           | 2.4                      |
| `connecting` | Spin, 0.5 rad/s                            | 1                        |
| `listening`  | Sway ±30°, one cycle every 2.6 s           | 1                        |
| `responding` | Spin, 0.9 rad/s                            | 1.2                      |

:::
