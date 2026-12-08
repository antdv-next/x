---
group:
  title: 插件集
  order: 6
title: 自定义插件
order: 5
---

## 何时使用

当你需要扩展语法（例如 `:::note`、`==highlight==`）并将其映射为业务组件时使用。

## 代码演示 {#examples}

<!-- prettier-ignore -->
<demo src="./demo/custom-plugin.vue">自定义插件</demo>
<demo src="./demo/marked-plugin.vue">Marked 风格插件</demo>

## 注意事项

渲染器内置的 `marked` 已升级到 v18，`config` 直接暴露 marked 的 `MarkedExtension` / `TokenizerAndRendererExtension`。升级到本项目对应版本后，自定义扩展请对照 [marked 17](https://github.com/markedjs/marked/releases/tag/v17.0.0) 与 [marked 18](https://github.com/markedjs/marked/releases/tag/v18.0.0) 的 breaking changes 检查：17 调整了列表 token（checkbox token 移入列表 tokenizer、宽松列表的文本 token 变成 paragraph、`listitem` renderer 简化），18 不再保留块级 token 尾部的空行（`raw` 内容变化）。
