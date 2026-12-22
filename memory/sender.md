# Sender

## 2026-12-22: slot mode preserves caret on mousedown (upstream diverges)

- Repro: in `Sender` slot mode, place the caret in the middle of text (or
  drag-select) and click another position inside the editor. Upstream (and
  the pre-fix port) force-focuses the editor with no options, which defaults
  `cursor` to `"end"` and dispatches a selection transaction to the end of
  the document. The caret always jumps to the end and cannot be repositioned
  by clicking; drag selection is also overridden.
- Ground truth: in a ProseMirror inline editor mounted on the input root,
  `mousedown` on text has `e.target === inputRoot`. Native browser /
  ProseMirror handling places the caret at the click position and performs
  drag selection; an explicit `focus()` with default `"end"` cursor overrides
  both.
- Upstream behaviour: `ant-design/x` still runs the old handler
  (`if (e.target === inputNode || e.target === containerRef.value) focus()`),
  so clicking text in slot mode always moves the caret to the end.
- Our behaviour: `Sender.tsx` `onContentMouseDown` returns early when
  `inputNode.contains(e.target)`, letting the browser / ProseMirror / nested
  slot controls handle the click. Only clicks on bare `.antd-sender-content`
  padding call `preventDefault()` and focus the input when it (or a node inside
  it) is not already focused; prefix/suffix clicks in non-slot mode keep
  `preventDefault()` except on focusable form controls
  (`input, textarea, select, [contenteditable]:not([contenteditable="false"])`).
- Covering tests: `packages/x/components/sender/__tests__/index.test.tsx` -
  "should preserve caret position when clicking text in slot mode",
  "should focus slot editor when clicking content padding while unfocused
  without resetting caret when focused", "should not steal focus from nested
  slot input on mousedown", "should keep non-slot textarea focus behavior on
  mousedown".
- Decision: keep this downstream divergence; do not align back to upstream's
  `focus()` handler during an upstream sync. The caret jump is a real bug for
  slot-mode consumers.
