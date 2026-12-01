# Plan: the GM's side of learning as you play

Status: draft 2, 2026-12-01, with the owner's answers (5) and the
mockup approved (https://claude.ai/artifact/Q1HhmaEHXhrgh9mGEtPcNf,
private). Branch `gm-ux`, from `main`. When done, this file folds
into PLAN.md (8.1, 8.4, 8.6, 8.8, 8.9, 8.10, 10, 11, 13, 14, 17) and is
deleted.

## 1. Goal

The player's side of "a bastion you can learn as you play" is on `main`
(`ux`, decisions 193 to 205). This branch does the GM's side, as decision
193 left it (the old plan's 3.5):

- **Turn Console:** a setup checklist at the top until it is complete,
  each line with its fix; "How to run a bastion turn" in three steps;
  rows per character with badges, in the Bastion window's style.
- **The console's opener:** choice 4 of the old plan, asked here (5).
- **Slot table:** a line saying why some rows are empty.
- **Presets, charm items and adoption windows:** restyled to match the
  Bastion window (dnd5e's own styling, light and dark).

Kept to: dnd5e's words (PLAN.md 8.9, "Words") in every new or changed
string; the chunk rule (13, items 115 and 185); ownership written whole
with `replacement()`; the stylesheet squeezed before any new style, and
the owner asked before its budget is raised.

## 2. What a GM meets today (checked in the test world, 2026-12-01)

Screenshots of each window, dark and light, taken read-only in the test
world (the presets window needs a room on a map, which the world has
none of, so it is described from the code).

| Where                      | What it shows                                                                                                                                                      | Why it hurts                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| The console's opener       | A small "Bastion Turn Console" link at the bottom left, only while dnd5e's bastions are on (dnd5e's turn button is off in this world)                              | Easy to miss; with bastions off a GM has no way in, so nothing tells them to turn bastions on                        |
| Turn Console               | One line of text, three buttons, a row per character as a plain disclosure with a bullet list and a table; Foundry's plain look (no `dnd5e2` class), inline styles | Nothing says whether the world is set up or how a bastion turn runs; doesn't look like the Bastion window            |
| Slot table                 | A table of 29 facilities; six rows have numbers, the rest are empty fields; Foundry's dark red table header                                                        | The intro says an empty cell keeps the count, but not why most rows are empty (the rules enlarge only six with more) |
| Charm items                | A table: charm, a UUID text field, "The module's own", an eraser; the table class is the slot table's, so it is unstyled                                           | Plain; the item a row gives shows as text only                                                                       |
| Adoption                   | Tables per character with captions, plain selects, Apply and Close                                                                                                 | Plain; long tables with no grouping by character beyond an `h3`                                                      |
| Presets (from the code)    | A hint, a bordered box (room, owner, scene, now and showing, notes, "Show the current state"), a list of states with Capture, Show, Clear, Forget missing          | Plain rows; the states and their captures read as one line of text                                                   |
| Bastion window (for scale) | dnd5e's look: a header, gold-edged cards, uppercase labels, badges, gold buttons                                                                                   | The target style                                                                                                     |

## 3. Design

### 3.1 One style for every window

Every window of the module gets dnd5e's look from the same rules: the
console gets the `immersive-bastions-window` and `dnd5e2` classes the
other windows have, and the shared rules (cards, labels, badges, steps,
buttons, the header, chips) are scoped to
`:is(.immersive-bastions-sheet, .immersive-bastions-window)` instead of
the sheet and the Bastion window only. One table style, `.ib-table`
(dnd5e's uppercase labels and thin rules, no red header), replaces the
Ledger's, the slot table's and the adoption wizard's. The console's
inline styles move into the stylesheet.

**Stylesheet** (15,651 of 16,000 bytes): squeezed first, in its own
step, with no visible change: no fallbacks for variables every `dnd5e2`
window has (about 360 bytes), the rules the window block and the shared
block both have written once (about 600), one table style for three
(about 500), list resets merged, a shorter header comment. About 1.9 kB
freed; the new styles of this plan are about 1.2 kB, so it should end
near 14.9 kB. If it doesn't fit, I stop and ask (5, choice 6 holds the
fallbacks).

### 3.2 The console's setup checklist

At the top of the console until it is complete (5, choice 2). Each line
has a state in words and an icon, never colour alone, and its fix.

| Line                  | Ready when                                                                                                                                                                        | The line says (ready / not)                                                                                                                                                                                                                                                   | Fix                                                                                                                                                                                                                                                                                                        |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bastions in dnd5e     | `dnd5e.bastionConfiguration.enabled`                                                                                                                                              | "Bastions are on in dnd5e." / "Bastions are off in dnd5e: characters get no Bastion tab and no bastion turns run."                                                                                                                                                            | "Configure Bastions": dnd5e's own window (its settings menu `dnd5e.bastionConfiguration`)                                                                                                                                                                                                                  |
| Bastion turns         | Always (a choice, shown so the GM sees it)                                                                                                                                        | Calendar off: "A bastion turn is 7 days. You end each one with Advance the bastion turn." Calendar on: "A bastion turn is 7 days. dnd5e's calendar is on: orders progress as the clock moves, and Advance the bastion turn ends the bastion turn (Maintain, Bastion Events)." | "Configure Bastions", "Calendar settings" (dnd5e's `dnd5e.calendarConfiguration`)                                                                                                                                                                                                                          |
| Facilities            | An Item compendium dnd5e's Compendium Browser uses (`CompendiumBrowserSettingsConfig.isSourceEnabled`) and the Player role can open holds `facility` items, or the world has some | "Facilities come from: Dungeon Master's Guide: Bastions." (up to three names) / "No facilities found: players' Choose buttons will find nothing."                                                                                                                             | The DMG module installed but off: "Manage Modules". Its pack left out of the browser: "Compendium Browser sources" (dnd5e's window). Hidden from players: the line says so (ownership is set in the Compendium directory). None at all: "Create a facility" (Foundry's own create dialog, type `facility`) |
| Bastion Events table  | The module's `eventTable` is empty (the module's own d100 roll) or names a RollTable that loads                                                                                   | "Bastion Events come from the table "Bastion Events"." or "Bastion Events use the module's own d100 roll." / warning: "The Bastion Events table in the module's settings can't be found, so the module's own d100 roll is used."                                              | "Module settings" (Foundry's settings window), "Use the module's own roll" (empties `eventTable`)                                                                                                                                                                                                          |
| Confirm event effects | Always (a choice)                                                                                                                                                                 | On: "Events that change a bastion (an attack, lost hirelings, treasure) wait for your Apply or Dismiss." Off: "Events apply as soon as they are rolled."                                                                                                                      | "Turn off" / "Turn on", in place                                                                                                                                                                                                                                                                           |

- **States:** ready (a tick, "Ready"), a warning (an exclamation mark,
  "Check": works, but not as set), not ready (a cross, "To do"). The
  checklist's title counts them: "Set up bastions: 3 of 5 ready".
- **Done:** a "Done" button, on once no line is "To do" (warnings
  allowed). It hides the checklist (5, choice 2); a "Setup" button in the
  console's toolbar shows it again, and it comes back by itself while a
  line is "To do".
- **With bastions off** the console shows only the checklist and the
  three steps, and says rows come once bastions are on.
- **The fixes** open dnd5e's and Foundry's own windows; only "Confirm
  event effects" and "Use the module's own roll" change a setting, both
  the module's own (5, choice 3).
- **Where the code goes:** the checklist's rules are pure
  (`domain/setup-check.ts`: facts in, lines with states and fixes out);
  the reads of `game` (`setup-read.ts`) and the view
  (`console-setup-view.ts`) are in the console's chunk, which alone
  imports them. The entry only registers the hidden world setting that
  remembers Done (`setupDone`).

### 3.3 How to run a bastion turn

A card under the checklist, three numbered steps in the sheet's step
style, open while the checklist shows and folded under its title once
Done:

1. **Players give orders.** Each player opens Manage bastion on their
   character's Bastion tab and gives each special facility an order, or
   chooses Maintain.
2. **Check what waits.** Each character's row below says what the end of
   the bastion turn does; answer what waits for you (events to confirm,
   research for the GM).
3. **End the bastion turn.** Advance the bastion turn, or Play through
   weeks for several. (Calendar on: "Days pass with the game clock;
   Advance the bastion turn ends the bastion turn: Maintain, Bastion
   Events, neglect.")

### 3.4 Rows per character

The toolbar keeps its buttons, styled as the Bastion window's: "Advance
the bastion turn" (primary), "Play through weeks", "Apply all held
events" (when any), then, on the right, "Setup" (once Done) and
"Adoption".

Each character with facilities is a card in the Bastion window header's
style, a disclosure as today (the open ones stay open on a redraw):

- **Head** (the `summary`, no buttons inside it): the portrait, the
  name and the bastion's name, and badges with an icon and a word: the
  bastion turn's mode (No orders yet, Orders given, Maintain), Away or
  Out of commission, "25 gp unpaid", "2 to confirm", "1 for the GM",
  "1 waits for the owner", a neglect warning. Nothing else; a quiet
  bastion shows one badge.
- **Body** (opened): Bastion and Staff buttons; what the end of the
  bastion turn does, as today's lines; For the GM (research) and Events
  to confirm, as today; the facilities in an `.ib-table`.
- **Characters who could start a bastion** (5, choice 4): one line under
  the rows, "Can start a bastion: Brannoc, Kira", each name opening the
  character's sheet on its Bastion tab.

The rows read what they read today (`forecast-read.ts`, the held events,
research, trainings, rest choices), plus the character's picture and
dnd5e's bastion name.

### 3.5 The opener

Chosen (5, choice 1): a "Bastions" button in the Actors directory's
header for GMs, beside "Create Actor" and "Create Folder", the way dnd5e
puts its "Compendium Browser" button in the Compendium directory's
header (`renderActorDirectory`, appended to `.header-actions`). It shows
for GMs even with dnd5e's bastions off, so the checklist can say how to
turn them on. The bar under dnd5e's turn button (or at the bottom left)
stays as it is, while bastions are on. Both open the same console.

### 3.6 Slot table

- A line above the table: "In the rules only the Archive, Barrack,
  Garden, Pub, Stable and Workshop get more slots when enlarged; the
  other rows are empty because those facilities keep their slots at any
  size. Fill a cell to give one more." The names come from the rules
  table and dnd5e's labels, so the line follows the table.
- Empty cells show a muted "same" placeholder.
- The window restyled: the intro as a muted hint, the `.ib-table`, the
  six rules rows unchanged in place (alphabetical), Save as the primary
  button, Reset and Cancel beside it.

### 3.7 Presets, charm items and adoption, restyled

Same content, fields and buttons as today (their specs keep working);
markup and classes changed to the Bastion window's:

- **Presets:** a header card with the room's name, the facility's owner
  and the scene, and "Now" and "Showing" as state badges, the notes
  under them, "Show the current state" as a button; then a row per state
  (the Ledger's row look): the state's name, what its capture holds as
  chips ("tiles: 2", "lights: 1", "2 missing"), and Capture (primary
  while not captured), Show, Clear, Forget missing as small buttons.
- **Charm items:** the `.ib-table`: the charm's name, the item it gives
  now with its picture (or a "The module's own" chip), the UUID field
  styled as a drop zone ("Drop an item or paste its UUID"), the clear
  button; Save as the primary button.
- **Adoption:** a card per character with its portrait and name, each
  list as an `.ib-table` under an uppercase label with a count ("Orders
  under way, held until you decide: 2"); dnd5e's card's state as a badge
  (paid, unpaid); Apply as the primary button. "Nothing waits for
  adoption" as a card with a tick.

### 3.8 Words

New strings use dnd5e's words: bastion turn, facility, order, Maintain,
hireling, defender, Bastion Event; "room" only for a room on a map (the
presets window). "Setup", "Done", "Check", "To do" and "Ready" are the
checklist's own. String keys keep their names when only the text
changes.

## 4. Size (estimated from the source)

Built bytes are about 0.5 of the source in the entry and 0.6 in the
chunks (13, item 169).

| Part                          | Entry (343.2 of 350 kB)           | Turn Console (18.8 of 150) | Slot table, charm items, presets, adoption | Stylesheet (15.65 of 16 kB) |
| ----------------------------- | --------------------------------- | -------------------------- | ------------------------------------------ | --------------------------- |
| One style, squeezed           |                                   | -0.5 kB (inline styles go) |                                            | -1.9 kB                     |
| Checklist                     | +0.1 kB (the hidden setting)      | +4 to 5 kB                 |                                            | +0.3 kB                     |
| Steps and rows                | +0.1 kB (picture, bastion name)   | +2 to 3 kB                 |                                            | +0.4 kB                     |
| The opener                    | +0.4 to 0.6 kB (directory button) |                            |                                            |                             |
| Slot table and three restyled |                                   |                            | +0.2 to 0.6 kB each                        | +0.5 kB                     |
| Total                         | about 344 kB (6 kB left)          | about 25 kB                | each well under 30 kB                      | about 14.9 kB               |

Nothing goes into `gm-services`: the console's chunk is GM-only already.
No budget is raised.

## 5. Choices (answered by the owner, 2026-12-01: each as recommended)

1. **The console's opener.**
   - **Chosen (recommended):** a "Bastions" button in the Actors directory's
     header for GMs, shown even with bastions off, and the bar under
     dnd5e's turn button kept as it is (3.5).
   - The directory button only; the bar goes.
   - A tool in the scene controls (the token layer's tools) instead.
   - Only the bar, made bigger and shown with bastions off.
2. **When the checklist goes away.**
   - **Chosen (recommended):** once no line is "To do" and a GM presses Done,
     remembered for the world in a hidden setting; it comes back by
     itself while a line is "To do", and "Setup" shows it any time.
   - As soon as no line is "To do", with no Done (the GM may never see
     the bastion turn and Confirm event effects lines).
   - Never: always at the top, folded once ready.
3. **The fixes.**
   - **Chosen (recommended):** open dnd5e's and Foundry's own windows; change
     only the module's own settings in place (Confirm event effects, the
     events table back to the module's roll).
   - Also change dnd5e's settings in place ("Turn bastions on" writes
     dnd5e's `bastionConfiguration`).
4. **Characters who could start a bastion** (level 5 or more, no
   facility yet).
   - **Chosen (recommended):** one line under the console's rows, each name
     opening the character's sheet on its Bastion tab (3.4).
   - Not shown (the scope as listed; the player's sheet already starts
     them).
5. **How far the three windows change.**
   - **Chosen (recommended):** markup and classes changed to the Bastion window's
     (3.7), same fields and buttons, so their specs keep working.
   - Styles only, markup untouched (cheaper; tables keep the plain look).
6. **If the stylesheet doesn't fit after the squeeze** (asked only then).
   - **Recommended:** ask then, with the numbers.
   - Minify the stylesheet alone (Vite's `cssMinify`; the scripts stay
     readable): about 5 kB freed, but it reverses "not minified" for the
     CSS (decision 68).
   - Raise its budget.

## 6. Steps (one commit each, tests first)

1. This plan and the mockup, with the owner's answers.
2. One style for every window and the squeeze (3.1): the console gets
   the classes, the shared scope widens, `.ib-table`, no fallbacks, the
   console's inline styles to the stylesheet. No visible change except
   the console's look; sizes read.
3. The checklist (3.2): `domain/setup-check.ts` with its tests, then
   `setup-read.ts`, the view, the fixes and the `setupDone` setting.
4. How to run a bastion turn and the rows (3.3, 3.4), the toolbar, the
   line of characters who could start a bastion (if chosen).
5. The opener (3.5).
6. The slot table's line, then the slot table, presets, charm items and
   adoption windows restyled (3.6, 3.7), a commit per window.
7. Screenshots of each changed window in the test Foundry, dark and
   light, sent to the owner; wait for their answer.
8. End to end: `console.spec.ts` gains the checklist (a line's state and
   fix, Done and Setup, Confirm event effects toggled and restored), the
   directory button for the GM and not for a player, the badges; the
   other windows' specs run as they are. Settings a spec changes are
   restored after it; cleanups touch only "E2E" documents.
9. README; code and security reviews in parallel (read-only, given the
   diff, told not to switch branches or check out commits); the
   fresh-clone check; the full end-to-end suite (117 tests plus the new
   ones); this plan folded into PLAN.md and deleted; CLAUDE.md's status;
   asking before fast-forwarding `main`.

## 7. Not in this plan

- The facility-skeleton generator, setting-book facilities and events,
  Haunted (M7, PLAN.md 12).
- Revert last turn (8.1), an entry point from Tidy 5e's sheets (8.9).
- A window for the items a GM accepted (`craftAllowed`).
- Minifying and lower budgets (after the features, 13, item 107).
