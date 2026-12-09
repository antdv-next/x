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

The figure is a "dot-lattice sphere": **the whole sphere is made of dots only** — no core, no skeleton great circles, no outline and no glow.

- Dots are spread evenly on a **Fibonacci sphere** (`y = 1 - 2(i + 0.5) / n`, consecutive dots about 137.5° apart in longitude) rather than a latitude–longitude grid, so nothing bunches up at the poles.
- The dot count follows the size: `clamp(round(size × 4), 24, 320)` — about 80 dots at 20px and 256 at 64px, never fewer than 24.
- The dot radius grows sub-linearly with size and shrinks with density so coverage stays stable: `(size / 64) ** 0.6 × 0.72 × sqrt(4 / density)`. No dot is ever smaller than 0.45px, which would render as a grey haze.
- The camera is orthographic and looks down from about 18° above the equator. The sphere only sways back and forth within ±30° of yaw; it never spins round at a constant rate.
- **Volume comes entirely from the density, size and brightness of the dots — no rings or core are drawn to help.** Three depth cues hold at once:
  - **Depth scaling**: with `d = (z + 1) / 2` (0 = straight behind, 1 = straight ahead), a dot's projected radius is multiplied by `0.5 + 1.4d`, 1.9× the base radius at the front;
  - **Depth fading**: opacity is `max(0, (d - 0.3) / 0.7)`, fully transparent in the back 30% of depth, so the far side never smears into a grey rim;
  - **Occlusion**: dots are split by the sign of their depth into a back and a front bucket; the back is drawn first and front dots cover what lies behind them.
- Each bucket gets a layer of `dotColor` first, then a layer of `activeColor`. Signal strength is expressed only as the opacity of the active layer, never by interpolating between the two colors per dot. Each layer is a single ink, so blending does not depend on draw order and no per-dot depth sort is needed.

All seven activities share this sphere and only change **how bright regions move through the lattice and how dots leave or return to the surface**, so the figure keeps its identity when the state changes. Each activity is recognized by its shape on the sphere; color only emphasizes the signal:

| Activity     | Recommended agent phase                       | Shape on the sphere                                                                                            |
| ------------ | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `thinking`   | Reasoning, planning, analysing the question   | Two antipodal bright patches light up in turn, spreading from a point and drawing back; the axes rotate        |
| `searching`  | Search, retrieval, going through sources      | A latitude band sweeps from north to south (a moving ellipse) and lights the dots inside it                    |
| `solving`    | Problem solving, constraints, combining plans | Dots leave the surface radially, tethered to neighbours, then settle back one by one with a flash              |
| `working`    | Tool calls, code execution, long tasks        | An arc of signal travels along a tilted great circle, lighting the dots it passes and leaving a trail          |
| `connecting` | Connecting services, tools or sub-agents      | Dots gather radially onto the sphere, a ring of nearest neighbours links into a loop, and its inside lights up |
| `listening`  | Waiting for voice or text input               | Radial ripples spread from the front (concentric rings fading with depth) while dots rise and fall             |
| `responding` | Streaming the answer                          | A meridian sweeps across the front in reading order, linking its dots north to south and leaving a glow        |

Principles:

- Motion is not random decoration: every figure is a deterministic function of time with no random numbers, and each 2.4–3.6s cycle loops seamlessly.
- A calm rhythm: no constant fast spinning, flashing or large glows, so it can stay on screen in enterprise UIs.
- Switching takes about 220ms: dot positions, brightness and yaw interpolate while the old and new links cross-fade; the lattice stays fully visible throughout.
- The sphere relies on the contrast of the dots themselves, so `dotColor` defaults to `colorTextTertiary`, and to the brighter `colorTextSecondary` in dark themes. Avoid very faint custom colors, or the sphere turns into a grey disc.
- **What 20px can do**: below 36px no links are drawn. The orb keeps the sphere's outline, depth and direction of motion readable, but telling all seven activities apart needs 40px or more (such as `avatar`). Pair inline orbs with visible status text when the exact phase matters.
- In RTL the sphere is not mirrored; only the directional `responding` sweeps right to left.

## Accessibility {#accessibility}

- The canvas has `role="img"` and a localized `aria-label` per activity ("Thinking", "Searching", …), which `ariaLabel` overrides.
- When visible status text already sits next to it, pass `aria-hidden="true"` to mark it decorative: it then uses `role="presentation"` and drops the label.
- It is not focusable and has no interaction; `paused` does not change what it means.
- State is never conveyed by color alone: every activity has a distinct shape.
- Under `prefers-reduced-motion: reduce` it does not animate and draws each activity's representative frame instead.

## Performance {#performance}

- Drawn with Canvas 2D: 3D rotation, orthographic projection and depth bucketing run in plain TypeScript inside the engine, with no WebGL, SVG filters or animation libraries and no new runtime dependency, so many instances on one page never hit the browser's WebGL context limit.
- All instances on a page share one `requestAnimationFrame` loop; a paused or reduced-motion orb with no transition in flight does not subscribe at all and draws only when something changes.
- Time stops advancing when the orb leaves the viewport (`IntersectionObserver`) or the page is hidden (`visibilitychange`), and resumes from the same phase.
- Each frame only paints the canvas, never writes reactive Vue state, reuses fixed-size buffers and creates no gradients. Dots are only split into a back and a front bucket by the sign of their depth, and dots sharing an opacity level are filled as one path, so a frame is O(n) with no sorting. A frame draws about 100–300 dots (20–64px); the shared clock, off-screen pausing and the DPR cap keep that cheap.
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
