# Room presets and the Bastion window: plan

Status: approved by the owner on 2026-11-28, with their answers to the ten
questions (section 7). Once built, this file folds into PLAN.md (7.3, 8.8,
8.9, 9, 10, 11, 13, 17) and is deleted.

## 1. What this step builds

- **Room state presets** (M5; PLAN.md 7.3 and 8.8). For each state of a
  room (idle, working, waiting for payment and so on), the GM arranges the
  room on the map and captures it. When the room's state changes, the
  module shows that arrangement again, on every scene where the room is
  bound.
- **The Bastion window** (PLAN.md 8.9). One window per character, with
  tabs, for its owners and the GM. The module's panels on dnd5e's Bastion
  tab and the roster window move into it.

Not in this step: the GM To-do list (it needs the M6 outcomes), a History
tab (there is no turn log yet), a separate room window (the Rooms tab
replaces it), "Copy preset to other rooms", staff tokens, Tidy 5e, and
shrinking the bundle (section 6).

## 2. Facts checked in the source (v14.370, dnd5e 6.1.2)

Checked by three subagents on 2026-11-28. Their notes, with file and line
references, were in the session's scratchpad; what matters is below.

| Question                                    | Answer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `foundry.documents.modifyBatch(operations)` | Each operation: `action` (create, update, delete), `documentName`, `data`/`updates`/`ids`, `parent` or `parentUuid`; other keys are that operation's options. One call mixes actions, types and parents, so it can update placeables on several scenes. One socket request.                                                                                                                                                                                                                   |
| Its permissions and failures                | Checked per document, as for a normal update; no GM-only rule. The server dry-runs every operation and writes nothing if one fails, then applies them in order and stops at the first error without undoing earlier ones. A failure doesn't reject the promise: it only shows a notification. The call changes the operation objects passed in, so each call needs fresh ones. Hooks fire as for normal updates.                                                                              |
| Undo history                                | One list per canvas layer (`PlaceablesLayer#history`, 100 entries), cleared on a scene or level switch. An update lands in it when this user made it, on the scene being viewed, unless the options carry `isUndo: true`. So the module's own changes on the GM's viewed scene would be undone by the GM's Ctrl+Z. `isUndo: true` keeps them out; core uses it itself (token.mjs), but it isn't documented. On a token it turns a move into a teleport; `hidden` and the like are unaffected. |
| Levels                                      | A scene always has at least one Level (`defaultLevel0000` when none was made). Tiles, lights, sounds, walls and drawings carry a `levels` set; empty means every level. A Region has a `levels` set (empty: every level) and an elevation range. `doc.includedInLevel(level)` tests a placeable. Off-level placeables have no canvas object, so capture and apply must work on documents.                                                                                                     |
| Inside a region                             | `RegionDocument#polygonTree.testPoint(point, 0.75)` works on the document, without a canvas (core's own pattern). `RegionDocument#testPoint` also needs an elevation and ignores levels. Test points: a tile's `shape.center` (in v14 its `x, y` is an anchor, not the corner), a light's or sound's `x, y`, a wall's midpoint, a drawing's centre.                                                                                                                                           |
| Tags on copy and paste                      | Paste copies flags with a new `_id`; the `paste<Type>` hook sees the data first. The Placeables sidebar's Duplicate does the same, with no marker. No alt-drag duplicate in core.                                                                                                                                                                                                                                                                                                             |
| Tags on scene copies                        | Duplicating a scene, and a compendium export and import, keep the placeables' ids and flags, and the region's binding, so the copy is a second, working room.                                                                                                                                                                                                                                                                                                                                 |
| Tags on delete                              | `preDeleteTile` on the deleting client, `deleteTile` on all. Ctrl+Z recreates the tile with the same id and flags. Deleting a level deletes the placeables only on it.                                                                                                                                                                                                                                                                                                                        |
| ApplicationV2 tabs                          | `static TABS`, `tabGroups`, `changeTab` and `render({ tab })` live in ApplicationV2 itself, so tabs work in a window that builds its own HTML. Core's tab template has no `role="tab"`, no `aria-selected` and `<a>` tabs without `href`, so keyboard users can't reach them: the module adds that itself.                                                                                                                                                                                    |
| Themes                                      | Core puts `theme-dark` or `theme-light` on `<body>`; windows follow core variables (`--color-text-primary`, `--background`, `--color-border`). dnd5e's look keys on the `dnd5e2` class, light and dark.                                                                                                                                                                                                                                                                                       |
| What ApplicationV2 gives                    | Labelled close and menu buttons, `[autofocus]` focus on open, Escape closes. Not given: a role or label on the frame, focus moved into the window, focus returned on close, tab semantics.                                                                                                                                                                                                                                                                                                    |
| dnd5e's base class                          | `dnd5e.applications.api.Application5e` always includes the Handlebars mixin. The `dnd5e2` class on a plain ApplicationV2 gives the same look.                                                                                                                                                                                                                                                                                                                                                 |
| Templates                                   | `getTemplate` asks the server over the game socket for the `.hbs` file and compiles it in the browser. `.hbs` files count toward no budget, but testing them in Vitest would need the `handlebars` package, a new dependency.                                                                                                                                                                                                                                                                 |
| The size check                              | Counts `dist/immersive-bastions.js` and the chunks it imports statically, not chunks loaded with `import()`. A CSS file needs a `styleBudgetBytes`, which core doesn't have yet. Modular A/V already opens its windows through `import()` chunks.                                                                                                                                                                                                                                             |
| Size now                                    | 262,467 of 270,000 bytes: 7,533 left. The six window and view files take 31 kB of the bundle, only about 7.6 kB of it markup.                                                                                                                                                                                                                                                                                                                                                                 |
| Tidy 5e                                     | Not installed in any of the local data folders.                                                                                                                                                                                                                                                                                                                                                                                                                                               |

## 3. What earlier steps give us

| File                                                       | What it gives                                                                                                                     |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `region-binding.ts`                                        | The "Bastion room" field on a region's Appearance tab; the region's `facilityUuid` flag.                                          |
| `rooms.ts`, `domain/room-state.ts`                         | A bound region's facility and its state (`unbuilt`, `disabled`, `locked`, `awaiting`, `working`, `idle`), progress and days left. |
| `map-overlay.ts`                                           | The labels, and the list of changes that alter a room's state; presets react to the same changes.                                 |
| `roster-window.ts`, `roster-view.ts`, `roster.ts`          | A window built in code over ApplicationV2, redrawn at most once a second, every name escaped; moves, swaps and dismissals.        |
| `console-window.ts`, `forecast-read.ts`, `console-view.ts` | `readForecast(character)`: per room, what the next turn does; outcome texts.                                                      |
| `sheet-controls.ts`, `deposit-panel.ts`, `plan-panel.ts`   | The Bastion tab's turn panel, purse and Deposit, and week plan, each as HTML plus wiring.                                         |
| `gm-settle.ts`, `gm-turns.ts`                              | Pay, Forfeit, Waive, Deposit, Maintain and presence as requests to the GM's client.                                               |

## 4. Presets

### 4.1 States

A room's preset state, first match wins:

| State             | When                                                                                          |
| ----------------- | --------------------------------------------------------------------------------------------- |
| `building`        | Not built, a build order running                                                              |
| `unbuilt`         | Not built otherwise                                                                           |
| `disabled`        | Shut down                                                                                     |
| `locked`          | Holds locked results                                                                          |
| `awaiting`        | Its order waits for payment, or is held for a GM                                              |
| `working:<order>` | An order running: craft, harvest, trade, recruit, research, empower, change (Garden), enlarge |
| `unstaffed`       | Nothing running, and hireling slots with nobody in them                                       |
| `idle`            | Otherwise                                                                                     |

When a state has no preset: `working:<order>` falls back to `working`,
then `idle`; `building` to `unbuilt`, then `idle`; every other state to
`idle`. With no match at all, nothing changes. The map labels keep their
six statuses.

### 4.2 What is stored

- On the region (`flags.immersive-bastions`): `facilityUuid` as now;
  `presets`, by state, `{ capturedAt, entries: { [tag]: { type, values } } }`;
  and `applied`, the state last shown. At most 16 states and 200
  placeables per state; values checked by type on every read (strings
  capped, numbers finite, a door state among Foundry's door states);
  malformed entries are dropped.
- On each captured placeable: `flags.immersive-bastions.tag`, a random id,
  looked up only within the region's own scene.
- What a capture records (decision 3):

| Type              | Recorded                                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Tile              | `hidden`, `alpha`, `texture.src`                                                                                                 |
| AmbientLight      | `hidden`, `config.bright`, `config.dim`, `config.color`, `config.alpha` (intensity), `config.animation` (type, speed, intensity) |
| AmbientSound      | `hidden`, `path`, `volume`                                                                                                       |
| Wall (doors only) | `ds` (closed, open, locked)                                                                                                      |
| Drawing           | `hidden`, `text`                                                                                                                 |

- Positions are never recorded: presets change how things look, not where
  they are.

### 4.3 Capture (GM)

- From the presets window (4.5), "Capture" on a state's row takes the
  room as it is now: every tile, light, sound, door and drawing whose test
  point (section 2) is inside the region and that is on one of the
  region's levels, plus anything the GM has selected on the canvas, such
  as smoke over the roof (decision 4). Walls count only when they are
  doors.
- Untagged placeables get a tag first. The tags and the preset are written
  with `isUndo: true`, so Ctrl+Z doesn't undo them.
- The row then shows what it took, by type.

### 4.4 Apply

- On the active GM's client only. It reacts to the changes the labels
  react to (a facility's progress, building, disabled state and slots; the
  bastion actor's ledger, holds and locked results; facilities, regions
  and scenes created; a user connecting), runs 250 ms after the first of
  them, at most once a second, and once at startup.
- For each bound region on every scene: work out the state, find its
  preset by the fallbacks, and if it differs from `presetApplied`, compare
  the preset's values with the placeables' current ones. Each scene's
  changes, with its regions' new `presetApplied`, go in one `modifyBatch`
  call with `isUndo: true`.
- On its own, a room changes only the fields still as its last preset left
  them: what the GM changed by hand (a door locked, a tile hidden) stays.
  Show and "Show the current state" change everything.
- Foundry only shows a notice when a batch fails, so `presetApplied` is
  read back after each batch. A room that didn't change keeps its old
  state and is tried again on the next change; its error is logged once
  until it works.
- Only GMs' placeables take part: drawings a player made are left out.

### 4.5 Tags that go wrong

- **Duplicates:** in `preCreate` of the five types, on the creating
  client, a tag that already exists on that scene is removed from the new
  placeable. This covers paste and the sidebar's Duplicate, and leaves
  Ctrl+Z of a delete alone (the original is gone). Duplicates found later
  are listed in the presets window and all get the preset's values.
- **Missing:** skipped when applying, and counted on the state's row with
  "Forget missing". Entries aren't dropped on their own, because Ctrl+Z
  brings a deleted placeable back with its tag.
- **Scene copies** keep the region, its presets and the tags, so the copy
  is a second room that changes with the first.

### 4.6 The presets window (GM)

- Opened from a "Presets" button in the region's "Bastion room" field,
  from the Rooms tab of the Bastion window (GM only), and
  `api.bastion.presets(regionUuid)`.
- A row per state: whether it has a capture, what it holds, missing and
  duplicate counts, and Capture, Show (applies it now, as a preview) and
  Clear. At the top: the room's state now, the state shown, and "Show the
  current state".
- Built in code, with the stylesheet (section 5).

## 5. The Bastion window

- One per character, for its owners and the GM. Opened from a "Bastion"
  button on dnd5e's Bastion tab, from each character's row in the Turn
  Console, and `api.bastion.open(characterUuid, tab)`.
- **What moves in** (decision 8): the module's turn panel, purse and
  Deposit, and week plan leave dnd5e's Bastion tab, which keeps only the
  "Bastion" button where the turn panel was. The roster window becomes the
  Staff tab: the Staff button and `api.bastion.roster` open the Bastion
  window there. The Staff button that replaced dnd5e's combined defender
  list stays, opening the Staff tab.
- Tabs (decision 7):
  - **Overview:** the turn's mode and "Maintain this turn"; presence (and,
    for the GM, out of commission and walls); the purse and Deposit;
    alerts: rooms waiting for payment and the total, locked results, held
    rooms, results still being delivered, a coming neglect warning, unpaid
    upkeep. Reuses the turn and deposit panels' HTML and wiring, and
    `readForecast`.
  - **Rooms:** a card per room: its state as on the map, a progress bar
    and days left, what the next turn does, its staff count, "Storage",
    its orders (dnd5e's own order dialog, as on the sheet) and its week
    plan (the plan panel's queue for that room, with Queue, reorder,
    repeat and remove); for the GM, "Presets" for each region it is bound
    to.
  - **Staff:** the roster's view and wiring, unchanged.
  - **Ledger:** open entries first, with Pay and Forfeit for owners and
    the GM and Waive for the GM, through the existing requests; then the
    last 50 settled entries, newest first.
- Nothing new on the GM's side: every action is a request the module
  already has, or dnd5e's own order dialog on the player's own facility.
- Redrawn at most once a second on the roster's hooks, keeping the open
  tab, open rows and scroll position.
- **Keyboard and screen readers:** tabs are `<button role="tab">` in a
  `role="tablist"`, with `aria-selected`, `aria-controls` and arrow, Home
  and End keys; panels are `role="tabpanel"`. Focus moves into the window
  on open and back to the opening button on close. Progress bars carry
  `role="progressbar"` and their values; states are words with a symbol,
  never colour alone; icon buttons have labels.
- **Look:** HTML built in code, like the other windows, and one small
  stylesheet (`immersive-bastions.css`, listed in module.json `styles`)
  scoped to the module's classes: the `dnd5e2` class for dnd5e's style,
  core and dnd5e variables only, so light and dark both work (decision 9).
  The stylesheet gets its own budget, 12 kB.

## 6. Size

The entry has 7,533 bytes left, and presets plus the window will take far
more. The owner chose to raise the budget for now and shrink later
(decision 2): the entry budget goes to 330 kB for this step, raised in the
first commit that needs it, and I ask before going above that. Shrinking
(minifying with class names kept, windows on demand) stays its own later
step. The size is measured after each step and written in the progress
note.

## 7. Decisions (the owner, 2026-11-28)

Asked one by one; the owner took the recommendation each time except for
questions 2 and 8.

1. **Two branches:** `presets` from `main`, then `bastion-window` on top
   of it, each with its own reviews and fresh-clone check; then one
   fast-forward of `main`.
2. **Bundle:** raise the budget for now and optimize later (section 6).
   Recommended was loading the new windows on demand.
3. **What a preset records:** visibility plus a few looks. Tiles: hidden,
   opacity, image. Lights: hidden, brightness (bright and dim radius),
   colour, intensity, animation. Sounds: hidden, file, volume. Doors:
   their state. Drawings: hidden, text.
4. **What a capture takes:** placeables inside the region on its levels,
   plus any the GM has selected on the canvas.
5. **When presets apply:** on their own, on the active GM's client, with a
   world setting "Apply room presets automatically", on by default.
6. **"Copy preset to other rooms":** later; scene copies already carry
   presets.
7. **Tabs:** Overview, Rooms (with orders and the week plan), Staff,
   Ledger.
8. **What the window replaces:** everything moves in. The roster window
   becomes the Staff tab, and the module's panels on dnd5e's Bastion tab
   (turn, purse and Deposit, week plan) move into the window, leaving a
   "Bastion" button. Recommended was keeping the sheet's panels.
9. **Markup and styles:** HTML built in code, with one small stylesheet
   and its own budget.
10. **Tidy 5e:** left out; it isn't installed, so an entry point couldn't
    be tested.

Decided by me, open to revision: the presets window's entry points (4.6);
a left click on a room's label still opens its storage; the `unstaffed`
state; 250 ms wait and one apply per region per second.

## 8. Steps

One commit per step; `pnpm verify` exits 0 before each commit; a progress
note in PLAN.md 17 after each.

**Branch `presets`** (from `main`):

| Step   | What                                                                                                                                                                                                                                                                                                                      |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1     | This plan, approved.                                                                                                                                                                                                                                                                                                      |
| P2     | The stylesheet: a CSS file imported by the entry, emitted as `immersive-bastions.css`, listed in module.json `styles`, with a 12 kB style budget; the entry budget raised to 330 kB (decision 2).                                                                                                                         |
| P3     | Domain, test first: preset state and fallbacks (`domain/preset-state.ts`); preset data read with limits (`domain/presets.ts`); recorded values per type and the difference to apply (`domain/preset-diff.ts`); test points per type.                                                                                      |
| P4     | Foundry: tags and the duplicate rule; capture from documents (polygon tree, levels, selection); apply across scenes in one `modifyBatch` with `isUndo`; the active GM's watcher and the setting.                                                                                                                          |
| P5     | The presets window, the region field's button, `api.bastion.presets`.                                                                                                                                                                                                                                                     |
| P6     | End to end (`presets.spec.ts`), GM and player in two browsers: a room bound on two scenes, idle and working captured; the player's order turns the room to working and both scenes change (a tile shown, one hidden, a light, a door); the player sees it; a pasted copy loses its tag; a deleted tile counts as missing. |
| P7     | README and PLAN.md.                                                                                                                                                                                                                                                                                                       |
| Review | Code and security reviews in parallel, given the diff; fixes; fresh-clone check.                                                                                                                                                                                                                                          |

**Branch `bastion-window`** (on `presets`):

| Step   | What                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| W1     | The window with tabs, keyboard and screen reader support; opened from a "Bastion" button on dnd5e's Bastion tab, the Turn Console and `api.bastion.open`; the Overview tab, with the turn panel, purse and Deposit moved off the sheet.                                                                                                                                                                                                                |
| W2     | The Rooms tab, with the week plan moved off the sheet.                                                                                                                                                                                                                                                                                                                                                                                                 |
| W3     | The Staff tab (the roster window removed; the Staff button and `api.bastion.roster` open the tab) and the Ledger tab.                                                                                                                                                                                                                                                                                                                                  |
| W4     | End to end: a new `bastion-window.spec.ts`, GM and player in two browsers (the player opens the window, maintains from Overview, pays an entry from Ledger through the GM, moves a hireling on Staff, queues an order and opens storage from Rooms; the GM sees the same and waives), and the specs that drive the sheet's panels or the roster window (plan, purse, turns, roster, recruits, run, console, bastion, gm-payments) moved to the window. |
| W5     | README and PLAN.md.                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Review | Code and security reviews in parallel, given the diff; fixes; fresh-clone check.                                                                                                                                                                                                                                                                                                                                                                       |

Then: this plan folds into PLAN.md and is deleted, CLAUDE.md's status is
updated, and I ask before fast-forwarding `main`.

## 9. Testing

- Domain modules are framework-free and unit-tested; adapters use the
  existing fakes; views are tested as HTML strings. 80% or more.
- End-to-end runs without a canvas (`core.noCanvas`), so capture and apply
  work on documents and are tested there. The undo history needs a drawn
  canvas, so `isUndo` is checked by a unit test on the operations sent.
- The full end-to-end suite runs at the end of each branch, not only the
  new specs, since the window moves controls other specs use.

## 10. Security

- Presets and tags are written only by GMs (regions and placeables are the
  scene's, which players can't change). The apply code still checks every
  value's type and size before writing, since a broken flag must not
  break the GM's client.
- A player can change their room's state by editing their own facility,
  as today; that only changes how the room looks. The wait and the limit
  of one apply per region per second keep a flood from reaching the
  server.
- The Bastion window adds no new request; names and texts are escaped as
  in the other windows.

## 11. Risks and known limits

- `isUndo` is undocumented and could change in a later v14 build.
- A batch that fails partway leaves the scenes partly changed until the
  next change; it doesn't reject, so the module re-reads rather than
  trusting the result.
- Placeables moved out of a room after capture still follow its presets
  until captured again.
- Tokens aren't part of presets.

## 12. Review round of `presets` (2026-11-28)

A code review and a security review ran in parallel on the diff. Neither
found anything critical.

| Finding                                                                                                                                      | Review   | What to do                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1: a player flipping their room's state makes the GM's client undo the GM's own changes made by hand (a door locked, a tile hidden)         | Security | Fix: when applying on its own, a field changes only if it still holds the value the last preset gave it; the GM's own changes stay. Show and "Show the current state" still apply everything |
| H1: a drawing with no text has no `text`, so its look can't be read and capture drops it silently                                            | Code     | Fix: a missing text reads as empty, a missing image or sound file as none                                                                                                                    |
| M1: drawings a player made can carry tags and receive the presets' text and visibility                                                       | Security | Fix: drawings by players take no part in capture or apply                                                                                                                                    |
| M2: load a player can force: matching tags is quadratic, any flag on any actor starts a run, and the limit is one run a second, not per room | Security | Fix: tags looked up in a map; runs start only for the bastion's ledger, holds and locked results; the plan says one run a second                                                             |
| M3 and M1: one batch for every scene, so one failing operation stops them all, and a failed batch isn't noticed (Foundry only shows a toast) | Both     | Fix: one batch per scene; after it, the room's `presetApplied` is read back and a room that didn't change is reported; capture reports a write that didn't happen                            |
| M2: a room that keeps failing reports its error on every run                                                                                 | Code     | Fix: each room's error is reported once until it works again                                                                                                                                 |
| L: capture stops at 200 placeables but tags them all, silently                                                                               | Code     | Fix: only the first 200 are tagged, and the GM is told how many were left out                                                                                                                |
| L: the window's busy guard is made again on each redraw                                                                                      | Code     | Fix: kept on the room                                                                                                                                                                        |
| L: deleting a scene leaves its rooms' windows open; a new active GM doesn't run presets until something changes                              | Code     | Fix: windows close with their scene; a user connecting starts a run on the active GM                                                                                                         |
| L: Show leaves the previewed state marked until the next change                                                                              | Code     | Accepted: that's what a preview is; "Show the current state" puts it back                                                                                                                    |
| L1: image and sound paths accept any text, external addresses included                                                                       | Security | Accepted: only the GM's own placeables are captured, and only GMs write region flags                                                                                                         |
| L2: the window title uses the region's name                                                                                                  | Security | Checked: Foundry writes titles with `innerText`                                                                                                                                              |

## 13. Review round of `bastion-window` (2026-11-28)

A code review and a security review ran in parallel on the diff from
`presets`. Neither found anything critical; the security review nothing
high.

| Finding                                                                                                                                                                                                                       | Review   | What to do                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------- |
| H1: adding the window's strings replaced the language file's `bastion` group, so `bastion.actorName` and `bastion.generalStorage`, still used, are gone: new bastion actors and general storage would be named by the raw key | Code     | Fix: restore them, and a test that every whole key the code names exists in the language file                             |
| M1: a redraw (any document change, at most once a second) wipes coins typed into Deposit and closes an open list                                                                                                              | Both     | Fix: a redraw that would draw the same HTML changes nothing; typed values of the window's fields are kept across a redraw |
| M2: no height limit; many rooms make the window taller than the screen                                                                                                                                                        | Code     | Fix: at most the screen's height, scrolling inside, as the roster did                                                     |
| M3: the focus goes to the open tab only the first time; closing gives it back to whatever was focused when the window was first made                                                                                          | Code     | Fix: both reset on every open                                                                                             |
| M4: the Turn Console's rows open only the Staff tab                                                                                                                                                                           | Code     | Fix: a "Bastion" button next to Staff opens the window                                                                    |
| L: a render after a Ledger action isn't caught; after settling, the focus drops to the page                                                                                                                                   | Code     | Fix: caught; the focus goes to the open tab when its control is gone                                                      |
| L: the rooms' and ledger's buttons repeat the same name on every card                                                                                                                                                         | Code     | Fix: each is labelled with its room for screen readers                                                                    |
| L: a progress value past the order's days                                                                                                                                                                                     | Code     | Fix: capped                                                                                                               |
| L1: the focus helper puts ids and values into a selector unescaped                                                                                                                                                            | Security | Fix: `CSS.escape`, and a selector that fails is ignored                                                                   |
| L2: `api.bastion.open` accepts a compendium entry's uuid                                                                                                                                                                      | Security | Fix: world actors only                                                                                                    |
| L6: the sheet's Bastion button shows to users who can't open the window                                                                                                                                                       | Security | Fix: shown only to owners and GMs                                                                                         |
| L: every tab is rebuilt on each redraw; the sheet's button has no unit test                                                                                                                                                   | Code     | Accepted: a redraw is at most once a second, and the end-to-end spec opens the window from the button                     |
| L3: the window's buttons don't check ownership again after it opened                                                                                                                                                          | Security | Accepted: the GM's client checks every request                                                                            |
| L4: closed windows stay in the list of windows to redraw                                                                                                                                                                      | Security | Checked: Foundry skips a redraw that isn't forced for a closed window                                                     |
| L5: the roster's dragged person is shared between windows                                                                                                                                                                     | Security | Accepted: a move into another character's room is refused                                                                 |
| L7: the GM's Disband doesn't check the entry is upkeep                                                                                                                                                                        | Security | Accepted: GM only, as before this branch                                                                                  |
