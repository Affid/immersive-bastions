# Plan: a smaller bundle before the wide announcement

The optimizing that docs/PLAN.md (13, items 107, 128, 136, 142, 149,
198 and 322) puts before the wide announcement. Each step below has
its effect measured, not guessed: the module built with that one change
into the scratchpad, counted by the repo's own size check
(`tools/size/check.ts`) and compressed as Foundry serves it. Measured on
`state-cleanup` (`main` with item 372), 2026-12-12.

## 1. Where the bytes are today

| What                                | Bytes (budget)    | Over the wire (brotli) |
| ----------------------------------- | ----------------- | ---------------------- |
| Entry, with the files it imports    | 379,891 (380,000) | 100.6 kB               |
| Largest chunk, Bastion window       | 181,715 (185,000) |                        |
| GM chunk (`gm-services`)            | 174,768 (185,000) |                        |
| All 16 on-demand chunks             | about 652 kB      |                        |
| Stylesheet                          | 15,923 (16,000)   | 4.0 kB                 |
| Language file `en.json` (no budget) | 134,904           | 36.2 kB                |

Facts the estimates rest on:

| Fact                   | What it means                                                                                                                                                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Foundry compresses     | Module files are served brotli-compressed (quality 4: the local estimate matches Foundry's 87,550 bytes for the entry file exactly), with `Cache-Control: no-cache` and an ETag, so a repeat load of the same version gets a 304 and downloads nothing. |
| What raw bytes cost    | The budgets, and the browser's parsing and compiling at every load. The download is the brotli figure, once per version.                                                                                                                                |
| How the build writes   | Not minified (the owner's choice so far): tabs, one statement per line, arrays one element per line, and a `// src/...` comment before each file's code (423 of them). Every class and function keeps its name.                                         |
| Class names matter     | Foundry builds hook names from class names (`renderImmersiveBastionsBastion`). The module never reads a function's name at runtime and registers no sheet by class.                                                                                     |
| Source maps ship       | `dist/*.js.map` go into the release zip, so minified code still shows the source in the browser's developer tools.                                                                                                                                      |
| No third-party code    | The bundle holds none and no licence comments, so minifying drops nothing that must stay.                                                                                                                                                               |
| Foundry v14's browsers | Chromium 146, Firefox 138, Safari 18.4 at least (`client-issues.mjs`), all with CSS nesting.                                                                                                                                                            |
| What the entry holds   | 203 source files: 274 kB of `foundry/` code, 92 kB of `domain/` rules, `index.ts` 5 kB. The largest are `completions.ts` 9.8 kB, `gm-record.ts` 8.2 kB, `roster.ts` 7.1 kB, `order-audit.ts` 7.1 kB.                                                    |

## 2. The steps and what each saves

Build settings first (steps 1 to 5: no module code changes), then
optional code moves (steps 6 and 7). Figures are bytes as the size check
counts them; "minified" means with step 2. The scratch builds leave out the
source map line each file ends with (about 225 bytes for the entry), so
the entry starts at 379.7 kB here.

| Step | What changes                                                            | Entry                                                  | Chunks                                       | Over the wire              | Recommendation       |
| ---- | ----------------------------------------------------------------------- | ------------------------------------------------------ | -------------------------------------------- | -------------------------- | -------------------- |
| 1    | No `// src/...` comment per file (Rolldown's `attachDebugInfo: "none"`) | −3.6 kB (−1%)                                          | −6.4 kB in all (−1%)                         | −0.7 kB                    | Part of step 2       |
| 2    | Minify, keeping class names                                             | 379.7 → 207.9 kB (−45%)                                | 652 → 378 kB (−42%); Bastion window 104.7 kB | 100.6 → 69.7 kB (−31%)     | Yes (decision 1)     |
| 3    | Minify the stylesheet for Foundry v14's browsers                        | stylesheet 15.9 → 11.3 kB (−29%)                       |                                              | 4.0 → 3.2 kB               | Yes                  |
| 4    | Write `en.json` on one line in `dist`                                   | (no budget) 134.9 → 113.1 kB (−16%)                    |                                              | 36.2 → 34.1 kB (−6%)       | Yes                  |
| 5    | Lower the budgets to the new sizes plus a margin                        | 380 → 230 kB                                           | 185 → 120 kB; stylesheet 16 → 12.5 kB        |                            | Yes (decision 4)     |
| 6    | GM-only code out of the entry, into a chunk GMs load at startup         | up to −82 kB as is, about −45 kB minified, for players | GMs load the same code from the chunk        | about −15 kB, players only | Not now (decision 5) |
| 7    | The pickers players open on a click, on demand                          | up to −20 kB as is, about −11 kB minified              | one or two small chunks                      | about −4 kB                | Not now (decision 5) |

With steps 1 to 5 the entry is about 208 kB of a 230 kB budget, so
features fit again for a long while. Steps 6 and 7 would take players'
entry to about 152 kB.

### Step 2: the ways to minify (decision 1)

| Way                                                      | Entry    | Class names | Function names | Readable in `dist`                         |
| -------------------------------------------------------- | -------- | ----------- | -------------- | ------------------------------------------ |
| A. Full minify, class names kept (recommended)           | 207.9 kB | kept        | short          | no, through the source maps                |
| B. Whitespace removed only                               | 323.7 kB | kept        | kept           | names yes, one long line                   |
| C. Full minify, every name kept (Rolldown's `keepNames`) | 235.5 kB | kept        | kept           | no                                         |
| D. Full minify, no names kept                            | 207.9 kB | lost        | short          | breaks Foundry's hook names: not an option |

A is the recommendation: keeping class names costs 28 bytes against D,
and C pays 27.5 kB for function names nothing reads. B keeps names but
saves only 15%.

How A is set: `output.minify` with `compress.keepNames` and
`mangle.keepNames` both `{ function: false, class: true }`, and
`codegen.removeWhitespace`. Every one of the 10 named classes is kept
(`ImmersiveBastionsBastion`, `ImmersiveBastionsConsole`,
`QueueOrderDialog` and the others). PLAN.md 4.8's note that "the
minifier's `mangle.keepNames` alone loses two class names" stands:
`compress` drops them too unless it is told to keep them, so both are set.
Compressing without mangling (names readable) loses every class name the
same way.

What it costs:

- Reading `dist` without the source maps: one long line with short
  names. A user's error report pasted from the console shows short names
  and line 1; the developer tools show the source when the map loads.
- The guard: a check, run with the size check, that every class the
  source declares as `class ImmersiveBastions...` (and `QueueOrderDialog`)
  is still named in `dist`, so a bundler update can't break the hooks
  silently.

### Step 3: the stylesheet

`build.cssMinify: "lightningcss"` with `build.cssTarget` set to Foundry
v14's browsers keeps the nesting: 15,923 → 11,322 bytes. Left at the
default target, lightningcss flattens the nesting and the file grows to
18,520 bytes, so the target is part of the step. Comments go from the
built file only; the source keeps them.

### Step 4: the language file

The build copies `lang/en.json` as it is. Written as one line (parsed and
written again by the build plugin that copies it), it shrinks 16%; over
the wire the gain is 6%, since brotli already squeezes the indentation.
It is loaded by every client at startup and counted in no budget. Small,
but free; translators keep the readable source.

### Step 5: the budgets (decision 4)

Proposed, about 10% above the minified sizes: entry 230 kB (now 207.9),
chunks 120 kB (largest 104.7, the Bastion window; `gm-services` 97.0),
stylesheet 12.5 kB (now 11.3). Raised again only by the owner's
decision, as before.

### Steps 6 and 7: code moves (decision 5)

Measured on the module graph: the files that leave the entry when the
named files load on demand, counting only what nothing else in the entry
still needs.

- **Step 6, GM-only work** (82.3 kB as is, 51 files): the active GM's
  startup, document watches and request handlers (`start-gm.ts`,
  `completions.ts`, the watches), Play through weeks (`run-control.ts`
  and `run-*.ts`, `week-plan.ts`), the Turn Console's opener, the
  presets' apply and capture, the undo wiring, the GM windows' openers.
  A few parts stay for every client (the ready-made orders' clear, the
  staff departure watch). Players stop loading it; a GM loads the same
  code from the new chunk at startup, as `gm-services` today.
- **Step 7, pickers on a click** (19.7 kB as is): Recruit, troops and
  constructs pickers, the research and Garden questions, the rest
  choice, taking from storage.

Why not now: after step 2 the entry has 22 kB of room under the
proposed budget and 172 kB under today's, so the budget no longer needs
them; the gain is players' load, about 15 kB over the wire once per
version and a little parsing. The work touches startup order (hooks and
requests must be ready before the chunk arrives, as `gm-services` and
the requests of PLAN.md 9 already handle) in `start.ts`, `start-gm.ts` and
`index.ts`, with medium risk. Worth it if players' load time ever
matters, or when the entry fills again.

## 3. Order and checks

One commit per step, on a branch from `main`:

1. Steps 1 and 2: the build options in `tools/vite/foundry-module.ts`
   (its "Readable bundles" comment rewritten) and the class name guard,
   test first.
2. Step 3: the stylesheet options.
3. Step 4: `en.json` on one line, test first.
4. Step 5: the budgets in `packages/core/package.json`.
5. Docs: PLAN.md 4.8's minifying row and the facts above, decisions 1
   to 5 as items, CLAUDE.md's budget lines; this plan folded in and
   deleted.

Checks: `pnpm verify`; the full end-to-end suite on the minified build
(the windows, hooks and chat cards run as they will for users); a look
at each window in both themes; the release zip's files (`pnpm
release:pack` in the scratchpad: the maps still in it); code and
security reviews; a fresh-clone check. The next release then carries
item 372 and the smaller bundle.

## 4. Decisions for the owner

| #   | Decision                              | Recommendation                                   |
| --- | ------------------------------------- | ------------------------------------------------ |
| 1   | Minify the JavaScript, and how        | A: full minify, class names kept, with the guard |
| 2   | Minify the stylesheet                 | Yes, for Foundry v14's browsers                  |
| 3   | `en.json` on one line in `dist`       | Yes                                              |
| 4   | New budgets                           | Entry 230 kB, chunks 120 kB, stylesheet 12.5 kB  |
| 5   | Steps 6 and 7 (GM-only code, pickers) | Not now; noted as open in PLAN.md 13             |
| 6   | If decision 1 is no                   | Step 1 alone (−1%), and the budgets stay         |
