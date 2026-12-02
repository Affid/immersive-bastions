# Plan: facility items for worlds without the DMG module

Status: draft 1, 2026-12-02. Branch `skeleton`, from `main`. Each choice
below has a recommendation; nothing is built until the owner approves
this plan and the mockup. The mockup, dark and light:
https://claude.ai/artifact/Hb4amw9oy5orHQA7pxsysq (private). When done,
this file folds into PLAN.md (8.1, 8.9, 8.12, 9, 11, 12, 13, 14, 17) and
is deleted.

## 1. Goal

dnd5e ships no facility items (PLAN.md 8.12). Without the DMG module, a
character's Bastion tab and the Facilities tab offer "Choose", which
runs dnd5e's own picker (`findItem`, dnd5e's Compendium Browser), and it
finds nothing. The Turn Console's setup checklist says so ("No facilities
found") and offers only Foundry's create dialog.

**A GM window that makes facility items**: one per facility dnd5e lists
(29 special, 6 basic), with the rules' mechanics, no DMG text, in a world
compendium dnd5e's picker searches, so players can choose facilities at
once. The GM writes descriptions and changes numbers afterwards in
dnd5e's own item sheets.

## 2. Facts (read 2026-12-02)

- **dnd5e's facility item** (`FacilityData`, dnd5e 6.1.2): `type
{value: basic|special, subtype}`, `size`, `level` (initial 5),
  `order`, `enlargeable`, `free`, `building {built, size}`, `hirelings
{value, max}`, `defenders {value, max}`, `trade {stock.max, creatures.max,
profit, …}`, `craft`, `progress`, `disabled`, a description. dnd5e
  makes the order activities itself when the item is prepared: the
  special facility's `order`, Enlarge when `enlargeable` (a basic one
  when built), Build when not built, and Change for a Garden. So an item
  needs no activities of its own.
- **dnd5e's config** (`CONFIG.DND5E.facilities`) lists the 29 special
  and 6 basic subtypes with dnd5e's own names, the three sizes and the
  orders, but no level, order, size or slots per facility.
- **The module already holds** each facility's level and order (PLAN.md
  Appendix A), Enlarge's slots for six facilities (the slot table,
  8.4), and a line per facility in its own words (`facility-about.ts`,
  the Facilities tab and the guide).
- **The DMG module's items** (read in the test Foundry, mechanics fields
  only, no text): one compendium, "Bastions", 35 facility items, Player
  at Observer. Each sets subtype, size, level, order and hirelings; a
  few set more:

| Facility                                                                         | Level | Order                                           | Size    | Hirelings | Other                               |
| -------------------------------------------------------------------------------- | ----- | ----------------------------------------------- | ------- | --------- | ----------------------------------- |
| Arcane Study, Armory                                                             | 5     | craft, trade                                    | Roomy   | 1         |                                     |
| Barrack                                                                          | 5     | recruit                                         | Roomy   | 1         | 12 defenders, enlargeable           |
| Garden, Library, Sanctuary                                                       | 5     | harvest, research, craft                        | Roomy   | 1         |                                     |
| Smithy                                                                           | 5     | craft                                           | Roomy   | 2         |                                     |
| Storehouse                                                                       | 5     | trade                                           | Roomy   | 1         | stock 500, profit 10                |
| Workshop                                                                         | 5     | craft                                           | Roomy   | 3         | enlargeable                         |
| Gaming Hall                                                                      | 9     | trade                                           | Vast    | 4         |                                     |
| Greenhouse, Laboratory, Sacristy, Scriptorium, Teleportation Circle, Trophy Room | 9     | harvest, craft, craft, craft, recruit, research | Roomy   | 1         |                                     |
| Stable                                                                           | 9     | trade                                           | Roomy   | 1         | 3 creatures, profit 20, enlargeable |
| Theater, Training Area                                                           | 9     | empower                                         | Vast    | 4         |                                     |
| Archive                                                                          | 13    | research                                        | Roomy   | 1         | enlargeable                         |
| Meditation Chamber, Reliquary                                                    | 13    | empower, harvest                                | Cramped | 1         |                                     |
| Menagerie                                                                        | 13    | recruit                                         | Vast    | 2         | 4 defenders                         |
| Observatory                                                                      | 13    | empower                                         | Roomy   | 1         |                                     |
| Pub                                                                              | 13    | research                                        | Roomy   | 1         | enlargeable                         |
| Demiplane                                                                        | 17    | empower                                         | Vast    | 1         |                                     |
| Guildhall                                                                        | 17    | recruit                                         | Vast    | 1         |                                     |
| Sanctum                                                                          | 17    | empower                                         | Roomy   | 4         |                                     |
| War Room                                                                         | 17    | recruit                                         | Vast    | 10        |                                     |
| Six basic facilities                                                             | 5     | none                                            | Cramped | none      | not built                           |

Some carry extra dnd5e activities (the Pub's drinks, the Sanctum's
healing, the Theater's check); the module gives those benefits itself
(8.6), so the items don't need them.

- **dnd5e's picker** searches every Item compendium that has no dnd5e
  rules version or the world's, unless the GM turned it off
  (`CompendiumBrowserSettingsConfig.isSourceEnabled`): a new world
  compendium is searched at once. Foundry's
  `CompendiumCollection.createCompendium` makes one (a GM only).
- **Foundry's core icons** (`icons/…`, licensed for use inside Foundry,
  `icons/LICENSE`) have fitting pictures: a smithy, a tavern, a stable,
  books, a telescope, an alchemist's table.

## 3. Decisions

### 3.1 What it makes

**Recommended: the 35 facilities dnd5e lists,** with the numbers in the
table above (the rules' mechanics: level, order, size, hirelings,
defenders, stock and creatures, profit, enlargeable), dnd5e's own names
in the world's language, a picture from Foundry's core icons, and the
module's own line about the facility as its description
(`guide.about.*`, already in the module's words). No DMG text, no extra
activities.

Not chosen: only level and order, with Roomy and one hireling for the
GM to change (most tables would never fix them); blank items the GM
fills in (what Foundry's create dialog already gives).

### 3.2 Where they go

**Recommended: a world compendium, "Bastion facilities"** (Item, made
on first use, Player at Observer), which dnd5e's picker searches at
once, so the Bastion tab's and the Facilities tab's "Choose" work for
players straight away. It is left unlocked, so the GM can edit the
items in dnd5e's sheets.

Not chosen: world items in a folder (dnd5e's picker doesn't search
world items, so players' Choose would still find nothing).

### 3.3 The window

**Recommended: one GM window, "Facility items"**, in the style of the
other windows: a card saying what it makes and where, a table of the 35
by kind (special, then basic), each row a tick, the picture, the name,
level, order, size and hirelings (read-only), and those already in the
compendium marked "In the compendium" with no tick. "Make N facility
items" (primary) and Cancel. Numbers are changed afterwards in dnd5e's
item sheets, not here.

Not chosen: editable numbers in the window (a second editor for what
dnd5e's sheet already edits).

### 3.4 Running it again

**Recommended: it adds only what is missing.** A facility counts as
there when the compendium holds an item of its subtype, whatever its
name; items already there are never changed or deleted, so the GM's
edits stay. A world that has the DMG module on can still make them; the
window then says the DMG module's items, with their descriptions and
art, are already in the picker.

### 3.5 Where it's opened

| Place                             | Recommended | Why                                                                                                                                                   |
| --------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| The Turn Console's checklist      | Yes         | The facilities line, when it says "No facilities found" or "only the world's own items", offers "Make facility items" first, then "Create a facility" |
| A button in the module's settings | Yes         | Like the slot table, charm items and adoption wizard (`settings-menu.ts`)                                                                             |
| `api.bastion.facilityItems()`     | Yes         | GM only, for macros                                                                                                                                   |

### 3.6 Who can

**Recommended: any GM,** on their own client (it makes a compendium and
its items; it writes no bastion actor). An Assistant GM without the
permission to make compendiums is told so. Players never load it.

## 4. Code and size

| Part                  | Where                                                                                                   | Size, estimated                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| The facility table    | `domain/facility-kit.ts`: the 35 rows (subtype, kind, level, order, size, slots, extras, icon), pure    | In the new chunk                                    |
| What to make          | `domain/facility-make.ts`: rows missing from the compendium, each item's data                           | In the new chunk                                    |
| The window and making | `foundry/facility-maker-window.ts`, `facility-maker-view.ts`, `facility-maker-live.ts` (the compendium) | A new GM chunk, `facility-maker`, about 15 to 20 kB |
| The openers           | The console's fix (its chunk), a settings button and `api.bastion.facilityItems()` (the entry)          | Entry about 0.4 to 0.6 kB, of the 1.8 kB left       |
| Strings               | Facility names are dnd5e's; the window's own strings in the language file                               | Not in the budget                                   |
| Styles                | The windows' cards, tables, badges and buttons                                                          | 0                                                   |

The chunk imports nothing the entry and `gm-services` both reach (13,
items 115 and 185); the built file list is read after each step.

## 5. Steps

One commit each, tests first, `pnpm verify` before each commit (its exit
code read in its own step), the built file list read after each.

1. This plan and the mockup, approved.
2. The facility table and what to make, unit-tested: 35 rows matching
   dnd5e's subtypes, each item's data schema-shaped, only missing
   subtypes made, names and lines from the language files.
3. The window and making the compendium and items, in the new chunk;
   its openers: the console's fix, the settings button, the api.
4. Screenshots in the test Foundry, dark and light: the window, the
   checklist's line, dnd5e's picker with the made items. Sent to the
   owner before going on.
5. End to end, `tests/foundry/facility-items.spec.ts` (GM and player),
   with the DMG module left as it is: the GM makes the items from the
   settings button; the player's Choose on the Bastion tab finds the
   made Smithy in dnd5e's picker (its source the new compendium) and
   takes it; running again makes nothing. The spec refuses to start if a
   "Bastion facilities" compendium is already there, and deletes only
   the one it made. The checklist's fix is unit-tested (with the DMG
   module on, the line is Ready and offers no fix).
6. The README.
7. Reviews, a fresh-clone check, the full end-to-end suite, the plan
   folded into PLAN.md, CLAUDE.md's status, the owner asked before
   `main` is fast-forwarded.

## 6. Choices to approve

| #   | Choice                  | Recommended                                                                      |
| --- | ----------------------- | -------------------------------------------------------------------------------- |
| 1   | What it makes (3.1)     | The 35 with the rules' numbers, dnd5e's names, core icons, the module's own line |
| 2   | Where they go (3.2)     | A world compendium, "Bastion facilities", players at Observer                    |
| 3   | The window (3.3)        | Ticks and read-only numbers; changes afterwards in dnd5e's sheets                |
| 4   | Running it again (3.4)  | Adds only missing subtypes; never changes or deletes                             |
| 5   | Where it's opened (3.5) | The checklist's fix, a settings button, the api                                  |
| 6   | Who can (3.6)           | Any GM, on their own client                                                      |
| 7   | The end-to-end spec (5) | Leaves the DMG module on; deletes only the compendium it made                    |
