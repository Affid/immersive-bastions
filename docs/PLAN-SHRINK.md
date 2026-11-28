# Shrinking the bundle: plan

Status: the owner answered the six questions on 2026-11-28 (section 5).
Once built, this file folds into PLAN.md (4.8, 8.9, 13, 14, 17) and is
deleted.

## 1. What this step does

The entry (`dist/immersive-bastions.js`) is 313,272 bytes of a 330,000
budget raised for the last step (PLAN.md 13, items 18, 29, 38 and 51). This
step brings it back under the old 270 kB before the next feature by
**loading the four windows on demand** through `import()` chunks, as
Modular A/V does, so their code leaves the entry. The bundle stays
readable: it is not minified (the owner's choice, section 5).

Nothing a player or GM sees changes, except that a window's first open
waits for one small file.

Not in this step: minifying (the facts are kept in 2.1 for later), moving
GM-only code or the recruit pickers out of the entry (4.7), a loading
indicator, and preloading.

## 2. Facts checked (2026-11-28)

Checked by three subagents in the installed sources (Vite 8.3.8, Rolldown
1.2.19, Foundry v14.370, dnd5e 6.1.2) and by experiment in a copy of the
repo. Their notes, with file and line references, were in the session's
scratchpad; what matters is below.

### 2.1 Minifying (not done; kept for later)

| Question                      | Answer                                                                                                                                                                                                                                                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What `minify: false` does now | Vite turns it into Rolldown's `"dce-only"`: dead code is dropped, nothing else.                                                                                                                                                                                                                           |
| `minify: true` in lib mode    | Vite's lib mode with format `es` passes `{ compress: true, mangle: true, codegen: false }`: names are mangled but all whitespace stays. `output.minify: { codegen: true }` is merged over it and removes the whitespace. Only oxc is installed; `"terser"` or `"esbuild"` would be a new dependency.      |
| Keeping names                 | Rolldown's `output.keepNames: true` keeps every function's and class's `name` as in the source (a small `__name` helper; it also fixes the 24 names Rolldown renamed to avoid clashes, such as `statusOf$1`). The minifier's own `compress.keepNames` and `mangle.keepNames` work only when set together. |
| Traps                         | `keepNames` among the input options is ignored without a warning. `mangle.keepNames` alone still loses two class names (compress drops the name of a `return class X`). Either mistake silently changes hook names.                                                                                       |
| Proof                         | A probe built the five window classes on a stub base and walked the class chain as Foundry does: with names kept, `renderImmersiveBastionsConsole`, `...Run`, `...Presets`, `...Bastion` and `renderQueueOrderDialog`; plain `minify: true` gave `rendero`, `renders` and `render`.                       |
| Comments, notices, maps       | No licence comments today; injected ones and `/* @__PURE__ */` survive minifying. `THIRD-PARTY-NOTICES.md` is the same in every variant. Source maps still point at the TypeScript sources. `cssMinify` follows `minify` (3,321 to 2,536 bytes).                                                          |

Sizes of today's entry: not minified 313,272 bytes; whitespace removed only
267,804; minified with every name kept 200,812; minified with class names
kept 177,973.

### 2.2 What depends on names

- Foundry calls hooks for each class in a window's chain, by name. Our
  classes: `ImmersiveBastionsConsole`, `ImmersiveBastionsRun`,
  `ImmersiveBastionsBastion`, `ImmersiveBastionsPresets` (on ApplicationV2)
  and `QueueOrderDialog` (on dnd5e's `ActivityUsageDialog`). Without
  minifying they keep their names; nothing in this step renames them.
- Nothing in the module, its unit tests or its end-to-end specs listens to
  hooks named after our classes; the specs find windows by id. Window ids
  come from `MODULE_ID`, CSS classes from `options.classes`. No
  `constructor.name`, `fn.name` or `instanceof` between our classes.

### 2.3 Chunks in Foundry

| Question            | Answer                                                                                                                                                                                                                                                         |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| How the entry loads | A `<script type="module" src="modules/immersive-bastions/immersive-bastions.js">` tag on `/game`: relative, no version query. With a route prefix, the entry and its chunks are both under it.                                                                 |
| Relative imports    | `import("./x.js")` in the entry resolves to `modules/immersive-bastions/x.js`. Vite's lib mode adds no preload wrapper; the output is a plain `import()`.                                                                                                      |
| Serving and caching | `Cache-Control: no-cache` with an ETag and Last-Modified: the browser checks every file again on each load (304 when unchanged). `.js` is served as `text/javascript`. A missing file is a 404.                                                                |
| Updates             | Foundry's installer deletes the module folder before unpacking, with the world shut down, so old chunks don't linger. A stale chunk can only meet a new entry when files change under an open page (`pnpm build` with a tab open).                             |
| A failed import     | Rejects with a `TypeError` ("Failed to fetch dynamically imported module"). Foundry has no global handler, so an uncaught failure only reaches the console. The same import tried again after the file is back succeeds. Two imports at once make one request. |
| Chunk names         | Vite's lib mode names chunks `[name]-[hash].js` in the dist root unless told otherwise.                                                                                                                                                                        |
| Modular A/V         | Those default names. Its settings window keeps one load promise, forgets it on failure so the next click retries, logs, and falls back; its mixer shows "couldn't load, reload the page". No loading indicator. Dynamic chunks have no budget.                 |

### 2.4 The size check

- It counts the entry and the chunks it imports statically, found with a
  line-anchored regex; `import()` chunks aren't counted.
- The regex works on today's output (one import per line), but it would
  miss imports that share a line, as minified code writes them, `../`
  paths and string-named imports. `parseSync`, exported by Vite (already a
  dependency), returns a file's static imports, re-exports and dynamic
  imports exactly.

### 2.5 How windows open today, and what moves

Every opener is synchronous and returns a boolean (`api.bastion.open`,
`console`, `roster`, `presets`) or nothing; the checks (GM, owner, world
actor) run before any window is made. No spec needs the window
synchronously; they wait with locators.

Measured on today's bundle with the import graph:

| Window                                                                                                         | Bytes        | Who loads it      |
| -------------------------------------------------------------------------------------------------------------- | ------------ | ----------------- |
| Bastion window: the window, its four tabs, roster view, week plan, turn, purse and alerts panels, queue dialog | 44,586       | owners and the GM |
| Run window ("Play through weeks")                                                                              | 9,530        | GM only           |
| Presets window                                                                                                 | 8,180        | GM only           |
| Turn Console window, and its view once `outcomeText` moves out                                                 | 7,667        | GM only           |
| All four                                                                                                       | about 70,000 | 22% of the entry  |

Small moves are needed first, or Rolldown keeps the code in the entry:
`start.ts` imports `askWith` from the run window (which pulls in
`stopHtml` from its view), the run window imports `REFRESH_MS` from the
console window, `run-week.ts` and the Rooms tab import `outcomeText` from
the console view, `console.ts` imports `runOwners`, and `index.ts` imports
the four tab parts to build the Bastion window.

Expected: the entry about 243 kB; the Bastion window chunk about 45 kB,
the other three 8 to 10 kB each.

## 3. Design

### 3.1 Build

No change to the minify settings. Chunks keep Vite's hashed default names
in the dist root (decision 4); `tools/vite/foundry-module.ts` gets a test
that the bundle is not minified and chunk names are hashed, so a later
change is deliberate.

### 3.2 Size check

`tools/size/check.ts` reads each file's imports with `parseSync`:

- **Entry:** the entry and every chunk it imports statically, each once,
  against `entryBudgetBytes` (270,000, decision 5).
- **On-demand chunks:** each target of an `import()` (followed from the
  entry and from other chunks), with the chunks it imports statically that
  the entry doesn't already load, against a new `chunkBudgetBytes`
  (60,000, one budget per chunk, decision 6). Reported by name without the
  hash.
- A literal `import()` target missing from `dist` fails the check; a
  non-literal one fails too, since it can't be checked.

### 3.3 Opening a window

A small helper (`lazy-load.ts`) per window (decision 3):

- one load promise, shared by every open while it loads; forgotten on
  failure, so the next open tries again;
- on failure: logged with the module's prefix and a localized notification
  ("This window couldn't load. Reload the page and try again.");
- the window's factory runs once, after the load.

Each opener keeps its synchronous checks and its boolean, records what had
the focus (for the focus return) before it waits, then loads and renders.
The redraw hooks stay in the entry: with no window open they do nothing.
After the load, the presets window checks again that its region still
exists, and the Bastion window that its actor does.

### 3.4 Chunks

| Chunk          | Holds                                                                                                                             |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Bastion window | `bastion-window.ts`, the tab parts (overview, rooms, staff, ledger) and their views and panels, `focus-keep.ts`, the queue dialog |
| Turn Console   | `console-window.ts`, `console-view.ts`                                                                                            |
| Run window     | `run-window.ts`, `run-view.ts`                                                                                                    |
| Presets window | `presets-window.ts`, `presets-view.ts`                                                                                            |

What stays in the entry: the openers, the redraw hooks, the run engine
(it follows clock jumps), the GM's handlers, the map, presets applying.

### 3.5 Tests

- Unit: the size check (imports on one line, re-exports, `../`, missing
  and non-literal `import()` targets, chunk budgets, a chunk sharing a
  file with the entry); the build config; the loader (two opens load
  once, a failure then a success, the notification); each opener (checks
  before the load, the boolean, the factory once, a region or actor gone
  after the load).
- End to end: a player's page fetches no GM chunk, and a chunk only on
  its window's first open; a chunk that fails to load (blocked with
  `page.route`) shows the notification and the next open works; the full
  suite passes (51 tests today), since every window's first open changes.

## 4. Choices and recommendations

| #   | Question              | Recommended                                                     | Other options offered                                                                       |
| --- | --------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1   | Minify                | Minify, every name kept (`output.keepNames`): 201 kB on its own | Class names only (178 kB); whitespace only (268 kB); don't minify                           |
| 2   | What loads on demand  | All four windows, each its own chunk: about 243 kB              | Plus the recruit pickers (238 kB); plus GM-only code (218 kB); Bastion window only (268 kB) |
| 3   | A window's first open | Open when loaded, a notification on failure, no preloading      | Preload after `ready`; a loading notice                                                     |
| 4   | Chunk names           | Vite's hashed names in the dist root                            | Fixed names                                                                                 |
| 5   | Entry budget          | 270 kB, about 27 kB of room                                     | 260 kB; 250 kB; keep 330 kB                                                                 |
| 6   | Chunk budget          | 60 kB per chunk, about 15 kB of room for the Bastion window     | 50 kB; 80 kB; none                                                                          |

### 4.7 Later, not now

Measured candidates for a later step (bytes not minified): minifying
(2.1); the GM's request handlers, order record, audit and migration
(about 25 kB, tangled with the turn wrappers, and they would still load at
the GM's startup); the recruit pickers (5.4 kB) behind dnd5e's
synchronous veto.

## 5. Decisions (the owner, 2026-11-28)

1. (Owner, not the recommendation) The bundle is not minified; it stays
   readable. Recommended was minifying with every name kept.
2. All four windows load on demand, each its own chunk: the Bastion window
   (with its tabs and the queue dialog), the Turn Console, the run window
   and the presets window.
3. A window opens when its chunk has loaded: no loading indicator, no
   preloading. A failed load is logged, a notification asks to reload, and
   the next open tries again.
4. Chunks keep Vite's hashed names, in the dist root.
5. The entry budget goes back to 270 kB, set in the last build step.
6. Each on-demand chunk has a 60 kB budget, counted with what it imports
   that the entry doesn't load; a missing chunk fails the check.

## 6. Steps

On a local branch `shrink` from `main`, one commit per step, tests first,
`pnpm verify` exit 0 read in its own step, the bundle measured after each.

1. The plan (this file).
2. The size check reads imports with `parseSync`; on-demand chunks get
   `chunkBudgetBytes` (60,000); a missing or non-literal `import()` target
   fails. The build config's test. The bundle is unchanged.
3. Prepare the splits, with no change in behaviour: `askWith` and
   `stopHtml`, `REFRESH_MS`, `outcomeText` and `runOwners` move to where
   the entry already looks; the Bastion window's tab parts are gathered in
   the module its chunk loads. Measure.
4. The loader (`lazy-load.ts`) and its notification string.
5. The Bastion window on demand. Measure.
6. The Turn Console, run window and presets window on demand; the entry
   budget lowered to 270,000. Measure.
7. End to end: no GM chunk on a player's page, chunks only on first open,
   a failed chunk, the full suite.
8. The README (what changes for users: nothing visible) and PLAN.md.

Then the code and security reviews in parallel, the fixes, the
fresh-clone check, the plan folded into PLAN.md and deleted, CLAUDE.md
updated, and the owner asked before `main` is fast-forwarded.

## 7. Risks and known limits

- Rolldown may put code shared by the entry and a chunk into a third
  chunk; the entry imports it statically, so the size check counts it.
- A window opened while files change under the page (a rebuild with a tab
  open) fails with the notification until a reload.
- The first open of each window waits one request: milliseconds locally,
  one round trip on a remote server.
- About 27 kB of room is left in the entry; the next large feature will
  need minifying (2.1), more code on demand (4.7), or a raise.
