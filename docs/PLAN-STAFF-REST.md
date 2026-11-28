# The rest of M4 (staff): plan

Status: the owner answered the eight questions on 2026-11-28, the
recommended option each time (section 5).
Once built, this file folds into PLAN.md (5.4, 7.1, 7.2, 7.4, 8.4, 8.6,
8.9, 9, 13, 14, 17) and is deleted.

## 1. What this step does

PLAN.md 8.4 lists what M4 still lacks. This step builds:

- **The slot table:** a GM-edited table of hireling and defender slots by
  facility and size, filled in from the rules, applied when a facility is
  enlarged (dnd5e changes only the size).
- **Teleportation Circle recruits:** at completion a 50/50 roll; on a
  success a caster visits for 14 days and casts one Wizard spell for the
  owner (level 4 or lower, 8 at owner level 17 or higher).
- **Guildhall recruits:** guild assignments that bring gold, goods or a
  service.
- **A Menagerie creature that doesn't defend.**

Section 4 recommends leaving out queueing Menagerie and War Room recruits
in the week plan and an army leaving on campaign.

## 2. Facts checked (2026-11-28)

Checked by subagents in the installed sources (Foundry v14.370, dnd5e
6.1.2, the DMG module 3.0.0) and in this repo. The DMG text was read
locally to learn its mechanics; none of it enters the repo.

### 2.1 Slots in dnd5e

- Slots are per item: `system.hirelings {value, max}` and
  `system.defenders {value, max}`. The GM edits `max` by hand on the item
  sheet. Nothing in dnd5e writes them.
- Enlarging writes only `system.size`. A special facility grows when the
  order is issued (`OrderActivity#_finalizeEnlarge`, on the issuing
  user's client, 0 days, 2,000 gp from Roomy to Vast). A basic facility
  grows when its order completes (`Bastion#evaluateEnlargeOrder`, on the
  GM's client).
- No table relates size to slots. `CONFIG.DND5E.facilities.advancement`
  counts facilities by character level.
- dnd5e reads `max` for the sheet's slots, its drop guard, and its own
  attack count (`type === "special" && defenders.max`).

### 2.2 Slots by size in the rules (numbers only)

The DMG module's items carry each facility's slots at its listed size. Its
descriptions give these changes with size; every other special facility
keeps one count.

| Facility (subtype) | Item can enlarge | Roomy               | Vast                |
| ------------------ | ---------------- | ------------------- | ------------------- |
| Archive            | yes              | 1 hireling          | 1 hireling          |
| Barrack            | yes              | 1 hireling, 12 def. | 1 hireling, 25 def. |
| Garden             | no (see note)    | 1 hireling          | 2 hirelings         |
| Pub                | yes              | 1 hireling          | 4 hirelings         |
| Stable             | yes              | 1 hireling          | 1 hireling          |
| Workshop           | yes              | 3 hirelings         | 5 hirelings         |

- Garden: the rules let it grow to Vast (two gardens); the DMG module's
  item can't enlarge and suggests a second, free Garden instead.
- The Menagerie (Vast only) has 2 hirelings and space for four Large
  creatures; the module already raises its `defenders.max` to 16 (7.4).
- Basic facilities have no slots.

### 2.3 Teleportation Circle (mechanics only)

- The item: order `recruit`, no activities, 1 hireling, Roomy, level 9.
  dnd5e has no duration for recruit, so the order takes the world's turn
  length (7 days by default).
- On each recruit, roll a die (the item rolls 1d2): odd, nobody comes;
  even, a friendly caster arrives through the circle.
- The caster stays 14 days or until they cast one spell for the owner.
  One Wizard spell, level 4 or lower, 8 if the owner is level 17 or
  higher; the caster has it prepared.
- The owner asks, and only while in the bastion. The owner pays the
  spell's costly material components before the cast.
- The caster never defends and leaves at once if the bastion is attacked.
- Not stated: who the spell may target.

### 2.4 Guildhall (mechanics only)

- The item: order `recruit`, no activities, 1 hireling, Vast, level 17. No
  field anywhere stores the guild.
- The owner picks one guild from six (or makes one with the DM). Each
  recruit order is one assignment of that guild. Changing the guild isn't
  covered.

| Guild         | Assignment                                                                                                    | Time                           | Cost               |
| ------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------ |
| Adventurers'  | Slay or capture a Beast of CR 2 or lower within 50 miles: a trophy, or a Menagerie creature if there is space | 1d6 + 1 days                   | none               |
| Bakers'       | Goods for an event: 500 gp, or a favour from the host                                                         | within 7 days                  | none               |
| Brewers'      | Fifty 40-gallon barrels of ale, worth 10 gp each, delivered to the bastion                                    | 7 days                         | none               |
| Masons'       | A defensive wall for this or a nearby bastion, built faster                                                   | 1 day per 5-foot square        | none               |
| Shipbuilders' | One vehicle from the PHB's vehicle table                                                                      | 1 day per 1,000 gp of its cost | the vehicle's cost |
| Thieves'      | Steal a nonmagical object no larger than 5 feet within 50 miles                                               | 1d6 + 1 days                   | none; DM's risk    |

### 2.5 Menagerie creatures and the War Room army

- Menagerie creatures count as defenders; the owner may choose not to
  count some, which then can't be called to defend. When the choice may
  change isn't stated.
- The army: led by the owner or a lieutenant wherever it goes, or it
  disbands; disbands after a day unfed. **The rules have no campaign
  mechanic**: nothing about leaving, returning, upkeep away, or whether
  soldiers defend. Only lieutenants "housed in your Bastion" take a die off
  an attack.

### 2.6 How the module works today

- **Recruits** (8.4): the Menagerie and War Room choices are made on the
  player's client before the order (`recruit-pick.ts`), left in the
  facility's `recruit` flag and issued through `activity.use()` with a
  one-time pass. The GM's client copies the choice into its order record
  (`record-price.ts`, the only subtype switch on its side); completion on
  the active GM's client reads only the record (`completions.ts`
  `commitPending` marks it delivered first, then `recruits.ts`
  `recruitDone`). A new kind goes into `domain/recruit.ts`,
  `record-price.ts`, `recruit-pick.ts`, `recruits.ts` and `queue-order.ts`.
- **Today a Teleportation Circle or Guildhall recruit** runs as dnd5e's
  own order, free, for a turn, and does nothing at completion. Both are
  already queueable.
- **Attacks** run entirely in the module (`attack.ts`): it never calls
  dnd5e's `resolveAttack` (PLAN.md 8.4 says otherwise and will be
  corrected). Dice: 6, minus 2 for walls, minus one per lieutenant in the
  War Room's slots; d8 with a stocked Armory. The defender count and the
  victims both come from `defenderSlots`, one entry per uuid in
  `defenders.value` of special facilities. Losses remove those entries; the
  module's creatures are marked dead.
- **The army** doesn't defend today; only lieutenants change an attack.
- **A GM to-do with a timer** (8.6) has no list yet. What exists: GM
  cards with buttons (`hold-card.ts`: whispered, buttons only for GMs on a
  GM's card, each press a request to the active GM's client), the upkeep
  card for owners and GMs, the Overview's attention list, the Turn
  Console's rows, and `onAdvance(actor, days)`, which fires once per
  advance in both modes and already charges upkeep. World time doesn't move
  in manual mode, so a timer must count advance days, as upkeep does.

### 2.7 The Wizard list and spells in dnd5e

- `dnd5e.registry.spellLists` loads class lists from journal pages after
  `ready`, asynchronously; `await dnd5e.registry.ready` waits for it.
  `forType("class", "wizard")` gives the list; `list.has(spell)` matches by
  uuid (a world copy matches through `_stats.compendiumSource`), and
  `list.identifiers` holds the spells' identifiers.
- Under the 2024 rules (the default) the list is dnd5e's own "Wizard
  Spell List" page in `dnd5e.content24`: 219 spells from `dnd5e.spells24`
  (122 of levels 1 to 4, 207 of levels 0 to 8). The DMG module adds no
  lists.
- The Compendium Browser's `selectOne` takes locked filters
  `{ documentClass: "Item", types: new Set(["spell"]), exclusive: true,
additional: { level: { min, max }, spelllist: { "class:wizard": 1 } } }`.
  Without `exclusive` the player can widen the choice. Its list filter
  matches by identifier, so a spell from another pack with the same
  identifier shows too; the check on the GM's client accepts
  `list.has(spell)` or a matching identifier.
- Costly components: `system.materials { value, consumed, cost, supply }`,
  `cost` in gp. In `dnd5e.spells24` only 4 spells store a cost; 56 give it
  only in the text ("worth 300+ GP"). dnd5e never reads `cost`.

### 2.8 Size

Built today: the entry 250,423 of 270,000 bytes (about 19.5 kB of room);
the Bastion window chunk 46,277 of 60,000; the console 7,168, run window
9,699, presets window 9,223. `roster.ts`, `attack.ts`, `creatures.ts`,
`troops.ts`, the recruit pickers and the GM's handlers are in the entry;
the roster's view and wiring are in the Bastion window chunk.

## 3. Design (as recommended)

### 3.1 The slot table

- **Rules** (`domain/slot-table.ts`): the table maps a facility subtype
  and a size (Roomy, Vast) to hireling and defender counts; an empty cell
  means "keep the room's count". The defaults are 2.2's table. Read with
  limits: whole numbers, hirelings 0 to 12 (the module's cap), defenders
  0 to 25, at most 64 subtypes, subtype keys as dnd5e writes them.
- **Stored** in one world setting, `slotTable` (not in the settings list);
  unset means the defaults. PLAN.md 7.2's per-facility `slotTable` flag is
  dropped.
- **Applied** on the active GM's client: when a facility's `system.size`
  changes (`updateItem`, any client), its slots become the table's numbers
  for the new size, never lower than now; with auto-staffing on, new
  hireling slots get hirelings. Defenders still come from recruit orders.
  This covers a special facility enlarged on a player's client and a basic
  one completed on the GM's.
- **Edited** in a GM window of its own (`slot-table-window.ts`, its own
  chunk), opened from a "Slot table" button in the module's settings and
  `api.bastion.slotTable()`: a row per special facility type dnd5e knows,
  number fields for Roomy and Vast hirelings and defenders, each labelled
  with its facility and size; Save, "Reset to the rules", Cancel.

### 3.2 Teleportation Circle

- **The order** stays dnd5e's own recruit, free, one turn.
- **Completion** (active GM): a 1d2 roll on a card whispered to the owners
  and the GMs. Even: a visit is recorded on the bastion actor (`visits`,
  by room: `{ daysLeft: 14 }`, read with limits) and the card says what
  the owner may ask. Odd: the card says nobody came.
- **The timer:** each advance takes its days off (`onAdvance`, beside
  upkeep), never the advance the visit began in. At 0 the visit ends with
  a card. An attack ends every visit at once.
- **Asking for a spell:** the room's card on the Rooms tab shows the visit
  and its days left, and "Ask for a spell" for the owner while at the
  bastion, or the GM. It opens dnd5e's Compendium Browser on spells up to
  the level cap and the Wizard list (2.7), then confirms with the
  components' cost: the spell's `cost` when above 0, else the first gold
  amount in its components text. A request to the active GM's client
  checks the caller, the visit, presence, the spell (an Item of type
  spell, its level against the owner's level now, the Wizard list, after
  `dnd5e.registry.ready`), reads the cost the same way, takes it from the
  purse, then the owner's coins (refused if short), writes a
  paid ledger entry (source `service`), ends the visit, and posts a card
  with the spell's link to the owners and the GMs, for the GM to play out.
- **Shown** in the Overview's attention list and the Turn Console's row
  ("A caster visits, 7 days left").

### 3.3 Guildhall

- **The guild** is a facility flag, `guild`, one of the six, chosen on the
  room's card in the Rooms tab: by the owner while unset, by the GM at any
  time. Checked on every read.
- **The order:** a recruit with no guild is refused on the player's client
  with a pointer to the Rooms tab. The GM's client copies the guild into
  its order record as a new recruit kind, `{ kind: "guild", guild }`, and
  refuses (clearing the room) when it can't read one, as for a Menagerie
  with no creature. Adventurers' and Thieves' assignments take 1d6 + 1
  days, rolled when the order is recorded and written on the room and the
  card; the others take the order's days (7 by default; the GM's own
  numbers stand, for walls and vessels).
- **Completion** (active GM, from the record): a card to the owners and the
  GMs names the assignment. Bakers': 500 gp into the purse. Brewers': 50
  "Barrel of ale" (loot, 10 gp each, made by the module) into the
  Guildhall's storage. Adventurers', Masons', Shipbuilders' and Thieves':
  the card says what the GM decides (the trophy or captured beast, the
  wall, the vessel and its cost, the stolen object).

### 3.4 A creature that doesn't defend

- A flag on the creature actor, `defends: false`, honoured only for the
  module's own creatures (role `creature`, owner the character) in a
  Menagerie.
- Read in one place, `defenderSlots`, so a creature that doesn't defend is
  neither counted nor chosen as a victim. It still takes Menagerie space.
- A shield button per creature on the Staff tab, for the owner and the GM,
  refused like moves for an owner away and out of touch or out of
  commission. It can change at any time; an attack is rolled and applied in
  one step on the GM's client, so nobody can switch between the roll and
  the losses.
- dnd5e's own attack (API only) still counts every slot; noted in the
  README.

### 3.5 What stands in for the GM to-do

The cards in 3.2 and 3.3 (whispered to the owners and the GMs), and the
visit shown on the Overview, the Rooms card and the Turn Console. No to-do
list in this step.

### 3.6 Where the code goes

- **Windows:** the slot table window is a new chunk. The Rooms card's
  guild choice, the visit line and "Ask for a spell" with its picker, and
  the roster's shield button go in the Bastion window chunk (about 6 kB of
  its 13.7 kB of room).
- **GM-only work** (the slot table applied on enlarge, the circle's roll,
  visits and spell check, the guild's results) goes in a new chunk,
  `gm-services`, which only the active GM's client loads, in the
  background at startup, and awaits where needed. Players never fetch it.
  The entry keeps the dispatch, the new recruit kind, the guild veto, the
  defender filter, the setting and the api: about 6 kB.
- A new chunk is added to `tests/foundry/lazy-windows.spec.ts`'s list.

## 4. Choices and recommendations

| #   | Question                       | Recommended                                                                                             | Other options offered                                                                     |
| --- | ------------------------------ | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 1   | Queueing and campaigns         | Neither joins this step                                                                                 | Queue Menagerie and War Room recruits; an army on campaign; both                          |
| 2   | The slot table's window        | A settings button opens a window: every special type, Roomy and Vast, empty cells keep the room's count | Every type prefilled at every size; no window (setting and api only)                      |
| 3   | Applying it                    | On enlarge, raise to the table's numbers, never lower; hire for new hireling slots                      | Set exactly (may lower); also apply to rooms already enlarged                             |
| 4   | Teleportation Circle           | Roll, visit with a 14-day timer, spell picked and checked, components through the ledger                | Roll and timer, the GM marks the cast; roll and a card only                               |
| 5   | Guildhall                      | Guild chosen once; Bakers' gold and Brewers' barrels automatic, a card for the other four               | A card for all six; more automation (a captured beast into the Menagerie, vessels priced) |
| 6   | The GM to-do's stand-in        | Cards plus the visit on Overview, Rooms and the Turn Console                                            | Cards only; a small GM to-do window now                                                   |
| 7   | A creature that doesn't defend | A flag on the creature, a shield button on the Staff tab, changeable at any time                        | Chosen at recruit, fixed; a list on the bastion actor through the GM                      |
| 8   | Where the code goes            | Windows on demand; GM-only work in a chunk the GM's client loads at startup; no budget raise            | Everything GM-side in the entry (about 15 kB of the 19.5 kB left); raise the entry budget |

### 4.1 Why

1. **Queueing** needs the pickers to work at queue time and the choice
   kept in the plan entry and replayed (about 150 to 200 lines, 2 to 3 kB
   in the entry); it is worth it once there is room. **A campaign** has no
   rules to build from (2.5); the GM can already change the headcount and
   disband.
2. Only six facilities change with size; empty cells keep the table short
   to read and leave setting-book facilities alone until the GM fills them.
3. Raising only never takes a slot from staff already there, and leaves a
   GM's own higher count alone. Rooms enlarged before this step keep their
   counts; the GM edits them once by hand.
4. The rules' limits (the list, the level, one cast, presence, components)
   are what make the circle bookkeeping; the picker reuses the Menagerie's
   pattern.
5. Two guilds give fixed results the module can deliver; the other four
   need the GM's judgement.
6. Cards and the visit line cover both services without a new window.
7. Opting out only makes the bastion weaker (fewer defenders, so a facility
   shuts sooner); the owner can already edit the slots, so the flag needs
   no GM check.
8. The GM's handlers can't be moved out cheaply (4.7 of the last plan),
   but new GM-only code can start in a chunk; the entry keeps about 13 kB
   of room for what comes next.

## 5. Decisions

Asked one by one with the owner (2026-11-28):

1. Neither queueing Menagerie and War Room recruits nor an army on
   campaign joins this step; both stay listed as not built.
2. The slot table is edited in a window of its own, opened from a "Slot
   table" button in the module's settings and `api.bastion.slotTable()`:
   every special type, Roomy and Vast, empty cells keep the room's count,
   the rules' numbers for the six facilities of 2.2.
3. On enlarge the slots rise to the table's numbers, never lower; with
   auto-staffing on, new hireling slots get hirelings. Rooms enlarged
   before this step keep their counts.
4. Teleportation Circle in full: the roll, a 14-day visit counted down by
   advance days, the spell picked in the Compendium Browser and checked on
   the GM's client, the components' cost through the ledger, attacks
   ending visits.
5. Guildhall: the guild chosen once on the room's card; Bakers' gold and
   Brewers' barrels delivered, a card for the other four; Adventurers' and
   Thieves' days rolled.
6. Cards plus the visit on the Overview, the Rooms card and the Turn
   Console stand in for the GM to-do; no to-do window yet.
7. A creature that doesn't defend: a flag on the creature, a shield button
   on the Staff tab, changeable at any time.
8. The slot table window is a new chunk; the Rooms card's and Staff tab's
   new controls go in the Bastion window chunk; GM-only work goes in a new
   `gm-services` chunk loaded only by the active GM's client at startup.
   No budget is raised.

## 6. Steps

On a local branch `staff-rest` from `main`, one commit per step, tests
first, `pnpm verify` exit 0 read in its own step, the size check read after
each step.

1. The plan (this file).
2. The rules, test first: the slot table (`domain/slot-table.ts`), visits
   and the spell cap (`domain/visit.ts`), guilds and their days and results
   (`domain/guild.ts`), the `guild` recruit kind, which defender slots
   count.
3. The GM services chunk and its loader; the slot table applied on enlarge,
   with hiring; the `slotTable` setting.
4. The slot table window, its settings button and `api.bastion.slotTable()`.
5. Teleportation Circle: the roll and visit at completion, the timer,
   attacks ending visits, the spell request on the GM's client, the Rooms
   card, Overview and Turn Console lines.
6. Guildhall: the guild on the Rooms card, the veto, the record with its
   days, the results at completion.
7. A creature that doesn't defend: the flag, the attack filter, the Staff
   tab button.
8. End to end with a GM and a player (`tests/foundry/staff-rest.spec.ts`),
   the chunk list in `lazy-windows.spec.ts`, the full suite.
9. The README and PLAN.md's progress.

Then the code and security reviews in parallel, the fixes, the fresh-clone
check, the plan folded into PLAN.md and deleted, CLAUDE.md and the README
updated, and the owner asked before `main` is fast-forwarded.

## 7. Risks and known limits

- **Rolls in tests:** the circle's 1d2 and the guilds' 1d6 + 1 go through
  Foundry's dice; the end-to-end spec fixes the outcome through
  `CONFIG.Dice.randomUniform` on the GM's page.
- **A failed GM chunk:** completion marks a recruit delivered before it
  runs. If the GM's chunk can't load, the result is lost with an error and
  a notification, as any error there is today; the loader tries again once
  before giving up.
- **Owner-written flags:** the guild and `defends` live where the owner
  can write. The guild is copied into the GM's record when the order is
  recorded; changing it later changes nothing for that order.
- **The Wizard list** comes from dnd5e's registry (2.7); if a world has
  none (another rules setup, a module replacing it), the level alone is
  checked and the card says so.
- **Component costs** read from text can be wrong for a spell whose text
  names several amounts; the confirmation shows the amount first, and the
  GM can waive the entry.
- **Vehicles, trophies, captured beasts, walls and stolen objects** stay
  with the GM.

## 8. Progress

| Step | What landed                                                                                                                                                                                                                                                                                                                                                                                                | Entry bytes |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| 1    | This plan, eight choices answered                                                                                                                                                                                                                                                                                                                                                                          | 250,423     |
| 2    | Rules, test first: `domain/slot-table.ts`, `visit.ts`, `guild.ts`, the `guild` recruit kind, `defendsInAttack`; a War Room records only lieutenants or soldiers                                                                                                                                                                                                                                            | 250,816     |
| 3    | The `gm-services` chunk (3.3 kB), loaded by GMs' clients at startup with one retry (`gm-services-load.ts`); the `slotTable` setting, read only in GM chunks (`slot-table-setting.ts`); slots raised on enlarge and new hirelings hired (`slot-watch.ts`, `slot-apply.ts`)                                                                                                                                  | 252,027     |
| 4    | The slot table window (`slot-table-window.ts` and its view and fields, a chunk of 12 kB), opened from a "Slot table" button in the module's settings (a stand-in class whose `render` opens it) and `api.bastion.slotTable()`                                                                                                                                                                              | 253,958     |
| 5a   | Teleportation Circle: the 1d2 at completion and a card, a 14-day visit on the bastion (`visits`), counted down at the start of each advance (`beforeAdvance` in completions), ended by attacks; shown on Overview, the room card and the Turn Console (`circle.ts`, `visit-watch.ts`, `room-visits.ts`)                                                                                                    | 255,765     |
| 5b   | Asking for a spell: the room card's button opens the Compendium Browser on Wizard spells up to the cap; the GM's client checks the spell and the visit, takes the components' cost (whole gold) from the purse then the owner's coins into a `service` ledger entry, ends the visit and posts a card (`circle-cast.ts`, `circle-ask.ts`, `live-spells.ts`). Bastion window chunk 52.7 kB, GM chunk 13.5 kB | 256,414     |
| 6    | Guildhall: the guild on the room card (owner once, with a confirmation; the GM any time), a recruit refused without one, the guild copied into the GM's record, Adventurers' and Thieves' days rolled when recorded, Bakers' 500 gp into the purse and Brewers' 50 barrels into storage, a card for the other four (`guild-done.ts`, `domain/guild-result.ts`)                                             | 257,705     |
| 7    | Creatures that don't defend: `defenderSlots` skips them, so they are neither counted nor killed; a shield toggle per Menagerie creature on the Staff tab (`roster-defend.ts`, in the window chunk); attacks no longer crash on an unloaded defender. Bastion window chunk 56.8 kB                                                                                                                          | 258,637     |
