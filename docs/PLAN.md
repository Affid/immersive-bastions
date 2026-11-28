# ImmersiveBastions: Plan

Status: draft 4, 2026-11-27. Approved by the owner for building ("go ahead with building after you think the plan is well ready"). Draft 2 added an independent review (36 findings) and a rules check of crafting limits and wages. Draft 3 added the owner's answers. Draft 4 adds what the installed DMG module contains (4.6) and the tooling decisions (13). Section 16 lists what changed.

## 1. Goal

A Foundry VTT module for the dnd5e system that makes 2024 DMG Bastions pleasant to run:

- Less bookkeeping: payments, delivery of order results, hirelings, defenders and events are handled for you.
- Proper windows for running a bastion and giving orders, enforcing the rules' limits.
- Integration with maps the table already owns: rooms on a scene are linked to facilities, show progress, hold their results, and change their look with the facility's state.

### Non-goals

- No generated art, maps or layouts. The GM brings the map and the tiles.
- No DMG text in the module. Rules content (facility items, the Bastion Events table, creature stat blocks) comes from the user's installed official modules or the GM's own documents. Bastions are not in SRD 5.2, so there's no free fallback content; see 8.12.
- No replacement of the system's bastion. Build on native facility items, orders and turn advancement.
- No support for Foundry v13 or dnd5e older than 6.1.

## 2. Targets

- Foundry v14, minimum 14.367 (the dnd5e minimum).
- dnd5e 6.1.x; 6.1.2 was released on 2026-11-26.
- libWrapper is optional: used when active, otherwise the module wraps the few methods itself (decision 9).
- Re-check all versions when implementation starts.

## 3. Landscape (checked 2026-11-26)

| Module                        | What it covers                                                                                                                            | Overlap with us                          |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Tidy 5e Group Sheet           | Party facilities and orders table, its own turn advance, Maintain selection, "complete order", occupant tools, rolls the DMG events table | Large; needs explicit integration (8.11) |
| Calendaria                    | Advances bastions on day change; replaces `confirmAdvance` on the instance                                                                | Turn detection (8.1)                     |
| Indy Ventures                 | Venture profit/loss, shared party bastion; replaces `advanceAllBastions` on the instance                                                  | Turn detection, card processing          |
| Camp (theripper93)            | Draw rooms on a scene, pay, build, upgrade. System-agnostic, Patreon early access, v14                                                    | Map building, not dnd5e orders           |
| Dxcufgb's Player Bastions     | Generates a battle map from 69 buildings. v13                                                                                             | Generates art                            |
| Shared Bastion                | Multi-owner bastion sheet, v14                                                                                                            | Party bastion, no map                    |
| Tim's QoL                     | Auto-advance for Barracks and Storehouse                                                                                                  | Turn processing                          |
| Tom Cartos / MAD Cartographer | Modular room tiles                                                                                                                        | None; pairs well with us                 |

Position: dnd5e-native orders, the table's own maps, and the bookkeeping done for you.

## 4. Baseline: what dnd5e 6.1.x does today

Checked in `foundryvtt/dnd5e`, branch `6.1.x`, by me and by the reviewer.

### 4.1 Data

- Facility items (`module/data/item/facility.mjs`) hold: `building {built,size}`, `craft {item,quantity}`, `hirelings {value: Actor UUID[], max}`, `defenders {value, max}`, `disabled`, `order`, `progress {value,max,order,paid}`, `size`, `trade {stock,pending,profit,creatures}`, and `type {value, subtype}`. Special facilities have stable subtypes such as `arcaneStudy`, `garden` and `warRoom` (`CONFIG.DND5E.facilities.types.special.subtypes`). Facilities can also carry arbitrary activities.
- A facility has one progress slot, so it can run only one order at a time.
- `hirelings.max` and `defenders.max` are only ever edited by hand. Enlarging a facility changes `size` only.
- Containers and group actors have currency.

### 4.2 Orders

- Orders go through the Order activity (`module/documents/activity/order.mjs`) and `OrderUsageDialog` (exported as `dnd5e.applications.activity.OrderUsageDialog`). The dialog computes days and gold from the size table, the item's craft cost, the trade value and livestock prices. Players can edit the values.
- The craft slot accepts any item. Nothing checks the tool list, rarity, item category, owner level or spell level.
- Spell scroll cost and time come from `CONFIG.DND5E.crafting.scrolls`.
- `canUse` blocks an order only if the same order is already running (progress above 0, or paid) or the facility is disabled. A different order silently overwrites the running one. So does the same order while it's still unpaid at 0 progress.
- Enlarging a special facility takes effect immediately (0 days). Livestock sold through a trade order are removed when the order is issued.
- Activity hooks exist and cover every UI: `dnd5e.preUseActivity` (returning `false` cancels; it also passes the dialog class), `dnd5e.postUseActivity`, `dnd5e.preCreateUsageMessage`.

### 4.3 Payment

- The `bastionOrder` chat card shows gold "Unpaid" with "Pay automatically" and "Mark as paid". Paying sets `system.costs.paid` on the card and `system.progress.paid` on the facility.
- If the actor can't afford it, an error appears and nothing is recorded. Native deduction only takes the actor's own coins, not coins held in its containers (`currency-manager.mjs`).
- Progress ignores `paid`, and completion resets it, so unpaid costs disappear.
- The cards are built by the message's data model after core's `renderChatMessageHTML` hook has fired. So hiding buttons from that hook doesn't work. dnd5e fires `dnd5e.renderChatMessage` once its own changes are done.

### 4.4 Advancement

- `dnd5e.bastion` is an instance of the exported class `dnd5e.documents.Bastion`. Its public methods (`advanceAllBastions`, `advanceAllFacilities(actor, options)`, `advanceTurn(facility, options)`, `confirmAdvance`, `resolveAttack`) can be wrapped (with libWrapper, or by replacing them on the instance while keeping the previous function in the chain).
- An order completes inside `advanceTurn` whenever its progress reaches the total, whatever the `turn` option says.
- **Manual mode** (calendar off): the GM button runs `advanceAllBastions` with the configured duration, and records the time in the `bastionTurns` setting.
- **Calendar mode:** daily time passage calls `advanceAllFacilities` with `duration = midnights` and `turn: false`, `performUpdates: false`, `summary: "auto"`. Orders progress and complete on these daily ticks. The updates are saved later in one batch. The GM button is relabelled "Maintain Bastion" and runs a turn with a duration of 0: it only repairs facilities and marks idle ones.
- **Group long rest:** the GM's dialog has an "Advance Bastion Turn" checkbox that calls `advanceAllBastions` for every bastion in the world (issue #5436).
- **Single-character rests:** the `advanceBastionTurn` path in `actor.mjs` isn't reachable by default, because no rest type sets it.
- **Other modules:**
  - Calendaria replaces `confirmAdvance`, and calls `advanceAllFacilities` with `turn` defaulting to true on each day change. It never writes `bastionTurns`.
  - Indy Ventures replaces `advanceAllBastions`.
  - Tidy calls `advanceAllFacilities` for each actor, skips actors set to Maintain, and its "complete order" calls `advanceTurn` directly.
- Progress is capped at the order's total, so extra days in a long time skip are lost.

### 4.5 Results, staff and attacks

- Only build, craft, enlarge, harvest and trade orders are evaluated. Recruit, research, empower and the Garden `change` order (21 days) finish with no effect.
- Craft and harvest results go to a `bastionTurn` card. Its gold is summed per actor, and its items carry no facility id. Players drag items and click "Claim"; the claims are recorded by the active GM.
- Hirelings and defenders are dropped into slots by hand. Duplicate UUIDs in `defenders.value` are kept and shown one slot per entry. The Bastion tab's combined defender list deletes by its own index across facilities, so it removes the wrong defender when more than one facility holds defenders (a native bug).
- Attack: `promptAttack` is reachable only through the API. Resolving is private: it removes random defender entries without marking them, or disables a random special facility if there are no defenders. The Armory isn't un-stocked after an attack. `resolveAttack` is public.
- The system has no events table. Tidy uses the DMG module's table, `Compendium.dnd-dungeon-masters-guide.tables.RollTable.dmgBastionEvents`.
- Related hooks: `dnd5e.restCompleted`, `dnd5e.groupRestCompleted`, and `dnd5e.preCreateTimePassedMessage` (which carries a bastion reminder).

### 4.6 The DMG module (checked in the installed copy, version 3.0.0)

- Requires Foundry 14 and dnd5e 6.1.1+. Compendiums: `content`, `equipment`, `features`, `bastions`, `tables`, `actors`, `scenes`.
- `bastions`: 35 facility items (6 basic, 29 special). They carry `system.type.subtype` and slot counts (Barrack 12 defenders, Menagerie 4 defenders, War Room 10 hirelings, most others 1 to 4 hirelings). A few carry activities: Pub (drinks as casts), Sanctum, Demiplane, Theater, Training Area. Charms aren't modelled anywhere, including the `features` compendium.
- `tables`: 125 RollTables, including "Arcana", "Armaments", "Implements" and "Relics", each by rarity (Common to Legendary). Their results are text with `@UUID[...]` links to items in `equipment`. This is the data source for magic item categories (8.5).
- `tables` also holds the Bastion Events table, id `dmgBastionEvents`, formula 1d100, 11 text results with stable ids (Appendix B).

## 5. Rules facts that drive the design

Source: 2024 DMG, read through https://dnd2024.wikidot.com/bastions. Check disputed points against the book.

### 5.1 Turns, Maintain, losing the bastion

- A bastion turn is 7 days by default.
- Maintain is one order for the whole bastion. It "prohibits other orders from being issued to the Bastion on the current Bastion turn", and the DM rolls once on the events table "immediately after" Maintain is issued. Characters with combined bastions each roll. An absent owner counts as Maintain unless they can reach the hirelings by magic.
- The rules don't say whether work in progress continues during Maintain. Tidy reads it as no; this plan defaults to yes, as a setting.
- **Neglect:** "If a character issues no orders to their Bastion for a number of consecutive Bastion turns equal to the character's level (typically because the character is dead or otherwise out of commission), the hirelings abandon the Bastion."
  - Maintain is formally one of the listed orders.
  - The DMG's own travel example says "we'll assume you issue the Maintain order" for absent characters.
  - So this plan counts any Maintain, chosen or automatic, as an order. Neglect only hits characters who are dead, captured or otherwise out of commission.
- Turns happen "whether or not the characters are present". During long breaks the DM may slow turns to once a month.
- A character can replace one special facility at each level-up, and can give up the bastion at any time.

### 5.2 Money

- The rules never say when any cost is paid, and have no rule for being unable to afford something. Hints: an Armory restock is paid with its Trade order; Teleportation Circle components are paid before the spell is cast; crafting needs raw materials up front.
- **No wages.** Facility income pays hireling salaries, and bastion income covers defenders. The only ongoing cost in the core rules is the War Room: 1 gp per day per guard and per horse, and the army disbands after one day without food. Order costs are materials, never labour.

### 5.3 Crafting limits

- **Ordinary items:** hirelings can make "anything that can be made with" the room's tool (Smithy: Smith's Tools; Workshop: the chosen artisan tools; Laboratory: Alchemist's Supplies), using the PHB rules: materials cost half the price, and the work takes (price ÷ 10) days. There's no price cap beyond the tool's list. The rules don't say whether extra hirelings speed things up.
- **Magic items:**
  - Common or Uncommon only, and the owner must be level 9 or higher. The cap never rises: no +2 or +3 weapons.
  - Each room is limited to one category list in DMG chapter 7: Smithy armaments, Workshop implements, Arcane Study arcana, Sacristy relics. The Artificer's Forge (Eberron) allows any Common or Uncommon DMG item.
  - Cost and time from chapter 7: Common 50 gp and 5 days, Uncommon 200 gp and 10 days; consumables cost half, except scrolls.
  - Hirelings craft alone. An item that lets its user cast spells must be crafted by the owner, with the hireling assisting and the spells prepared every day.
- **Scriptorium:** a Cleric or Wizard spell of level 3 or lower, at the PHB scroll cost and time. The owner doesn't need the spell.
- **Other caps:**
  - Teleportation Circle caster: Wizard spell of level 4 or lower, 8 at owner level 17+.
  - Laboratory and Greenhouse poisons: fixed lists.
  - Menagerie: mostly beasts, from a price table.
  - Reliquary talisman: components up to 1,000 gp.
  - Demiplane objects: up to 5 gp.

### 5.4 Staff and defenders

- Hirelings have no stats and can't be shared between bastions. Lost hirelings are replaced for free at the next turn. Moving them between rooms of one bastion isn't covered.
- Slots change with size: a Vast Pub gets +3 hirelings, a Vast Workshop +2, a Vast Garden +1, and a Barrack holds 12, or 25 when Vast.
- The Barrack recruits up to 4 defenders per order, for free.
- **Menagerie** (checked in the DMG module's description, 2026-11-27): space for four Large creatures; four Small or Medium creatures share one Large's space. A recruit order adds one creature in 7 days at its price. Prices follow challenge rating (CR 0 or 1/8 50 gp, 1/4 250, 1/2 500, 1 1,000, 2 2,000, 3 3,500); the DMG's own list of thirteen creatures matches that rule exactly. Creatures count as defenders unless the player opts out.
- **War Room:** lieutenants use the Veteran Warrior stat block, start at 2 and go up to 10, one per recruit order; they are hirelings, not defenders, and each takes one die off an attack. A soldier order has each lieutenant muster 100 Guards in 7 days, or 20 mounted on Riding Horses; upkeep 1 gp a day per guard and per horse; the army disbands without a leader or after a day unfed, and no new soldiers come while an army exists.
- dnd5e's own `dnd5e.actors24` (SRD 5.2) holds all the Menagerie's creatures, Guard, Warrior Veteran and Riding Horse, so none of this needs the Monster Manual.
- Attack: roll 6d6, and each 1 kills a defender. A stocked Armory turns the dice into d8s and is used up by the attack. Full walls remove 2 dice, and each War Room lieutenant removes 1. A Guest mercenary is an extra defender that needs no facility, and a Guest friendly monster means no losses in the next attack.

### 5.5 Other

- Craft and harvest block their facility while running; a Garden type change blocks all activity. A Vast Garden is two gardens, and can run two orders at once.
- Several benefits trigger on resting in the bastion. Charms (Arcane Study, Observatory, Sanctum and others) come after a Long Rest there. Workshop and Sacristy passives come after a Short Rest there. Sanctum and Demiplane give temporary HP after each Long Rest.
- What each core facility produces: Appendix A.

## 6. Design principles

1. **Native first.** Keep native fields as the source of truth, and mirror every module decision into them: paid flags, slot arrays, progress. The world stays playable if the module is disabled.
2. **Public API and hooks only.** Wrap the public `dnd5e.bastion` methods. Use the `dnd5e.*` hooks and core document hooks. Never patch private methods.
3. **Hook into completion, not into turns.** Results and payment react to an order completing in `advanceTurn`, which happens on day ticks too. Turn-level work (mode reset, events, upkeep, neglect) reacts to a turn boundary detected by the module itself.
4. **Veto, don't hide.** Block forbidden orders in `dnd5e.preUseActivity`, which covers every UI, instead of hiding buttons.
5. **One active GM does the work.** Every automatic side effect is gated on `game.user.isActiveGM`. Player requests use v14 `User#query` to `game.users.activeGM`, and the GM side re-validates everything.
6. **Every automation has a manual fallback and a GM override.**
7. **Few settings,** offered through two presets: "By the book" and "Light touch".

## 7. Data model

Module id: `immersive-bastions`. Every document carries `flags.immersive-bastions.schemaVersion`. Migrations run on the active GM's `ready`.

### 7.1 Bastion actor (one per bastion owner)

- A `group` actor named "<Character>'s Bastion". The owner is its only member, which allows native coin transfer to them. The owner gets Owner access. It uses a module-registered inventory-only sheet, set through `flags.core.sheetClass` at creation.
- Inventory: one unlimited-capacity container per room for items, plus a general container.
- **Purse:** the bastion actor's own currency. All bastion gold goes here, not into room containers, because native deduction can't reach container coins.
- Flags:
  - `ownerUuid`
  - `turn`: `{ index, lastTurnAt, mode: "undecided" | "orders" | "maintain", maintainRolled, gmOverride }`
  - `away`: `{ isAway, canCommunicate }`
  - `neglect`: `{ idleTurns }`
  - `ledger`: an object keyed by entry id, `{ facilityId, source: "order" | "upkeep" | "bribe" | "event", amount, status: "awaiting" | "locked" | "paid" | "waived" | "forfeited" | "refunded", payer, createdAt, resolvedAt }`. Resolved entries are archived after N turns.
  - `history`: per-turn log, capped; older turns go to the bastion's journal.
  - `turnLog`: the module's own operations for the last turn, used for revert (8.1).
- The character holds only a pointer: `flags.immersive-bastions.bastionActor`.
- Optional presence rule (setting, default off): while the owner is away, they get Observer access only.
- Things to verify: group-actor side effects with one member (group rest, travel UI) and Tidy's default sheets.

### 7.2 Facility flags (on the facility item)

- `roomContainerId`.
- `lockedBatch`: `{ items: [{uuid, quantity}], ledgerId, completedAt }` or null. Data only: the real items are created when it's paid.
- `awaitingPayment`: boolean.
- `mode`: Garden type, Pub drink, trainer, Theater stage.
- `slotTable`: optional per-facility override of the size-to-slot defaults (8.4).

### 7.3 Room binding (on a scene Region)

- `facilityUuid`. Rooms on one scene can belong to different characters, which covers combined bastions.
- `presets`: `{ [state]: { show, hide, overrides } }`, referencing placeables by a module tag flag rather than raw ids. Validated on load; missing placeables are reported.
- Captured placeables are filtered by the Region's `levels`, so other floors aren't included.
- `overlay`: `{ anchor, visibility }`; `storageAnchor`; `staffSpots`.

### 7.4 Staff

- **Hirelings** are individual `npc` actors (up to about 14 per character), so they can be named, seen and moved between rooms.
- **Defenders** default to one shared "Bastion Defender" actor per bastion, referenced once per defender in `defenders.value`. A defender can be promoted to an individual actor.
- The native slot arrays are the only record of assignment. Actor flags hold only `{ ownerUuid, role, status }`: `role` is `hireling`, `defender`, `lieutenant`, `creature` or `army`; `status` is unset, `departed` (dismissed, waiting for the GM's client to delete it) or `dead` (a creature lost in an attack, kept until dismissed).
- **Menagerie creatures** are individual actors copied from their compendium, in the Menagerie's defender slots; the module raises its `defenders.max` to 16 so dnd5e draws them all, and checks the space by size itself.
- **War Room:** lieutenants are individual actors (copies of Warrior Veteran) in its hireling slots; soldiers are one army actor (a copy of Guard), with `{ actorId, guards, horses }` in the War Room's `army` flag. An army counts only while its actor is that character's own.
- A Menagerie's or War Room's `recruit` flag holds what its running recruit order brings in, `{ kind: "creature", sourceUuid, name, size, cr } | { kind: "lieutenant" } | { kind: "soldiers", count, mounted }`, checked on every read.
- Considered and rejected: one shared actor for hirelings too, with names kept in flags per slot. The names would drift whenever the native sheet or Tidy edits the arrays.
- The bastion owner gets Owner access to their staff actors, so players can see them and change names and portraits.
- Picking a portrait through Foundry's file picker needs the "Use File Browser" permission, which players lack by default. Fallback: choose from a portrait folder the GM prepares (module setting).
- Everything lives in one collapsed folder per bastion.

## 8. Features

### 8.1 Turn engine

- **Turn boundary:** the module's own counter. The `advanceAllFacilities` wrapper increments `turn.index` when called with `turn: true`, and ignores repeats at the same world time. A direct `advanceTurn` call (Tidy's "complete order") is never a turn boundary.
- **Turn-level work at each boundary:** reset the mode, repair, events for Maintain, upkeep, neglect check, Armory un-stocking after attacks.
- **Mode per bastion and turn:**
  - Issuing any order sets Orders.
  - Choosing Maintain blocks new orders for that turn (enforced in `dnd5e.preUseActivity`) and rolls the event immediately, as the rules say.
  - If a turn ends while undecided, Maintain applies and rolls at the boundary (setting, default on).
  - An owner who is away and can't communicate is in Maintain.
  - Work in progress continues during Maintain (setting, default on).
- **Neglect:** count consecutive turns with no orders at all; any Maintain counts as an order (5.1). In practice the count only rises while the GM marks a character as out of commission (dead, captured, lost). Warn the GM and the owner two turns before abandonment.
- **Long time skips:** see "Playing through several weeks" below.
- **Mode-specific behaviour:**
  - Calendar mode: completions happen on day ticks. The GM button means "turn boundary". The module relabels it "Bastion turn" to avoid clashing with the Maintain order.
  - Manual mode: completions happen on the button press.
- **Turn Console** (GM, built): a window, not a gate, opened from a bar under dnd5e's turn button (or in its place when that is off) or `api.bastion.console()`. One row per character: the turn's mode and how it ends, presence, the neglect count and coming warning, unpaid entries and their total, rooms holding locked results, results still being delivered, and whether this turn's event is rolled. Per room, a forecast (`domain/forecast.ts`) that follows dnd5e's `advanceTurn` and the module's hold on unpaid rooms: waits for payment, repaired with its order paused, idle (a special room counts as Maintain), days left, or completes with its items, sale gold and what the results wait for. It refreshes at most once a second; its button runs dnd5e's `confirmAdvance`.
- **Revert last turn:** undoes the module's own changes from `turnLog` (delivered items still untouched, ledger entries, staff changes). It doesn't undo native progress.

#### Playing through several weeks (built)

- **Week plan:** a `weekPlan` flag on the bastion actor holds, per room, up to 20 queued orders and one repeating order, stored as `{ queue, repeat: [none or one] }` because Foundry merges objects on update but replaces arrays. Each entry keeps the activity id, the order, dnd5e's usage config cut down to costs, craft, trade and building (`domain/order-config.ts`, checked on every read), and a label. Unreadable entries are dropped and counted on the tab; at most 20 entries per room and 50 rooms are read.
- **Queueing:** the Bastion tab's Week plan section has a "Queue" button per order a room offers. It opens dnd5e's own order dialog through its class's `create`, relabelled "Queue order", not through `activity.use()`, which refuses while the same order runs or the room is shut down. The crafting limits check the result; nothing is issued or paid. Owners and the GM reorder, repeat and remove. A removed facility's queue goes with it.
- **The run** (active GM, one at a time, 1 to 60 weeks, from the console): each owner's availability for the whole run (at the bastion, in touch by magic, away, out of commission), applied to presence first; in manual mode the GM may also move the clock. A preview lists each owner's orders by week, their cost and what can pay (the purse only while away).
- **Each week:** free rooms replay their next queued order through `activity.use(config, { configure: false })`, so the turn, limit and payment hooks run; the run waits for each cost to be settled (`orderSettled` in the order hooks). Then the turn: manual mode calls `advanceAllFacilities(actor, { duration, summary: false, runWeek: true })` per character; calendar mode moves the clock the turn's days, waits for `dnd5e.preCreateTimePassedMessage` (dnd5e calls it at the end of its time passage), then ends the turn with duration 0. The `runWeek` marker makes back-to-back weeks at one world time count. Each week is added to dnd5e's `bastionTurns`. Deliveries are awaited (polling the pending records, 30 seconds at most). An owner without new orders is handled by the turn's end as on any turn, per the settings.
- **Stops:** where an order would wait for money (or the GM decides each cost), the GM chooses: try again, issue it waiting for payment, skip it this week, remove it from the plan, or stop. A failure stops the run with its error.
- **Summary:** one card per character, whispered to its owners and the GMs, a line per week (orders, results, gold paid, events, warnings). dnd5e's turn cards are held back during a run and its turn reminder is quieted; event cards still post. Weeks played stay played when a run stops or fails.
- **Time jumps made elsewhere:** a clock change of a turn or more outside a run, on the active GM's client, opens the run with floor(days / turn length) weeks, at most 60. Manual mode plays them without moving the clock again; calendar mode issues no orders and only ends each turn (Maintain, events, neglect).
- **Not built:** availability per week, pausing on every event, queued orders on ordinary turns, and revert last turn.

### 8.2 Payment and ledger

Settings:

- When to pay: on issue (default), on completion, or GM decides per order.
- Strict debt (default off).
- Players may edit costs (default off).

Which orders allow pay on completion:

| Order                          | Pay on completion allowed? | Cancel and refund                                                            |
| ------------------------------ | -------------------------- | ---------------------------------------------------------------------------- |
| Craft, harvest, priced recruit | Yes                        | Refund if cancelled before completion; clear `craft.item`                    |
| Build, enlarge                 | No: on issue or GM decides | Special enlarge is instant, so no refund; basic build or enlarge: GM decides |
| Trade purchase                 | No: on issue or GM decides | Refund before completion; clear `trade.pending`                              |
| Trade sale                     | Nothing to pay             | Cancelling restores livestock sold at issue time                             |

Flow:

- Order dialog: a subclass of `OrderUsageDialog`, swapped in from `dnd5e.preUseActivity`.
  - Shows the cost, a payer picker, and the payer's available funds with the balance afterwards.
  - Payers: the owner character's own coins and its bastion purse. Players can't pay from another player's character; that player gives them the money first. Paying from the party group actor is a setting, default off. The GM can pick any actor.
  - The module does its own deduction across several sources, in priority order.
- **While away** (setting, default on): costs come from the bastion's purse only, even when the owner is in touch by magic, and the owner can't deposit. A **Deposit** form on the Bastion tab moves coins from the character into the purse; the GM can always move coins.
- If nobody can afford it, the order can be issued as "awaiting payment": the room is occupied and progress is frozen (the `advanceTurn` wrapper skips it). Or it can be cancelled.
- Pay on completion: completion turns the items into a `lockedBatch`. The room refuses new orders until one of two things happens:
  - **Pay**, all or nothing.
  - **Forfeit**, after a confirmation.
- **Vetoes** in `dnd5e.preUseActivity` apply on every sheet: a room awaiting payment or holding locked results, Maintain mode, an absent owner, or a cap violation (8.5). Overwriting a running order with a different one needs a confirmation.
- **Mirroring:** a payment sets `system.costs.paid` on the card and `system.progress.paid` on the facility, the same writes native "Pay" makes. The native card's button group is replaced with "Pay via ledger", by wrapping `BastionOrderMessageData.prototype._prepareContext` or through `dnd5e.renderChatMessage`. If `progress.paid` flips from outside the module, the ledger reconciles.
- **GM-side validation:** every query handler re-checks ownership of the payer and the bastion, recomputes the cost from the order, and never trusts amounts sent by a client.
- The GM can waive, mark paid, edit the amount, or unlock.
- **War Room upkeep** (built): at every advance the module sees (daily in calendar mode, per turn in manual mode, each week of a run), each army is charged days × (guards + horses) gp as a ledger entry with source `upkeep`, paid at once from the bastion's purse, then the owner's coins (purse only while away). What can't be paid becomes a second open entry on a card whispered to the owners and GMs: Pay, Waive (keep the army) or Disband (GM). No debt carries over unasked. A repeat of the same advance from another module isn't charged twice.

### 8.3 Results delivery

- The `advanceTurn` wrapper records each completed order's results per facility. They're committed once the progress reset is saved; the calendar path saves in a later batch. Each commit is keyed by facility id and completion time, so nothing is delivered twice.
- Items go into the room's container, stacking with identical items. Gold goes into the bastion purse.
- The native `bastionTurn` card entries are marked claimed in `preCreateChatMessage`.
- Setting: deliver to the bastion (default), to the owner's inventory, or leave in chat (native behaviour).
- **Take and Send** are real moves (create on one actor, delete on the other), because dragging between actors copies. Gold moves natively from the purse to the owner.

### 8.4 Hirelings and defenders

- **Auto-staffing** (setting, default on): when a special facility is added, create hirelings up to its slots. Names come from a RollTable or a built-in list per language.
- **Slot table:** a GM-editable table of slot counts by facility and size, prefilled from the rules. Applied on enlarge, since the system doesn't update the slots itself.
- **Roster window** (built): one window per character, opened from a Staff button that replaces dnd5e's combined defender list on the Bastion tab, a button per character in the Turn Console, and `api.bastion.roster(characterUuid)`. Room by room: hirelings, lieutenants, the shared defender with its count, creatures, the army with its daily upkeep, and the module's staff with no room. Each hireling has a "Move to" list (rooms with a free slot, then swaps with the people of full rooms), and rows drag onto rooms. Never over a room's slots; lieutenants stay in the War Room and nobody else moves in; a room with more than 64 entries (a forged list) takes no part in moves. Both rooms of a move change in one update. The owner and the GM may move and dismiss, but not an owner who is away and out of touch or out of commission. Dismissing removes the exact entry; a GM's client deletes the module's own actor at once, a player's dismissal marks it `departed` and the active GM's client deletes it (only the module's staff of a character that user owns, owned exactly like the character, and in no room). The GM also changes an army's headcount. The window is built in code and refreshes at most once a second.
- **Recruit outcomes** (built for the Barrack, Menagerie and War Room):
  - Barrack: up to 4 defenders, capped by capacity.
  - Menagerie: "Recruit" opens dnd5e's own Compendium Browser in selection mode, locked to NPCs of CR 0 to 3 and size Tiny to Large, over every compendium it shows; a confirmation gives the price by CR and the space left. The choice goes in the `recruit` flag and the order is issued through `activity.use()` without dnd5e's dialog, with a one-time pass, so the vetoes, limits, ledger and payment run as for any order. At completion the active GM's client checks the source again (CR, size, space, and that the character's players can see its compendium) and copies the creature in. A full Menagerie leaves it without a room, with a warning.
  - War Room: auto-staffing gives 2 lieutenants instead of filling its 10 slots. "Recruit" asks for a lieutenant (free, up to 10) or soldiers on foot or mounted, with a count up to what the lieutenants muster; only what can be had now is offered. At completion a lieutenant joins its slots, or soldiers become the army.
  - Removing a Menagerie or War Room releases its creatures and lieutenants and disbands the army; a creature killed in an attack is marked dead.
  - Not built: Teleportation Circle (50/50 roll; the visiting caster stays 14 days) and Guildhall, a creature opting out of defending, queueing Menagerie and War Room recruits in the week plan (their Queue buttons are left out), and an army leaving on campaign.
- **Attacks** are resolved by the module: roll through the public `resolveAttack`, then pick and tag the victims itself and mark the card resolved. Dead staff are kept, marked dead. Afterwards it un-stocks the Armory and uses up a guest monster's protection. Guest mercenaries go into a facility-less bastion pool kept in flags.
- **Lost hirelings:** the room is out for one turn, and the hirelings are replaced at the next boundary.
- **Staff tokens** at the room's staff spots: off by default.

### 8.5 Crafting limits

- The order dialog subclass offers only valid choices for the room:
  - Rarity Common or Uncommon, and owner level 9+ for magic items.
  - The room's magic item category.
  - The room's tool list for ordinary items.
  - Cleric or Wizard spell of level 3 or lower for scrolls.
- Items that let their user cast spells are marked "you must craft this yourself".
- The same checks run as a veto in `dnd5e.preUseActivity` for items dropped from anywhere.
- The GM can switch the caps off for house rules.
- **Data sources:**
  - Magic item category (armament, arcana, implement, relic) uses three layers; the first match wins:
    1. A GM-editable override list.
    2. The DMG module, when installed: its "Arcana", "Armaments", "Implements" and "Relics" tables (4.6) list the items of each category; the module parses the `@UUID` links in their results.
    3. A fallback by item type: weapons, armour, shields and ammunition count as armaments; wands, rods, staffs and arcane focuses as arcana; holy symbols and druidic focuses as relics; other wondrous items as implements. Tune it against the DMG data. For an unknown item, the GM is asked once and the answer is saved in the override list.
  - Tool craft lists: dnd5e doesn't store them (`CONFIG.DND5E.crafting` only holds costs). Ship a mechanics-only mapping from tools to base items, GM-editable. Check whether the tools' "Craft" lists are in SRD 5.2.
  - Spell lists: dnd5e's `SpellListRegistry` answers which class lists a spell is on (`forSpell`, `forType("class", "wizard")`), provided the world has the class spell lists installed.

### 8.6 Non-item outcomes

Recipes are keyed by `system.type.subtype` and order, with the identifier as a fallback for setting-book facilities, plus a GM mapping.

| Recipe         | Facilities                                                                                                                            | Behaviour                                                                                                                                                                    |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lore           | Library, Archive, Pub, Trophy Room                                                                                                    | The question is captured at order time. A journal page is created in the bastion's journal with status "awaiting GM", plus a GM to-do. The player is notified when answered. |
| Benefit        | Training Area, Meditation Chamber (Fortify Self), Theater, Pub drink                                                                  | An Active Effect with dnd5e/v14 expiry events. Verify automatic expiry in v14.                                                                                               |
| Rest-triggered | Charms (Arcane Study, Observatory, Sanctum, Sanctuary, Reliquary), Workshop and Sacristy passives, Sanctum and Demiplane temporary HP | `dnd5e.restCompleted` while the owner isn't away. Grants the charm or temporary HP. Check the DMG module's facility items for existing activities first.                     |
| Gold table     | Gaming Hall                                                                                                                           | Rolled automatically; gold goes into the purse.                                                                                                                              |
| Service        | Teleportation Circle, Guildhall                                                                                                       | A GM to-do with a timer.                                                                                                                                                     |
| Mode or cycle  | Garden (switched by the native `change` order, applied on completion), Pub drink, Training Area trainer, Theater stages               | Modes in the room window                                                                                                                                                     |

- Meditation Chamber "Inner Peace" (roll the next event twice) is handled in 8.7.
- Two orders at once (Vast Garden) is unsupported in v1, and documented.

### 8.7 Events

- Roll when Maintain is chosen, per character. Table source: the DMG module's table by UUID, or a RollTable the GM picks, or off.
- Recipes (applied after confirmation, batched in the Turn Console):
  - Attack (8.4)
  - Lost Hirelings
  - Criminal Hireling: bribe of 1d6 x 100 gp through the ledger; otherwise the room is out for a turn.
  - Guest
  - Treasure
  - Extraordinary Opportunity: 500 gp and a reroll.
  - Friendly Visitors
  - Refugees
  - Request for Aid
- Anything else becomes a GM to-do linking the result.
- Results are matched by table-result id, with a GM-editable fallback mapping.
- Inner Peace rolls twice and lets the owner choose.
- Events are de-duplicated per bastion and turn, so a roll by Tidy or the GM isn't doubled.
- Later: setting-book events, the Haunted rules.

### 8.8 Map integration

- **Binding tool** (GM): a scene-control button. Pick or draw a Region, then pick a facility. A facility can be bound on several scenes.
- **Overlay first:** a bound room works with the progress overlay alone, without any presets. The overlay shows:
  - an icon for the order type, not colour alone;
  - progress and days left;
  - payment and lock status;
  - details on hover; clicking opens the room window.
- **Room states:** unbuilt, building, idle, working (craft, harvest, trade, recruit, research, empower), awaiting payment, locked results, disabled, unstaffed. Fallback order: `working:craft`, then `working`, then `idle`.
- **Presets (optional):**
  - Capture a state from the current arrangement in the room, filtered by level.
  - "Copy preset to other rooms" reduces setup.
  - Applied to every bound scene at once with `foundry.documents.modifyBatch`.
  - Check whether module updates land in the GM's canvas undo history.
- **Storage access:** a tile or token in the room opens the room's container.

### 8.9 Windows

- **Bastion window,** per character. Tabs:
  - Overview: turn mode, away toggle, alerts.
  - Rooms: state, order, progress, storage, staff.
  - Orders.
  - Staff (the roster).
  - Ledger.
  - History.
- **Room window;** **GM Turn Console;** **GM To-do list.**
- ApplicationV2 with Handlebars, styled like dnd5e, light and dark, keyboard-accessible, labelled for screen readers. Everything the overlay shows is also in the windows.
- Tidy 5e: add an entry point, and don't duplicate its group-sheet table.

### 8.10 Lifecycle

- **Removing or replacing a facility** (`preDeleteItem`):
  - Move its container's contents to general storage; never delete items.
  - Release or reassign its staff.
  - Settle its ledger entries and locked batch (refund, forfeit or keep, as the GM chooses).
  - Mark its map bindings orphaned, keeping their presets, with an option to hand the room over to the replacement facility.
- **Deleting a character:** archive its bastion actor and folder instead of deleting them.
- **Deleting a staff actor:** remove its dangling UUIDs from slots.
- **Duplicating or importing a character:** detect pointers to another character's bastion and offer to create a new bastion or re-link.
- **Adoption wizard** for running campaigns:
  - import unpaid native order cards into the ledger;
  - link existing defender and hireling actors;
  - optionally move bastion items out of character inventories.
- **Uninstall:** native paid flags and slots are already mirrored, so the world stays playable. Document what remains: the bastion actors and journal pages.

### 8.11 Integration matrix

| Module        | Risk                                                                                                                                                                                                                                       | Handling                                                                                                                                                                                                                                                                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tidy 5e       | Its group advance takes a one-time Maintain selection, which isn't stored. For those characters it posts a chat line, rolls the DMG events table, and skips advancing them, so their work pauses. Its "complete order" calls `advanceTurn` | Setting "Follow Tidy's Maintain" (default on when Tidy is active): detect its event roll for the character, mark the turn as Maintain, and apply our event effects to Tidy's result instead of rolling again. Work pauses that turn, as Tidy intends. Propose a small hook upstream to replace the detection. The completion wrapper covers "complete order" |
| Calendaria    | Replaces `confirmAdvance`; turn on each day change                                                                                                                                                                                         | Wrap the instance after Calendaria; test both load orders; per-day turns are de-duplicated by world time                                                                                                                                                                                                                                                     |
| Indy Ventures | Replaces `advanceAllBastions`; processes turn cards                                                                                                                                                                                        | Detect it; defer card processing for venture facilities                                                                                                                                                                                                                                                                                                      |
| Tim's QoL     | Advances Barracks and Storehouse                                                                                                                                                                                                           | Detect it; warn about double-advancing                                                                                                                                                                                                                                                                                                                       |
| DMG module    | Facility items, events table                                                                                                                                                                                                               | Use if present; fall back otherwise (8.12)                                                                                                                                                                                                                                                                                                                   |

### 8.12 Without the DMG module

dnd5e ships no facility items. Offer a facility-skeleton generator: subtype, orders, sizes and slot counts, with no rules text. The GM writes their own descriptions.

The local development Foundry (`~/foundry/data`) has dnd5e but not the DMG module. Install the DMG module there (the owner's purchase allows it) to build and check the DMG-based features. Automated tests stay on mechanics-only fixtures.

## 9. Permissions and GM transport

- Players manage their own bastion through the active GM's client: they issue orders, pay, deposit, take goods out of storage, choose Maintain and set their presence, and the GM's client does the writing (payments on the GM's client, 2026-11-28; see docs/PLAN-GM-PAYMENTS.md until it is folded in).
- Players are Observers of their bastion actor: they see its purse, storage and ledger, and change them only by asking. Their character and its facilities stay theirs (Owner).
- Requests travel through Foundry's `User#query` to the active GM (`gm-request.ts`, `gm-handlers.ts`). The server names the asking user; each action checks it, runs one request at a time per bastion, and answers a result or a refusal code. Web Locks pick one leading tab per GM user. With no GM online, costly orders, paying, Deposit, Take, Maintain and presence are refused with a message; free orders still work. There's no offline queue.
- The GM's client prices every order by dnd5e's rules (craft cost, size table, livestock worth, the Menagerie's price by CR), fixes the card and the room to those numbers, and keeps a record of each running order on the bastion actor. Before each advance and at the GM's login it compares the rooms with those records; an order it never recorded, or one changed since, is held until a GM accepts or resets it.
- Players can see their staff, rename them and change portraits (7.4). Moving and dismissing staff stay on the owner's client, since they change only the owner's own facilities; the GM's client deletes a dismissed actor after its checks.
- Room binding and presets are GM-only in v1.
- **Known limits:** a player can still edit their own character's coins and a facility's progress, as without the module. Two browsers logged in as the same GM, or two tabs on a table served over plain http (no Web Locks), can answer one request twice. A week plan, kept on the character, can still be edited by its owner while the GM's run takes an order from it. A week that fails after its turn played isn't in the summary card. An army larger than its lieutenants could muster after some are dismissed is kept; the rules check the cap at muster.

## 10. Settings

Presets set everything at once, and each setting can still be changed individually afterwards:

| Setting                         | By the book      | Light touch       |
| ------------------------------- | ---------------- | ----------------- |
| When to pay                     | On issue         | GM decides        |
| Strict debt                     | On               | Off               |
| Players may edit costs          | Off              | Off               |
| Crafting caps                   | On               | On                |
| Auto-Maintain when undecided    | On, rolls events | On, no event roll |
| Orders continue during Maintain | Yes              | Yes               |
| Confirm event effects           | Yes              | Yes               |
| Neglect                         | On               | Off               |
| Delivery                        | Bastion storage  | Bastion storage   |
| Presence rule for storage       | On               | Off               |
| Auto-staffing                   | On               | On                |

Plus: name source, portrait folder, overlay visibility, history length, event table source, follow Tidy's Maintain, pay from the party group (off).

## 11. Testing

- Pure rules logic (turn mode, boundaries, ledger, payment rules, crafting caps, recipes, attack dice) lives in framework-free modules, unit-tested with Vitest. Target 80%+ coverage.
- In-Foundry tests use the Playwright harness the sibling modules (ModularSound, ModularAV, Stagehand) already use, with in-page integration tests. Not Quench: its last release is verified for Foundry 13 only.
- Fixtures: schema-valid facility items for all 29 subtypes, mechanics only.
- Critical end-to-end flows:
  - issue and pay;
  - completion in both modes;
  - delivery;
  - locked batch;
  - facility removal;
  - room state change.
- End-to-end tests run only locally, against the licensed Foundry install the sibling modules already use (`~/foundry/data`), with a test world of this module's own and the same kind of scripts as ModularAV (`scripts/foundry`). Public CI runs lint and unit tests only, because Foundry needs a licence. The licence stays in Foundry's own `Config/license.json` and never enters this repo.

## 12. Milestones

Each milestone ships on its own.

- **M0, scaffold:** `module.json` (v14, dnd5e 6.1), build, lint, Vitest, Playwright harness from the sibling modules, language files, schema version and migration runner.
- **M1, plumbing, payment and delivery:**
  - completion wrapper and turn counter;
  - bastion actor with purse and room containers;
  - ledger and payment rules;
  - order dialog subclass with rarity, level and spell-level caps;
  - vetoes;
  - native mirroring;
  - delivery;
  - facility removal.
- **M2, turn engine and events:** Maintain and away, neglect, playing through several weeks, Turn Console with dry-run, revert last turn, event recipes, Tidy and Calendaria integration.
- **M3, map basics:** binding, overlay, storage access from the map.
- **M4, staff:** auto-staffing, slot table, roster, shared defenders, recruit outcomes, attack resolution.
- **M5, room state presets.**
- **M6, outcomes and full caps:** lore, benefits, rest triggers, modes; category and tool-list caps.
- **M7:** adoption wizard, facility-skeleton generator, setting-book facilities and events, Haunted.
- **Later (nice to have):** a party-owned bastion.

## 13. Decisions and open questions

Decided with the owner on 2026-11-27:

1. A party-owned bastion is a nice-to-have for later. In v1, the party's shared location is a combined bastion through the map.
2. Players pay only from their own character and its bastion purse.
3. Long time skips are played week by week (8.1): orders for owners who can give them, Maintain and events for the rest.
4. Tidy: follow its Maintain selection, as an option (8.11).
5. Magic item categories: override list, then DMG tables, then a fallback by item type (8.5).
6. Players see their staff, and can rename them and change portraits.
7. End-to-end tests run on the local licensed Foundry; public CI runs without Foundry (11).

8. (Owner, 2026-11-27) Install the DMG module in the local Foundry; this project gets its own Foundry data folder and port so it can run alongside the other projects.

Decided by Claude while the owner was away (2026-11-27), open to revision:

9. libWrapper is not a required dependency, since new dependencies need the owner's approval. The module wraps the few `dnd5e.bastion` methods itself with a small chain-preserving wrapper, and uses libWrapper when it's active.
10. The workspace copies Modular Sound's tooling (the newest copy of Modular A/V's): pnpm workspace, TypeScript, Vite, Vitest, ESLint, Prettier, Playwright, Changesets, at the same versions. One module package, `packages/core`, with Foundry id `immersive-bastions`. No `api` package until a second module exists.

Decided with the owner for playing through weeks (M2 part 2, 2026-11-27):

11. While away, an owner pays from the bastion's purse only (setting, on by default), even when in touch by magic, and can't deposit; the GM can always move coins.
12. The owner or the GM enters the week plan through dnd5e's own order dialog. A room runs its one-off orders in turn, then at most one repeating order. Queues are used only by "Play through weeks" for now.
13. One availability per owner for a whole run. In manual mode the clock moves only when the GM ticks "Also move the game clock"; in calendar mode it always moves.
14. During a run, events are collected for the end and the run stops only for real decisions; an order nobody can pay for stops it and asks. One summary card per character replaces dnd5e's turn cards; event cards still post. Weeks played stay played; there's no resume.
15. The longest run is 60 weeks, a fixed number not tied to any calendar's year.
16. The Turn Console opens from a bar under dnd5e's turn button and `api.bastion.console()`; "Play through weeks" opens from the console.
17. A clock jump of a turn or more outside a run offers to play the missed weeks.
18. The size budget is 200 kB during development. Shrinking the bundle (minifying while keeping class names, which Foundry builds hook names from, and loading windows on demand) is a separate later step.
19. Not in this round: revert last turn, Tidy and Calendaria integration, events with choices, queued orders on ordinary turns, availability per week.

Decided with the owner for the roster and recruits (M4 part 3, 2026-11-27):

20. The roster is a separate window per character, opened from the Bastion tab, the Turn Console and the api; it becomes the Staff tab of the later Bastion window.
21. Staff move by a "Move to" list on each person and by drag and drop.
22. The owner and the GM move and dismiss staff, except an owner who is away and out of touch; moves never wait for orders or runs, since dnd5e never counts hirelings.
23. Never over a room's slots; a full room offers a swap.
24. Menagerie creatures are picked in dnd5e's Compendium Browser, from any source it shows, and priced by challenge rating; the GM's own creatures go in a world compendium.
25. The Menagerie's space goes by size, with its defender slots raised to 16.
26. War Room lieutenants are individual Warrior Veteran actors; soldiers are one Guard actor with a headcount.
27. Upkeep is charged into the ledger at every advance, purse first; a shortfall asks the GM to disband or keep the army.
28. The roster replaces dnd5e's combined defender list.
29. The size budget is 225 kB for this step (the roster window took the bundle from 162 to 183 kB); shrinking stays a separate step.

Still open:

- Are the tools' "Craft" lists in SRD 5.2?
- The design of a party-owned bastion, when it's picked up.

## 14. Risks

- dnd5e may change the signatures of the wrapped methods or the chat message models. Pin a tested version range, and run a self-check at startup that disables affected features with a warning.
- Load-order fights with modules that replace methods on the `dnd5e.bastion` instance.
- The DMG module's ids (events table, items) may change; keep fallbacks.
- Camp may grow into this space.
- Setup effort for presets; the overlay-only default keeps it optional.

## 15. Appendix A: core special facilities and what they produce

Summarised from the 2024 DMG. "Benefit" means a temporary effect on a character.

| Facility             | Lvl | Orders   | Produces                                                                                                        |
| -------------------- | --- | -------- | --------------------------------------------------------------------------------------------------------------- |
| Arcane Study         | 5   | Craft    | Arcane focus, book (10 gp), arcana magic items (Common/Uncommon, 9+); Identify charm after a long rest          |
| Archive              | 13  | Research | Lore (Legend Lore style); reference books (passive)                                                             |
| Armory               | 5   | Trade    | Stock for defenders: 100 gp + 100 per defender (halved with a Smithy); d8 instead of d6; used up by an attack   |
| Barrack              | 5   | Recruit  | Up to 4 defenders per order, free; capacity 12 or 25                                                            |
| Demiplane            | 17  | Empower  | Temporary HP after long rests; fabricate objects up to 5 gp                                                     |
| Gaming Hall          | 9   | Trade    | Gold from a d100 table after 7 days                                                                             |
| Garden               | 5   | Harvest  | By type: decorative goods, rations, healer's kits or a potion, antitoxin or poison; 21-day type change          |
| Greenhouse           | 9   | Harvest  | Greater healing potion or one of four poisons; daily restoration fruit                                          |
| Guildhall            | 17  | Recruit  | Guild assignments: items, gold or services                                                                      |
| Laboratory           | 9   | Craft    | Alchemist's supplies items; three poisons (half price)                                                          |
| Library              | 5   | Research | Lore: up to three facts                                                                                         |
| Meditation Chamber   | 13  | Empower  | Inner Peace (event rolled twice) or Fortify Self (advantage on two saves for 7 days; owner must stay)           |
| Menagerie            | 13  | Recruit  | Creatures from a price table; count as defenders                                                                |
| Observatory          | 13  | Empower  | 50% chance of a charm; Contact Other Plane charm                                                                |
| Pub                  | 13  | Research | Information gathering; magical drink on tap (24 hours)                                                          |
| Reliquary            | 13  | Harvest  | Talisman replacing components up to 1,000 gp; Greater Restoration charm                                         |
| Sacristy             | 9   | Craft    | Holy water (up to 500 gp extra), relic magic items; spell slot refresh after a short rest                       |
| Sanctuary            | 5   | Craft    | Sacred focus (free); Healing Word charm                                                                         |
| Sanctum              | 17  | Empower  | Temporary HP after long rests; Heal charm                                                                       |
| Scriptorium          | 9   | Craft    | Book replicas, spell scrolls (Cleric/Wizard, level 3 or lower), paperwork (1 gp per copy)                       |
| Smithy               | 5   | Craft    | Smith's Tools items; armament magic items (Common/Uncommon, 9+)                                                 |
| Stable               | 9   | Trade    | Buy and sell animals (sale premium 20 to 100%)                                                                  |
| Storehouse           | 5   | Trade    | Buy goods (500 to 5,000 gp limit by level), sell at a 10 to 100% premium                                        |
| Teleportation Circle | 9   | Recruit  | Visiting caster (50%) who casts one Wizard spell (level 4, or 8 at 17+) within 14 days                          |
| Theater              | 9   | Empower  | 14-day rehearsal, then Theater dice for contributors                                                            |
| Training Area        | 9   | Empower  | 7-day benefit from one of five trainer types                                                                    |
| Trophy Room          | 9   | Research | Lore, or a 50% chance of a Common implement magic item                                                          |
| War Room             | 17  | Recruit  | Lieutenants (Veteran Warriors) and soldiers (Guards), 1 gp per day upkeep per guard and horse                   |
| Workshop             | 5   | Craft    | Items from the chosen tools; implement magic items (Common/Uncommon, 9+); Heroic Inspiration after a short rest |

## Appendix B: Bastion Events table result ids (DMG module 3.0.0)

Ids and ranges only; the text stays in the DMG module.

| Range  | Result id          | Event                     |
| ------ | ------------------ | ------------------------- |
| 1-50   | `8eXXiniTpOA0dhE0` | All is well               |
| 51-55  | `RbfXBaEb7ttisG9J` | Attack                    |
| 56-58  | `qmWPv5JiAyAuuF4p` | Criminal hireling         |
| 59-63  | `iMVQIjdVhzmHuGUn` | Extraordinary opportunity |
| 64-72  | `9EJ250iFGgJyQLUA` | Friendly visitors         |
| 73-76  | `pwHbkND92UL50Pws` | Guest                     |
| 77-79  | `zFIGkhzzUt42WHt4` | Lost hirelings            |
| 80-83  | `1Er6BFvpr8WKuj16` | Magical discovery         |
| 84-91  | `MFiSNlGoQ1Q0hdba` | Refugees                  |
| 92-98  | `XxwxOAbEy08rpTdy` | Request for aid           |
| 99-100 | `cortaVJmhSc3EiHv` | Treasure                  |

## 16. Changes

### Draft 4

- What the installed DMG module contains (4.6, Appendix B): the category tables exist, charms aren't modelled, facilities carry subtypes and slot counts.
- Decisions 8 to 10 (13): own Foundry install, no hard libWrapper dependency, Modular Sound's tooling.

### Draft 3

- Recorded the owner's decisions (13).
- Neglect: quoted the rule; any Maintain counts as an order, so travel doesn't cost the hirelings (5.1, 8.1).
- Replaced the long-skip rule with a week-by-week playthrough (8.1).
- Payers limited to the player's own character and purse (8.2).
- Staff permissions and portraits (7.4, 9).
- Crafting data sources: three layers for magic item categories, the tool mapping, the spell list registry (8.5).
- Tidy integration based on its actual code: the Maintain selection isn't stored, so it's detected (8.11).
- Testing on the local licensed Foundry install; public CI without Foundry (11).

### Draft 2 (after the review)

- Results and payment now react to order completion instead of turns, because in calendar mode orders complete on day ticks (review finding 1).
- The module keeps its own turn counter, because several common setups never update `bastionTurns` (finding 2).
- Pay buttons: the native data is mirrored and the card is replaced at the data-model level, instead of hiding buttons from `renderChatMessageHTML` (finding 3).
- Orders are vetoed in `dnd5e.preUseActivity`, which covers every sheet (finding 4).
- Pay on completion is limited to orders that produce items; cancel and refund rules are defined per order type (finding 5).
- New lifecycle section: facility removal, character and staff deletion, duplicates, adoption, uninstall (findings 6 and 26).
- Explicit integration matrix for Tidy, Calendaria, Indy Ventures and Tim's QoL (finding 7).
- Bastion gold lives in a purse on the bastion actor; the module deducts from several sources itself (finding 8).
- The storage actor became a `group` "bastion actor" with an inventory-only sheet and real Take/Send moves (finding 9).
- Ledger, history and turn state moved from the character to the bastion actor; the ledger is keyed by id; added schema version and migrations (finding 10).
- Players can't edit costs by default, and GM handlers re-validate requests (finding 11).
- GM transport uses `User#query` and `isActiveGM`; no offline queue (finding 12).
- Added a slot table by size; hireling actors stay individual, defenders shared (finding 13).
- The module resolves attacks itself, un-stocks the Armory, and handles guests (finding 14).
- Uses the existing activity hooks and an `OrderUsageDialog` subclass (finding 15).
- Rest-triggered benefits; Inner Peace moved to events (finding 16).
- Neglect rule (finding 17).
- Events roll when Maintain is chosen; more event recipes (finding 18).
- Presets: level filtering, tagged placeables, copy preset, immediate apply, overlay-only by default (finding 19).
- Recipes keyed by facility subtype (finding 20).
- Idempotent delivery committed after the progress save (finding 21).
- Long time skips (finding 22).
- Dry-run and revert of the last turn (finding 23).
- Testing uses the sibling modules' Playwright harness, not Quench; fixtures for all 29 subtypes; CI licence question (finding 24).
- Facility-skeleton generator for worlds without the DMG module (finding 25).
- Staff assignment derived from the native slots only (finding 27).
- The roster replaces the buggy native defender list (finding 28).
- Accessibility and localization (finding 29).
- Settings presets and batched confirmations (finding 30).
- One folder per bastion; staff tokens off by default (finding 31).
- The native calendar-mode button is relabelled (finding 32).
- Two orders at once documented as unsupported (finding 33).
- Versions updated (finding 34).
- Active Effects use expiry events (finding 35).
- Garden uses the native `change` order (finding 36).
- Added crafting caps (5.3, 8.5), wages and upkeep (5.2), and a rules-checked Appendix A.

## 17. Progress

Updated as each step lands. Branch names are local; nothing is pushed.

| Date       | Step                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Branch        | State |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ----- |
| 2026-11-27 | Plan approved; own Foundry (`~/foundry/data-bastions`, port 30200) with dnd5e 6.1.2 and the DMG module                                                                                                                                                                                                                                                                                                                                                                                                                                        | `main`        | Done  |
| 2026-11-27 | M0: workspace from Modular Sound, `pnpm verify`, own test world, end-to-end smoke test for GM, Assistant and player                                                                                                                                                                                                                                                                                                                                                                                                                           | `setup`       | Done  |
| 2026-11-27 | M1: payments, ledger, delivery to room storage, crafting limits, turn counter; end-to-end tests in the real world                                                                                                                                                                                                                                                                                                                                                                                                                             | `setup`       | Done  |
| 2026-11-27 | Review round of M1 (code and security reviews): results saved before delivery and resumed at startup, safer payments, forfeit only for locked results, compendium items readable by the caps, rooms repaired at startup, role checks, escaping in notifications; entry budget raised to 64 kB (unminified build)                                                                                                                                                                                                                              | `setup`       | Done  |
| 2026-11-27 | M2, part 1: Orders and Maintain turns, absence and out of commission, neglect warnings, Bastion Events rolled from the DMG table (or a d100) with attack, lost hirelings, gold events, guests, treasure and bribes applied; a turn panel on dnd5e's Bastion tab; `api.bastion` actions for macros. Still open in M2: playing through several weeks, the Turn Console with dry-run, revert, Tidy and Calendaria integration, the events that need the owner's choice                                                                           | `turns`       | Done  |
| 2026-11-27 | Review round of M2 part 1: a turn is any real advance (manual mode no longer sticks), GM-only truth in a world setting (turn count, event rolled, out of commission, walls), events requested by players checked on the GM's client, one event per turn, bribes no longer unfreeze rooms, events never lost to an unusual table, neglect whispered                                                                                                                                                                                            | `turns`       | Done  |
| 2026-11-27 | M3 basics: a region's configuration links it to a facility; labels on the map show each room's status, order and days left, coloured with a symbol; clicking a label opens the room's storage; `api.bastion.rooms(sceneUuid)`; visibility setting. Presets (M5) not started                                                                                                                                                                                                                                                                   | `turns`       | Done  |
| 2026-11-27 | Review round of M3 and the turn fixes: labels above every interaction layer, left-click to open storage (owner or GM only), hidden regions stay hidden, rooms() returns only what the user may see, narrower redraws, GM-state writes queued, neglect count and abandonment kept by the GM and cleared on return; a user README                                                                                                                                                                                                               | `turns`       | Done  |
| 2026-11-27 | M4 part 1: special facilities get hireling actors up to their slots (setting); a Barrack's recruit order adds up to four defenders, entries for one shared defender actor per bastion. Still open: roster window, slot table on enlarge, Menagerie/War Room/Teleportation Circle recruits, attack victims tagged                                                                                                                                                                                                                              | `staff`       | Done  |
| 2026-11-27 | Review round of M4 part 1: staffing and recruiting run one at a time per facility and record each hireling at once; slot counts capped at 12; recruit orders committed by the active GM only, never twice. Still open: removing staff when a facility is deleted, staff ownership following the character                                                                                                                                                                                                                                     | `staff`       | Done  |
| 2026-11-27 | M4 part 2: deleting a facility keeps its goods (moved to general storage, container removed) and releases the hirelings the module hired for it; staff ownership follows the character                                                                                                                                                                                                                                                                                                                                                        | `staff-care`  | Done  |
| 2026-11-27 | Review of M4 part 2: approved; ownership sync no longer stops at one failure. Still open: a delivery racing a facility's deletion (share one queue), orders still pending on a deleted facility (deliver or refund them first)                                                                                                                                                                                                                                                                                                                | `staff-care`  | Done  |
| 2026-11-27 | The two open items of facility removal: deletion runs in the character's delivery queue; results the facility still held go to general storage when owed nothing or paid, unpaid locked results are forfeited and a frozen order refunded, with a warning to the GM                                                                                                                                                                                                                                                                           | `staff-care`  | Done  |
| 2026-11-27 | The overnight report and the map screenshot moved into docs/; CLAUDE.md status brought up to date; `main` fast-forwarded to `staff-care` with the owner's OK                                                                                                                                                                                                                                                                                                                                                                                  | `main`        | Done  |
| 2026-11-27 | M2 part 2, step 1 (8.1, 8.2): an owner who is away pays from the bastion's purse only (setting, on by default), with a clearer message when the purse falls short; a Deposit form on the Bastion tab moves coins into the purse, refused while away except for the GM                                                                                                                                                                                                                                                                         | `weeks`       | Done  |
| 2026-11-27 | M2 part 2, step 2 (8.1, 8.2): the GM's Turn Console, a window that shows what the next turn will do for each character and room (pure forecast in `domain/forecast.ts`, following dnd5e's `advanceTurn` and the module's hold on unpaid rooms); a button under dnd5e's turn button and `api.bastion.console()`; it refreshes at most once a second and advances the turn with dnd5e's own call. The size budget went to 150 kB (decision 12)                                                                                                  | `weeks`       | Done  |
| 2026-11-27 | M2 part 2, step 3 (8.1, 8.2): week plans. A `weekPlan` flag on the bastion actor holds, per room, queued orders and one repeating order (`domain/week-plan.ts`), each with dnd5e's usage config checked on every read (`domain/order-config.ts`). "Queue" on the Bastion tab opens dnd5e's own order dialog, relabelled, and saves its result after the crafting limits; owners and the GM reorder, repeat and remove. A removed facility's queue goes with it                                                                                | `weeks`       | Done  |
| 2026-11-27 | M2 part 2, step 4 (8.1, 8.2): play through weeks. From the Turn Console, the GM plays 1 to 60 turns: per week, free rooms replay their next queued order through `activity.use()`, the turn ends as dnd5e's advance (manual) or after the clock moves and dnd5e's daily progress finishes (calendar), and deliveries are awaited. A preview shows orders by week and any shortfall; an order that would wait for money stops the run with five choices. One summary card per character replaces dnd5e's turn cards. Size budget 200 kB        | `weeks`       | Done  |
| 2026-11-27 | M2 part 2, step 5 (8.1, 8.2): time jumps. A clock change of a turn or more outside a run, on the active GM's client, opens "Play through weeks" with the missed weeks filled in; manual mode plays them without moving the clock again, calendar mode plays only the turns' ends                                                                                                                                                                                                                                                              | `weeks`       | Done  |
| 2026-11-27 | Review round of M2 part 2 (code and security reviews, neither with critical or high findings): Back after missed weeks forgets the jump; summary counts costs that become paid; no stray rejection from a failed clock; Deposit writes the purse from a fresh read; empty runs refused; only the GM's event cards with known kinds count; replays must match the room's order; stored plans read with limits. Fresh clone: install and verify pass                                                                                            | `weeks`       | Done  |
| 2026-11-27 | M4 part 3, plan: the roster and the Menagerie and War Room recruits, nine choices answered by the owner (13, items 20 to 29)                                                                                                                                                                                                                                                                                                                                                                                                                  | `roster`      | Done  |
| 2026-11-27 | M4 part 3, steps 1 to 3 (8.4): the rules for moves, swaps, Menagerie space and War Room troops (`domain/roster.ts`, `menagerie.ts`, `war-room.ts`, `recruit.ts`); moves, swaps and dismissals with the GM's client deleting dismissed staff (`foundry/roster.ts`); the roster window, its Staff buttons and `api.bastion.roster`. Size budget 225 kB                                                                                                                                                                                          | `roster`      | Done  |
| 2026-11-27 | M4 part 3, steps 4 to 6 (8.2, 8.4): Menagerie recruits through dnd5e's Compendium Browser, priced by CR, space by size; War Room lieutenants and one army with a headcount, lieutenants in attacks; upkeep charged at every advance, purse first, with a card for what can't be paid. End-to-end tests for the roster, both recruits and upkeep                                                                                                                                                                                               | `roster`      | Done  |
| 2026-11-27 | Review round of M4 part 3 (code and security reviews, neither with critical or high findings): armies count only when their actor is the character's own; failed upkeep payments go on a card; lieutenants join the current slots; repeated dismissals reach the GM; the recruit pass is used once, one picker per double click, refused orders clear their choice; the dead leave their rooms first; flooded slot lists are bounded; the GM deletes only staff owned like the character; creatures only from compendiums the players can see | `roster`      | Done  |
| 2026-11-28 | Payments on the GM's client, plan (docs/PLAN-GM-PAYMENTS.md): eight choices answered by the owner (User#query, players Observers of the bastion actor, week plan on the character, staff left as is, refuse with no GM online, the rules set costs and days, compare running orders with the GM's records before each advance, running orders accepted at upgrade)                                                                                                                                                                            | `gm-payments` | Done  |
