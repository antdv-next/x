# x-markdown: streaming, math and the Vue API mapping

**This is the single record for `packages/x-markdown`.** It was consolidated on
2026-10-04 from `x-markdown-streaming-sections.md`, `x-markdown-latex.md` and
`x-markdown-streaming-preset.md`; every entry from those files is preserved
below. `memory/upstream-sync.md` (the sync cursor) stays separate.

Read the section that covers what you are about to change, and check that the
change does not undo a decision recorded there.

- **1. `streaming.incremental` section boundaries** — the contract, our
  divergences from `ant-design/x`, the upstream bugs we fix, remaining limits.
- **2. LaTeX plugin and `$` / `$$` / `\[` math** — what is synced, what was
  missed, how the splitter treats math.
- **3. Streaming preset, typewriter and the Vue API mapping** — the
  downstream-only fixes and the Vue API translation.
- **4. Link and paragraph renderer output** — the deliberate renderer
  differences from marked's defaults.
- **5. Bare-URL autolinks and CJK punctuation** — why a bare URL stops at CJK
  punctuation, and the downstream-only re-application of `ant-design/x#2055`.

## 1. `streaming.incremental` section boundaries

**Files:** `packages/x-markdown/src/XMarkdown/composables/useStreaming.ts`
(`trackSectionBoundary` and the `DESIGN CONTRACT` comment above it),
`packages/x-markdown/src/XMarkdown/interface.ts` (`SectionState`, the
`incremental` JSDoc).
**Upstream counterpart:** `ant-design/x` -> `packages/x-markdown/src/XMarkdown/hooks/useStreaming.ts`.
**Origin:** port of `ant-design/x` PR #2061 (upstream commit `8b76d6a`),
landed downstream as `0703ba2`; tracked in issue #225.

### The invariant

While streaming, rendering the sections must produce **exactly** the
whole-document DOM at every point of the stream (and the same DOM as a plain
one-shot render at the end). A boundary may only be placed before a column-0
ATX heading line, and only when that line really starts a new top-level block.

A boundary placed _inside_ a block that the whole-document parse keeps open
changes the rendered markup (a spurious `<h1>` where the full render has code
or raw text). Placing **no** boundary only costs incremental reuse. So every
ambiguity must resolve to "do not split".

### The decision (2026-10-03): ask marked, do not model it

Rounds 1-9 of review produced downstream-only fixes that grew a hand-written
model of marked's block grammar - list-item continuation, blockquote laziness,
paragraph interruption, setext eligibility, the fenced-code / HTML block
rules, marker widths, tab gaps. It reached ~950 extra lines of interacting
state, and every review round found another input where the model and marked
disagreed. It also meant fixing one case routinely broke another.

That model was **deleted** on 2026-10-03. `probeBoundary` now lexes
the current section with the _renderer's own_ marked instance
(`Parser.lex`, wired in `index.vue`) and answers the only question that
matters: does `prefix + "# x\n"` parse into strictly more top-level blocks
than `prefix`? The tracker keeps only the offsets, a `noSplit` flag, a small
conservative raw-block state, and a bounded memo of refusals.

### Deliberate divergences from upstream's file

Upstream's `trackSectionBoundary` is ~62 lines. Ours is structurally the same
shape, plus:

| #   | Divergence                                                                                                                                                                                                                   | Why                                                                                                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Boundaries are verified by lexing the section with the renderer's marked (`probeBoundary` + `openBlock` memo + `Parser.lex`)                                                                                                 | Upstream's char-level fence scanner is blind to containers, so it splits wrongly when a fence is reopened at top level after a list item ends (upstream bug #1 below)                       |
| 2   | No `HTML_BLOCK_OPEN` catch-all; HTML blocks are decided by marked                                                                                                                                                            | Upstream's "any `<x` line opens an HTML block until a blank line" is a superset approximation that also _misses_ correct splits (e.g. a PI that closes at `?>` before any blank line)       |
| 3   | Raw-block set extended with `<?` (PI), `<!` (declaration) and `<![CDATA[`                                                                                                                                                    | Their raw text is re-interpreted by the browser/DOMPurify - `<?php` opens a bogus comment that can swallow a following `<h1>` open tag (upstream bug #2)                                    |
| 4   | `$$` math: opener must be exactly `$`/`$$` (no trailing whitespace); closer must sit at column 0 with the same run length, only after a non-empty body                                                                       | Matches the bundled LaTeX plugin's rule `^(\${1,2})\n` / `\n\1`; upstream uses `\s*$` and `line.trim() === close`, which close on indented / longer / trailing-space runs (upstream bug #3) |
| 5   | A candidate `#` line is still checked when the fence scanner believes it is inside a fence (no hard fence gate). Raw-opener detection, by contrast, is gated on the renderer's marked (`lineIsCodeContent`), not the scanner | Upstream returns early whenever `fence.inFenced`, so one mis-detected fence poisons every later split (upstream bug #4)                                                                     |
| 6   | `hasUnclosedRawTags` veto (upstream only has `detectUnclosedComponentTags`)                                                                                                                                                  | An unclosed `<div>` is auto-closed by DOMPurify at the section end, which changes the DOM shape                                                                                             |
| 7   | The tracker state machine runs even when `incremental` is off (`record` gates only the recording); upstream skips it entirely                                                                                                | Keeps definitions / raw-block state / line starts correct when `incremental` is switched on mid-stream                                                                                      |
| 8   | One trailing `\r` is stripped before the line classifiers                                                                                                                                                                    | CRLF documents                                                                                                                                                                              |
| 9   | Definitions are decided from marked's `links` map (sticky `]:` gate + a whole-text probe on every pass that has recorded a boundary)                                                                                         | Upstream's `DEFINITION_LINE` latch misses a definition indented into a list item and stops all reuse for the rest of the stream (see the follow-up entries)                                 |

### Upstream bugs we deliberately fix

Each of these is a case where upstream's tracker records a boundary that the
whole-document render does not have. **Do not "align" these away** - the
covering tests fail on purpose.

| #   | Repro (as a document)                                                | Ground truth                                                                                                                               | Upstream                                                                                          | Ours                                | Test                                                                                                                   |
| --- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 1   | `# A\n\n- one\n\n  ```ts\nx.y();\n  ```\n\n## after\n\nmore\n`       | The column-0 body line ends the item and its fence; the indented "closing" line opens a **new** top-level fence, which swallows `## after` | Splits before `## after` -> spurious heading                                                      | No split                            | corpus `listIndentedFence`, guard "does not split on a heading swallowed by the fence a dedenting list fence re-opens" |
| 2   | `</div>\n<?php\n\n# in pi\n\n?>\n\n## after\n`                       | `<?php` runs to `?>`; DOMPurify/browser swallow the `<h1>` open tag                                                                        | Splits before `# in pi` -> different DOM                                                          | No split until the PI closes        | corpus `piAfterHtmlBlock`, `rawBlockStackedInHtmlBlock`                                                                |
| 3   | `$$\nx\n  $$\n\n## B\n\ntail`                                        | The plugin's closer must be at column 0 with the opening run's length                                                                      | Closes the block -> splits                                                                        | No split                            | guard "closes $$ math only at a column-0 delimiter and splits after it"                                                |
| 4   | `- ```ts\n  code\n  ```\n\n## B\n`                                   | The fence is inside the item and closes there; the "closing" line is not a new opener                                                      | The scanner opens a fence on the closing line and never closes it -> **no further splits at all** | Splits at `## B`                    | corpus `fenceOnMarkerLine`                                                                                             |
| 5   | `<div align="center">\n\ntext...\n\n# Title\n\n</div>\n\n## After\n` | The `<div>` is only closed after the heading                                                                                               | Splits inside the container -> DOMPurify auto-closes it                                           | No split until the container closes | guard "does not split while a raw HTML container is open, but angle brackets in code do not veto"                      |

### Remaining limits (accepted)

- `$$` / `\[` math is tracked with a hand-written rule, because the plugin's
  block rule only matches once its **closing** delimiter is present - a
  prefix-based lex cannot see the block at all. Without the plugin registered
  these lines are plain text and the rule is merely conservative.
- A custom marked extension whose block rule also requires its closer (e.g.
  `:::note ... :::`) cannot be seen by a prefix lex, so a `#` line inside it
  may split. Documented: turn `incremental` off when using extensions with
  document-wide state. If this bites, extend the same way math is handled.
- Refusals are memoised for up to `OPEN_BLOCK_MEMO_CHARS` (4096) bytes, so a
  split may be lost right after an open block closes. Losing a split is safe.
  The memo is dropped by the lines that can end the block that caused it (a
  blank line, a line containing `</`) and by a change in the fence scanner's
  verdict; only a refusal caused by an unclosed _fenced code block_ survives
  blank lines (see the memo entry below).
- A raw-opener-shaped line (`$$`, `$`, `\[`, `<pre|script|style|textarea`,
  `<?`, `<!`, `<!--`) outside an open raw block costs two whole-prefix lexes
  (`lineIsCodeContent`), because the char-level fence scanner cannot see a
  fence nested inside a list item and a mis-detected fence there would hide a
  real `$$` block. A document whose code body is full of such lines therefore
  pays O(prefix) per line, with `incremental` off as well. The fix is to derive
  "is this line code body" from one token walk of the current prefix (marked's
  tokens carry `raw`), not to relax the question.
- The definition probe costs one whole-text lex per pass that has recorded a
  boundary, while the `]:` gate is armed and no definition has been found yet
  (a document with `]:` lines but no real definition, streamed in many chunks,
  is the worst case). It cannot be bounded by a line count — see the entry
  below — and a real definition latches `noSplit`, after which it is free.

### Review follow-ups

#### 2026-10-04: a raw opener inside a fenced code block is code, not a block

- **Repro:** `# A\n\npara\n\n```sh\n$$\necho hi\n```\n\n## B\n\nb\n\n## C\n\nc\n`
  (an unpaired `<!--`, a `<pre>` / `<?` without its closer, or a fence nested
  in a list item behave the same).
- **Ground truth:** the `$$` / `<!--` line is fenced-code body, so it is not a
  raw opener; `## B` / `## C` are top-level headings and split normally.
- **Upstream behaviour:** upstream's tracker returns early whenever its char
  fence scanner says `inFenced`, so it never sees these lines — but for the
  wrong reason: its scanner is blind to fences nested in list items.
- **Our behaviour (before this fix):** the raw-opener detection ran on every
  line (the hard fence gate had been removed for the _heading_ check), so a
  raw-opener-shaped line in fence body opened a `state.rawBlock` whose closer
  is ordinary code text. It never closed, every later heading was suppressed,
  and `sections` fell back to `null` — a lost incremental reuse, the rendered
  DOM stayed correct.
- **Decision:** before opening a raw block, ask the renderer's marked whether
  the line is code body (`lineIsCodeContent`: appending the line must grow the
  recursive code-token content). Do **not** re-introduce the char scanner as
  the gate — a mis-detected fence would hide a real `$$` block that a prefix
  lex cannot see.
- **Covering test:** corpus `rawOpenerInFence` (per-character whole-vs-sectioned
  DOM equivalence) and the guard "does not treat a raw opener inside a fenced
  code block as a raw block".

#### 2026-10-04: a definition-shaped line in code or a raw block is not a definition

- **Repro:** `# A\n\npara\n\n# B\n\n```markdown\n[a]: /x\n```\n\n# C\n\ntail\n`
  (the same line inside `$$` math, an HTML comment, or `<pre>` behaves the
  same).
- **Ground truth:** marked extracts no link reference definition from fence
  body, math body or comment body — those lines never yield a `def` token, and
  a later `[a]` reference cannot resolve to them.
- **Upstream behaviour:** upstream's fence gate returned before its
  definition check, so fence body never reached it.
- **Our behaviour (before this fix):** `DEFINITION_LINE` ran before the
  raw-block branch and without a code gate, so such a line set `noSplit = true`
  and discarded the recorded offsets — sections collapsed to `null` mid-stream
  and the rest of the document never split again. Lost reuse only; the rendered
  DOM stayed correct.
- **Decision:** the raw-block branch consumes its body first (order restored),
  and a fence-body line is confirmed with `lineIsCodeContent` before it may set
  `noSplit`. A definition-shaped line inside a type-6 HTML block (`<div>`,
  `<table>`, …) still sets `noSplit` — marked parses no definition there
  either, so that refusal is over-conservative; it is safe (lost reuse only)
  and left as-is rather than growing another hand-written block model.
- **Covering test:** guard "does not disable splitting for a definition-shaped
  line inside a fence or a raw block" (plus the existing "drops all boundaries
  once a reference or footnote definition appears" / nested-definition tests,
  which pin the real-definition path).

#### 2026-10-04: the definition decision is asked of marked, not of the line's position

Supersedes the entry above, which fixed one direction (definitions wrongly
refusing inside code/raw bodies) and opened the other (real definitions wrongly
ignored).

- **Repro:** `# A\n\nsee [a]\n\n# B\n\n$$\n\n[a]: /x\n` (an unclosed `$$` or
  `\[`; the same with or without the bundled Latex plugin registered).
- **Ground truth:** an unclosed `$$` is an ordinary paragraph, so `[a]: /x` is
  a real link reference definition. marked's `links` map contains `a`, the line
  is not inside any open block, and the whole-document render resolves
  `see [a]`.
- **Upstream behaviour:** upstream checks `DEFINITION_LINE` _after_ its
  raw-block branch, so the conservative raw-block state swallows the line and
  the definition is missed; upstream places the boundary and renders `see [a]`
  as literal text. An inherited upstream bug we now fix (upstream's `links`
  map is not consulted at all).
- **Our behaviour (before this fix):** same as upstream after the `fba2f90`
  reorder — the sectioned render emitted `[a]` where the whole render emitted
  `<a href="/x">a</a>`. That is a **wrong boundary**, not a lost split, so
  neither the "refuse is always safe" rule nor the "check whether the
  whole-document render keeps the line inside an open block" rule covers it.
- **Decision:** the definition check now runs _ahead of every block state_ and
  asks the renderer's marked for its `links` map. Nothing a raw-block branch
  consumes can hide a definition, and a definition-shaped line inside a fence,
  comment, `<pre>` or real math body cannot fake one. A `definitionLookahead`
  window (3 lines, cleared by a blank line, since a definition never spans one)
  picks up definitions whose destination/title sits on a later line.
- **Why this closes the class:** link/footnote definitions are the only
  document-global "must refuse" condition. Deciding them from marked instead of
  from the line's position removes the ordering dependence between that
  condition and the over-approximating block state, so adding future raw
  openers can no longer re-open it. It also supersedes the older note that a
  definition-shaped line inside a type-6 HTML block refuses conservatively:
  marked extracts no definition there, so the line no longer refuses and the
  reuse is kept.
- **Covering test:** guard "asks marked, not the line position, whether the
  document has a definition" and corpus `definitionAfterUnclosedMath`
  (per-character whole-vs-sectioned DOM equivalence).

#### 2026-10-04: the definition trigger must be a sound over-approximation

Found while reviewing the entry above; same date, supersedes its trigger.

- **Repro:** `# A\n\nsee [a]\n\n# B\n\n- item\n\n    [a]: /x\n` (also with a
  `1.` marker and five spaces, or a tab instead of four spaces).
- **Ground truth:** marked collects the definition — the label line is
  indented into the list item's content, not four spaces of code — so
  `see [a]` resolves in the whole-document render.
- **Our behaviour (before this fix):** the marked probe was gated on the old
  `DEFINITION_LINE = /^ {0,3}.../` test, which only allows the leading
  whitespace of a _top-level_ definition. A definition indented past three
  columns inside a list item never triggered the probe, so the definition was
  missed and the sectioned render emitted `[a]` where the whole render emitted
  `<a href="/x">a</a>` — a wrong boundary. (Upstream has the same pattern, and
  an earlier revision used `DEFINITION_LINE` as the _decider_, so this hole is
  older than the marked probe.)
- **Decision:** the trigger is a _sound over-approximation_ whose only job is
  to keep the `lex` off the per-line path — the label terminator `]:`, which
  every definition's label line contains. A false positive costs one marked
  `lex`; a false negative would be a wrong boundary, so it must not be made
  more specific than that. The decider stays marked.
- **Covering test:** guard "asks marked, not the line position, whether the
  document has a definition" (indented cases) and corpus
  `definitionIndentedInList` (per-character whole-vs-sectioned DOM
  equivalence).

#### 2026-10-04: the raw-container veto must not pair a line-leading backtick run

Found by the 1000-document differential fuzz (1 failure); unrelated to the
definition work — that input contains no `]:`, so `trackDefinition` is inert.

- **Repro:** `    ```\n<pre>\n    ```\n<pre>\n```sh\n  ```\n</pre>\n# B\n~~~`.
- **Ground truth:** the browser keeps the outer `<pre>` open — line 4 opens a
  second `<pre>` and line 7's `</pre>` closes only that inner one — so the
  whole-document render nests `<h1>B</h1>` inside the still-open `<pre>`, while
  a split before `# B` puts it outside. A boundary there is a wrong boundary.
- **Our behaviour (before this fix):** `hasUnclosedRawTags`
  (`core/detectUnclosedComponentTags.ts`) resolves backtick runs as inline code
  spans with lookahead. The two `    ``` ` lines are an _indented code block_,
  not a paragraph's span, but the span resolution paired them across the
  `<pre>` between them and skipped it: only one `<pre>` was counted, the
  `</pre>` emptied the stack, and the veto passed. The tracker's raw-block
  state is single-level, so it cannot see the nesting either — this veto is the
  only guard, and it failed.
- **Decision:** a run of three or more backticks that _begins its line_ is
  block-level code, never an inline-span opener, so only the run itself is
  skipped and the lines after it stay visible to the tag scan. The change is
  one-directional — it can only make more text visible, so it can only add
  vetoes (refusals), never remove them. Cross-line spans inside a paragraph
  still pair, as the existing code-span test requires.
- **Covering test:** `hasUnclosedRawTags` "does not pair a line-leading
  backtick run into a span across blocks" and the boundary guard "does not
  split out of a nested raw container the tag scan must see".

#### 2026-10-04: the definition probe must not be bounded by a line count

Supersedes the `definitionLookahead` window (3 lines, cleared by a blank line)
in "the definition decision is asked of marked, not of the line's position",
and that entry's premise that a definition never spans a blank line.

- **Repro:** `# A\n\nsee [a]\n\n# B\n\n[a]:\n/url "t1\nt2\nt3\nt4\nt5"\n`, and
  the same with a blank line inside the title
  (`'# A\n\nsee [a]\n\n# B\n\n[a]:\n/url "t1\n\nt2"\n'`).
- **Ground truth:** marked (16.4.2, verified) accepts a link-reference title
  spanning any number of lines — blank lines included — and only adds the
  definition to its `links` map once the closing quote has arrived. The
  definition completes on a line the window had already left.
- **Upstream behaviour:** upstream latches on `DEFINITION_LINE` for the rest of
  the stream (sound but lossy: any `]:` line kills incremental reuse).
- **Our behaviour (before this fix):** the window expired before the title
  closed, `noSplit` was never set, and the boundary before `# B` survived:
  section 1 rendered `see [a]` where the whole render emitted a link — a wrong
  boundary, and a regression against upstream's latch.
- **Decision:** no window at all. The sticky `]:` gate (sound
  over-approximation, entry above) decides only whether to ask; the question is
  asked of marked on the whole accumulated text, once per pass, and `noSplit`
  discards any offsets already recorded, so a late yes still collapses the
  sections. The probe is deferred further, to passes that have recorded a
  boundary: with no boundary `sections` is null whatever the answer, and by the
  end of the pass the offsets include every boundary recorded in it, so a
  boundary that is about to be used was always covered by a probe on the text
  that contains it.
- **Covering test:** guard "keeps asking marked while a definition can still
  complete"; its last assertion pins that a title that never closes is _not_ a
  definition, so the boundaries stay.

#### 2026-10-04: the raw-container veto's backtick guard is not one-directional

Supersedes "the raw-container veto must not pair a line-leading backtick run",
whose claim "it can only make more text visible, so it can only add vetoes,
never remove them" is false: the guard skipped text that upstream's scanner
still scanned, so on `<div>`-shaped inputs upstream vetoed and the branch split.

- **Repro:** `hasUnclosedRawTags("<div>\n\n    ```\n    </div>\n    ```\n")` —
  upstream `true`, branch `false` (a branch regression); and
  `hasUnclosedRawTags("```foo``` <div> ```\n")` — upstream `false`, branch
  `true` before the line classifier learned the info-string rule. In both, the
  whole-document render nests a later `<h1>` inside the still-open `<div>`, so
  a boundary there changes the DOM.
- **Ground truth (all verified against marked, not from memory):** a run of
  three or more backticks indented four columns is an _indented code block_,
  whose body the browser never sees; a line-leading backtick run whose info
  string contains a backtick is not a fence at all (` ```foo``` ` is a
  paragraph with an inline code span, and the `<div>` after it is real HTML); a
  line beginning with a type-6 tag interrupts a paragraph, so a paragraph's
  opening backtick run cannot pair with a backtick after such a tag; the
  self-closing slash is ignored on non-void HTML elements, so `<div/>` opens a
  `<div>` nothing closes; and an uppercase-spelled tag is deleted wholesale by
  `protectCustomTags` before the renderer parses.
- **Our behaviour (before this fix):** the guard skipped every line-leading
  run — including the second of two runs on one line, making the _third_ pair —
  so the veto missed containers, and the self-closing/uppercase shapes were not
  containers at all. The self-closing and type-6-interruption holes are
  pre-existing (upstream has them); the indented-run and info-string holes came
  with this branch.
- **Decision:** classify a line-leading run the way the tracker's fence scanner
  does (`classifyRawScanLine`: at least three markers, at most three spaces of
  indent, no backtick in a backtick fence's info string). A run indented four
  columns starts an indented code block, and the block is skipped (first line
  plus blank-or-indented ones); a tilde run is always skipped (it has no span
  semantics); otherwise the ordinary span pairing applies, and its lookahead
  stops only at a blank line or at a line beginning with a tag from CommonMark's
  type-6 list (plus `pre`/`script`/`style`/`textarea` as openers) — derived by
  asking marked, not at every `<`. The container stack pushes uppercase tags and
  non-void self-closing ones.
- **Covering test:** `hasUnclosedRawTags` cases for the indented run, the
  info-string backtick, type-6 interruption, the self-closing slash and
  uppercase tags; corpora `indentedCodeBlockHoldsCloser`,
  `backtickInfoStringWithTag`, `backtickSpanAcrossHtmlBlock`,
  `selfClosingNonVoidTag` (per-character whole-vs-sectioned DOM equivalence).

#### 2026-10-04: the splitter's oracle lexes the text the renderer parses

- **Repro:** with `escapeRawHtml: true`,
  `# A\n\nsee [a]\n\n<filler>\n\n# B\n\n<pre>\n\n[a]: /x\n\n</pre>\n\n# C\n\ntail\n`
  (the escaped `<pre>` is text, so the definition is live); and with
  `protectCustomTags` (the default) a `#` line inside a `<BR>…</BR>` region
  (the renderer deletes the region, so the line is not a heading).
- **Ground truth:** `parse()` runs `protectCustomTags` and then
  `escapeRawHtml` before marked sees the source, so a lex of the raw source asks
  marked about a different document — the two answers can disagree, which is the
  one thing the oracle must never do.
- **Our behaviour (before this fix):** `Parser.lex` lexed the raw source, so
  with `escapeRawHtml` the definition stayed hidden inside an HTML block, the
  boundary was placed, and section 1 rendered `see [a]` where the whole render
  emitted a link (a branch regression: upstream's line-regex rule latched on the
  `]:` line regardless). The `protectCustomTags` direction was pre-existing.
- **Decision:** one `preprocess` shared by `parse` and `lex`. Each section is
  still preprocessed on its own before it is rendered — the corpora compare that
  against the whole-document render, and the region can only be deleted when it
  is complete.
- **Covering test:** guard "asks marked about the same preprocessed text the
  renderer parses" (both option sets), the DOM test "matches with a definition
  that only escapeRawHtml makes live", and corpus `protectedCustomTagRegion`.

#### 2026-10-04: the refusal memo is bounded by what can end the block

Found by review: one cost regression and one lost split, both in the heading
memo (`state.openBlock`).

- **Repro (cost):** a fenced block of 300 column-0 `#` lines separated by blank
  lines (a shell/YAML snippet) re-lexed the whole prefix twice per line — 570
  lexes for 4.4 KB, quadratic in the block, because every blank line dropped the
  memo. Upstream's char-fence gate made this case free.
- **Repro (lost split):** `# A\n\n<pre>\n\n</pre >\n# x\n</pre>\n## B\n\n` — the
  raw-block tracker's close check is deliberately loose (`</pre…` counts as the
  closer), so the tracker is already outside the block when `# x` arrives, the
  oracle refusal there is memoised, and the memo then swallowed `## B` although
  `</pre>` had ended the block. Upstream (whose close check requires `>`) kept
  the split.
- **Ground truth:** a fenced code block's body may contain blank lines and
  closing-tag-shaped text; an HTML block and a table end at a blank line; a
  type-1 raw block ends at its closing tag.
- **Decision:** the memo records whether the refusal was caused by an unclosed
  fenced code block (`probeBoundary` reads marked's last top-level token — a
  fenced `code` token — which is also where the probe's two lexes are now
  interpreted). Only such a memo survives a blank line; any memo is dropped by a
  blank line, by a line containing `</`, and by a change in the fence scanner's
  verdict. `memo.sectionStart` is gone: `offsets` only changes together with
  clearing the memo, so a live memo always belongs to the current section. The
  scanner's `inFenced` cannot stand in for `fenceCause`: it is over-eager for a
  fence inside a list item, where the block marked really swallowed the heading
  with is not the fence at all.
- **Covering test:** guard "memoises a refused heading across the blank lines
  inside a fence" (asserts the lex count; red at 122 calls without
  `fenceCause`), guard "keeps a closing-tag lookalike from ending a raw block
  early or losing a later split" (the `</pre >` case), and corpus
  `twoSpaceWsOnlyStartsList`, whose fence lives in a list item.

### How it is verified

- `packages/x-markdown/src/XMarkdown/__tests__/incremental.test.ts`: per
  character whole-vs-sectioned DOM equivalence over the corpora, plus boundary
  guards. Its "does not split" assertions are the specification.
- Differential fuzz: feed random documents built from mixed
  heading/fence/list/quote/HTML/math/tab lines one character at a time and
  compare sectioned vs whole render at every step. 800 documents x 2 seeds
  produced 0 divergences on 2026-10-03.

### Do not

- Do not re-add a hand-written model of marked's block grammar to make one
  input split again. If a split is missing, the fix is to improve how we _ask_
  marked (or to accept the refusal), never to predict it ourselves.
- Do not "align" the divergences above back to upstream without reading this
  file: they are upstream bugs, not porting mistakes.

## 2. LaTeX plugin and `$` / `$$` / `\[` math

**Files:** `packages/x-markdown/src/plugins/Latex/index.ts`,
`packages/x-markdown/src/plugins/Latex/__tests__/index.test.ts`, the theme
rules for `.inline-katex` / `.block-katex`
(`packages/x-markdown/src/XMarkdown/index.css` and the two `themes/index.css`
copies).
**Upstream counterpart:** `ant-design/x` -> `packages/x-markdown/src/plugins/Latex/`.
**Splitter side:** how the streaming section tracker treats math is recorded in
section 1 of this file (divergence #4 and remaining limit #1).

### Synced (aligned)

- **Currency is not math** - upstream `fix(markdown): avoid parsing currency as
LaTeX` (#1997 line) plus `allow escaped dollar signs inside inline formulas`.
  Downstream commit `c463ec1`. The plugin implements Pandoc's single-dollar
  rules in `isValidInlineDollarMatch`: `$12, $20` and `$ x $` are not math,
  `$$...$$` is exempt, and `\$` inside a formula is not a closing delimiter.
  Covered by the currency / escaped-dollar / single-dollar-rule tests.

### Fixed on 2026-10-03: multi-line `\[...\]` was not ported

Upstream `feat(latex): support render block latex in inline` +
`feat(latex): block latex use span insteadof div` (the `#1859` feat/latex
line, merged 2026-04-12) marks an inline `\[...\]` run whose content spans a
newline as `isBlock` and renders it with `<span class="block-katex">`; a
single-line `\[...\]` stays `<span class="inline-katex">`.

This had **not** been ported: our plugin never emitted `block-katex`, while our
theme already carried `.x-markdown .block-katex { display: block; margin: 1em
0 }` copied verbatim from upstream - a dead rule. Repro (before the fix):
mounting with `config: { extensions: latexPlugin() }` and
`content\n\[\frac{a}{b}\n\]\ncontent` produced `.inline-katex` and no
`.block-katex`, where upstream produces the opposite.

Fixed in the plugin (the newline test must run before `trim()`), with the two
upstream cases added as tests ("should render multi-line `\[..\]` as a
block-level formula", "should still render single-line `\[..\]` as an inline
formula").

### Known gaps to re-check on the next sync

- Our plugin test file is a subset of upstream's (~20 cases). Upstream cases
  without an obvious downstream twin: inline `$$\n...\n$$`, inline
  `\[\n...\n\]`, block `$$...$$` on one line, `align*` replacement, empty
  content, "content without LaTeX", `throwOnError: true`. Verify each on the
  next sync instead of assuming coverage.
- Only upstream commits up to `8b76d6a` are visible in the local clone
  (`.sync-upstream.json` cursor is `8b76d6a`, tag 2.9.0). Anything newer about
  `$` / LaTeX needs a fetch before it can be compared.

### Do not

- Do not "simplify" the plugin to always emit `.inline-katex`; the
  `block-katex` path is upstream behaviour with theme support already in place.
- Do not move math out of the streaming tracker's raw-block state without
  reading why it is there: the plugin's block rule only matches once its
  closing delimiter is present, so a prefix-based marked check cannot see the
  block.

## 3. Streaming preset, typewriter and the Vue API mapping

**Files:** `packages/x-markdown/src/XMarkdown/utils/streaming.ts` (the preset),
`composables/useTypewriter.ts`, `components/AnimationText.vue`,
`components/Section.vue`, `index.vue`.
**Upstream counterpart:** `ant-design/x` -> `hooks/useTypewriter.ts`,
`AnimationText.tsx`, `Section.tsx`, `utils/memo.ts`, `index.tsx`.
**Origin:** port of `ant-design/x` PR #2061 (`8b76d6a`), landed as `7b6b587`
(#226) and `6ea3c9d` (#229).

### Deliberate divergences (not the marked-oracle kind)

Same rule as the rest of this file: these are fixes for real bugs, and a
review that reports them is reporting upstream's behaviour.

| #   | Where                             | Divergence from upstream                                                                                                                          | Why                                                                                                                                                                                                                                                                              |
| --- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `utils/streaming.ts` `PRESET`     | adds `animationConfig: Object.freeze({ splitBy: "sentence" })`                                                                                    | `streaming={true}` opens the typewriter while `enableAnimation` defaults to true; with the default `splitBy: "chunk"` every frame's few revealed characters become their own fade-in node, so a long answer accumulates thousands of them. Upstream's preset leaves the default. |
| 2   | `useTypewriter` `scanBoundaries`  | opening / closing fences may be indented 0-3 spaces (`lineIndent`)                                                                                | CommonMark, and it must agree with `feedFenceState` in `useStreaming`; upstream's scanner only recognises column-0 fences, so an indented fence's body is treated as prose and sentence-split                                                                                    |
| 3   | `useTypewriter` `scanBoundaries`  | a closing fence must be followed by whitespace only (`lineTailBlank`)                                                                             | CommonMark: a line like ` ```js ` inside a fenced block is body text, not the terminator                                                                                                                                                                                         |
| 4   | `useTypewriter`                   | inline-code backtick run length (`inlineCodeLen`, `backtickRun`, `settleBacktickRun`)                                                             | CommonMark: a run of N backticks is closed only by a run of exactly N; upstream toggles on every backtick                                                                                                                                                                        |
| 5   | `useTypewriter`                   | `safeWindowStart` and `streamSafeEnd`                                                                                                             | The `Intl.Segmenter` window must start at a real cluster start (a window opened mid-cluster reports boundaries that do not exist), and a trailing high surrogate / ZWJ must be held back or the typewriter shows U+FFFD / a half-joined emoji                                    |
| 6   | `components/AnimationText.vue`    | props are flattened (`splitBy`, `delimiters`, `maxSentenceChars`, `fadeDuration`, `easing`) instead of upstream's single `animationConfig` object | Vue SFC API; `index.vue` unpacks `streaming.animationConfig` into them. Sentence-splitting semantics and defaults match upstream                                                                                                                                                 |
| 7   | `utils/memo.ts`                   | not ported                                                                                                                                        | `arePropsEqualIgnoringDomNode` is a `React.memo` comparator with no Vue equivalent; downstream relies on the documented stable `components` / `componentsProps` references instead                                                                                               |
| 8   | `Parser.lex` + `index.vue` wiring | ours only                                                                                                                                         | Feeds the section tracker's marked oracle - see section 1                                                                                                                                                                                                                        |

### Verified aligned

- `plugins/Latex` - after the `isBlock` port recorded in section 2.
- `AnimationText` sentence splitting: same defaults (`。！？.!?\n`),
  `maxSentenceChars: 120` and cap-while-waiting behaviour as upstream.

### Do not

- Do not "align" divergences 1-5 back to upstream: they fix the preset's
  fade-in node explosion, mis-detected fences in the typewriter scanner, and
  half-cut emoji / flags. When porting a future upstream typewriter change,
  keep them and re-run `composables/__tests__/useTypewriter.test.ts`.
- Do not add a Vue equivalent of `arePropsEqualIgnoringDomNode` without
  reconsidering the `components` / `componentsProps` stability convention that
  replaced it.

### 2026-12-08: highlight fade engine port (`ant-design/x#2089`)

- **What:** `animationConfig.engine: "dom" | "highlight"` (default `dom`).
  `highlight` diffs the root's text by common prefix/suffix and paints only the
  changed ranges through the CSS Custom Highlight API; the DOM fade stands down
  while it runs. Missing API / runtime failure / `prefers-reduced-motion` falls
  back to `dom`. Module `animation/highlightFade.ts` is framework-agnostic;
  `composables/useHighlightFade.ts` is the Vue lifecycle port.
- **Vue mapping that must be kept:**
  - `useSyncExternalStore` -> `shallowRef(isHighlightFadeSupported())` plus
    store subscribe/unsubscribe. During hydration the first client render must
    keep the DOM-fade markup (server snapshot is `false`); the switch happens in
    `nextTick` after mount, using `getCurrentInstance()?.vnode.el` to detect
    hydration. Without this Vue reports a hydration node mismatch.
  - All upstream baseline rules: content rendered before activation is taken
    over as-is; a stopped stream's text is visible; a resumed stream fades only
    the delta. Controllers are disposed when `mounted`/`active` changes, not
    only when going inactive.
  - Top-level `v-if` comment placeholders (`<!--v-if-->`) are skipped when
    reading root text: `element.textContent` already excludes comments, but a
    top-level comment node's own `textContent` is its data and would corrupt
    offsets.
  - `<DebugPanel v-if="debug" />` is a **sibling** of the root, as in upstream
    (`<><div ref={rootRef}>…</div>{debug ? <DebugPanel /> : null}</>`). The root
    is therefore one node of a fragment: `index.vue` sets
    `inheritAttrs: false` and binds `v-bind="$attrs"` on the root `div` so
    `class` / `style` / `id` / listeners keep landing there. Inside the root the
    engine would diff the panel's labels too and repaint them on every
    FPS/memory update. Consequence for tests: `wrapper.element` is the parent
    for a fragment root, so read the wrapper through `wrapper.find(".x-markdown")`
    or `getRootNodes()`.
- **Testing:** jsdom has no `CSS.highlights` / `Highlight`; mock `CSS`,
  `Highlight`, `CSS.supports`, `matchMedia` and `requestAnimationFrame` as in
  `__tests__/highlightFade.test.ts` (40 cases). A re-created root/section must
  not reuse a stale controller.
- **API:** `useHighlightFade` / `highlightFade` stay internal (not exported
  from `composables/index.ts` or the package barrel), matching upstream.

### 2026-12-08: inline construct right after a list marker (`ant-design/x#1995`)

- **What:** the list recognizer now hands over to a link / image / inline code
  that starts immediately after the marker (`- [text](htt` used to be committed
  as raw markdown, so the placeholder never appeared). GFM task markers
  (`[ ]` / `[x]` / `[X]` followed by whitespace) still commit as list text, and
  `[x](` stays a link whose label is `x`.
- **Divergence:** upstream #1995 keeps the list token pending for _any_ `[`
  rest, so `- [注] 第一点\n- 第二点\n\n后续段落` and `- [WIP] 计划\n\n正文` render
  **empty** until `hasNextChunk` turns false — the item and everything after it
  are held. Our rule is bounded: after `]`, text other than `(` or a line break
  settles the item as list text (`/^\[[^\]\r\n]{0,1000}\]?$/` stays pending).
- **Why:** the same 1000-char / no-newline bound as
  `STREAM_INCOMPLETE_REGEX.link` — a link label cannot span a line break — and
  a streaming render that stays blank for the rest of the answer is worse than
  committing an ambiguous item as text. `getCommitPrefix` uses the same
  `^\[[^\]\r\n]{0,1000}\]\(` test, so a `](` further down the buffer cannot make
  the marker hand over.
- **Covering test:** `useStreaming.test.ts` → "useStreaming inline construct
  right after a list marker" (task markers, single-char labels, and the
  "does not hold the rest of the stream pending" block with both repro inputs).
- **Not covered on purpose:** a label that itself contains `]` (`- [[x]](htt`)
  stays raw text instead of handing over. Widening the handover test to the
  link rule's greedy `^\[[^\r\n]{0,1000}\]\(` would also flip
  `- [注] 见 [文档](htt` and `- [WIP] see [link](htt` from visible text to a
  pending placeholder mid-stream, because the greedy label matches up to the
  last `](` in the line. The nested-bracket shape is rarer than a bracketed tag
  followed by a link, and it is not a regression (it rendered raw before the
  #1995 port too).

### 2026-12-08: a closed link label settles once prose follows it

- **What:** `[label]` stays pending only while it can still become
  `[label](dest)`: nothing after the `]`, or a `(` directly after it. Text after
  the `]` — `[1] citation`, `see [^1] note`, `it [works] fine`, `![a] b` —
  commits as text, so the rest of the line renders during the stream.
- **Divergence:** upstream's `STREAM_INCOMPLETE_REGEX.link[1]` / `image[1]` are
  `\]\(*`, i.e. zero `(` allowed, so the rest of the line stayed pending and
  disappeared until `hasNextChunk` turned false. Not a regression from
  #1995/#2023 — those patterns shipped with the original #2061 port, so it is a
  pre-existing hole this entry closes deliberately.
- **Decision:** three patterns per token — open label (`[label`), closed label at
  the buffer's end (`[label]`, the next char decides), confirmed destination
  (`[label](dest`, unfinished). Same rule as the list marker's handover above,
  and the same 1000-char / no-newline bound.
- **Covering test:** `useStreaming.test.ts` → "useStreaming a closed link label
  in prose" (prose after the label renders; `[label]` / `![alt]` still pending;
  handover to the placeholder once `(` arrives).

### 2026-12-19: upstream caught up on typewriter fence & backtick-run rules (`ant-design/x#2107`, `#2108`)

- **Supersedes §3 table rows #2, #3, and #4** (the original rows are kept above
  for history): upstream `ant-design/x#2107` (0–3 space indented fences and
  whitespace-only closing fences) and `#2108` (multi-backtick inline-code run
  matching across chunks) have now caught up to the downstream fixes that
  shipped in `#226`. Only rows #1 (`PRESET` `splitBy: "sentence"`), #5
  (`safeWindowStart` / `streamSafeEnd`), and #6–#8 (Vue API mapping and
  `Parser.lex` wiring) remain active divergences in §3.
- **Synced gap:** `#2107` also fixed leading spaces (0–3 spaces at line start)
  outside a fenced block so they still produce sentence boundaries when `' '` is
  configured in `delimiters`. Downstream ported that boundary push while keeping
  our existing `lineIndent` / `lineTailBlank` / `settleBacktickRun`
  implementation intact.
- **Covering test:** `composables/__tests__/useTypewriter.test.ts` (leading
  space delimiter, resuming space delimiters after an indented closing fence,
  split indented fences across chunks, over-indented / info-string non-closing
  lines, and `#2108`'s split-chunk backtick-run cases).

## 4. Link and paragraph renderer output

**Files:** `packages/x-markdown/src/XMarkdown/core/Parser.ts`
(`configureRenderers`).
**Surfaced by:** reviewing the `ant-design/x` PR #2055 port (CJK autolinks),
2026-10-17. The port itself was reverted 2026-10-19 (upstream PR never
merged); the three differences below are pre-existing downstream behaviour and
are unaffected by the revert.

Downstream overrides `link` and `paragraph` on the marked instance, and both
render slightly different HTML than marked's defaults — which is what
upstream's `Parser` uses.

| Where               | Ground truth (marked default)                                                                                                  | Upstream behaviour                                       | Our behaviour                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `paragraph`         | `<p>…</p>\n` — the default renderer appends a trailing newline                                                                 | keeps the trailing `\n`                                  | emits `<p>…</p>` with no trailing newline                                                         |
| `link`              | runs `href` through marked's `cleanUrl`, percent-encoding non-ASCII: `路径（详情）` -> `%E8%B7%AF%E5%BE%84%EF%BC%88…%EF%BC%89` | keeps `cleanUrl` (its test asserts the encoded `href`)   | keeps `token.href` literal (CJK included), escaping only ambiguous `&` and `"<>` in the attribute |
| `openLinksInNewTab` | n/a (marked has no such option)                                                                                                | defaults to `false`; its tests get a bare `<a href="…">` | defaults to `true`, so links carry `target="_blank" rel="noopener noreferrer"`                    |

**Decision (2026-10-17, still standing after the 2026-10-19 revert): keep
as-is.** Re-routing `link` through `cleanUrl` would change every existing
`href` and is not part of any sync port. No dedicated test pins the three
differences; they are visible in `configureRenderers` and in any rendered
link or paragraph.

**Wiring requirement.** `setOptions({ config })` rebuilds `markdownInstance`
via `updateMarkedConfig`, so any `markdownInstance.use(...)` extension must be
re-applied there as well as in the constructor — a config update otherwise
silently drops it. (The reverted #2055 port mounted `configureCjkAutolinks()`
in both places for exactly this reason.)

### Do not

- Do not "align" our `href` output to upstream's encoded form without reading
  this entry: the difference is pre-existing, deliberate-by-omission, and wider
  than the autolink feature.
- Do not mount a marked extension only in the constructor; `updateMarkedConfig`
  rebuilds the instance.

## 5. Bare-URL autolinks and CJK punctuation

**Files:** `packages/x-markdown/src/XMarkdown/core/Parser.ts`
(`CJK_AUTOLINK_BOUNDARY`, `configureCjkAutolinks`, and its two call sites).
**Upstream counterpart:** `ant-design/x#2055` (still `OPEN`, head `8eae4ac5fc`
when this was re-applied).
**History:** ported as `d50013f` (#255) on 2026-10-18, reverted with the other
unmerged-PR ports in `14aa16c` (#257) on 2026-10-19. Re-applied 2026-11-25 as a
**downstream-only bug fix**, not a sync port - the cursor does not move and the
"only merged upstream commits" policy is unchanged.

### The bug

- **Repro:** `**看这个链接地址**（https://x.antdv-next.cn），随后返回的数据内容............`
- **Ground truth (marked 16.4.2, `gfm: true`):** the GFM `url` rule is
  `^((?:https?|ftp)://|www\.)(?:[a-zA-Z0-9-]+\.?)+[^\s<]*` - a bare URL ends
  only at whitespace or `<`. CJK punctuation is not a boundary, so the link
  token becomes `https://x.antdv-next.cn），随后返回的数据内容`. marked's
  `_backpedal` only strips trailing ASCII punctuation, so the trailing
  `............` lands outside the link while the CJK prose stays inside it.
- **Rendered result (before):** `看这个链接地址（` is text, then one `<a>` whose
  text and `href` are `https://x.antdv-next.cn），随后返回的数据内容`, then
  `............` as text. The sentence tail is painted as a link and the `href`
  is a broken URL.
- **Our fix (2026-11-25, superseded by the 2026-11-26 entry below):** override
  marked's `url` tokenizer and truncate the token at the first
  `），。！？；：、`. A balanced `（...）` pair inside the URL protects the
  punctuation between the pair (nested pairs included); an unmatched `（`
  protects nothing. The override is mounted in the constructor **and** in
  `updateMarkedConfig`, which rebuilds the marked instance.

#### 2026-11-26: re-tokenise, respect the user tokenizer, escape attributes, and do not guess ASCII boundaries

Supersedes the 2026-11-25 fix above. Ground truth is marked 16.4.2 unless noted.

- **Repro / why the old rule was wrong:** `https://www.例子.中国 了解` became
  `<a href="https://www">`; `https://example.com/search?关键词` became
  `.../search`; `https://example.com/docs/v1.中文版`, `https://a.com/a,b,中文`,
  `https://a.com/x*中文` and `https://a.com/路径#中文` were truncated mid-URL.
  A `.` in an IDN host, `?` starting a query and `~`/`*`/`,`/`#` in a path are
  legal URL characters; "followed by a CJK character" does not mean the URL
  ended. A bare `www.例子.中国` is not autolinked at all (the `www.` host rule
  is ASCII-only), so truncation must not manufacture a `https://www` link either.
- **Our behaviour before this fix:** `ASCII_BOUNDARY_BEFORE_CJK =
/[?!.,;*'"~]/` and a host-level `:` rule truncated at every such character
  immediately followed by CJK; bracket protection covered only `（）`; the
  truncated token was hand-built by slicing `href`/`raw`/`text`; the override
  was mounted before user config, so a user's `config.tokenizer.url` never ran.
- **Decision:** boundaries are CJK closing punctuation
  (`），。！？；：、》」』】〕〉”’…`), an opening CJK bracket/quote on the host,
  `:` on the host followed by CJK, and unbalanced ASCII `)`/`]`/`}` followed by
  CJK. Balanced CJK pairs in `CJK_BRACKET_PAIRS`
  (`（）《》「」『』【】〔〕〈〉`) protect their contents; `“”`/`‘’` are prose
  punctuation, so their openers stay host-only boundaries and their closers
  stay unconditional boundaries. Truncation re-runs
  `Tokenizer.prototype.url.call(this, ...)` so marked's `_backpedal` and `www.`
  prefix handling apply; returning `undefined` on an invalid truncated slice
  keeps the text unlinked (marked's `use()` falls back only on literal `false`).
  `createMarkedInstance()` mounts our override **before** `options.config`, so
  the user's `url` tokenizer runs first and ours is the `false` fallback; it is
  called from both the constructor and `updateMarkedConfig`. The `link` renderer
  escapes `"`/`<`/`>` in `href` and HTML-escapes `title`, keeping CJK literal.
- **Addendum (same day, ambiguous `&`):** a literal `&copy;` inside a URL is
  decoded by the browser as the `©` entity, corrupting the `href`; marked's
  own renderer has the same bug (its `cleanUrl` only calls `encodeURI`, which
  does not escape `&`). We now escape `&` in `href` **unless** it starts a
  standard attribute entity (`&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;` or a
  numeric one), so `?a=1&copy;y` stays literal while `[x](...?a=1&amp;b=2)`
  still decodes to `&b=2`. CJK `href` characters remain literal.
- **Covering tests:** see the updated list below; the ASCII table pins the
  non-truncation cases and the bare-`www` IDN case pins marked's baseline.

### Do not

- Do not drop the `updateMarkedConfig` mount: `setOptions({ config })` rebuilds
  the instance, and a missing mount silently restores the swallowing behaviour.
- Do not widen the boundary set to ASCII `.`/`,`/`)` (or `?`/`~`/`*`/`#`):
  marked's `_backpedal` already handles trailing ASCII punctuation, and a URL
  host/path/query may legitimately contain them. See the 2026-11-26 entry.
- When upstream #2055 merges, diff our implementation against the merge commit
  instead of blind-porting it (see `upstream-sync.md`).

**Covering tests:** `packages/x-markdown/src/XMarkdown/__tests__/parser.test.ts`
-> `CJK autolinks` (the reported repro, plain truncation, balanced and unmatched
full-width parentheses, explicit markdown links, the config-update re-mount,
the no-ASCII-boundary table, bare-`www` IDN baseline, extended closing
punctuation, host-open bracket, balanced non-`（）` pairs, invalid truncation,
user `url` tokenizer priority, `href`/`title` escaping, and ambiguous-`&`
escaping with the standard-entity baseline).

#### 2026-11-26: PR #273 review found explicit-link entity and ASCII closer regressions

- **Repro (attributes):** `[说明](/docs&sol;guide "研发 &amp; 测试")`
  (also as a reference link). In the DOM, marked's default renderer (used by
  upstream) and downstream `main` produce `/docs/guide` and `研发 & 测试`.
  PR #273 (`9101616`) instead produces `/docs&sol;guide` and `研发 &amp; 测试`:
  the `href` whitelist omits valid HTML named references, and `escapeHtml`
  double-escapes the title. The literal `&copy;` fix for bare URLs must not
  change entity semantics in explicit Markdown links.
- **Repro (boundaries):** `查 https://example.com/search?q=版本)中文，继续`
  (also with `]` or `}`). The browser's URL parser accepts the closer as
  part of the query value. Default marked keeps the closer and also swallows
  the CJK sentence tail; downstream `main` correctly stops at `，`. PR #273
  instead drops the closer and `中文`, silently changing the query.
- **Decision:** these are regressions, not deliberate divergences. Preserve
  entity handling for explicit Markdown links while escaping literal bare-URL
  ampersands by source. Do not treat a mid-URL ASCII closer as a boundary
  solely because a CJK character follows it; leave trailing ASCII cleanup to
  marked after a confirmed CJK boundary.
- **Verification:** review-time DOM assertions against marked, downstream
  `main`, and `9101616` reproduced both differences. Add regression tests to
  `src/XMarkdown/__tests__/parser.test.ts` with the fixes; neither case is
  covered by the PR's existing tests.

#### 2026-11-26: follow-up fix preserves explicit entities and query closers

- **Implementation:** explicit Markdown link and title attributes now preserve
  the same named/numeric entity forms that marked's `escape` preserves, while
  bare URL attributes retain the narrower `&amp;` safety whitelist. ASCII
  `)`/`]`/`}` are no longer boundaries merely because CJK follows them; a
  confirmed CJK boundary is passed back through marked's `_backpedal`.
- **Covering tests:** parser regressions for `/docs&sol;/...` and
  `&amp;` titles, plus query values ending in each ASCII closer before CJK.

#### 2026-11-26: follow-up review found IDN, trailing query, and angle-autolink regressions

- **IDN:** `https://docs【测试】.example.com/path，继续` links to `https://docs`
  on PR #273 (`580a932`). The URL parser accepts the full name and converts it
  to `xn--docs-ty3cg1380i8b5b.example.com`. Default marked (the upstream
  renderer baseline) keeps that hostname but also consumes the prose;
  downstream `main` keeps the host and stops at `，`. An opener before the
  first path delimiter does not necessarily follow a complete hostname.
- **Trailing query:** `https://example.com/?tag=A&label;，继续` loses
  `&label;` from its `href` after the second tokenizer pass. The browser keeps
  it in the query; default marked keeps it but also consumes the prose;
  downstream `main` keeps it and stops at `，`. Marked's `_backpedal` treats
  `&label;` specially once it becomes the end of the candidate, so attribute
  escaping no longer gets a chance to preserve it.
- **Angle autolink:** `<https://example.com/docs&sol;guide>` still displays
  `https://example.com/docs/guide` but now links to `/docs&sol;guide`. Both
  default marked and downstream `main` produce `/docs/guide` in the DOM.
  `raw.startsWith("[")` misses marked's separate angle-autolink tokenizer and
  applies the bare-URL escaping policy there too.
- **Decision and verification:** these are review findings, not accepted
  divergences. Review-time DOM comparisons against default marked 16.4.2 and
  downstream `main` reproduced all three. Add parser regressions asserting the
  DOM `href` when fixing them; the existing tests cover neither a CJK opener
  inside the hostname, an entity-shaped query suffix at the CJK boundary,
  nor a named entity in an angle autolink.

#### 2026-11-26: only a full-width wrapper delimits a CJK bare URL

- **Decision:** supersedes the general CJK boundary rules and bare-URL entity
  whitelist above. An unwrapped `https://example.com/路径，详情` is ambiguous:
  the browser accepts `，详情` as part of the path, and marked 16.4.2 (the
  upstream baseline) links the whole run. Keep marked's boundary for such
  input, even when the punctuation was intended as prose. Use `[label](URL)`
  when generating Markdown so there is no need to guess.
- **Narrow exception:** `（https://example.com/路径（详情）），继续` has a
  full-width opener immediately before a built-in GFM URL, a matching closer
  and immediately following Chinese punctuation. Marked includes `），继续`
  in the link; we remove only the outer wrapper and prose from the token.
  Balanced parentheses inside the URL stay. The candidate must parse with
  the browser's `URL` constructor; the constructor is not a source of
  boundaries or a serializer for the `href`. Keep marked's `www.` prefix.
  Do not run the shortened token through `_backpedal` again: a query ending
  in `&label;` or `)` must stay intact. A user `url` tokenizer still wins;
  this exception runs only on the built-in fallback.
- **Entity handling:** the built-in `url` tokenizer identifies bare URL
  tokens, so both their label and `href` keep literal `&copy;`, `&amp;` and
  numeric references. Stock marked lets the browser decode them. Inline,
  reference and angle-bracket links keep their existing Markdown entity
  semantics, including `<https://example.com/docs&sol;guide>`. The renderer
  still escapes quotes and keeps non-ASCII `href` characters literal.
- **Covering tests:** `parser.test.ts` compares ambiguous and unsupported
  wrappers with stock marked, and checks DOM `href`, label and surrounding
  text for the original repro, nested wrappers, IDNs, trailing query
  characters, entity forms, GFM configuration and custom tokenizers.

#### 2026-12-04: linkify-it ends ASCII bare URLs at CJK prose after a path

- **Repro:** `卡片已经按你的要求落成 Vue 组件了，预览在 http://localhost:3111/components/contributor-card（dev server 还开着）。`
  marked 16.4.2's GFM autolink only stops at ASCII whitespace/`<`, so the
  token is `http://localhost:3111/components/contributor-card（dev` and the
  Chinese parenthesis plus the first word are painted as the link.
- **Ground truth:** a raw CJK punctuation cannot be part of an ASCII URL; the
  URL ends at `contributor-card`. `linkify-it` 6.1.0 ends bare links at
  Unicode punctuation (`\p{P}`) and keeps balanced ASCII brackets, so its match
  index is the prose boundary.
- **Decision:** use `linkify-it` only as a boundary oracle for the built-in
  `url` tokenizer. Skip its boundary when the match is not shorter than the
  marked token, the boundary character is not CJK/full-width punctuation, the
  URL prefix before the boundary is not ASCII-only, or the prefix has no `/`
  after the authority. Then shorten `raw`/`text`/`href` to the linkify
  boundary. `www.`/email support comes from `fuzzyLink`/`fuzzyEmail`;
  `matchAtStart` is schema-only, so fuzzy links use `match()` and require
  `index === 0`.
- **Why not use linkify's boundary wholesale:** linkify also cuts
  `https://docs【测试】.example.com/path` at the host `【` (losing the IDN),
  cuts `?tag=A&label;` at `;` (losing the entity-shaped query suffix), and
  cuts `?q=版本)中文` at `)` (changing a query value the browser accepts).
  Those cases are already documented in the 2026-11-26 entries; the ASCII-only
  prefix and path-slash gates keep them out of this rule.
- **Remaining ambiguity:** an authority-only URL followed by full-width prose
  (`https://example.com（说明）`) is still kept whole by marked, and a URL that
  already contains CJK (`/路径，详情`, `/路径（详情）`) intentionally stays with
  marked. Two adjacent cases are pinned by tests rather than "fixed", to match
  marked's boundary:
  - A trailing ASCII `.`/`!` before CJK punctuation stays inside the link:
    `…/path.，继续` links `…/path.` and leaves `，继续` outside. The boundary
    oracle stops at the CJK character; the shortened token is not passed
    through marked's `_backpedal` again (the 2026-11-26 entity/`;` decision).
  - An unmatched ASCII `)` before CJK still links the whole run:
    `…/a)。继续` and `(see …/a)。继续` keep `)。继续` inside the link, same as
    marked; linkify stops at `)` but it is not a CJK punctuation so the rule
    declines. Use `[label](URL)` for an exact boundary. This rule fixes the
    common “ASCII URL + path + Chinese sentence” case without guessing the
    ambiguous ones.
- **Performance:** match `token.raw` (a prefix of the inline source), not the
  whole remaining `src`. Matching `src` rescanned the rest of the paragraph for
  every url token and was O(N²) — about 2.7x slower on 8000 paragraphs.
- **Covering tests:** `parser.test.ts` -> `CJK autolinks`: the reported repro,
  `，`/`。`/`）` after an ASCII path, balanced `path_(bar)`, fuzzy `www.`, the
  entity-shaped `&label;` query keeping `;` inside the link while the trailing
  prose moves outside, the pinned `path.，` / `path!。` terminators and the
  unmatched-`)` ambiguity; the existing CJK-path, IDN-host, ASCII-closer
  and wrapper cases stay unchanged.

#### 2026-12-08: marked 16.4.2 -> 18.4.1 ground-truth changes

- **Why:** port of `ant-design/x#2023` (downstream `sync/ant-design-x-2023`)
  bumps `marked` to `^18.4.0` (resolved 18.4.1). Every "ground truth is marked
  16.4.2" statement above still describes the decision recorded at that time;
  where 18 differs, this entry supersedes the version-specific observation, not
  the downstream rule.
- **Strikethrough:** single-tilde runs need a right-flanking closer. The leading
  tilde of `~123 foo bar (~123)` no longer pairs with the tilde inside the
  parentheses, so the run stays text instead of becoming
  `<del>123 foo bar (</del>123`. Covering test: `parser.test.ts` "GFM
  strikethrough".
- **Whitespace-only list markers:** `+ `, `- ` and `1. ` at column 0 now start
  their own empty list item instead of becoming paragraph text. The splitter
  therefore refuses a `#` line that a following type-7 HTML tag block swallows
  in `- a\n + \n</my-card>\n# H\n` and `x\n1. \n- \n</my-card>\n# H\n` where
  marked 16 split. This is a marked-driven change in `probeBoundary`'s answer,
  not a change to the DESIGN CONTRACT: no boundary is still the safe outcome.
  The two corpora keep a later `## B` so they still assert `sawSections`, and
  the whole-render equality harness remains the specification. Covering tests:
  `incremental.test.ts` corpora `wsOnlyDifferentKindParagraph`,
  `bqMarkerEndsQuote`, and the two updated guards.
- **GFM extended `www.` autolinks:** marked 18 requires the run to be preceded
  by start of line, whitespace, or one of `* _ ~ (`. A full-width `（` is not
  ASCII `(`, so `（www.example.com/路径），继续` is literal text; marked 16
  linked the whole run. This is the GFM rule, not the CJK wrapper exception
  above: `（https://…）` still links and still gets its wrapper trimmed. Do not
  widen the downstream `url` tokenizer to recover `（www.`; it would diverge
  from marked for a construct the spec excludes. Covering test: `parser.test.ts`
  "keeps marked's www prefix and honors the GFM option".

#### 2026-12-09: the full-width wrapper wins over the ASCII-path CJK boundary

- **Repro (#296):** `（https://example.com/a，b），继续`. The wrapper exception
  (2026-11-26) trimmed the token to `https://example.com/a，b`, then the
  linkify boundary (2026-12-04) cut it again at `，` because the prefix is an
  ASCII URL with a path, so only `https://example.com/a` was linked.
- **Ground truth:** ambiguous on its own; the browser accepts `，b` in the path
  and marked links the whole run. The author's full-width pair is the only
  explicit boundary in the input.
- **Decision:** the two rules are exclusive. When the wrapper exception
  applies, its token is final and is not passed to `trimCjkAutolinkBoundary`;
  the linkify boundary only runs for unwrapped URLs (or when the wrapper
  exception declines). This keeps the 2026-11-26 statement "everything inside
  the matching pair stays" true for ASCII URLs too.
- **Covering tests:** `parser.test.ts` -> `CJK autolinks` -> "keeps the exact
  destination inside the wrapper" (`https://example.com/a，b`,
  `https://example.com/path。说明`); the unwrapped `…/path，继续` cases still end
  at the CJK punctuation.

#### 2026-12-19: `marked` pinned to exact `18.0.10` for the documented browser floor (`ant-design/x#2101`)

- **Why:** `marked@18.0.11` introduced `Object.hasOwn` (Chrome 93 / Firefox 92),
  breaking reference links (`[text][1]`), LaTeX, and custom extensions on the
  documented browser floor (`packages/x-markdown/README.md`: Edge/Chrome ≥ 92,
  Firefox ≥ 90, Safari ≥ 15.4, Opera ≥ 78). Pinning `"marked": "18.0.10"` (exact
  version, no `^` range) prevents consumers or CI from drifting above the floor.
- **Guard:** `packages/x-markdown/src/XMarkdown/__tests__/compat.test.ts`
  asserts the exact pin, scans every file reachable from `packages/x-markdown`'s
  runtime dependencies (including downstream-only `linkify-it` and its
  transitive pnpm dependencies) with `acorn` / `acorn-walk` for syntax and
  built-ins above the floor, and exercises both `Parser` (with `Object.hasOwn`
  deleted) and full Vue `XMarkdown` rendering (with `Latex()` and
  `streaming: true`, allowing `Object.hasOwn` only for `jsdom@28`'s own internal
  WebIDL layer while throwing on any call from `x-markdown` or its runtime
  dependencies).
- **Ground-truth delta vs `18.4.1` (partially supersedes the 2026-12-08 `www.`
  note):** `18.0.10` keeps the v18 strikethrough and whitespace-only list-marker
  rules, but predates the `18.1+` stricter `www.` preceding-character check, so
  `（www.example.com/路径），继续` is again linked by marked and trimmed by our
  wrapper exception to `http://www.example.com/路径`. Covering test:
  `parser.test.ts` "keeps marked's www prefix and honors the GFM option".

#### 2026-12-19: CJK-friendly emphasis enabled by default (`ant-design/x#2102`)

- **What:** `cjkFriendly?: boolean` (default `true`) mounts
  `marked-cjk-friendly@0.1.3` (pinned exact in `packages/x-markdown/package.json`
  and checked by `compat.test.ts`) wrapped in `Parser.configureCjkFriendly()`,
  so `**重点：**请注意`, `*斜体，*后文`, and `~~删除。~~后文` close cleanly next
  to CJK characters while non-CJK / pure-ASCII input stays byte-identical to
  stock `marked@18.0.10`.
- **Mount order & rebuild invariant:** `configureCjkFriendly()` runs inside
  `Parser.createMarkedInstance()` right after `configureBareAutolinks()` and
  **before** `instance.use(this.options.config)`, preserving both user
  `config.tokenizer` precedence (`url`, `emStrong`, etc.) and downstream's CJK
  bare-URL autolink boundary rules. `Parser.setOptions()` rebuilds
  `markdownInstance` whenever `cjkFriendly` changes, and `index.vue` watches
  `props.cjkFriendly` so reactive prop toggles take effect immediately.
- **Deliberate divergence from upstream `#2102` (no built-in `base` probe):**
  upstream probes both `marked-cjk-friendly` and marked's built-in tokenizer on
  every emphasis marker to skip the extension when both return the same
  `type`/`raw`. On long CJK paragraphs (`这是**加粗：**后文，` repeated N times)
  marked's built-in tokenizer cannot close at the near delimiter and rescans the
  rest of the paragraph for every marker, making parsing O(N²) (over 1 s at
  N = 800, paid on every streaming chunk). Because `marked-cjk-friendly` returns
  the exact same token shape when both agree and `touchesCjk` already gates
  non-CJK input back to marked (while `pedantic` short-circuits via marked's
  `emStrongLDelim`/`delLDelim` rules), we omit the `base` probe and keep
  parsing linear (~20 ms at N = 800). Do not re-add the `base` probe on a future
  sync.
- **Covering tests:** `cjkFriendly.test.ts` (CJK flanking, links/autolinks,
  3000-case non-CJK fuzz parity, astral Han / variation selectors, deep nesting
  complexity, long CJK paragraph linearity, `pedantic` parity, reactive toggle,
  user tokenizer precedence, LaTeX coexistence, error fallback, streaming
  monotonicity, and incremental sections) and `compat.test.ts` (exact pin +
  dependency floor scan).

#### 2026-12-25: SSR sanitizer without a browser DOM (`ant-design/x#2116`)

- **What:** `packages/x-markdown` can now render with `vue/server-renderer` in a
  pure Node environment where `window`, `document`, and `DOMPurify.sanitize`
  are absent. Upstream #2116 sanitizes HTML with
  `html-react-parser`'s `htmlToDOM` plus a pure-JS AST allowlist; downstream
  reaches the same contract with `htmlparser2` (`parseDOM`) and `domhandler`
  nodes in `core/ssrSanitize.ts`. Both new dependencies are runtime
  dependencies and are scanned by `compat.test.ts` for the documented browser
  floor; they are externalized in `vite.build.config.ts`.
- **Allowlist parity:** `VueRenderer.purifyConfig()` is the single source for
  both DOMPurify (browser) and `sanitizeHtmlToDomForSSR` (server). It is
  downstream's existing fixed list: no SVG/video/textarea/style/caption/col
  tags and no `dompurifyConfig` prop. `data-*` attributes remain allowed by
  DOMPurify's default `ALLOW_DATA_ATTR`, matching the browser path. Do not
  widen the server sanitizer to upstream's default DOMPurify profile; keep the
  server and browser allowlists identical.
- **Browser bundle & library build:** `core/ssrSanitize.browser.ts` (returns
  `[]`) is mapped in `package.json#browser` for the `dist` and `src` paths so
  client bundles do not ship the server sanitizer tables; `VueRenderer` only
  calls the SSR path when `typeof DOMPurify.sanitize !== "function"`. Because
  Vite/Rolldown honors `package.json#browser` by default, `vite.build.config.ts`
  sets `resolve.mainFields: ["module", "jsnext:main", "jsnext"]` (omitting
  `"browser"`) so the library build emits both `dist/XMarkdown/core/ssrSanitize.js`
  and `dist/XMarkdown/core/ssrSanitize.browser.js` and keeps `VueRenderer.js`
  importing `./ssrSanitize.js`. Do not remove that `resolve.mainFields` setting
  or the published `dist/` package will hardcode the browser stub and break Node
  SSR.
- **SSR tail marker & lifecycle:** downstream's `Parser.injectTailMarker()` used
  `document.createElement` to insert `<xmd-tail>` after the last meaningful
  text node. Upstream #2116 has no equivalent DOM step. The SSR fallback
  `injectTailMarkerWithoutDom()` walks the serialized HTML and inserts after the
  last non-whitespace text node (treating `&nbsp;` / `&#160;` / `&#xA0;` and
  ASCII whitespace entities as whitespace so it aligns with browser
  `textContent.trim()`), returning HTML unchanged when the last meaningful node
  is an element (matching the browser DOM walk). It handles rawtext
  `script`/`style` content and ignores comments/declarations.
  `VueRenderer.render()` returns `h(Fragment, [])` (never `h(Fragment)` with
  `null` children) for empty or sanitized-to-nothing HTML so Vue's
  `renderToString` does not throw on `children.length`.
  `useTypewriter` guards `onScopeDispose(stop)` with `getCurrentScope()` so
  `renderToString` emits no Vue warnings.
- **Known limitation (malformed HTML tree repair):** the server and browser
  allowlists are identical, but `htmlparser2` does not run HTML5 adoption-agency
  or foster-parenting tree repair the way a browser DOM does. Malformed raw HTML
  can therefore produce different element trees between SSR and client DOMPurify
  and trigger Vue hydration mismatches (not a security issue — disallowed tags,
  event handlers, and unsafe URLs are still stripped). Known examples (server vs
  client):
  - `<h1>a</h2>b`: `<h1>ab</h1>` vs `<h1>a</h1>b`
  - `<em>a<strong>b</em>c</strong>`: `c` loses its `<strong>` on the server
  - `<table><tr><td>a</td></tr><p>x</p></table>`: `<p>` stays inside `<table>`
    vs foster-parented before it
  - `<tr><td>x</td></tr>` outside a table: kept vs reduced to `x`
  - `<noscript><p>x</p></noscript>y`: `y` vs `<p>x</p>y`
    Accepted limitation; do not pull in a full HTML5 tree builder to chase these.
- **Known limitation (Latex plugin in bare Node):** the built
  `plugins/Latex/index.js` imports `katex/dist/katex.min.css`, so loading the
  Latex plugin during SSR requires a bundler that handles CSS imports (for
  example Vite `ssr.noExternal`) rather than bare Node ESM execution.
- **Animation:** downstream's `AnimationText` renders fade `<span>`s during
  SSR when `enableAnimation` is on (the default), unlike upstream's test
  expectations for bare markup; SSR tests assert against that structure and
  `streaming: { enableAnimation: false }` for plain-markup cases.
- **Covering tests:** `ssr.test.ts` (node environment: Markdown/GFM, custom
  components, code, LaTeX, streaming presets, XSS filtering, deep nesting,
  sanitizer options, DOM-free tail marker including `&nbsp;`, and
  sanitized-to-empty inputs), `ssrHydration.test.ts` (SSR -> client DOMPurify
  hydration parity without console warnings, DOM unchanged after hydration),
  `VueRenderer.test.ts` (SSR/no-DOM fallback), and `compat.test.ts` (SSR path
  under missing floor built-ins).
