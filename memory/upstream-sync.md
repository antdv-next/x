# Upstream sync state (`ant-design/x` -> `antdv-next/x`)

**Tracked files:** `.sync-upstream.json` (the cursor), `.agents/skills/cross-repo-pr-sync/SKILL.md`
(the procedure + priority rules + branch management references).
**Why this file exists:** `.sync-checklist-*.md` and `.sync-upstream.local.json`
are gitignored, and the per-sync reports have lived in untracked notes. The
durable outcome of every sync - what was ported, where, and what deviated -
belongs here.

## How a sync works

1. Read `.sync-upstream.json` for the cursor (`last_synced_commit`) and the
   package mapping.
2. Enumerate upstream PRs/commits from the cursor to upstream HEAD (the skill
   clones upstream to a temp dir with `--filter=blob:none` and fans out one
   worker per package mapping).
3. Port each PR into a `sync/ant-design-x-<pr>` branch with a checklist, then
   into a normal PR on `main`.
4. Verify, then advance the cursor (`chore/sync-upstream-<sha>` branch) and
   record the result below.

Package mapping:

| Upstream              | Downstream            |
| --------------------- | --------------------- |
| `packages/x`          | `packages/x`          |
| `packages/x-sdk`      | `packages/x-sdk`      |
| `packages/x-markdown` | `packages/x-markdown` |
| `packages/x-card`     | `packages/x-card`     |
| `packages/x-skill`    | `packages/x-skill`    |

## Cursor

| Field                                      | Value                                                             |
| ------------------------------------------ | ----------------------------------------------------------------- |
| `last_synced_commit`                       | `da08db1` (latest tag `2.10.0`), `sync_count: 8`, `2026-11-01`    |
| Newest upstream commit verified via GitHub | `da08db1` (2026-10-29, tag `2.10.0`, merges of #2066/#2070-#2073) |

The `8b76d6a` advance landed on `main` as `e8f1bf1` "chore: update upstream
sync cursor" (2026-09-30), together with the #2061 port on `main` as `7b6b587`.

## Synced PRs

| Upstream PR                                                                                                                                        | Upstream commit | Downstream landing                                                                                            | Notes                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [#2035](https://github.com/ant-design/x/pull/2035) fix(mermaid): zoom cap / full export                                                            | `614a63a`       | `2a2c789` (#206)                                                                                              | Ported; the `sync/ant-design-x-2035` branch also carries a different, unmerged variant `d7d0616`                                                                                         |
| [#1969](https://github.com/ant-design/x/pull/1969) chore(deps): marked 15.x -> 16.x                                                                | `37877ef`       | `9fd614e` (#214)                                                                                              | Token API migration in `core/Parser.ts` / `core/VueRenderer.ts`                                                                                                                          |
| [#2056](https://github.com/ant-design/x/pull/2056) fix(mermaid): blank graph on first render                                                       | `90dfa88`       | `3a28202` + `ab60748` (#213)                                                                                  | Upstream's antd bump and snapshot updates are N/A downstream                                                                                                                             |
| [#1997](https://github.com/ant-design/x/pull/1997) fix(markdown): avoid parsing currency as LaTeX                                                  | `7470e60`       | `c463ec1` (#188)                                                                                              | See `x-markdown.md` (LaTeX math)                                                                                                                                                         |
| [#2061](https://github.com/ant-design/x/pull/2061) feat+perf(x-markdown): streaming preset (incremental sections, incomplete markdown, typewriter) | `8b76d6a`       | `7b6b587` (#226), `6ea3c9d` (#229), plus the round 7-9 fixes on `fix/x-markdown-section-tracker-continuation` | **Not a 1:1 port** - the section tracker deliberately diverges. Read `x-markdown.md` (section boundaries) before touching or "aligning" it                                               |
| [#2071](https://github.com/ant-design/x/pull/2071) fix(x-skill): prevent path traversal and credential leaks                                       | `10707af`       | `sync/ant-design-x-2071` (`65fb2d5`)                                                                          | Adds `src/safePath.ts` + `tests/security.test.ts`; downstream splits the CLI into `cli.ts` and keeps `antdv-next` as the default GitHub owner                                            |
| [#2070](https://github.com/ant-design/x/pull/2070) fix(prompts): add keyboard accessibility to items                                               | `91c4066`       | `sync/ant-design-x-2070` (`65749f6`)                                                                          | Downstream renders the nested list inline, so "leaf" means `!hasChildren`, not a nested `Prompts` instance; the listener is read from `vnode.props` (declared emits never reach `attrs`) |
| [#2066](https://github.com/ant-design/x/pull/2066) fix(x-sdk): finish requests after JSON business errors                                          | `9077193`       | `sync/ant-design-x-2066` (`8683699`)                                                                          | Re-port of the reverted #251: downstream already finished the request before `onError`; only the `requestSignal` identity guard was missing                                              |

## Branches left around

| Branch                                             | Head              | Contents                                                                                                   |
| -------------------------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------- |
| `sync/ant-design-x-1969`, `sync/ant-design-x-2056` | checklist commits | Content already on `main`; branches are history only                                                       |
| `sync/ant-design-x-2061`                           | `6317ff1`         | The streaming-preset feature branch; superseded by `main` + the current fix branch                         |
| `sync/ant-design-x-2035`                           | `617f11b`         | Older cursor/state variant (`614a63a`, `sync_count: 4`) plus `d7d0616`; the port that shipped is `2a2c789` |
| `sync/ant-design-x-614a63a`                        | `a837928`         | "record sync status (25aad7b9..614a63a)"; state only                                                       |
| `chore/sync-upstream-8b76d6a`                      | `b42dc98`         | Cursor advance to `8b76d6a`; superseded by `main`'s `e8f1bf1` (same state), branch is history only         |

## What to record after every sync

For each ported PR: upstream PR number + merge commit, the downstream commit(s),
and - most important - **where the port deviates from upstream and why**, with a
link to the matching memory file. A port that "fixes" a documented divergence
is a regression, not an improvement: check the memory files first (see the
table above; `x-markdown.md`).

## Verification

- `vp check` (format + lint + type check) and `vp run test:unit`.
- Package-specific differential checks where a memory file describes one
  (the streaming splitter's per-character whole-vs-sectioned equivalence is in
  `packages/x-markdown/src/XMarkdown/__tests__/incremental.test.ts`).
- If a sync changes `packages/x-markdown` streaming or LaTeX behaviour, update
  the matching memory file in the same PR.

## Caveats

- The upstream clone available in this environment ends at `8b76d6a`
  (`2026-09-20`). With no network, newer upstream commits cannot be compared -
  say so instead of guessing.
- `sync_count` in `.sync-upstream.json` is the only machine-readable cursor
  history; keep this file in sync with it when the cursor moves.

## 2026-10-13: Folder switcher hover alignment (#2050)

- Upstream: [ant-design/x#2050](https://github.com/ant-design/x/pull/2050),
  commit `fc3a0cc7f35993dbb1ea3f792e4ba978a7294ed1`; downstream tracking
  issue: [#240](https://github.com/antdv-next/x/issues/240).
- Repro: hover a Folder directory's expand/collapse switcher. The 10px
  background pseudo-element is not vertically centered with the icon.
- Ground truth: an absolutely positioned pseudo-element with `top: 50%`
  and `transform: translateY(-50%)` centers its own height within the switcher.
- Upstream adds these declarations in `style/index.tsx`; downstream ports
  them unchanged into `packages/x/components/folder/style/folder.ts`, where
  the equivalent style generator lives. There is no behavioral divergence.
- Landing branch: `sync/ant-design-x-2050`. The style fix and cursor advance
  are included together so merging the PR advances the cursor atomically.
- Coverage: existing `packages/x/components/folder/__tests__/index.test.tsx`
  and the workspace unit suite. No new CSS-value assertion was added for
  this two-declaration visual fix (upstream also has no new test).
- Decision: GitHub's comparison from `8b76d6a` to `fc3a0cc` contains exactly
  this one commit; advance the cursor to `fc3a0cc`, retain latest tag `2.9.0`,
  and increment `sync_count` to 7. The local-clone caveat above remains a
  historical limitation; this sync verifies the upstream range via GitHub.

## 2026-10-13: Browser repro supersedes the exact #2050 port

- Repro: a local-only Folder comparison in `packages/playground`, with both
  hover backgrounds visible, shows that a direct two-line port makes the
  background move upward instead of centering it. The comparison is not
  part of the submitted PR.
- Ground truth: DevTools computed styles show Tree's later
  `.ant-tree .ant-tree-switcher:before` rule wins the equal-specificity
  cascade for width, height and top. Before the port, the background is
  24x24px at top 0; after the direct port it is still 24x24px at top 0,
  but now has `translateY(-50%)`, moving it upward by 12px.
- Upstream adds only top and transform. Downstream also nests the switcher
  selector under `${antCls}-tree` to outrank Tree's own rules regardless of
  insertion order. Computed styles are now 10x10px at top 12px with a -5px
  transform, centered within the 24px switcher.
- Coverage: the local comparison renders two real Folder instances, restoring
  the pre-fix computed styles on the left, with synchronized expansion,
  persistent hover and optional 2x zoom. Browser verification covers the
  actual cascade; the existing Folder unit suite does not measure layout.
- Decision: retain the upstream positioning and add the more specific
  selector downstream. This supersedes the earlier no-divergence entry;
  an exact port is insufficient with the downstream Tree style order.

## 2026-10-17: cursor already at upstream HEAD; 8 open upstream PRs filed as issues

- Verification (GitHub API): `compare fc3a0cc...main` is `identical`
  (`total_commits: 0`), upstream `pushed_at` 2026-10-12 — no merged upstream
  commits since the 2026-10-13 sync. Cursor `fc3a0cc` (`sync_count: 7`) is
  current; `.sync-upstream.json` unchanged.
- Downstream state: the #2050 port is on `main` as `04dd85d` (#241); no
  `sync/*` branches remain locally or on `origin`.
- The 8 **open** (unmerged) upstream PRs were filed as tracking issues
  `#243`–`#250` (label `sync`), each with upstream diff evidence, downstream
  parity check (`file:line`), priority and porting criteria. Port only after
  the upstream PR merges; re-check the diff at merge time.
- PR → issue: #2066→#243, #2068→#244, #2067→#245, #2065→#246, #2055→#247,
  #2049→#248, #2058→#249, #2057→#250.
- Pre-sync findings recorded so the next sync does not re-litigate them:
  - **#2049 is likely N/A**: downstream `Suggestion.tsx` `onContentKeyDown`
    already `stopPropagation`s Space (with `#171` test coverage asserting
    `defaultPrevented === false`). Do not port upstream's
    `display: contents` wrapper on top of it; verify equivalence first.
  - **#2066 is a partial port**: downstream `x-request/index.ts`
    `jsonResponseHandler` already calls `finishRequest()` in the
    `success === false` branch; only the `requestSignal` identity guard is
    missing. Do not double-add the finishRequest call.
  - #2065/#2067 both touch `x-stream` `splitPart`; port them in one branch.

## 2026-10-18: the 5 fix issues ported (upstream PRs still open); #248 closed N/A

**Explicit decision: port now instead of waiting for the upstream PRs to
merge** — the 2026-10-17 entry said the opposite. All 8 upstream PRs were
re-checked that day and were still `OPEN` with unchanged head SHAs, #2049
having been open ~40 days; the fixes are wanted downstream regardless.

| Issue | Upstream PR (head) | Downstream PR (merge commit) | Branch                   |
| ----- | ------------------ | ---------------------------- | ------------------------ |
| #243  | #2066 `9c7f23336b` | #251 (`41d057a`)             | `sync/ant-design-x-2066` |
| #244  | #2068 `9baa2dc4b5` | #252 (`ac9981a`)             | `sync/ant-design-x-2068` |
| #245  | #2067 `2dd4977c4d` | #253 (`9533d55`)             | `sync/ant-design-x-2067` |
| #246  | #2065 `46fe77012b` | #254 (`c63e8e9`)             | `sync/ant-design-x-2065` |
| #247  | #2055 `8eae4ac5fc` | #255 (`d50013f`)             | `sync/ant-design-x-2055` |

- **The cursor deliberately does not move.** `.sync-upstream.json` stays at
  `fc3a0cc` (`sync_count: 7`): these ports come from _unmerged_ upstream PRs,
  so they sit outside the cursor range. When those PRs eventually merge, the
  next sync's `fc3a0cc..HEAD` enumeration **will re-find them** — check
  `git log --grep=<upstream PR number>` on `main` first and skip; do not port
  a second time.
- Supersedes the 2026-10-17 note "#2065/#2067 … port them in one branch": they
  shipped as **two separate PRs** (`#253`, `#254`) per explicit instruction.
  The two still compose — merging all five branches into one tree and running
  `vp run test:unit` gives 72 files / 1072 tests, 0 failures, and `splitPart`
  merges without a conflict.
- `#255` deviates from the upstream diff in two places: `Tokenizer.prototype.url`
  is called inline rather than through a module-level constant (the constant
  trips oxlint `unbound-method` and would lift the `vp check` warning baseline
  from 9 to 10), and `configureCjkAutolinks()` is mounted in **both** the
  constructor and `updateMarkedConfig`, which rebuilds the marked instance — a
  downstream-only method upstream does not have. The link/paragraph renderer
  differences this exposed are recorded in `x-markdown.md` §4.
- **#248 closed as not applicable** (`not planned`), evidence posted on the
  issue: downstream `Suggestion.tsx:186-199` `onContentKeyDown` already
  `stopPropagation`s Space and `:307` mounts it deeper than Cascader's root,
  so `BaseSelect`'s keyboard model never sees the key;
  `__tests__/index.test.tsx:412` and `:628` assert
  `defaultPrevented === false`. Upstream's `display: contents` wrapper would
  double up the handling, so it was not ported.
- **Deferred, then closed 2026-10-19**: #249 (#2058 sender composition
  callbacks) and #250 (#2057 actions custom tooltip). Both add public API, so
  they waited for their upstream PR to merge; both re-checked on 2026-10-18
  and still `OPEN` with unchanged heads. Closed as `not planned` on
  2026-10-19 — see the entry below.
- **Landed 2026-10-19 (merge commits filled in above)**: #251–#255 are all
  merged into `main`. Re-checked the same day: all five upstream PRs are
  **still `OPEN`** (#2055 last pushed 2026-10-01, #2065/#2067/#2068
  2026-10-13, #2066 2026-10-15; no merges, no maintainer response). Until they
  merge or get closed, `main` carries five fixes that exist upstream only as
  open PRs.
- **Merge-time reconciliation rule**: when one of these PRs merges, the
  `fc3a0cc..HEAD` enumeration re-finds it. Diff the upstream _merge commit_
  against the downstream landing commit above — not against the open-PR head —
  and reconcile by hand. #255 already deviates in two documented places, so a
  blind re-port would revert downstream-only fixes.

## 2026-10-19: #249/#250 closed not planned (upstream PRs still open)

- Both tracking issues closed as `not planned` with the reason posted on each:
  upstream [#2058](https://github.com/ant-design/x/pull/2058) and
  [#2057](https://github.com/ant-design/x/pull/2057) are still `OPEN` a month
  after filing (last upstream activity 2026-09-17/18, no maintainer response,
  unresolved CodeRabbit merge-risk notes on both).
- These two add public API, so the 2026-10-18 rule stands: port only after the
  upstream PR merges. The closure means "not now", not "never" — unlike #248
  (closed N/A on downstream parity evidence), no parity finding exists here.
- Reopen path: when either PR merges, the next sync's `fc3a0cc..HEAD`
  enumeration re-finds it (the cursor deliberately never moved for these);
  re-file a tracking issue then. Do not port from an open PR's head.
- **Why open upstream PRs become tracking issues at all** (asked 2026-10-19):
  the cursor only covers _merged_ upstream commits, so unmerged PRs are
  invisible to the `fc3a0cc..HEAD` enumeration by construction. On 2026-10-17
  the compare came back `identical`, the enumeration pass had nothing to list,
  and the run additionally enumerated upstream's open PRs, filing #243–#250.
  That is the only reason an unmerged PR shows up as a `sync` issue; the issue
  bodies themselves say "合并前不要移植".

## 2026-10-19: #251-#255 reverted (ports from unmerged upstream PRs)

- **Decision: drop the five ports.** #251 (`41d057a`), #252 (`ac9981a`),
  #253 (`9533d55`), #254 (`c63e8e9`) and #255 (`d50013f`) are reverted in one
  commit; `packages/x-sdk` and `packages/x-markdown/src` are byte-identical to
  the pre-port tree (`0b301c256`, verified with `git diff`). The five upstream
  PRs (#2055, #2065-#2068) are all still `OPEN` with unchanged heads, and
  carrying upstream-unmerged fixes on `main` was judged the worse trade: the
  fork has to be reconciled by hand at merge time (#255 already deviated in
  two places) and upstream may still rework or close the PRs.
- Supersedes the 2026-10-18 "port now instead of waiting" decision and its
  merge-time reconciliation rule; the 2026-10-17 rule (port only after the
  upstream PR merges) is the standing policy again.
- No downstream code depended on the ports: the only commits after them on
  `main` were `memory/` updates. Nothing else was reverted.
- `memory/x-markdown.md` §4 is **kept**, not reverted: its three renderer
  differences are pre-existing downstream behaviour (see the edited entry).
  Only the port-specific wording was updated.
- Re-port path: when an upstream PR merges, the `fc3a0cc..HEAD` enumeration
  finds it fresh (the cursor never moved and `main` no longer carries the
  port); port from the merge commit then. `git log --grep=<PR number>` is no
  longer needed as a skip check for these five — they are gone from `main`.
- Companion change: the `cross-repo-pr-sync` skill now forbids enumerating or
  porting unmerged upstream PRs at all (see the next entry).

## 2026-10-19: policy codified - never sync unmerged upstream PRs

- The 2026-10-17 run enumerated upstream's **open** PRs when the cursor range
  came back empty and filed #243-#250; the 2026-10-18 run then ported five of
  them; both are reverted/closed as of today. Root cause: the skill had no
  scope rule, so "nothing merged since the cursor" was treated as "look
  wider" instead of "nothing to sync".
- New hard rule, in force from today: **only merged upstream commits are
  synced.** Unmerged (`open`/`draft`) PRs are never enumerated, never get
  tracking issues, never get `sync/*` branches, never get ported. An empty
  cursor range ends the sync.
- Codified in: `.agents/skills/cross-repo-pr-sync/SKILL.md` (new "同步范围"
  section, Step 2 note, Step 3 merge-state check, 注意事项),
  `references/priority-rules.md` (前置范围规则), and `AGENTS.md`
  ("Every upstream sync" bullet).
- If a fix is wanted downstream before its upstream PR merges, that is an
  explicit maintainer decision outside this process - it must carry its own
  reconciliation plan and its own memory entry, not ride in as a sync.

## 2026-11-01: 2.10.0 sync (`fc3a0cc..da08db1`) - #2066, #2070, #2071 ported; #2072/#2073 N/A

- Range verification: GitHub `compare/fc3a0cc...da08db1` returns `ahead_by: 14`
  and tag `2.10.0` (`67f9592`, annotated) points at `da08db1` itself, so the
  range is exactly the 2.10.0 release. Every commit in it is merged.
- Merged PRs in range and their outcome:

  | PR                                                 | Outcome                                              |
  | -------------------------------------------------- | ---------------------------------------------------- |
  | [#2066](https://github.com/ant-design/x/pull/2066) | ported - `sync/ant-design-x-2066` (`8683699`)        |
  | [#2070](https://github.com/ant-design/x/pull/2070) | ported - `sync/ant-design-x-2070` (`65749f6`)        |
  | [#2071](https://github.com/ant-design/x/pull/2071) | ported - `sync/ant-design-x-2071` (`65fb2d5`)        |
  | [#2072](https://github.com/ant-design/x/pull/2072) | not applicable - upstream release prep               |
  | [#2073](https://github.com/ant-design/x/pull/2073) | not applicable - upstream changelog + demo snapshots |

- **#2072/#2073 skipped on purpose.** They only touch upstream
  `CHANGELOG.*`, package versions, the `x-skill` `SKILL.md` version stamps and
  upstream demo snapshots. Downstream has no `CHANGELOG` and versions its
  packages independently (`@antdv-next/x-skill` is `0.0.3`); its snapshots are
  regenerated by its own tests.
- **#2066** (merge `9077193`): downstream already called `finishRequest()`
  before `onError` (see the 2026-10-17 entry), so only the `requestSignal`
  identity guard and the signal capture were missing. The reverted `#251`
  port is superseded by this merge-based port. Regression:
  `packages/x-sdk/src/x-request/__tests__/json-state.test.ts` (5 cases; the
  two concurrency cases fail without the guard).
- **#2070** (merge `91c4066`): interactive **leaf** items become
  `<button type="button" disabled>`; static items stay `<div>`. Two downstream
  adaptations: (a) the nested list is rendered inline there, so "leaf" is
  `!hasChildren(item)` rather than upstream's nested-`Prompts`-instance test;
  (b) `vnode.props.onItemClick` is read directly, because `itemClick` is a
  declared emit and therefore never reaches `attrs`. Tab/Enter/Space are
  native button behaviour - there is no keydown handler to port. jsdom cannot
  synthesise Enter/Space activation, so the test pins the native contract
  (tag, `type`, `disabled`, `tabIndex`) instead of a fake keyboard event.
- **#2071** (merge `10707af`): `getSkillRepo.ts` was replaced with the
  upstream final file plus the downstream adaptations already present before
  the sync (ESM `__dirname` shim, `.js` specifiers, default owner
  `antdv-next`); `src/safePath.ts` and `tests/security.test.ts` are new.
  Deliberate differences from the upstream diff: the direct-run guard uses
  `pathToFileURL(process.argv[1])` (ESM, upstream is CJS `require.main`),
  `validVersions.sort((a, b) => this.compareVersions(a, b))` instead of
  `.sort(this.compareVersions)` and `String(item.type)` in the unsupported-type
  error - both avoid new `vp check` warnings and keep the baseline at 9.
  `packages/x-skill` now has `"test": "node --import tsx --test tests/*.test.ts"`
  and `vitest.config.ts` excludes `packages/x-skill/**` (its `.js` specifiers
  do not resolve under vitest). Root `test:unit` chains the package's `test`
  script and CI runs it as its own step, so the suite is not skipped silently.
- **Branch layout deviation.** The skill's per-PR `sync/*` branch carries the
  port only; the cursor and this entry live on `chore/sync-upstream-da08db1`,
  which contains the three ports as cherry-picks. Three PRs cannot each advance
  the same cursor atomically, and a separate cursor-only advance would make
  `da08db1` look synced before the ports land - that is exactly the failure
  class the 2026-10-19 revert was about.
- Verification: `vp check` 0 errors / 9 warnings (baseline unchanged),
  `vp test` 69 files / 1031 tests, `node --import tsx --test` in
  `packages/x-skill` 15/15, `x-skill --help` smoke run, `x-request` suite 8/8,
  `prompts` suite 14/14, `@antdv-next/x-skill` type-check clean.
- Open upstream PRs #2055, #2065, #2067, #2068, #2058, #2057 are still
  unmerged and remain out of scope (their tracking issues stay closed); the
  cursor now covers them only when they merge.
- Supersedes the clone caveat above: the local clone is fetched to `da08db1`
  and GitHub API access works from this environment.

## 2026-11-17: cursor already at upstream HEAD; nothing to sync

- Verification (GitHub API, authenticated `gh api`):
  `compare/da08db16714b608d7f5db248c2b2fcc30a756660...main` returns
  `status: identical`, `ahead_by: 0`, `behind_by: 0`, `total_commits: 0`.
  Upstream `pushed_at` is `2026-10-29T09:19:44Z`, the default branch `main`'s
  HEAD is `da08db167` itself (`Merge pull request #2073 ... changelog-2.10.0`),
  and the newest tag `2.10.0` points at the same commit. No merged upstream
  commit exists after the cursor.
- `.sync-upstream.json` unchanged: `last_synced_commit` stays `da08db1`,
  `sync_count` stays `8`, `last_synced_at` untouched (nothing was analyzed or
  ported, so the timestamp would only imply work that did not happen).
- Downstream state: the 2.10.0 ports are on `main` as `7efc234` (#262), which
  carries all three ports plus the cursor advance - the earlier "branch layout
  deviation" note is now superseded by an actual merge. The remote branches
  `sync/ant-design-x-2066`, `sync/ant-design-x-2070`, `sync/ant-design-x-2071`
  and `chore/sync-upstream-da08db1` are history-only leftovers (their content
  is on `main`; they are not ancestors because `#262` was a squash, so
  `merge-base --is-ancestor` reports them unmerged). Do not re-port from them.
- Per the standing policy (2026-10-19) no open upstream PRs were enumerated and
  no tracking issues were filed; the empty range ends the sync.
- Targeted re-check of the six upstream PRs already recorded in memory
  (#2055, #2057, #2058, #2065, #2067, #2068 - not an enumeration): all still
  `state=open`, `merged_at: null`. #2057 (`9ff58c0fe5`) and #2058
  (`dbc5120865`) have **new head SHAs** since the 2026-10-18/19 entries, so
  upstream reworked them; if either ever merges, diff against the merge commit,
  not the head recorded here.

## 2026-11-25: CJK bare-URL autolink boundary re-applied downstream-only

- `packages/x-markdown` again stops GFM bare URLs at CJK punctuation
  (`），。！？；：、`), fixing the regression left by the 2026-10-19 revert of
  #255. This is a **downstream-only bug fix**, not a re-port: upstream #2055 is
  still `OPEN` with the unchanged head `8eae4ac5fc`, so the 2026-10-19 policy
  (only merged upstream commits) and the cursor (`.sync-upstream.json`,
  `da08db1`, `sync_count: 8`) are untouched.
- The mechanism, repro and tests are recorded in `x-markdown.md` §5. Re-port
  path when #2055 merges: the `da08db1..HEAD` enumeration will find it; diff
  the merge commit against our `configureCjkAutolinks()` / `CJK_AUTOLINK_BOUNDARY`
  implementation instead of applying the PR head, because the behaviour already
  exists downstream.

## 2026-12-08: 2.10.0 sync continued (`da08db1..e2afa74`) - #2089/#2023/#1995/#1974/#2003/#2091 ported; #2087/#2088/#2028/#2029/#2094/#deps N/A

- Range verification: GitHub `compare/da08db1...e2afa74` returns `ahead_by: 45`.
  Every commit in it is merged (no open PRs in range, per the 2026-10-19
  policy). Upstream HEAD is `e2afa74` (merge of #2094, 2026-12-08); the latest
  upstream tag is still `2.10.0` (`da08db1`), so the tag does not move.
- Merged PRs in range and their outcome:

  | PR                                                 | Outcome                                                                            |
  | -------------------------------------------------- | ---------------------------------------------------------------------------------- |
  | [#2089](https://github.com/ant-design/x/pull/2089) | ported - downstream #284 (`d759010`), `animationConfig.engine: 'highlight'`        |
  | [#2023](https://github.com/ant-design/x/pull/2023) | ported - downstream #285 (`c8607f8`), `marked` 16 -> 18                            |
  | [#1995](https://github.com/ant-design/x/pull/1995) | ported - downstream #286 (`ca7248d`), inline construct after a list marker         |
  | [#1974](https://github.com/ant-design/x/pull/1974) | ported - downstream #287 (`88303cb`), `animateInsideComponents`                    |
  | [#2003](https://github.com/ant-design/x/pull/2003) | ported (partial) - downstream #288 (`e8cb8ea`), `wrapLongLines` only               |
  | [#2091](https://github.com/ant-design/x/pull/2091) | ported earlier - downstream #283 (`524d8b7`), Mermaid staging element              |
  | [#2087](https://github.com/ant-design/x/pull/2087) | not applicable - downstream never overrides marked's `text` renderer               |
  | [#2029](https://github.com/ant-design/x/pull/2029) | not applicable - `suppressErrorRendering: true` already downstream (`e17bf0d`)     |
  | [#2028](https://github.com/ant-design/x/pull/2028) | not applicable - upstream loads Prism grammars, downstream uses Shiki              |
  | [#2088](https://github.com/ant-design/x/pull/2088) | not applicable - React cssinjs / antd 6.7 alignment, downstream is antdv-next      |
  | [#2094](https://github.com/ant-design/x/pull/2094) | not applicable - root `LICENSE` and `packages/x-card/LICENSE` already present      |
  | #1892 / #2002 / #2090                              | not applicable - GitHub Actions version bumps, downstream runs its own CI          |
  | #1882 / #2096                                      | not applicable - React dev dependencies (copy-to-clipboard, intersection-observer) |

- **#2087 is structurally N/A.** Upstream's custom `text` renderer exists only to
  inject `<xmd-tail>`; it forgot to escape the text token and #2087 fixes that.
  Downstream injects the marker into the rendered HTML string
  (`Parser.injectTailMarker`) and never overrides `text`, so marked's own
  escaping applies: `a < b & c` renders `a &lt; b &amp; c`, and with `injectTail`
  the marker lands outside the escaped run. Verified before recording N/A.
- **Deliberate downstream divergences in this batch** (each recorded in
  `x-markdown.md` with its own entry; do not "align" them back):
  - #1995: the list token stays pending only while the label can still become a
    link (bounded, single line). Upstream keeps `- [注] 第一点` pending until the
    stream ends.
  - #1995 follow-up, downstream-only (#289): the same rule for a bare `[label]`
    in prose, which upstream still hides behind a placeholder.
  - #2089: the debug panel is a sibling of the fade root (upstream's fragment
    shape), so `wrapper.element` is the fragment's parent in tests.
  - #2003: only `wrapLongLines` (no `showLineNumber` alias, no `highlightProps`);
    `wrapLongLines` hides the line-number gutter because its rows cannot follow
    a soft-wrapped line.
- Branch layout: one `sync/ant-design-x-<pr>` branch per upstream PR, all
  squash-merged into `main`. The branches still exist on `origin` but are not
  ancestors of `main` (squash merges), so `merge-base --is-ancestor` will report
  them unmerged - do not re-port from them.
- Verification at the merge point: `vp test run` 74 files / 1261 tests, then
  1266 after #289; `vp check` 0 errors / 9 warnings (baseline unchanged);
  `vp run type-check` clean; every PR's CI green before merge.
