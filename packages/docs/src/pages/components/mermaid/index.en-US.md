---
title: Mermaid
description: Render Mermaid diagrams with image/code view switching, zoom, drag, download and copy actions.
group:
  title: Feedback
  order: 4
---

## When To Use

- Render Mermaid diagrams in chat and AI response scenarios.
- Provide both visual diagram mode and source-code mode.
- Allow users to inspect, zoom, and export diagrams.

## Examples

<demo src="./demo/basic.vue">Basic</demo>

<demo src="./demo/custom-header.vue">Custom Header</demo>

<demo src="./demo/header-actions.vue">Header Actions</demo>

<demo src="./demo/with-xmarkdown.vue">With XMarkdown</demo>

## API

### Props

| Property             | Description                                             | Type                                                                                                   | Default                                                        |
| -------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| content              | Mermaid source code                                     | `string`                                                                                               | -                                                              |
| renderType           | Render type (controlled)                                | `'image' \| 'code'`                                                                                    | -                                                              |
| defaultRenderType    | Initial render type (uncontrolled)                      | `'image' \| 'code'`                                                                                    | `'image'`                                                      |
| header               | Custom header node, set `null` to hide header           | `VNodeChild \| null`                                                                                   | -                                                              |
| config               | Mermaid initialize config                               | `MermaidConfig`                                                                                        | -                                                              |
| actions              | Default header action config                            | `{ enableZoom?: boolean; enableDownload?: boolean; enableCopy?: boolean; customActions?: ItemType[] }` | `{ enableZoom: true, enableDownload: true, enableCopy: true }` |
| codeHighlighterProps | Extra props for built-in `CodeHighlighter` in code mode | `Partial<Omit<CodeHighlighterProps, 'content' \| 'language'>>`                                         | -                                                              |
| classes              | Semantic class overrides                                | `Partial<Record<'root' \| 'header' \| 'graph' \| 'code', string>>`                                     | -                                                              |
| styles               | Semantic style overrides                                | `Partial<Record<'root' \| 'header' \| 'graph' \| 'code', CSSProperties>>`                              | -                                                              |

### ItemType

`actions.customActions` accepts `ItemType[]`:

```ts
type ItemType = {
  key?: string | number;
  label?: string;
  icon?: VNodeChild;
  onItemClick?: (info?: ItemType) => void;
  danger?: boolean;
  subItems?: Omit<
    ItemType,
    "subItems" | "triggerSubMenuAction" | "actionRender"
  >[];
  triggerSubMenuAction?: MenuProps["triggerSubMenuAction"];
  actionRender?: ((item: ItemType) => VNodeChild) | VNodeChild;
};
```

### Slots

| Slot Name | Description        | Type                                            |
| --------- | ------------------ | ----------------------------------------------- |
| `header`  | Custom header area | `(scope: MermaidHeaderSlotScope) => VNodeChild` |

`MermaidHeaderSlotScope` provides the following properties:

| Property      | Description                                  | Type                                |
| ------------- | -------------------------------------------- | ----------------------------------- |
| renderType    | Current render type                          | `'image' \| 'code'`                 |
| setRenderType | Switches the render type                     | `(type: MermaidRenderType) => void` |
| zoomIn        | Increases the diagram scale in image mode    | `() => void`                        |
| zoomOut       | Decreases the diagram scale in image mode    | `() => void`                        |
| resetZoom     | Restores the diagram scale and position      | `() => void`                        |
| download      | Downloads the diagram as a PNG in image mode | `() => void`                        |
| copy          | Copies the Mermaid source                    | `() => Promise<void>`               |

The `header` slot takes precedence over the `header` prop. Passing `header={null}` hides the default header. The `actions` prop only configures actions in the default header.

### Events

| Event             | Description                         | Payload                             |
| ----------------- | ----------------------------------- | ----------------------------------- |
| update:renderType | Triggered when render type changes  | `(next: 'image' \| 'code') => void` |
| renderTypeChange  | Alias event for render type changes | `(next: 'image' \| 'code') => void` |

### Ref

| Property      | Description      | Type             |
| ------------- | ---------------- | ---------------- |
| nativeElement | Root DOM element | `HTMLDivElement` |

## Semantic DOM

<demo src="./demo/semantic.vue" simplify>Semantic DOM</demo>

## Design Token

<ComponentTokenTable component="Mermaid"></ComponentTokenTable>

See [Customize Theme](https://www.antdv-next.com/docs/vue/customize-theme) to learn how to use Design Token.

## Browser Support

Mermaid's browser requirements come from [mermaid](https://github.com/mermaid-js/mermaid) itself. mermaid 11 uses class static blocks, `structuredClone`, and `Object.hasOwn`, so it requires:

| Edge  | Firefox | Chrome | Safari / iOS | Opera |
| ----- | ------- | ------ | ------------ | ----- |
| >= 98 | >= 94   | >= 98  | >= 16.4      | >= 84 |

To support older browsers, transpile `mermaid` (and `@mermaid-js/parser`) in your build, because class static blocks are syntax and cannot be polyfilled, and add polyfills for `structuredClone`, `Object.hasOwn`, and `Array.prototype.at` (e.g. `core-js`). Apps that import `@antdv-next/x` through the ESM entry without rendering `Mermaid` (or tree-shake `Mermaid` away) do not load `mermaid` at runtime (`Mermaid` lazy-loads `mermaid/dist/mermaid.core.mjs` on demand), so they are not affected.
