---
group:
  title: Plugins
  order: 6
title: Custom Plugins
order: 5
---

## When to Use

Use this when you need syntax extensions (for example `:::note` or `==highlight==`) and want to map them to domain-specific components.

## Examples

<!-- prettier-ignore -->
<demo src="./demo/custom-plugin.vue">Custom Plugin</demo>
<demo src="./demo/marked-plugin.vue">Marked-style Plugin</demo>

## Notes

The bundled `marked` is now v18, and `config` exposes marked's `MarkedExtension` / `TokenizerAndRendererExtension` directly. After upgrading to the matching release of this package, re-check custom extensions against the [marked 17](https://github.com/markedjs/marked/releases/tag/v17.0.0) and [marked 18](https://github.com/markedjs/marked/releases/tag/v18.0.0) breaking changes: v17 changed the list token (the checkbox token moved into the list tokenizer, the loose-list text token became a paragraph, the `listitem` renderer was simplified) and v18 no longer keeps the trailing blank line inside block-level tokens (`raw` changes).
