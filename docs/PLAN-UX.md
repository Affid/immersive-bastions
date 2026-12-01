# Plan: a bastion you can learn as you play

Status: draft 3, 2026-12-01, with the owner's answers (5) and the
mockup's review (https://claude.ai/artifact/B6G9SVjepxnBDsL6fKQydS,
private). Branch `ux`, from `main`. When done, this file folds into
PLAN.md (7.4, 8.4, 8.9, 10, 11, 13, 14, 17) and is deleted.

## 1. Goal

The owner tried the module in the test world (2026-12-01) and found it
hard: the look is poor, the module shows nothing until a character has
facilities, and once it does it is unclear what to do. The module
should help players and GMs learn how bastions work while they play,
look like it belongs in dnd5e, and keep the Actors directory tidy.

Already decided with the owner (2026-12-01):

- The actors the module creates go into one root folder, "Bastions",
  with a folder per character holding its bastion actor and all its
  staff (not subfolders by role or by room).
- The visual redesign is shown as an HTML mockup and reviewed before any
  code. The owner found the Bastion window's design good and dnd5e's own
  Bastion tab bad (first review).
- **dnd5e's Bastion tab:** the module replaces its middle: dnd5e's
  defender list and facility lists are hidden, and the module draws a
  summary and compact facility rows in their place, reusing dnd5e's own
  actions; dnd5e's bastion name and description stay (3.1). Not chosen:
  replacing the whole tab; keeping dnd5e's lists with a card on top.
  After the screenshots of steps 4 and 5 (2026-12-01) the owner chose
  the overview alone: the tab shows the summary card and "Manage
  bastion", which opens the Bastion window, where the facilities are;
  no facility rows on the sheet and no "Use dnd5e's own facility lists"
  setting. Not chosen: a short list of facility names under the card;
  the rows as built. The owner then asked for the dashed "Choose a
  facility" placeholders to go and for a richer overview; a second
  mockup (2026-12-01) was approved: the choosing moves into real
  buttons (3.1, 3.4).
- **Vocabulary:** dnd5e's terms everywhere (3.7). Not chosen: "room" as
  the module's own word, used consistently.
- The test world's leftovers were deleted: 20 orphaned bastion actors
  with an untranslated name and 4,279 chat cards of characters that no
  longer exist, all from end-to-end runs (the owner's "Player
  Character" and its bastion and staff stayed).

## 2. What a newcomer meets today (checked in the test world, 2026-12-01)

Screenshots of a fresh level 5 character, the owner's character, each
Bastion window tab and the Turn Console, taken in the test world.

| Where                                  | What happens                                                                                                                                                                 | Why it hurts                                                                                                                                |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| A level 5 character with no facilities | dnd5e's Bastion tab only: two "Free facility" and two "Add facility" placeholders; nothing from the module                                                                   | Help is missing exactly when it's needed: what a bastion is, what to pick, what happens next                                                |
| The Bastion tab with facilities        | "Bastion" and "Staff" buttons as two top-level sections, where dnd5e's defender list was, oversized and stacked with large gaps                                              | Looks broken; dnd5e's tab is a flex column, and the module's sections don't follow its card style (`sheet-controls.ts`, `roster-button.ts`) |
| Bastion window, Overview               | "This bastion turn: no orders yet", a Maintain button, four checkboxes, a coin form, "Needs attention"                                                                       | Words of the module's model ("Maintain", "out of commission") with no explanation; no "what should I do now"                                |
| Bastion window, Rooms                  | One text card per room: "○ idle", "Idle (dnd5e counts it as Maintain).", buttons "Storage", "Enlarge", "Recruit"; then the week plan with a paragraph and "Queue: …" buttons | No facility images or visual states; jargon; nothing says what a room is for or what an order does; the week plan crowds the tab            |
| Bastion window, any tab                | The orange focus ring stays on "Overview" while another tab is open                                                                                                          | Looks like a bug                                                                                                                            |
| Staff                                  | Rows with a "Move to…" list and "Dismiss"                                                                                                                                    | Usable, but plain                                                                                                                           |
| Turn Console                           | One line of text, three buttons, a row per character                                                                                                                         | Nothing tells the GM how to run a turn or whether the world is set up                                                                       |
| The console's opener                   | A small "Bastion Turn Console" link at the bottom left when dnd5e's turn button is off                                                                                       | Easy to miss                                                                                                                                |
| Slot table                             | A grid where some rows have fields and some don't                                                                                                                            | Unexplained                                                                                                                                 |
| Actors directory                       | The bastion actor, hirelings, the shared defender, creatures and armies all at the root                                                                                      | Clutter; PLAN.md 7.4 promised one folder per bastion, never built                                                                           |
| The test world's chat                  | Thousands of cards left by end-to-end runs                                                                                                                                   | Noise (cleaned; the suite should clean after itself)                                                                                        |

dnd5e facts the design rests on:

- Bastions are available to a character of level 5 or more when the
  setting is on (`BastionSetting#availableForActor`): 2 basic facilities
  at level 5, special facilities 2 at level 5, 4 at 9, 5 at 13, 6 at 17
  (`CONFIG.DND5E.facilities.advancement`). The Bastion tab's "Add
  facility" picks special facilities from the compendiums (the DMG
  module's, here).
- dnd5e's Bastion tab is a flex column: `section.name`,
  `section.contents` (the defender list `section.roster`, then
  `section.facilities.basic` and `.special`), `section.description`.

## 3. Design

### 3.1 dnd5e's Bastion tab, with its middle replaced

The tab keeps dnd5e's bastion name (`section.name`) and description
(`section.description`). Between them, the module hides dnd5e's
`section.contents` (the defender list and the basic and special facility
lists) and draws its own overview, for the character's owners and GMs.
Others see dnd5e's tab as it is. The facilities themselves are in the
Bastion window (3.4), opened from "Manage bastion" (the owner's choice
after the screenshots of steps 4 and 5; the facility rows first built
here and the "Use dnd5e's own facility lists" setting were removed).

- **No special facility yet:** "Start your bastion" and three steps
  (choose 2 basic facilities, choose 2 special facilities, give each
  special facility its first order in the Bastion window). The two
  choosing steps count what is chosen ("1 of 2") and, while a slot is
  free, carry a "Choose" button that runs dnd5e's own `findItem` action
  (`data-item-type="facility"`, `data-facility-type`), which opens
  dnd5e's Compendium Browser locked to that type and the character's
  level; the picker runs on dnd5e's sheet (`_onDropCreateItems`). A step
  whose slots are filled is ticked off. The third step's "Manage
  bastion" is off until there is a facility. "How bastions work" opens
  the guide (3.3, step 7). No placeholders.
- **With a special facility:** one overview card:
  - the bastion turn as a badge, a badge for each count that needs
    someone (waiting for payment, holding finished work, out of use,
    being built), and "Manage bastion";
  - four figures in dnd5e's stat style: the purse, special facilities
    chosen of those allowed (with the basic count beneath), hirelings,
    defenders (dnd5e's own labels);
  - "Next steps": the first three of the bastion's steps (3.2), each
    with its button, the first one primary; a free slot is a step of its
    own ("1 special facility slot(s) free.") with "Choose";
  - "At the end of this bastion turn": a tile per facility, special ones
    first: its picture and name, its state badge, the order's progress
    and what the turn's end does (the forecast the Facilities tab uses,
    put in words in the entry). A basic facility with nothing under way
    reads "Basic Facility". A tile opens the Bastion window on the
    Facilities tab with the focus on that facility's card.
- **In the Bastion window instead:** each facility's card on the
  Facilities tab (3.4) has its name as a button that opens the
  facility's sheet, and Delete (for owners and GMs) through dnd5e's own
  `deleteDialog`, as dnd5e's item menu on its list did; the module's
  `deleteItem` hook then lets its staff go.
- **Gone:** the loose "Bastion" and "Staff" buttons and dnd5e's
  combined defender list (whose delete removes the wrong defender when
  several facilities hold defenders, 4.5); staff are on the bastion
  window's Staff tab. Dropping an actor onto a facility's occupant slots
  was only possible on dnd5e's lists (dnd5e's facility sheet sets only
  the counts); the module hires staff itself and the Staff tab moves
  them.
- The view's code comes from a small chunk loaded on the first render;
  the entry keeps the hook, hides dnd5e's lists and shows a placeholder
  (size, 4).

### 3.2 Next steps

A short list worked out from the bastion's state, shown at the top of
the Overview and (its first three lines) in the sheet's overview. In
order:

1. Facilities waiting for payment: "Pay for the Smithy's craft (25 gp)".
2. Finished work held until paid.
3. An event waiting for the owner's answer.
4. Idle special facilities: "The Armory is idle: give it an order".
5. No order at all this bastion turn: "Give an order, or choose
   Maintain".
6. Everything busy: "All facilities are working. The GM ends the
   bastion turn".

Each line has its button (Pay, Answer, the facility's orders, Maintain).

### 3.3 The guide

A "Guide" tab in the Bastion window, and a "?" beside each part of the
window that opens the matching section. Short sections in the module's
own words, no DMG text, each ending with "In this module" (what the
module does for you):

- Your bastion (what it is; the bastion actor holds the purse and each
  facility's storage).
- Facilities (basic and special, how many by level, sizes, enlarging).
- Turns (7 days; Orders or Maintain; the GM ends a turn).
- Orders (craft, harvest, trade, recruit, research, empower, enlarge,
  build: what each does, in a line).
- Money (what costs what, who pays, the purse, waiting for payment).
- Hirelings and defenders (hirelings run special facilities; defenders
  and attacks).
- Events (rolled on Maintain; some ask the owner).

Each facility's card also says what it is for and what its orders
make, in one line per order (8.6 already has this per facility type).

### 3.4 The Bastion window, redesigned (as the mockup, which the owner liked)

- **Header:** the character's portrait, the bastion's name, the turn's
  state as a badge, the purse.
- **Overview:** Next steps; "This turn" with Orders and Maintain each
  explained in a line; "Where is the owner?" with the presence choices
  in plain words; the purse with Deposit folded in.
- **Facilities** (the "Rooms" tab renamed): a slot line on top
  ("Special facilities 3 / 4 (1 free)", "Basic facilities 2 / 2") with,
  for owners and GMs, "Choose a special facility" while a slot is free
  and "Choose a basic facility" or "Build a basic facility"; both run
  dnd5e's `findItem` action from the character's sheet (its
  `options.actions`), so the window uses dnd5e's own picker. Then a grid of facility cards: the facility's image, name and size,
  a status badge (icon and word), a progress bar with days left, what it
  is for, staff as filled and empty slots, and the actions: the facility's
  orders as primary buttons, Storage and the rest in a smaller row.
- **Plan:** the week plan moves to a tab of its own.
- **Staff, Ledger:** the same content, restyled: portraits, slots as
  chips, status chips in the ledger.
- **Plain words:** strings rewritten without the module's jargon ("Idle:
  no order this turn" instead of "Idle (dnd5e counts it as Maintain)").
- The focus ring follows the open tab.

### 3.5 The GM's side (the next branch, choice 1)

- **Turn Console:** a setup checklist at the top until it's complete
  (bastions on in dnd5e, turn length and calendar mode, the DMG module or
  another facility source, the events table, "Confirm event effects"),
  each line with its fix; "How to run a bastion turn" in three steps;
  rows per character with badges.
- **Opener:** a "Bastions" button in the Actors directory's header for
  GMs, beside the existing bar under dnd5e's turn button.
- **Slot table:** a line saying why some rows have no fields.

### 3.6 Folders

- A root Actor folder "Bastions", made by the active GM's client when it
  first needs it, and a folder per character inside it, named after the
  character and renamed with it.
- The bastion actor, hirelings, lieutenants, the shared defender,
  creatures and armies go into the character's folder when made.
- At the GM's login, the module's existing actors that sit at the root
  or in the character's own folder move in; ones the GM put elsewhere
  stay.
- A character's deletion leaves its folder (8.10's archive is a later
  item).

### 3.7 Vocabulary

dnd5e's words wherever dnd5e has one; the module's own only where it has
none. Every string, the README and the guide follow this table.

| Concept                     | dnd5e's word              | The module today                        | From now on                                 |
| --------------------------- | ------------------------- | --------------------------------------- | ------------------------------------------- |
| A facility                  | Facility (basic, special) | "room" in many strings, the "Rooms" tab | facility; the "Facilities" tab              |
| A facility drawn on a scene | none                      | room                                    | room on the map (only there)                |
| A turn                      | Bastion turn              | turn, bastion turn                      | bastion turn                                |
| What hirelings do           | Order                     | order                                   | order                                       |
| The no-orders turn          | Maintain                  | Maintain                                | Maintain, explained once where it's offered |
| Facility workers            | Hireling                  | hireling, staff                         | hireling                                    |
| Protectors                  | Defender                  | defender                                | defender                                    |
| Everyone working there      | none                      | Staff                                   | Staff, as the tab's name only               |
| The bastion's coins         | none                      | purse                                   | purse                                       |
| A facility's items          | none                      | storage                                 | storage                                     |
| What is owed and paid       | none                      | ledger                                  | Ledger                                      |
| Orders for later weeks      | none                      | week plan, queue                        | the Plan tab; planned orders                |
| The GM's "can't act" marker | none                      | out of commission                       | out of commission, explained                |

Map-related strings ("Rooms on the map", a region's linked facility)
keep "room", since there it is the drawing on the scene.

### 3.8 The test world

A cleanup after the whole end-to-end suite deletes orphaned bastions and
chat cards of characters that no longer exist, so runs stop piling up.

## 4. Size (estimated from the source)

| Part                            | Entry (336.5 of 340 kB)          | Bastion window (86.8 of 150)              | `gm-services` (119.4 of 150) | Turn Console (19.3 of 150) | New `sheet-bastion` chunk | Stylesheet (4.1 of 12 kB) |
| ------------------------------- | -------------------------------- | ----------------------------------------- | ---------------------------- | -------------------------- | ------------------------- | ------------------------- |
| The tab's middle and next steps | +0.5 to 1 kB (hook, placeholder) | +1 kB (Next steps on Overview)            |                              |                            | 6 to 8 kB                 | +1 kB                     |
| Guide                           |                                  | +3 to 4 kB (strings in the language file) |                              |                            |                           | +0.5 kB                   |
| Window redesign                 |                                  | +6 to 10 kB                               |                              |                            |                           | +4 to 5 kB                |
| GM side                         | +0.3 kB (directory button)       |                                           |                              | +3 to 5 kB                 |                           | +1 kB                     |
| Folders                         | +0.3 kB (hook)                   |                                           | +2 to 3 kB                   |                            |                           |                           |
| Total                           | about +1.5 kB, near 338 kB       | about 100 kB                              | about 122 kB                 | about 24 kB                | 6 to 8 kB                 | about 11 to 12 kB         |

The entry stays under its budget only because the tab's view loads
from a chunk. The owner raised the budgets for this branch anyway (choice 6): the
entry to 350 kB, the stylesheet to 16 kB. The stylesheet ends close to its 12 kB budget.

## 5. Choices (answered by the owner, 2026-12-01)

1. **Two branches, the player's side first** (as recommended). `ux`:
   dnd5e's tab with its middle replaced, next steps, the guide, the
   Bastion window's redesign, the vocabulary pass, folders and the test
   cleanup. The GM's side (3.5: the Turn Console, its checklist and
   opener, and the slot table, presets, charm items and adoption windows
   restyled) is the next branch, with its own plan. Not chosen: one
   branch; the GM's side first.
2. **Learning lives in the Guide tab, "?" links and next steps** (as
   recommended). Not chosen: also a journal entry in the world; only the
   README.
3. **Own-words summaries of the rules** in the guide, each ending with
   what the module does, and a pointer to the DMG's bastion chapter (as
   recommended). Not chosen: only what the module's buttons do.
4. **The console's opener:** asked with the GM's branch.
5. **Only unfiled actors move into the folders:** the module's actors at
   the root or in the character's own folder; ones a GM filed elsewhere
   stay (as recommended). Not chosen: all of them.
6. **(Owner, not the recommendation) Budgets raised now:** the entry to
   350 kB and the stylesheet to 16 kB for this branch, so it doesn't stop
   midway. Recommended was building to the current budgets and asking if
   the stylesheet needed more; also not chosen: the size step first.

## 6. Steps (one commit each, test first)

1. Plan (this file) and the mockup, with the owner's answers.
2. Budgets: the entry to 350 kB, the stylesheet to 16 kB (choice 6).
3. Folders (`gm-services`), with the move at the GM's login.
4. Next steps (pure rules), then dnd5e's tab with its middle replaced
   (its chunk), with the "Use dnd5e's own facility lists" setting;
   checking which of dnd5e's menus and drops its lists carry. After the
   screenshots, the tab became the overview alone: rows and setting
   removed, the facility's sheet and Delete on the window's cards (3.1).
   After the second mockup: no placeholders; the overview card with
   badges, figures, next steps and facility tiles; the slot line on the
   Facilities tab (3.1, 3.4).
5. The Bastion window: header, Overview with Next steps, the Facilities
   grid, the Plan tab, Staff and Ledger restyled, the focus fix.
6. The vocabulary pass over every string, the README and docs (3.7).
   Only the texts changed: string keys and placeholders keep their old
   names (`bastion.ledger.columns.room`, `{room}`), and "Staff" stays
   as the tab's and the roster's name. "Out of commission" is
   explained (dead, captured or lost) where it refuses something.
7. The guide: its tab, sections and "?" links.
   Built: the Guide tab last (End reaches it); seven sections, each
   ending "In this module:"; a "?" on Next steps (Your bastion),
   This bastion turn (Bastion turns), the purse and the Ledger
   (Money), events to answer (Bastion Events), the slot line
   (Facilities), the Plan tab (Orders) and the Staff tab (Hirelings
   and defenders); "How bastions work" on the sheet's start card and
   overview; a line per facility type on its card (`facility-about.ts`;
   none for homebrew subtypes).
8. The test cleanup after the suite; end to end (`ux.spec.ts`: a fresh
   level 5 character sees the start steps; with facilities, the summary's
   next step opens the right facility; the guide opens from "?"; the folders
   hold the new actors); screenshots for the owner.
   Built: Playwright's global teardown (`tests/foundry/global-teardown.ts`)
   deletes, from rows worked out in `leftovers.ts` (unit-tested), the
   module's actors whose character is gone, bastion chat cards (the
   module's, or dnd5e's order, turn and attack messages) of characters
   that are gone, and the module's character folders left empty;
   nothing it can't check. `ux.spec.ts` (5 tests) advances no turns.
   The next step's Order opens dnd5e's activity choice, as before.
9. README; reviews (code and security, in parallel, read-only, given
   the diff); the fresh-clone check; the full end-to-end suite; the fold
   into PLAN.md; CLAUDE.md's status.

## 7. Not in this plan

- The facility-skeleton generator (next, its prompt is ready).
- Archiving a deleted character's bastion and folder (8.10).
- Translations other than English.
