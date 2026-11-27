# Plan: the roster, and Menagerie and War Room recruits (M4 part 3)

Status: approved by the owner on 2026-11-27, with their answers to the nine choices
(section 3). Builds on M4 parts 1
and 2 (`foundry/staff.ts`, `foundry/lifecycle.ts`). Once built, this plan
folds into docs/PLAN.md (5.4, 7.4, 8.4, 9, 13, 17) and is deleted.

## 1. Goal

- A roster window that shows everyone in one character's bastion, room by
  room, and lets the owner or the GM move hirelings between rooms, swap
  them, and dismiss staff.
- The Menagerie's recruit order adds a creature, chosen and priced when the
  order is issued.
- The War Room's recruit order adds a lieutenant, or musters soldiers into
  one army with a headcount. Lieutenants take dice off attacks. Soldiers
  and horses cost upkeep.

## 2. Facts checked (2026-11-27)

### 2.1 dnd5e 6.1.2 (the installed `dnd5e.mjs`)

| Fact                                                                                                                                                                                                                                                                                                                                                         | Consequence                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `system.hirelings` and `system.defenders` are `{ value: Actor UUID[], max: integer or null }`. `value` is an array; duplicates are allowed. Nothing checks `value` against `max` in the data model.                                                                                                                                                          | Moves write arrays. Foundry replaces arrays on update, so each write sends the whole new array.                             |
| `max` is enforced only by the character sheet's drop handler (`value.length + 1 > max` refuses, so a null `max` refuses every drop) and the livestock drop. The sheet draws `max` slots and hides entries past `max`.                                                                                                                                        | The module can't rely on dnd5e for limits in its own writes. A room over its `max` hides its extra staff on the native tab. |
| An actor has no back-reference to its facility, and nothing is cached: the sheet resolves each UUID with `fromUuid` when it draws.                                                                                                                                                                                                                           | Moving a UUID from one facility's array to another's is all dnd5e needs. Both updates go in one `updateEmbeddedDocuments`.  |
| Hirelings are never counted for anything (orders, progress, attacks). Defenders are counted by attacks: every special facility with a `defenders.max` above 0.                                                                                                                                                                                               | Moving hirelings never changes what an order does, so moves don't need to wait for orders or runs.                          |
| The Bastion tab's combined defender list deletes by its index in the combined list but applies it to one facility's array (dnd5e bug, read from the code).                                                                                                                                                                                                   | The roster replaces that list (5.7).                                                                                        |
| Recruit has no duration of its own: dnd5e's bastion duration setting, 7 days by default. The order dialog shows only days and gold (gold 0). Completion has no `recruit` case for any facility: nothing happens natively.                                                                                                                                    | All recruit outcomes are the module's. A creature or troop choice needs the module's own picker.                            |
| dnd5e's `CompendiumBrowser.selectOne(options)` opens its browser in selection mode and resolves with one UUID or null. `filters.locked` can fix the document class (`Actor`), types (`npc`) and filters such as `cr` (range) and `size` (set). It reads every compendium enabled in its source settings that the user can see; world actors aren't included. | The Menagerie picker is dnd5e's own browser, with all its filters and sources (5.4).                                        |
| No dnd5e hook fires for facilities, occupants or recruits; `dnd5e.preUseActivity` and `dnd5e.postUseActivity` do.                                                                                                                                                                                                                                            | The picker starts from `dnd5e.preUseActivity`, as the order vetoes do.                                                      |
| dnd5e's own `dnd5e.actors24` compendium (SRD 5.2) holds every creature on the Menagerie list, plus Guard (`mmGuard000000000`), Warrior Veteran (`mmWarriorVeteran`, CR 3) and Riding Horse (`mmRidingHorse000`). `dnd5e.monsters` (SRD 5.1) has them too.                                                                                                    | No Monster Manual is needed. War Room troops copy Guard and Warrior Veteran by id; the module ships none of their text.     |

### 2.2 The DMG module (3.0.0)

| Facility  | Size | Order   | Hireling slots | Defender slots | Activities |
| --------- | ---- | ------- | -------------- | -------------- | ---------- |
| Menagerie | Vast | Recruit | 2              | 4              | None       |
| War Room  | Vast | Recruit | 10             | none (null)    | None       |

- No RollTable or structured list of Menagerie creatures. The list is only
  in the facility's description and a journal page.
- Its `actors` pack has six of the creatures and a Riding Horse, without
  prices, and no Guard or Veteran.

### 2.3 Rules (from the DMG module's facility descriptions, in my words)

- **Menagerie:** space for four Large creatures; four Small or Medium
  creatures take the space of one Large. A recruit order adds one creature
  in 7 days and costs its price. Prices follow challenge rating: CR 0 or
  1/8 50 gp, 1/4 250 gp, 1/2 500 gp, 1 1,000 gp, 2 2,000 gp, 3 3,500 gp.
  The DMG's own list of thirteen creatures matches this rule exactly; other
  creatures need the GM's approval. Creatures count as defenders (unless
  the player opts out), and attack losses come off them.
- **War Room:** lieutenants use the Veteran Warrior stat block. A War Room
  starts with 2 and holds up to 10; a recruit order adds one. Lieutenants
  are hirelings, not defenders. Each lieutenant in the bastion removes one
  die from an attack's defender-loss roll.
- **Soldiers:** a recruit order has each lieutenant muster 100 Guards in 7
  days, or 20 mounted on Riding Horses. Upkeep is 1 gp a day for each
  guard and each horse. The army disbands without a leader (a lieutenant or
  the owner) or after one day without food. No new soldiers while an army
  exists.

### 2.4 Our code today

- `staffFacility` fills every special facility's hireling slots at
  creation and at the GM's startup (`staffAll`). So a slot emptied by a
  move is refilled at the next startup, and a War Room gets 10 ordinary
  hirelings instead of 2 lieutenants.
- `recruitDefenders` handles the Barrack only; `onRecruit` ignores other
  facilities.
- `applyAttack` passes `diceReduction: 0`: lieutenants aren't counted.
- `hirelingsToRelease` (facility removal) releases only role `hireling`.
- `staffOf` finds every `npc` with the module's owner flag, so ownership
  sync covers any new staff kind with that flag.
- Players have Owner on their staff actors but can't delete world actors
  (that needs the Assistant role) or create them.

## 3. Choices

The owner chose the recommendation for each (2026-11-27). For choice 5
they asked for any installed monster source with filters, like the
Compendium Browser's bestiary; dnd5e's own browser does that (2.1), and
the table shows the refined choice.

| #   | Choice                         | Options                                                                                                                                                    | Recommendation                                                                                                                                                                                                                                                                                              |
| --- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Where the roster lives         | A separate window; a section on the Bastion tab; both                                                                                                      | **A separate window**, opened from a "Staff" button on the Bastion tab, a button per character in the Turn Console, and `api.bastion.roster(characterUuid)`. The tab is already long, and the window becomes the Staff tab of the later Bastion window (8.9).                                               |
| 2   | How staff are moved            | A "Move to" list on each person; drag and drop; both                                                                                                       | **Both.** The list works from the keyboard and with screen readers (8.9 asks for that) and is what the tests drive; dragging a row onto a room is the quick way.                                                                                                                                            |
| 3   | Who may move staff, and when   | Owner and GM at any time; owner and GM, but not an owner who is away and out of touch; the GM only                                                         | **Owner and GM, except an owner who is away and can't communicate** (the same rule as orders; the GM always can). No wait for running orders or a "Play through weeks" run: dnd5e never counts hirelings, so a move changes no order.                                                                       |
| 4   | Slot limits                    | Refuse moves into a full room; offer a swap with someone in the full room; allow going over `max` with a warning                                           | **Never over `max`; a full room offers a swap.** With auto-staffing on, every room is full, so swapping is the move people need. A room already over its `max` keeps its staff, flagged, and takes no one.                                                                                                  |
| 5   | Menagerie creatures and price  | dnd5e's Compendium Browser, priced by CR; the browser plus world actors; a module-built list of SRD creatures and GM additions                             | **dnd5e's Compendium Browser in selection mode, priced by challenge rating.** Locked to NPCs of CR 0 to 3 and size up to Large, with its filters (source, CR, size, type, habitat, movement, search) over every compendium enabled in its source settings. The GM's own creatures go in a world compendium. |
| 6   | Menagerie space                | By size, as the rules say; one creature per slot                                                                                                           | **By size.** A Large creature takes a whole slot, a Small or Medium one a quarter; Huge and larger are refused. The module raises the Menagerie's `defenders.max` to 16, so dnd5e draws and counts them all, and checks the space itself.                                                                   |
| 7   | War Room troops                | Lieutenants as actors and soldiers as one unit actor with a headcount; soldiers as a headcount only, without an actor; one defender-like entry per soldier | **Lieutenants as individual actors** (copies of Warrior Veteran, named, in the War Room's hireling slots) and **soldiers as one unit actor** (a copy of Guard) with the headcount and horses in flags. 1,000 entries would be unreadable; an actor lets the GM use the army in play.                        |
| 8   | War Room upkeep                | Charged into the ledger for the days that pass, at every clock advance; charged once per turn; not charged, only shown                                     | **Charged for the days that pass, at every advance** (daily in calendar mode, per turn in manual mode): one ledger entry per War Room, paid from the purse, then the owner's coins unless away. A shortfall asks the GM: disband the army, or keep it and waive the rest.                                   |
| 9   | dnd5e's combined defender list | Replace it with the roster; leave it                                                                                                                       | **Replace it**: hide it on the Bastion tab and put the "Staff" button in its place, since it can delete the wrong defender.                                                                                                                                                                                 |

## 4. Data

- **Staff actor flags** (existing `ownerUuid`, `role`): `role` gains
  `"lieutenant"`, `"creature"` and `"army"`. New `status`:
  `"departed"` (dismissed, waiting for the GM to delete it) or `"dead"`
  (lost in an attack, kept until dismissed).
- **Facility flag `recruit`** (Menagerie and War Room), set when the order
  is issued and read once at completion:
  `{ kind: "creature", sourceUuid, name, size, cr } | { kind: "lieutenant" } | { kind: "soldiers", count, mounted }`.
  Checked on read; a missing or bad one recruits nothing and warns the GM.
- **Facility flag `army`** (War Room): `{ actorId, guards, horses }`.
- No creature list is stored or shipped: the Compendium Browser finds
  them, and the price follows from the chosen actor's challenge rating.
- **Ledger:** upkeep entries use the existing `source: "upkeep"`.

## 5. Design

### 5.1 The roster model (pure, `domain/roster.ts`)

- Input: the character's facilities (id, name, subtype, hireling and
  defender UUIDs and maxima) and the module's staff actors (UUID, name,
  role, status).
- Output, room by room: hirelings, lieutenants, defenders (the shared
  defender actor shown once with its count, creatures one by one), and the
  army. Plus "Without a room": the module's staff found in no slot (lost in
  an attack, or left over).
- Moves: a hireling can go to any room with a free hireling slot, except
  the War Room. A full room offers a swap with each of its hirelings.
  Lieutenants stay in the War Room; creatures stay in the Menagerie;
  defenders stay in their Barrack (a bastion normally has one of each).
- Every move is checked again just before it's written, against fresh
  data.

### 5.2 Moves and dismissals (`foundry/roster.ts`)

- A move or swap is one `character.updateEmbeddedDocuments("Item", ...)`
  with both facilities' new arrays.
- Dismissing a hireling, lieutenant or creature removes its entry and sets
  `status: "departed"` on the actor; the active GM's client deletes
  departed actors (players can't delete actors). Dismissing a defender
  entry removes that exact entry, by facility and index.
- Disbanding the army clears the `army` flag and deletes the unit actor
  through the same departed path.
- Only the module's own staff actors (owner flag matches) are deleted. A
  GM's own actor dropped into a slot is only taken out of the slot.

### 5.3 The roster window (`foundry/roster-view.ts`, `foundry/roster-window.ts`)

- ApplicationV2 built in code, like the console: a small state store and
  top-level functions. Inline styles. Every name escaped; no player text
  in `data-tooltip`.
- One section per room: name, slots used of `max`, then each person with
  a portrait, name, role, a "Move to" list (rooms with space, then
  "Swap with ..." entries) and a Dismiss button. Rows are draggable onto
  room sections.
- Dismiss and Disband ask for confirmation.
- Refreshes on `updateItem`, `updateActor`, `createActor` and
  `deleteActor` for this character's facilities and staff, at most once a
  second.
- Read-only for users who may not move staff (3.3): no lists, no buttons.

### 5.4 Menagerie recruit

1. "Recruit" on a Menagerie (any sheet) reaches `dnd5e.preUseActivity`.
   The module cancels it and opens dnd5e's Compendium Browser with
   `CompendiumBrowser.selectOne`, its filters locked to `npc` actors with
   CR 0 to 3 and size Tiny to Large, so the user browses every enabled
   source with the browser's own filters and search.
2. A short confirmation, built in code, shows the chosen creature's name,
   size, CR, price (by CR, 2.3) and the space left after it. A full
   Menagerie refuses before the browser opens; a creature too big for the
   space left is refused here.
3. The choice is saved in the facility's `recruit` flag, and the order is
   issued through `activity.use({ costs: { gold: price } }, { configure: false })`
   with a one-time pass, so the vetoes, limits, ledger and payment run as
   for any order.
4. At completion (`onRecruit`, active GM only, already never twice), the
   creature is copied from its compendium into the bastion's folder, named
   after it, owned like the character, flagged `creature`, and its UUID
   added to the Menagerie's defenders. The GM's client checks the flag
   again (CR, size, space). If the Menagerie is full by then, the creature
   goes to "Without a room" and the GM is told; a source that no longer
   exists recruits nothing and warns the GM.
5. `defenders.max` is raised to 16 on a Menagerie at creation and startup
   (6 in the choice table). Attacks already count Menagerie entries as
   defenders. A creature killed in an attack is marked `dead` and kept
   under "Without a room" until dismissed.

### 5.5 War Room recruit

1. Auto-staffing gives a War Room 2 lieutenants (copies of Warrior
   Veteran) instead of 10 hirelings. A War Room already staffed keeps what
   it has.
2. "Recruit" opens a small dialog built in code with two choices: a
   lieutenant (free, refused at 10), or soldiers (up to 100 per
   lieutenant, or 20 mounted, each with a horse; refused while an army
   exists or without lieutenants). Issued as in 5.4, steps 3 and 4.
3. At completion: a lieutenant becomes a new actor in the War Room's
   hireling slots; soldiers create the army's unit actor, named after the
   character, with `{ guards, horses }` in the `army` flag.
4. Attacks: `diceReduction` counts the War Room's lieutenants (its
   hireling entries).
5. The roster shows the army with its headcount, horses and daily upkeep.
   The GM can change the headcount (battle losses) and anyone who may move
   staff can disband it.

### 5.6 War Room upkeep

- At every clock advance the module already sees (`advanceAllFacilities`,
  daily in calendar mode), each War Room with an army is charged
  `days x (guards + horses)` gp: one ledger entry, paid at once from the
  purse, then the owner's coins (purse only while away), by the same
  deduction as order costs.
- If they can't cover it, what can be paid is paid, and the GM gets a
  whispered card: "Disband the army" or "Keep it" (the rest is waived). No
  debt carries over.
- "Play through weeks" charges upkeep the same way, since it advances
  through the same call. Its preview doesn't include upkeep yet.

### 5.7 dnd5e's Bastion tab

- The native combined defender list (`section.roster`) is hidden; the
  "Staff" button takes its place.
- The Queue button of the week plan isn't offered for Menagerie and War
  Room recruits yet (7).

### 5.8 Facility removal and ownership

- Removing a Menagerie or War Room releases its creatures and lieutenants
  (the module's own only) and disbands the army.
- Ownership sync already covers the new roles.

## 6. Steps (one commit each, tests first)

| Step | What                                                                                                                                                                               | Tests                                                            |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| 1    | Pure rules: roster model, moves and swaps (`domain/roster.ts`); Menagerie space and CR price (`domain/menagerie.ts`); lieutenant and soldier limits, upkeep (`domain/war-room.ts`) | Unit                                                             |
| 2    | Moves, swaps, dismissals, the departed path on the GM's client (`foundry/roster.ts`)                                                                                               | Unit with fakes                                                  |
| 3    | The roster window, its buttons (Bastion tab, Turn Console, `api.bastion.roster`), the native defender list hidden                                                                  | Unit; end-to-end: an owner swaps two hirelings and dismisses one |
| 4    | Menagerie: the picker, the `recruit` flag and pass, the creature at completion, 16 slots, dead creatures, release on removal                                                       | Unit; end-to-end: recruit a creature, pay, complete              |
| 5    | War Room: 2 lieutenants at staffing, lieutenant and soldier recruits, the army actor, lieutenants in attacks, release on removal                                                   | Unit; end-to-end: recruit soldiers, see the army                 |
| 6    | War Room upkeep: ledger entries per advance, the GM's shortfall card                                                                                                               | Unit; end-to-end: an advance charges the purse                   |
| 7    | README, language check                                                                                                                                                             | `pnpm verify`                                                    |

Then the review round (code and security reviews in parallel, given the
diff), fixes, the fresh-clone check, and folding this plan into PLAN.md.

End-to-end specs: characters with a class item of level 13 or more (the
Menagerie needs 13, the War Room 17, so 17), created documents found by
name, dice made to roll 1 or Orders turns ended, so no real event shuts a
room.

## 7. Not in this step

- Queueing Menagerie and War Room recruits in the week plan.
- The slot table on enlarge (8.4).
- A creature opting out of defending.
- The army leaving the bastion on campaign; disbanding when no lieutenant
  leads it is the GM's call, from the roster.
- Teleportation Circle and Guildhall recruits.
- Players' moves going through the GM (the known limit in PLAN.md 9 covers
  moves too: an owner can write their own facilities).

## 8. Risks

- Size: the bundle was 159 kB of a 200 kB budget. The roster window took
  it to 183 kB; the owner raised the budget to 225 kB for this step
  (2026-11-27). Shrinking stays a separate step (PLAN.md 13, item 18).
- Copying actors from `dnd5e.actors24` depends on dnd5e keeping those ids.
  A missing source is reported and skipped, never guessed.
- Raising the Menagerie's `defenders.max` changes the character's copy of
  the DMG item; removing the module leaves it at 16.
