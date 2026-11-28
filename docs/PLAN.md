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

- Orders go through the Order activity (`module/documents/activity/order.mjs`) and `OrderUsageDialog` (exported as `dnd5e.applications.activity.OrderUsageDialog`). The dialog computes days and gold from the size table, the item's craft cost, the trade value and livestock prices. Players can edit the values: gold and days are plain number fields for every user, prefilled from the rules (checked 2026-11-27). Livestock prices come from a protected method of the dialog: each creature's `attributes.price.valueInGP`, added and rounded down. "Fully Stock" has no rule ("input the required cost").
- `activity.use()` runs on the issuing user's client: it creates the order card, authored by that user, and updates the facility. Hooks see a copy of the facility from before the order. The gold is never stored on the facility; the days become `progress.max`.
- The craft slot accepts any item. Nothing checks the tool list, rarity, item category, owner level or spell level.
- Spell scroll cost and time come from `CONFIG.DND5E.crafting.scrolls`.
- `canUse` blocks an order only if the same order is already running (progress above 0, or paid) or the facility is disabled. A different order silently overwrites the running one. So does the same order while it's still unpaid at 0 progress.
- Enlarging a special facility takes effect immediately (0 days). Livestock sold through a trade order are removed when the order is issued.
- Activity hooks exist and cover every UI: `dnd5e.preUseActivity` (returning `false` cancels; it also passes the dialog class), `dnd5e.postUseActivity`, `dnd5e.preCreateUsageMessage`.

### 4.3 Payment

- The `bastionOrder` chat card shows gold "Unpaid" with "Pay automatically" and "Mark as paid". Paying sets `system.costs.paid` on the card and `system.progress.paid` on the facility.
- If the actor can't afford it, an error appears and nothing is recorded. Native deduction only takes the actor's own coins, not coins held in its containers (`currency-manager.mjs`).
- Progress ignores `paid`, and completion resets it, so unpaid costs disappear. `advanceTurn` never checks `progress.paid`.
- A chat message can be updated by its author and by GMs. Players author their own order cards, so they can edit a card's cost and paid state.
- dnd5e's currency transfer credits the target first and the source last, so from an actor the user only observes it would make coins; an Observer's sheet hides the button.
- The cards are built by the message's data model after core's `renderChatMessageHTML` hook has fired. So hiding buttons from that hook doesn't work. dnd5e fires `dnd5e.renderChatMessage` once its own changes are done.

### 4.4 Advancement

- `dnd5e.bastion` is an instance of the exported class `dnd5e.documents.Bastion`. Its public methods (`advanceAllBastions`, `advanceAllFacilities(actor, options)`, `advanceTurn(facility, options)`, `confirmAdvance`, `resolveAttack`) can be wrapped (with libWrapper, or by replacing them on the instance while keeping the previous function in the chain).
- An order completes inside `advanceTurn` whenever its progress reaches the total, whatever the `turn` option says.
- Turns advance on a GM's client only: `confirmAdvance` needs a GM, and the calendar path runs on the active GM. Another module or a macro can still call `advanceTurn` anywhere.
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

### 4.7 Foundry v14 permissions and queries (checked in the source, 2026-11-27)

| Question                    | Answer                                                                                                                                                                                                            |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `User#query`                | `user.query(name, data, { timeout })`; the name must be in `CONFIG.queries` on both clients, prefixed with the module id. Data both ways must be JSON; documents arrive as plain objects.                         |
| Who is asking               | The handler gets `(data, { user, timeout })`; `user` comes from the server (the socket's session), so it can't be forged.                                                                                         |
| Errors                      | A handler that throws sends back its message only; the caller gets a plain `Error`. No handler for the name: no reply at all.                                                                                     |
| Timeout                     | None by default, and a user who disconnects at the wrong moment can leave the promise unsettled even with one, so callers need their own.                                                                         |
| Target                      | Must be active, or the call throws at once. Querying yourself works.                                                                                                                                              |
| Several tabs                | Every tab of the target user runs the handler; the first answer wins.                                                                                                                                             |
| Who may ask                 | The permission `QUERY_USER` (players have it by default; a GM can take it away). Nothing else limits who asks whom.                                                                                               |
| `game.users.activeGM`       | The active GM with the highest role, then the lowest id; Assistant GMs count. No hook when it changes; `userConnected` fires for other users.                                                                     |
| GM still loading            | The server marks the GM active on connect. Queries wait in the GM's socket buffer and run after `game.ready` but before the `ready` hook, so `CONFIG.queries` must be filled in `init`.                           |
| Module socket               | `game.socket.emit` also names the sender (server-set) but has no reply, and needs `"socket": true` in module.json.                                                                                                |
| Observer                    | Can read an actor, its items and flags, and open its sheets and its containers' sheets; can't update the actor, its coins or flags, or create, change or delete its items. The server checks this, not the sheet. |
| Drag from an observed actor | Onto your own character makes a copy; with Shift (move), dnd5e then tries to delete the original, which fails and leaves both.                                                                                    |
| Ownership                   | A non-GM can't change another user's entry or the default in `ownership`; the server refuses. `flags.core.sheetClass` is not protected.                                                                           |
| World settings              | GMs only; Assistants need `SETTINGS_MODIFY`, which they have by default.                                                                                                                                          |

### 4.8 Foundry v14 scenes, batches and windows (checked in the source, 2026-11-28)

Foundry v14.370 and dnd5e 6.1.2.

| Question                                    | Answer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `foundry.documents.modifyBatch(operations)` | Each operation: `action` (create, update, delete), `documentName`, `data`/`updates`/`ids`, `parent` or `parentUuid`; other keys are that operation's options. One call mixes actions, types and parents, in one socket request.                                                                                                                                                                                                                                                                        |
| Its permissions and failures                | Checked per document, as for a normal update; no GM-only rule. The server dry-runs every operation and writes nothing if one fails, then applies them in order and stops at the first error without undoing earlier ones. A failure doesn't reject the promise: it only shows a notification. The call changes the operation objects passed in, so each call needs fresh ones. Hooks fire as for normal updates.                                                                                       |
| Undo history                                | One list per canvas layer (`PlaceablesLayer#history`, 100 entries), cleared on a scene or level switch. An update lands in it when this user made it, on the scene being viewed, unless the options carry `isUndo: true`. Core uses `isUndo` itself (token.mjs), but it isn't documented. On a token it turns a move into a teleport; `hidden` and the like are unaffected.                                                                                                                            |
| Levels                                      | A scene always has at least one Level (`defaultLevel0000` when none was made). Tiles, lights, sounds, walls and drawings carry a `levels` set; empty means every level. A Region has a `levels` set (empty: every level) and an elevation range. `doc.includedInLevel(level)` tests a placeable. Off-level placeables have no canvas object, so work on them goes through documents.                                                                                                                   |
| Inside a region                             | `RegionDocument#polygonTree.testPoint(point, 0.75)` works on the document, without a canvas (core's own pattern). `RegionDocument#testPoint` also needs an elevation and ignores levels. Test points: a tile's `shape.center` (in v14 its `x, y` is an anchor, not the corner), a light's or sound's `x, y`, a wall's midpoint, a drawing's centre.                                                                                                                                                    |
| Flags on copy and paste                     | Paste copies flags with a new `_id`; the `paste<Type>` hook sees the data first. The Placeables sidebar's Duplicate does the same, with no marker. No alt-drag duplicate in core.                                                                                                                                                                                                                                                                                                                      |
| Flags on scene copies                       | Duplicating a scene, and a compendium export and import, keep the placeables' ids and flags, and the regions' flags.                                                                                                                                                                                                                                                                                                                                                                                   |
| Flags on delete                             | `preDeleteTile` on the deleting client, `deleteTile` on all. Ctrl+Z recreates the tile with the same id and flags. Deleting a level deletes the placeables only on it.                                                                                                                                                                                                                                                                                                                                 |
| ApplicationV2 tabs                          | `static TABS`, `tabGroups`, `changeTab` and `render({ tab })` live in ApplicationV2 itself, so tabs work in a window that builds its own HTML. Core's tab template has no `role="tab"`, no `aria-selected` and `<a>` tabs without `href`, so keyboard users can't reach them.                                                                                                                                                                                                                          |
| Themes                                      | Core puts `theme-dark` or `theme-light` on `<body>`; windows follow core variables (`--color-text-primary`, `--background`, `--color-border`). dnd5e's look keys on the `dnd5e2` class, light and dark; that class on a plain ApplicationV2 gives the same look as dnd5e's own `Application5e`.                                                                                                                                                                                                        |
| What ApplicationV2 gives                    | Labelled close and menu buttons, `[autofocus]` focus on open, Escape closes. Not given: a role or label on the frame, focus moved into the window otherwise, focus returned on close, tab semantics.                                                                                                                                                                                                                                                                                                   |
| Templates                                   | `getTemplate` asks the server over the game socket for the `.hbs` file and compiles it in the browser. `.hbs` files count toward no budget, but testing them in Vitest would need the `handlebars` package, a new dependency.                                                                                                                                                                                                                                                                          |
| The size check                              | Reads each built file's imports with Vite's `parseSync` (a regex misses imports that share a line, as minified code writes them). The entry counts with every file it imports statically; each `import()` target is a chunk with its own budget (`chunkBudgetBytes`), counted without what the entry already loads; a missing or non-literal target fails, and so does a built file importing one outside `dist`. A stylesheet has its own budget (`styleBudgetBytes`).                                |
| Chunks in Foundry                           | The entry loads from a relative `<script type="module" src="modules/immersive-bastions/immersive-bastions.js">` with no version query, so `import("./x.js")` resolves inside the module folder (also under a route prefix). Files are served `no-cache` with an ETag; the installer deletes the module folder before an update. A failed `import()` rejects with a `TypeError` that Foundry doesn't show; trying the same address again works. Vite's lib mode adds no preload wrapper.                |
| Chunks in lib mode                          | Vite's lib mode names chunks `[name]-[hash].js` and keeps the entry's exports strict, so Rolldown moves code the entry shares with a chunk into an extra file the entry imports at startup. `preserveEntrySignatures: "allow-extension"` lets the entry export it instead; code shared with two or more chunks still gets an extra file (`html-<hash>.js`). A chunk imports the entry by its relative address, the same as the script tag's, so the entry runs once.                                   |
| Minifying (not done)                        | Vite's lib mode minifies names but keeps whitespace unless `output.minify: { codegen: true }`. Rolldown's `output.keepNames: true` keeps class and function names, which Foundry builds hook names from (`renderImmersiveBastionsBastion`); `keepNames` among the input options is silently ignored, and the minifier's `mangle.keepNames` alone loses two class names. Today's entry measured 313 kB as is, 268 kB without whitespace, 201 kB minified with names kept, 178 kB with class names only. |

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

**Schema 2** (`migration.ts`, the first migration, 2026-11-28) runs before anything else the GM's client does at startup, for each character's bastion below 2, found the old way:

1. The character's players become Observers of the bastion actor.
2. Locked results move from the facilities to the bastion actor only with their open locked ledger entry for that room; delivery records move capped (20 per room, 50 kinds of item each). `awaitingPayment` is dropped.
3. The week plan moves from the bastion actor to the character.
4. Each running order gets an order record, with its ledger entry when there is one (decision 37), and a recruit's choice copied in once.
5. One update writes the bastion and sets `schemaVersion` to 2; if it fails, the bastion stays at 1 with the facilities' flags in place, and the next login tries again. Then the facilities' schema 1 flags are removed.
6. The GMs get one whispered note counting what moved and what was dropped. One character's failure stops none of the others.

### 7.1 Bastion actor (one per bastion owner)

- A `group` actor named "<Character>'s Bastion", created by the active GM's client without members. It uses dnd5e's group sheet; a module-registered inventory-only sheet is not built.
- **Access (schema 2, 2026-11-28):** the character's players get Observer, never Owner (`bastionOwnership`; `syncOwnership` follows the character's ownership). They see the purse, the storage and the ledger, and change them only by asking the GM's client (9). Only GMs can write the bastion actor; the module does it from the active GM's client, and the check before an advance from any GM's.
- Inventory: one unlimited-capacity container per room for items, plus a general container.
- **Purse:** the bastion actor's own currency. All bastion gold goes here, not into room containers, because native deduction can't reach container coins.
- Flags, all written by a GM's client:
  - `ownerUuid`, and `schemaVersion` (2 since payments on the GM's client; 1 had players at Owner and the room records on the facilities).
  - `turn`: `{ index, lastTurnAt }`, the module's turn counter.
  - `turnRecord`: `{ mode: "undecided" | "orders" | "maintain", eventRolled, idleTurns }`, this turn's mode, event and neglect count.
  - `presence`: `{ away, canCommunicate }`. Out of commission lives in the GM's world setting.
  - `ledger`: an object keyed by entry id, `{ id, facilityId, source: "order" | "upkeep" | "bribe" | "event", order, amountGp, status: "awaiting" | "locked" | "paid" | "waived" | "forfeited" | "refunded", payerUuid, createdAt, resolvedAt }`. A room waits for payment while its order entry is awaiting. Archiving resolved entries is not built.
  - `lockedResults`: by room, finished results waiting for payment, `{ items: [{uuid, quantity}], ledgerId, completedAt }`. Data only: the real items are created when it's paid.
  - `deliveries`: by room and completion key, results not yet delivered (8.3).
  - `orderRecords`: by room, what the GM's client recorded of the running order, `{ entryId, order, craftItem, quantity, buildingSize, size, trade, days, costGp, recruit, issuedAt, by }` (8.2).
  - `orderHolds`: by room, `{ reason: "unrecorded" | "changed" | "caps" | "failed", costGp, at }`, rooms held until a GM accepts or resets them (8.2).
  - `guests`, `defenderActor`, `abandoned`: attack guests, the shared defender, hirelings left for neglect.
  - Records are read with limits (at most 64 order records, 20 deliveries per room, 50 kinds of item per delivery); malformed values are dropped.
  - Not built: `history` (a per-turn log) and `turnLog` (for revert, 8.1).
- **The week plan** lives on the character (`weekPlan`), not here, so its owner edits it with no GM online (8.1).
- **Finding the bastion:** the character holds a pointer, `flags.immersive-bastions.bastionActor`, which its owner can change, so it is checked, not trusted. A bastion counts only if it is a group actor whose `ownerUuid` names the character and no player (nor the default) is at Owner. When the pointer leads elsewhere, the GM's client looks among the world's group actors and puts the pointer back. A schema 1 bastion waiting for its migration is never replaced by a new, empty one; only the migration finds bastions the old way.
- Things to verify: group-actor side effects (group rest, travel UI) and Tidy's default sheets.

### 7.2 Facility flags (on the facility item)

- No container id: a room's container in the bastion actor carries the facility's uuid (`facilityUuid`).
- `recruit` and `army`, on a Menagerie or War Room (7.4).
- Gone since schema 2: `awaitingPayment` (what waits for payment is read from the ledger), `lockedBatch` and `pendingDeliveries` (now `lockedResults` and `deliveries` on the bastion actor, 7.1). The player owns the facility, so the records of what the module will deliver or has charged live on the bastion actor instead. The migration moved them once and removes them.
- `mode`: Garden type, Pub drink, trainer, Theater stage.
- `slotTable`: optional per-facility override of the size-to-slot defaults (8.4).

### 7.3 Room binding (on a scene Region)

Flags on the region, all written by GMs (9):

- `facilityUuid`. Rooms on one scene can belong to different characters, which covers combined bastions. A facility can be bound on several scenes.
- `presets`: by state (8.8), each `{ capturedAt, entries: [{ tag, type, look }] }`, `capturedAt` being the world time. The entries are a list because Foundry merges objects on update but replaces arrays, so a new capture replaces the old one whole.
- `presetApplied`: the state the room last showed.
- On each captured placeable: a `tag` flag, a random 16-character id, looked up only within the region's own scene.
- **Limits:** only the 16 known states, at most 200 placeables per state. Every look is checked by type on each read (texts and file paths capped, numbers finite and in range, a door state among Foundry's door states); malformed entries are dropped.
- **What a look records,** per type (decision 52). Positions never: presets change how things look, not where they are.

| Type              | Recorded                                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Tile              | `hidden`, `alpha`, `texture.src`                                                                                                 |
| AmbientLight      | `hidden`, `config.bright`, `config.dim`, `config.color`, `config.alpha` (intensity), `config.animation` (type, speed, intensity) |
| AmbientSound      | `hidden`, `path`, `volume`                                                                                                       |
| Wall (doors only) | `ds` (closed, open, locked)                                                                                                      |
| Drawing           | `hidden`, `text`                                                                                                                 |

- A drawing with no text reads as empty text, a tile or sound with no file as none.
- Only GMs' placeables take part; drawings a player made are left out.
- Not built: `overlay` (anchor, visibility), `storageAnchor`, `staffSpots`.

### 7.4 Staff

- **Hirelings** are individual `npc` actors (up to about 14 per character), so they can be named, seen and moved between rooms.
- **Defenders** default to one shared "Bastion Defender" actor per bastion, referenced once per defender in `defenders.value`. A defender can be promoted to an individual actor.
- The native slot arrays are the only record of assignment. Actor flags hold only `{ ownerUuid, role, status }`: `role` is `hireling`, `defender`, `lieutenant`, `creature` or `army`; `status` is unset, `departed` (dismissed, waiting for the GM's client to delete it) or `dead` (a creature lost in an attack, kept until dismissed).
- **Menagerie creatures** are individual actors copied from their compendium, in the Menagerie's defender slots; the module raises its `defenders.max` to 16 so dnd5e draws them all, and checks the space by size itself.
- **War Room:** lieutenants are individual actors (copies of Warrior Veteran) in its hireling slots; soldiers are one army actor (a copy of Guard), with `{ actorId, guards, horses }` in the War Room's `army` flag. An army counts only while its actor is that character's own.
- A Menagerie's or War Room's `recruit` flag holds what its running recruit order brings in, `{ kind: "creature", sourceUuid, name, size, cr } | { kind: "lieutenant" } | { kind: "soldiers", count, mounted }`, checked on every read. The owner can write it, so the copy that counts is the one in the GM's order record (8.4).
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
  - Choosing Maintain blocks new orders for that turn (enforced in `dnd5e.preUseActivity`) and rolls the event immediately, as the rules say. Maintain and presence are requests to the GM's client (`gm-turns.ts`), which writes the turn record and rolls at once; the `eventPending` flag players used to set is no longer written, and one left from schema 1 is rolled at the GM's login.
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

- **Week plan:** a `weekPlan` flag on the character (on the bastion actor before schema 2; decision 32) holds, per room, up to 20 queued orders and one repeating order, stored as `{ queue, repeat: [none or one] }` because Foundry merges objects on update but replaces arrays. Each entry keeps the activity id, the order, dnd5e's usage config cut down to costs, craft, trade and building (`domain/order-config.ts`, checked on every read), and a label. Unreadable entries are dropped and counted on the tab; at most 20 entries per room and 50 rooms are read. The owner edits it with no GM online; its numbers are never charged as they stand (see "Each week").
- **Queueing:** the week plan, below the rooms on the Bastion window's Rooms tab (8.9), has a "Queue" button per order a room offers. It opens dnd5e's own order dialog through its class's `create`, relabelled "Queue order", not through `activity.use()`, which refuses while the same order runs or the room is shut down. The crafting limits check the result; nothing is issued or paid. Owners and the GM reorder, repeat and remove. A removed facility's queue goes with it.
- **The run** (active GM, one at a time, 1 to 60 weeks, from the console): each owner's availability for the whole run (at the bastion, in touch by magic, away, out of commission), applied to presence first; in manual mode the GM may also move the clock. A preview lists each owner's orders by week, their cost and what can pay (the purse only while away).
- **Each week:** free rooms replay their next queued order through `activity.use(config, { configure: false })`, so the turn, limit and payment hooks run; the run waits for each cost to be settled (`orderSettled` in the order hooks). A replay is marked as one, and the GM's client prices it by the rules like a player's order, even though the GM's client issues it, so a forged plan entry gains nothing. The preview and the stop for an order nobody can pay for still use the numbers saved in the plan. Then the turn: manual mode calls `advanceAllFacilities(actor, { duration, summary: false, runWeek: true })` per character; calendar mode moves the clock the turn's days, waits for `dnd5e.preCreateTimePassedMessage` (dnd5e calls it at the end of its time passage), then ends the turn with duration 0. The `runWeek` marker makes back-to-back weeks at one world time count. Each week is added to dnd5e's `bastionTurns`. Deliveries are awaited (polling the pending records, 30 seconds at most). An owner without new orders is handled by the turn's end as on any turn, per the settings.
- **Stops:** where an order would wait for money (or the GM decides each cost), the GM chooses: try again, issue it waiting for payment, skip it this week, remove it from the plan, or stop. A failure stops the run with its error.
- **Summary:** one card per character, whispered to its owners and the GMs, a line per week (orders, results, gold paid, events, warnings). dnd5e's turn cards are held back during a run and its turn reminder is quieted; event cards still post. Weeks played stay played when a run stops or fails.
- **Time jumps made elsewhere:** a clock change of a turn or more outside a run, on the active GM's client, opens the run with floor(days / turn length) weeks, at most 60. Manual mode plays them without moving the clock again; calendar mode issues no orders and only ends each turn (Maintain, events, neglect).
- **Not built:** availability per week, pausing on every event, queued orders on ordinary turns, and revert last turn.

### 8.2 Payment and ledger

Settings:

- When to pay: on issue (default), on completion, or GM decides per order.
- Strict debt (default off).
- Players may edit costs: not built; the rules set costs, and the setting waits until a table asks for it (decision 35).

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
- **While away** (setting, default on): costs come from the bastion's purse only, even when the owner is in touch by magic, and the owner can't deposit. A **Deposit** form on the Bastion window's Overview tab (8.9) moves coins from the character into the purse, through the GM's client, which checks the coins against the character's and puts them back if the purse can't be written; the GM can always move coins.
- If nobody can afford it, the order can be issued as "awaiting payment": the room is occupied and progress is frozen (the `advanceTurn` wrapper skips a room whose order entry is awaiting in the ledger). Or it can be cancelled.
- Pay on completion: completion turns the items into locked results, kept on the bastion actor (`lockedResults`, 7.1). The room refuses new orders until one of two things happens:
  - **Pay**, all or nothing.
  - **Forfeit**, after a confirmation.
- **Vetoes** in `dnd5e.preUseActivity` apply on every sheet: a room awaiting payment or holding locked results, Maintain mode, an absent owner, or a cap violation (8.5). Overwriting a running order with a different one needs a confirmation. They serve honest play on the player's client; the GM's client checks again when it records the order.
- **Mirroring:** a payment sets `system.costs.paid` on the card and `system.progress.paid` on the facility, the same writes native "Pay" makes. The native card's button group is replaced with "Pay via ledger", by wrapping `BastionOrderMessageData.prototype._prepareContext` or through `dnd5e.renderChatMessage`. If `progress.paid` flips from outside the module, the ledger reconciles.
- The GM can waive, mark paid, edit the amount, or unlock.
- **War Room upkeep** (built): at every advance the module sees (daily in calendar mode, per turn in manual mode, each week of a run), each army is charged days × (guards + horses) gp as a ledger entry with source `upkeep`, paid at once from the bastion's purse, then the owner's coins (purse only while away). What can't be paid becomes a second open entry on a card whispered to the owners and GMs: Pay, Waive (keep the army) or Disband (GM). No debt carries over unasked. A repeat of the same advance from another module isn't charged twice.

#### On the GM's client (built, 2026-11-28)

The active GM's client works out every cost, takes the money, keeps the books and delivers the results; players ask it to (9). A player still owns their character and facilities and can edit them, as without the module; what the module guards is that the rules set the price, that only the GM's client writes the books, that nothing costly completes without its cost on the books, that nothing forged is delivered, and that nothing is paid twice.

- **Recording an order** (`gm-record.ts`): once dnd5e has saved an order (`dnd5e.postUseActivity`), the player's client asks the GM's client to record it, sending the facility, the card and the base-item choice, no amounts. The GM's client, in the character's queue:
  - checks the caller owns the character, the card is that user's order card for the character and isn't recorded yet, the room runs that order, and the room has no open order entry already (so forged cards can't flood the ledger);
  - re-reads the room, checks the crafting limits again (a refused craft is cleared from the room), and reads a Menagerie creature from its source (challenge rating, size), copying the recruit choice into its record;
  - prices the order by the rules (`domain/order-cost.ts`, with dnd5e's numbers read in `live-costs.ts`; table below);
  - raises the room's days to the rules' days when shorter, lowers a livestock sale's price to the creatures' worth when higher, and writes the rules' gold and days onto the card;
  - writes the ledger entry and the order record (`orderRecords`) in one update, clears any hold on the room, then pays, waits or defers as the payment setting says (owner's coins and purse; the purse only while away), and tells the player what happened, including a correction.
- **How each order is priced:**

| Order                                     | Gold                                                    | Days                                      |
| ----------------------------------------- | ------------------------------------------------------- | ----------------------------------------- |
| Craft                                     | dnd5e's `getCraftCost` of the item, base item as chosen | from the same call                        |
| Harvest                                   | 0                                                       | a turn                                    |
| Build                                     | dnd5e's size table for the chosen size                  | the same table                            |
| Enlarge                                   | the next size's price minus this one's                  | basic: the table's difference; special: 0 |
| Trade, buy goods                          | the goods bought                                        | a turn                                    |
| Trade, buy livestock                      | the creatures' prices added, rounded down               | a turn                                    |
| Trade, sell                               | 0; a livestock sale's price is capped at their worth    | a turn                                    |
| Trade, "Fully Stock"                      | no rule: the typed number, and the GM decides           | a turn                                    |
| Recruit, Menagerie                        | the price by challenge rating of the creature as read   | dnd5e's order duration, else a turn       |
| Other recruits, change, empower, research | 0                                                       | dnd5e's order duration, else a turn       |

- When dnd5e's numbers can't be read (no size table, no craft cost, unreadable livestock), the order is unpriced and waits for the GM, like Fully Stock; the GM gets a warning.
- **A GM's own typed numbers stand** (house rules), except in a run's replays, which are priced by the rules (8.1).
- **No GM online:** a craft, build or enlarge, or any order typed with a cost, is refused before dnd5e saves it (`dnd5e.preActivityConsumption`); free orders still work, and the next check records them. This test on the player's client is simpler than the rules' price; an order typed as free that the rules price is held by the next check.
- **Pay, Forfeit, Waive, Disband and Deposit** are requests (`gm-settle.ts`), on order cards, locked-results cards and upkeep cards alike. The asking client sends ids and coin counts; the GM's client checks the caller (the owner or a GM pays, forfeits and deposits; only a GM waives or disbands), re-reads the entry, takes the coins, writes the purse and the entry in one update, releases the room and delivers locked results from its own record. dnd5e's own Pay buttons stay hidden on cards the ledger tracks, and the module's cards count only when a GM's client made them.
- **The check before each advance** (`order-audit.ts`, decision 36): on any GM's advance, before dnd5e moves a room, and at the GM's login, in the character's queue. Each running order is compared with its record: order, item and quantity, size, trade, and days at least as recorded.
  - A free order with no record is recorded as it runs (a livestock sale capped first).
  - A costly order with no record, one changed since, or one the crafting limits refuse is held (`orderHolds`): it makes no progress, and the GMs get a whispered card. **Accept** records it at the rules' price as a new awaiting entry the owner pays; **Reset** clears the room's order. Both waive the room's earlier open order entry (not one that locked results still wait on).
  - Each room is checked on its own; a room whose check fails is held as "failed", and the others go on.
  - A new order recorded for the room replaces a hold. Held rooms show as waiting in the Turn Console, on the map and in a run's preview.
  - A GM who edits a running order by hand gets the same card; Accept, then Waive the entry if it shouldn't cost.
- **`advanceTurn` on a player's client** (another module's button, a macro) is refused with a notice: only a GM's client completes orders.
- Running orders when a world moved to schema 2 were accepted as they were: the migration wrote a record for each, with its ledger entry when there was one (decision 37).

### 8.3 Results delivery

- The `advanceTurn` wrapper records each completed order's results per facility, on the bastion actor (`deliveries`, 7.1), never on the facility the player owns. They're committed once the progress reset is saved; the calendar path saves in a later batch. Each commit is keyed by facility id and completion time, so nothing is delivered twice.
- Items go into the room's container, stacking with identical items. Gold goes into the bastion purse.
- The native `bastionTurn` card entries are marked claimed in `preCreateChatMessage`.
- Setting: deliver to the bastion (default), to the owner's inventory, or leave in chat (native behaviour).
- **Take** (built, through the GM's client): players are Observers of the bastion actor, so a drag out of storage would only copy. A player's drop of a stored item onto a sheet they own (`dropActorSheetData`, and `dnd5e.dropItemSheetData` for a container on it) is stopped and sent to the GM's client (`storage-take.ts`), which checks the caller owns both the character and the target, creates the item on the target (in the chosen container), then deletes it from storage, removing the new copy if that fails. Refused while the owner is away, as Deposit is. Containers stay in storage; their contents can be taken. The GM's own drags stay dnd5e's.
- **Send** (players putting items into storage) is not built; the GM can put items there. Gold leaves the purse only through the GM.

### 8.4 Hirelings and defenders

- **Auto-staffing** (setting, default on): when a special facility is added, create hirelings up to its slots. Names come from a RollTable or a built-in list per language.
- **Slot table:** a GM-editable table of slot counts by facility and size, prefilled from the rules. Applied on enlarge, since the system doesn't update the slots itself.
- **Roster** (built): the Bastion window's Staff tab (8.9), opened from a Staff button that replaces dnd5e's combined defender list on the Bastion tab, a Staff button per character in the Turn Console, and `api.bastion.roster(characterUuid)`. Room by room: hirelings, lieutenants, the shared defender with its count, creatures, the army with its daily upkeep, and the module's staff with no room. Each hireling has a "Move to" list (rooms with a free slot, then swaps with the people of full rooms), and rows drag onto rooms. Never over a room's slots; lieutenants stay in the War Room and nobody else moves in; a room with more than 64 entries (a forged list) takes no part in moves. Both rooms of a move change in one update. The owner and the GM may move and dismiss, but not an owner who is away and out of touch or out of commission. Dismissing removes the exact entry; a GM's client deletes the module's own actor at once, a player's dismissal marks it `departed` and the active GM's client deletes it (only the module's staff of a character that user owns, owned exactly like the character, and in no room). The GM also changes an army's headcount. It is drawn in code (`roster-panel.ts`) and redrawn with the window.
- **Recruit outcomes** (built for the Barrack, Menagerie and War Room):
  - Barrack: up to 4 defenders, capped by capacity.
  - Menagerie: "Recruit" opens dnd5e's own Compendium Browser in selection mode, locked to NPCs of CR 0 to 3 and size Tiny to Large, over every compendium it shows; a confirmation gives the price by CR and the space left. The choice goes in the `recruit` flag and the order is issued through `activity.use()` without dnd5e's dialog, with a one-time pass, so the vetoes, limits, ledger and payment run as for any order. At completion the active GM's client checks the source again (CR, size, space, and that the character's players can see its compendium) and copies the creature in. A full Menagerie leaves it without a room, with a warning.
  - War Room: auto-staffing gives 2 lieutenants instead of filling its 10 slots. "Recruit" asks for a lieutenant (free, up to 10) or soldiers on foot or mounted, with a count up to what the lieutenants muster; only what can be had now is offered. At completion a lieutenant joins its slots, or soldiers become the army.
  - Recruit choices are still made on the player's client (the Compendium Browser, the troop dialog) and left in the facility's `recruit` flag. When the GM's client records the order it copies the choice into its order record (a Menagerie creature read from its source and priced there), and completion reads only that record, so changing the flag after issuing changes nothing.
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
| Mode or cycle  | Garden (switched by the native `change` order, applied on completion), Pub drink, Training Area trainer, Theater stages               | Modes on the Rooms tab (8.9)                                                                                                                                                 |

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

- **Binding** (GM): a "Bastion room" field on a region's Appearance tab picks the facility; the choice is saved at once. A facility can be bound on several scenes.
- **Overlay first:** a bound room works with the progress overlay alone, without any presets. The overlay shows:
  - an icon for the order type, not colour alone;
  - progress and days left;
  - payment and lock status;
  - details on hover; a left click opens the room's storage (owner or GM).
- **Room states** (built, `domain/preset-state.ts`): presets are optional, and a room's preset state is finer than the label's six statuses. First match wins:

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

- When a state has no preset: `working:<order>` falls back to `working`, then `idle`; `building` to `unbuilt`, then `idle`; every other state to `idle`. With no match at all, nothing changes.
- **Capture** (GM, `preset-capture.ts`): "Capture" on a state's row takes the room as it is now: every tile, light, sound, door and drawing whose test point (4.8) is inside the region and that is on one of the region's levels, plus anything the GM has selected on the canvas, such as smoke over the roof (decision 53). Walls count only when they are doors. Capturing over a capture asks first.
  - Untagged placeables get a tag first: at most 200, and the GM is told how many were left out, or that the capture wasn't saved. Tags and preset are written with `isUndo: true`, so the GM's Ctrl+Z doesn't undo them.
  - The row then shows what it took, by type.
- **Apply** (`preset-watch.ts`, `preset-apply.ts`): on the active GM's client only, while "Apply room presets automatically" is on (10; decision 54).
  - It runs once at startup, when a user connects (so a new active GM catches up), and after changes that can alter a room's state: a facility's progress, building, disabled state and hirelings; the bastion actor's ledger, holds and locked results; facilities, regions and scenes created. A burst runs once, 250 ms after its first change; runs start at most once a second, whatever a player changes, and a change during a run brings one more run.
  - For each bound region on every scene: the state, its preset by the fallbacks, and, when that differs from `presetApplied`, the changes to the placeables. Each scene's changes, with its regions' new `presetApplied`, go in one `modifyBatch` call with `isUndo: true`, so one scene's failure doesn't stop the others.
  - On its own, a room changes only the fields still as its last preset left them: what the GM changed by hand (a door locked, a tile hidden) stays. Show and "Show the current state" change everything.
  - Foundry only shows a notice when a batch fails, so `presetApplied` is read back after each batch. A room that didn't change keeps its old state and is tried again on the next change; its error is reported once until it works.
  - Only GMs' placeables take part: drawings a player made are left out.
- **Tags that go wrong** (`preset-tags.ts`):
  - **Duplicates:** in `preCreate` of the five types, on the creating client, a tag that already exists on that scene is removed from the new placeable. This covers paste and the sidebar's Duplicate, and leaves Ctrl+Z of a delete alone (the original is gone). Duplicates found later are counted in the presets window and all get the preset's values.
  - **Missing:** skipped when applying, and counted on the state's row with "Forget missing". Entries aren't dropped on their own, because Ctrl+Z brings a deleted placeable back with its tag.
  - **Scene copies** keep the region, its presets and the tags, so the copy is a second room that changes with the first.
- **Presets window** (GM, `presets-window.ts`, `presets-view.ts`, `presets-ui.ts`): one per room, opened from a "Presets" button in the region's "Bastion room" field, from the Bastion window's Rooms tab (a button per region the room is bound to) and `api.bastion.presets(regionUuid)`.
  - At the top: the room's state now, the state shown, and "Show the current state".
  - A row per state: whether it has a capture, what it holds by type, missing and duplicate counts, and Capture, Show (applies it now as a preview, until the next change), Clear (asks first) and Forget missing; each button names its state for screen readers.
  - Built in code with the stylesheet (8.9), redrawn as rooms and placeables change, closed with its region or scene.
- **Not built:** "Copy preset to other rooms" (decision 55; scene copies already carry presets). Tokens take no part in presets.
- **Known limits:** a placeable moved out of a room after a capture still follows its presets until captured again.
- **Storage access:** a tile or token in the room opens the room's container.

### 8.9 Windows

- **Bastion window** (built, `bastion-window.ts`, `bastion-ui.ts`): one per character, for its owners and the GM, world actors only.
  - Opened from a "Bastion" button on dnd5e's Bastion tab (shown only to owners and GMs), a Bastion button next to Staff on each of the Turn Console's rows, and `api.bastion.open(characterUuid, tab)`. The sheet's Staff button and `api.bastion.roster` open it on the Staff tab.
  - **What moved in** (decision 57): the module's turn panel, purse and Deposit, and week plan left dnd5e's Bastion tab, which keeps the "Bastion" button where the turn panel was, and the Staff button. The roster window became the Staff tab.
- **Tabs** (decision 56):
  - **Overview** (`bastion-overview.ts`): the turn's mode and "Maintain this turn"; presence (and, for the GM, out of commission and walls); the purse and Deposit; what needs attention (`bastion-alerts.ts`): rooms waiting for payment and the total, locked results, held rooms, results still being delivered, a coming neglect warning, unpaid upkeep. It reuses the turn and deposit panels (`turn-panel.ts`, `deposit-panel.ts`).
  - **Rooms** (`bastion-rooms.ts`, `bastion-rooms-view.ts`): a card per room with its state in words and the map's symbol, a progress bar and days left (capped at the order's days), what the next turn does (`readForecast`), its staff count, "Storage", its orders through dnd5e's own use (as on the sheet) and, for the GM, "Presets" for each region it is bound to. The week plan follows below the rooms (`plan-panel.ts`: Queue, reorder, repeat, remove).
  - **Staff:** the roster's view and wiring (8.4).
  - **Ledger** (`bastion-ledger.ts`): open entries first, with Pay and Forfeit for owners and the GM and Waive and Disband for the GM, through the existing requests; then the last 50 settled entries, newest first.
- Nothing new on the GM's side: every action is a request the module already has, or dnd5e's own order use on the player's own facility (9).
- **Redraws:** at most once a second on the roster's hooks, keeping the open tab, open rows and scroll position. A redraw that would draw the same HTML changes nothing; typed values (coins in Deposit) survive one, and the focus stays on the same control (`focus-keep.ts`). The window is at most the screen's height and scrolls inside.
- **Keyboard and screen readers** (`bastion-tabs.ts`): tabs are `<button role="tab">` in a `role="tablist"`, with `aria-selected`, `aria-controls` and arrow, Home and End keys; panels are `role="tabpanel"`. On every open the focus goes to the open tab, and on close back to what opened the window; when the focused control is gone after an action, it goes to the open tab. Progress bars carry `role="progressbar"` and their values; states are words with a symbol, never colour alone; icon buttons have labels, and the rooms' and ledger's buttons name their room.
- **Look:** HTML built in code, like the other windows, and one small stylesheet (`styles/immersive-bastions.css`, bundled as `immersive-bastions.css` and listed in module.json `styles`, with a 12 kB budget), scoped to the module's classes: the `dnd5e2` class for dnd5e's style, core and dnd5e variables only, so light and dark both work (decision 58). Everything the overlay shows is also in the windows.
- **Loading on demand** (decisions 68 to 73): the Bastion window, the Turn Console, the run window and the presets window are chunks of their own (`bastion-window-chunk.ts` and the window modules), loaded with `import()` from `index.ts` on the first open (`lazy-load.ts`). The openers keep their checks and boolean answers before the load (the answer means accepted, not drawn), check again after it (the character, the region, the GM) and record the focus to return at the click. One load serves every open while it runs; a failed load is logged, a notification asks to reload, once, and the next open tries again. Helpers the entry needs live apart from the windows (`run-ask.ts`, `outcome-text.ts`, `bastion-tab-names.ts`, `focused.ts`).
- **GM Turn Console:** built (8.1).
- **Room window:** replaced by the Rooms tab.
- **Not built:** the GM To-do list (it needs the M6 outcomes) and a History tab (there is no turn log yet).
- **Tidy 5e:** not built. Tidy isn't installed locally, so an entry point couldn't be tested (decision 59); one added later shouldn't duplicate its group-sheet table.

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

- Players manage their own bastion through the active GM's client: they issue orders, pay, deposit, take goods out of storage, choose Maintain and set their presence, and the GM's client does the writing (payments on the GM's client, built 2026-11-28; 7.1, 8.2, 8.3).
- Players are Observers of their bastion actor: they see its purse, storage and ledger, and change them only by asking. Their character and its facilities stay theirs (Owner). The bastion counts only as a group actor naming the character with no player at Owner (7.1).
- **Requests** travel through Foundry's `User#query` to the active GM (`gm-request.ts` asks, `gm-handlers.ts` answers, `live-gm.ts` wires both; one query name, registered in `init`). The server names the asking user, never the request. The active GM's own requests run on its client directly.
  - The asking client waits 20 seconds, then says the GM's client hasn't answered (it may still go through). A user whose `QUERY_USER` permission was taken away is told so.
  - The GM's client refuses at once when it isn't the active GM, takes at most 20 requests per user in 10 seconds, waits until the module has started (queries can arrive before the `ready` hook), checks each payload (types, lengths, counts) and the caller, and answers a result or a refusal code (such as `forbidden`, `missing`, `busy`, `caps`) that the asking client shows in the player's words. An unexpected error is logged and answered as a failure.
  - One queue per character, keyed by its uuid, runs requests, deliveries, facility removal, upkeep and the check before an advance one at a time. Turn work (Maintain) has its own queue per bastion, because Maintain runs inside a request and waits on it.
  - Web Locks pick one leading tab per GM user; the others answer late, after the leader, whose answer Foundry takes.
  - With no GM online, costly orders, paying, forfeiting, Deposit, Take, Maintain and presence are refused with a message; free orders still work. There's no offline queue.

| Action                                                           | Who may ask                        |
| ---------------------------------------------------------------- | ---------------------------------- |
| Record an order, Pay, Forfeit, Deposit, Take, Maintain, presence | an owner of the character, or a GM |
| Waive, Disband an unfed army, Accept or Reset a held order       | a GM                               |

- Each action checks that the character exists, that the caller owns it (or is a GM), that its trusted bastion exists, and that facilities and items belong to that character and bastion. Presence rules apply as before: an owner who is away pays from the purse only and can't deposit or take; only a GM sets out of commission.
- The GM's client prices every order by dnd5e's rules, fixes the card and the room to those numbers, and keeps a record of each running order on the bastion actor. Before any GM's advance and at the GM's login it compares the rooms with those records; an order it never recorded, or one changed since, is held until a GM accepts or resets it (8.2).
- Players can see their staff, rename them and change portraits (7.4). Moving and dismissing staff stay on the owner's client, since they change only the owner's own facilities; the GM's client deletes a dismissed actor after its checks (decision 33).
- Room binding and presets are GM-only: only GMs can write regions and placeables, the presets window and `api.bastion.presets` refuse other users, and drawings a player made take no part. The apply code still checks every stored value's type and size, so a broken flag can't break the GM's client. A player can change their room's state by editing their own facility, as before; that only changes how the room looks, and the watch's wait and its one run a second (8.8) keep a flood from reaching the server.
- The Bastion window opens only for a character's owners and GMs, and only for world actors. It adds no request: its buttons use the existing requests, or dnd5e's own order use on the player's own facility, and the GM's client checks each request as before.
- **Known limits:**
  - A player can still edit their own character's coins and a facility's progress (to finish early), as without the module. No time check catches the latter (decision 36).
  - A sale's gold comes from the facility's livestock and stock, which the owner can edit (dnd5e's sheet lets owners add livestock). Sale prices are capped at the listed creatures' worth, and dnd5e caps goods sales at the stock, but where they came from isn't tracked (decision 45).
  - Harvest takes any item and quantity typed in dnd5e's dialog; limits for it belong with M6.
  - Fully Stock has no price rule: the player's number is recorded and the order waits for a GM.
  - A Deposit or Take retried after a timeout can run twice; the player should look before trying again.
  - Two browsers logged in as the same GM, or two tabs on a table served over plain http (no Web Locks), can answer one request twice. The module's other active-GM work (deliveries, upkeep) has the same limit with two tabs.
  - An Assistant GM as the active GM may lack `SETTINGS_MODIFY`, so the GM-only world setting (turn count, events) can't be written. Not fixed.
  - A Menagerie creature's compendium is checked for the players' sight at completion, not when the order is recorded.
  - Schema 1 flags whose cleanup failed stay on the facilities; nothing reads them.
  - A week plan, kept on the character, can still be edited by its owner while the GM's run takes an order from it. A week that fails after its turn played isn't in the summary card.
  - An army larger than its lieutenants could muster after some are dismissed is kept; the rules check the cap at muster.

## 10. Settings

Presets set everything at once, and each setting can still be changed individually afterwards. "Players may edit costs" and a presence rule for storage were planned here and dropped: the rules set costs (13, item 35), and players are always Observers of their bastion (13, item 31).

| Setting                          | By the book      | Light touch       |
| -------------------------------- | ---------------- | ----------------- |
| When to pay                      | On issue         | GM decides        |
| Strict debt                      | On               | Off               |
| Crafting caps                    | On               | On                |
| Auto-Maintain when undecided     | On, rolls events | On, no event roll |
| Orders continue during Maintain  | Yes              | Yes               |
| Confirm event effects            | Yes              | Yes               |
| Neglect                          | On               | Off               |
| Delivery                         | Bastion storage  | Bastion storage   |
| Auto-staffing                    | On               | On                |
| Apply room presets automatically | On               | On                |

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
- Payments on the GM's client run with a GM and a player in two browsers (`tests/foundry/gm-payments.spec.ts`): a craft typed at 0 gp costs the rules' price and days; the player sees the purse and storage but can't change them; an order waiting for payment is paid from its card through the GM; a craft swapped after it was recorded is held, and Accept charges the rules' price; an item dropped from storage onto the character moves through the GM; results paid on completion stay locked on the bastion until paid; with no GM online, costly orders and Maintain say so while a free order works; a world written the schema 1 way is migrated at the GM's login. Deposit through the GM is in `purse.spec.ts`; the other specs follow the schema 2 layout. A recruit choice changed after issuing has no end-to-end test.
- Room presets run with a GM and a player in two browsers (`tests/foundry/presets.spec.ts`): the GM captures idle and working on two scenes, from the region's "Presets" button and from the api, including a drawing with no text; the player's research order turns the room to working on both scenes at once (a tile shown, a door opened, a lamp brightened) and the player sees it; a copied tile loses its tag; a deleted door counts as missing until forgotten. End-to-end runs without a canvas, so capture and apply work on documents; the undo history needs a drawn canvas, so `isUndo` is covered by unit tests on the operations sent.
- The Bastion window runs with a GM and a player (`tests/foundry/bastion-window.spec.ts`): the player opens it from the sheet's button, the open tab has the focus, and the arrow keys and End move between tabs; the player opens a room's storage from Rooms, pays a waiting cost from Ledger through the GM and maintains from Overview; the GM waives an entry. The plan, purse, turns, recruits and roster specs drive the window too.
- `tools/lang/keys.test.ts` checks that every whole key the code gives a localize call exists in the English language file.
- The full end-to-end suite is 51 tests. It runs at the end of each branch, not only the new specs.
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
- **M5, room state presets:** built on `presets` (8.8). The Bastion window (8.9), part of the windows work, followed on `bastion-window`.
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

Decided with the owner for payments on the GM's client (2026-11-28), the recommended option each time:

30. Transport: Foundry's `User#query` to the active GM, with the module's own timeout and a guard against two GM tabs, not a module socket.
31. Players are Observers of their bastion actor and change its purse, storage and books only by asking the GM's client, rather than staying Owner with the books in a world setting.
32. The week plan lives on the character, so owners plan with no GM online; the GM's client prices each entry when a run issues it.
33. Staff moves and dismissals stay as they are, on the owner's client: they change only the owner's own facilities.
34. With no GM online, paying, forfeiting, Deposit, Take, Maintain, presence and costly orders are refused with a message; free orders still work.
35. The rules set an order's gold and days; the GM's client corrects the card and the room and tells the player. A GM's own numbers stand, "Fully Stock" waits for the GM, and no "Players may set costs" setting until a table asks.
36. Before each advance and at the GM's login, running orders are compared with the GM's records; a costly one never recorded, or changed since, is held until a GM accepts or resets it. No check that enough days passed.
37. Running orders when a world moves to schema 2 are accepted as they are, with a record each.
38. (Owner, 2026-11-28) The size budget is 270 kB for this step (the bundle reached 236 kB after recording orders); shrinking stays a separate step.

Decided by Claude while the owner was away (2026-11-28), open to revision:

39. One leading tab per GM user is elected with Web Locks, instead of keeping handled request ids in local storage, which Chrome syncs between tabs only eventually.
40. Containers stay in storage; their contents can be taken.
41. Held rooms show as waiting in the Turn Console, on the map and in a run's preview; a new order recorded for the room replaces its hold.
42. No startup self-check of dnd5e's size table and `getCraftCost`: the live lookups fail closed, so an order they can't price waits for the GM.
43. Security review H1 (fixed): the bastion counts only as a group actor naming the character with no player at Owner; a changed pointer is passed over, the bastion searched for and the pointer put back; the migration finds schema 1 bastions the old way.
44. Security review H2 (fixed): each room is checked on its own and held if its check fails; the check runs on any GM's advance; startup goes on past a failing character. This also settles the code review's L2.
45. Security review H3 (accepted in part): a sale's gold comes from the owner's own livestock and stock, no worse than editing their own coins; an unrecorded sale found before an advance gets the same price cap as a recorded one.
46. Security review M1 (fixed): recording refuses a room that already has an open order entry, and the GM's client takes at most 20 requests per user in 10 seconds.
47. Security review M2 (fixed): the migration moves locked results only with their open locked ledger entry for that room, caps delivery records and item lists, and the GMs' note counts what was dropped.
48. Security review L1, L2, L4, L5 (fixed): settling needs `how` as a string; an enlarge's record compares the size; recording re-reads the room inside the queue; a client that isn't the active GM refuses at once. L3 accepted: a Menagerie creature's compendium is checked for the players' sight at completion, not at recording.
49. Code review M1 and M2 (fixed): Accept and Reset waive the room's earlier open order entry; one queue per character serves requests, deliveries, facility removal, upkeep and the check before an advance. L1 and L5 also fixed. Accepted: M3 (editing progress to finish early, decision 36), L3 (schema 1 flags left when their cleanup fails), L4 (a Deposit or Take retried after a timeout can run twice; in the README).

Decided with the owner for room presets and the Bastion window (2026-11-28), the recommended option each time except items 51 and 57:

50. Two branches: `presets` from `main`, then `bastion-window` on top of it, each with its own reviews and fresh-clone check; then one fast-forward of `main`.
51. (Owner, not the recommendation) The entry budget is 330 kB for now, raised in the first commit that needed it; shrinking (minifying with class names kept, windows loaded on demand) stays its own later step. Recommended was loading the new windows on demand.
52. A preset records visibility plus a few looks: tiles' opacity and image; lights' bright and dim radius, colour, intensity and animation; sounds' file and volume; doors' state; drawings' text (7.3).
53. A capture takes the placeables inside the region on its levels, plus any the GM has selected on the canvas.
54. Presets apply on their own, on the active GM's client, with a world setting "Apply room presets automatically", on by default.
55. "Copy preset to other rooms" comes later; scene copies already carry presets.
56. The Bastion window's tabs: Overview, Rooms (with orders and the week plan), Staff, Ledger.
57. (Owner, not the recommendation) Everything moves into the window: the roster window becomes the Staff tab, and the module's panels on dnd5e's Bastion tab (turn, purse and Deposit, week plan) move in, leaving a "Bastion" button. Recommended was keeping the sheet's panels.
58. HTML built in code, with one small stylesheet that has its own budget.
59. Tidy 5e is left out: it isn't installed, so an entry point couldn't be tested.

Decided by Claude, open to revision (2026-11-28):

60. The presets window opens from a "Presets" button in the region's "Bastion room" field, from the Bastion window's Rooms tab (GM only) and `api.bastion.presets(regionUuid)`.
61. A left click on a room's label still opens its storage.
62. An `unstaffed` state: nothing running, and hireling slots with nobody in them.
63. Rooms take their presets 250 ms after the first change, and runs start at most once a second for all rooms together, not per room (item 64).
64. Presets security review, no critical findings. Fixed: H1 (a player flipping their room's state made the GM's client undo the GM's own changes; on its own a room now changes only the fields its last preset set), M1 (players' drawings take no part), M2 (tags looked up in a map; among actor flags only the bastion's ledger, holds and locked results start a run; one run a second), M3 (with the code review's M1: one batch per scene, and `presetApplied` read back). Accepted: L1 (image and sound paths accept any text, external addresses included; only the GM's own placeables are captured and only GMs write region flags). Checked: L2 (Foundry writes window titles with `innerText`).
65. Presets code review, no critical findings. Fixed: H1 (a drawing with no text was dropped from captures; a missing text reads as empty, a missing file as none), M1 (a failed batch or capture write is noticed and reported), M2 (a failing room is reported once until it works), and the low findings: capture tags at most 200 and says how many were left out, the window's busy guard is kept on the room, windows close with their scene, a user connecting starts a run on the active GM. Accepted: Show leaves the previewed state marked until the next change, as a preview should.
66. Bastion window code review, no critical findings. Fixed: H1 (the language file's `bastion.actorName` and `bastion.generalStorage` were lost; restored, with `tools/lang/keys.test.ts`), M1 (with the security review: a redraw drawing the same changes nothing, and typed values survive one), M2 (at most the screen's height), M3 (the focus and its return reset on every open), M4 (a Bastion button on the Turn Console's rows), and the low findings: a failed render after a Ledger action is caught and the focus falls back to the open tab, the rooms' and ledger's buttons name their room, progress is capped. Accepted: every tab is rebuilt on each redraw (at most once a second); the sheet's button has no unit test (the end-to-end spec opens the window from it).
67. Bastion window security review, no critical or high findings. Fixed: L1 (`CSS.escape` in the focus helper, and a selector that fails is ignored), L2 (`api.bastion.open` takes world actors only), L6 (the sheet's Bastion button shows only to owners and GMs). Accepted: L3 (the window's buttons don't check ownership again after it opened; the GM's client checks every request), L5 (the roster's dragged person is shared between windows; a move into another character's room is refused), L7 (the GM's Disband doesn't check the entry is upkeep; GM only, as before). Checked: L4 (Foundry skips a redraw that isn't forced for a closed window).

Decided with the owner for shrinking the bundle (2026-11-28), the recommended option each time except item 68:

68. (Owner, not the recommendation) The bundle is not minified; it stays readable. Recommended was minifying with every name kept (4.8).
69. All four windows load on demand, each its own chunk: the Bastion window (with its tabs and the queue dialog), the Turn Console, the run window and the presets window.
70. A window opens when its chunk has loaded: no loading indicator, no preloading. A failed load is logged, a notification asks to reload, and the next open tries again.
71. Chunks keep Vite's hashed names (`[name]-[hash].js`), in the dist root.
72. The entry budget is back to 270 kB.
73. Each on-demand chunk has a 60 kB budget, counted with what it imports that the entry doesn't load; a missing chunk fails the check.

Decided by Claude, open to revision (2026-11-28):

74. `preserveEntrySignatures: "allow-extension"`, so the entry exports what it shares with a chunk instead of Rolldown adding a file loaded at startup; the extra file left for code shared with several chunks is accepted (4.8).
75. Code review of shrinking, no critical or high findings. Fixed: M1 (the end-to-end spec checks the entry is fetched from one address, so chunks share its one copy), L1 (a failed load reported once however many opens waited), L2 (the build comment says what still gets an extra file). Accepted: L3 (the api's answers mean accepted, not drawn; in the README), L4 (an error thrown while reporting a failed load is lost; very unlikely).
76. Security review of shrinking, no critical, high or medium findings. Fixed: L1 (the GM-only windows check the GM again after their chunk loads), L3 (the size check stops on a built file importing one outside `dist`). Checked: L2 (the notification is a fixed string; logs carry no user data), every `import()` target is a fixed literal, and hashed names are no integrity check.

Still open:

- Are the tools' "Craft" lists in SRD 5.2?
- The design of a party-owned bastion, when it's picked up.

## 14. Risks

- dnd5e may change the signatures of the wrapped methods or the chat message models. Pin a tested version range, and run a self-check at startup that disables affected features with a warning.
- Load-order fights with modules that replace methods on the `dnd5e.bastion` instance.
- The DMG module's ids (events table, items) may change; keep fallbacks.
- Camp may grow into this space.
- Setup effort for presets; the overlay-only default keeps it optional.
- **Size:** the entry is about 250 kB of the 270 kB budget after loading the windows on demand (decisions 68 to 73), with about 20 kB of room; each window chunk has 60 kB (the Bastion window about 46 kB); the stylesheet has its own 12 kB budget. The next large feature needs minifying (4.8), more code on demand (the GM's handlers and audit, about 25 kB; the recruit pickers, about 5 kB), or a raise.
- **Chunks:** a chunk imports the entry by its relative address. If Foundry ever loaded the entry with a version query, the entry would run twice; the end-to-end spec checks it is fetched from one address. A chunk changed under an open page (a rebuild with a tab open) fails to load until a reload.
- **`isUndo`:** the module keeps its preset writes out of the GM's undo history with `isUndo: true`, which core uses itself but doesn't document (4.8). A later v14 build could change it; the GM's Ctrl+Z would then undo presets on the scene being viewed.
- **A partly applied batch:** `modifyBatch` stops at its first error without undoing earlier operations, and doesn't reject (4.8). A scene can be left partly changed until the next run; the module reads `presetApplied` back rather than trusting the result, and one batch per scene keeps the other scenes apart.
- **dnd5e's numbers:** prices use `getCraftCost` on the item, `CONFIG.DND5E.facilities` (sizes, order durations) and each creature's `attributes.price.valueInGP`; livestock is priced the way dnd5e's order dialog does it, whose own method is protected. If dnd5e changes these, the lookups fail closed and orders wait for the GM (decision 42), which is safe but noisy. There's no startup self-check.
- **Order of hooks:** the order record and the check before each advance must run before dnd5e moves rooms and before delivery. The completion wrapper runs the check first; it is tested, and must stay so when wrappers change.
- **Requests and the GM's load:** every costly order, payment, Deposit and Take is a round trip to the GM's client, in one queue per character. A slow or busy GM's client makes players wait (20 seconds at most before they're told).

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

| Date       | Step                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Branch           | State |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ----- |
| 2026-11-27 | Plan approved; own Foundry (`~/foundry/data-bastions`, port 30200) with dnd5e 6.1.2 and the DMG module                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `main`           | Done  |
| 2026-11-27 | M0: workspace from Modular Sound, `pnpm verify`, own test world, end-to-end smoke test for GM, Assistant and player                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `setup`          | Done  |
| 2026-11-27 | M1: payments, ledger, delivery to room storage, crafting limits, turn counter; end-to-end tests in the real world                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `setup`          | Done  |
| 2026-11-27 | Review round of M1 (code and security reviews): results saved before delivery and resumed at startup, safer payments, forfeit only for locked results, compendium items readable by the caps, rooms repaired at startup, role checks, escaping in notifications; entry budget raised to 64 kB (unminified build)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `setup`          | Done  |
| 2026-11-27 | M2, part 1: Orders and Maintain turns, absence and out of commission, neglect warnings, Bastion Events rolled from the DMG table (or a d100) with attack, lost hirelings, gold events, guests, treasure and bribes applied; a turn panel on dnd5e's Bastion tab; `api.bastion` actions for macros. Still open in M2: playing through several weeks, the Turn Console with dry-run, revert, Tidy and Calendaria integration, the events that need the owner's choice                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `turns`          | Done  |
| 2026-11-27 | Review round of M2 part 1: a turn is any real advance (manual mode no longer sticks), GM-only truth in a world setting (turn count, event rolled, out of commission, walls), events requested by players checked on the GM's client, one event per turn, bribes no longer unfreeze rooms, events never lost to an unusual table, neglect whispered                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `turns`          | Done  |
| 2026-11-27 | M3 basics: a region's configuration links it to a facility; labels on the map show each room's status, order and days left, coloured with a symbol; clicking a label opens the room's storage; `api.bastion.rooms(sceneUuid)`; visibility setting. Presets (M5) not started                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `turns`          | Done  |
| 2026-11-27 | Review round of M3 and the turn fixes: labels above every interaction layer, left-click to open storage (owner or GM only), hidden regions stay hidden, rooms() returns only what the user may see, narrower redraws, GM-state writes queued, neglect count and abandonment kept by the GM and cleared on return; a user README                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `turns`          | Done  |
| 2026-11-27 | M4 part 1: special facilities get hireling actors up to their slots (setting); a Barrack's recruit order adds up to four defenders, entries for one shared defender actor per bastion. Still open: roster window, slot table on enlarge, Menagerie/War Room/Teleportation Circle recruits, attack victims tagged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `staff`          | Done  |
| 2026-11-27 | Review round of M4 part 1: staffing and recruiting run one at a time per facility and record each hireling at once; slot counts capped at 12; recruit orders committed by the active GM only, never twice. Still open: removing staff when a facility is deleted, staff ownership following the character                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `staff`          | Done  |
| 2026-11-27 | M4 part 2: deleting a facility keeps its goods (moved to general storage, container removed) and releases the hirelings the module hired for it; staff ownership follows the character                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `staff-care`     | Done  |
| 2026-11-27 | Review of M4 part 2: approved; ownership sync no longer stops at one failure. Still open: a delivery racing a facility's deletion (share one queue), orders still pending on a deleted facility (deliver or refund them first)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `staff-care`     | Done  |
| 2026-11-27 | The two open items of facility removal: deletion runs in the character's delivery queue; results the facility still held go to general storage when owed nothing or paid, unpaid locked results are forfeited and a frozen order refunded, with a warning to the GM                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `staff-care`     | Done  |
| 2026-11-27 | The overnight report and the map screenshot moved into docs/; CLAUDE.md status brought up to date; `main` fast-forwarded to `staff-care` with the owner's OK                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `main`           | Done  |
| 2026-11-27 | M2 part 2, step 1 (8.1, 8.2): an owner who is away pays from the bastion's purse only (setting, on by default), with a clearer message when the purse falls short; a Deposit form on the Bastion tab moves coins into the purse, refused while away except for the GM                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `weeks`          | Done  |
| 2026-11-27 | M2 part 2, step 2 (8.1, 8.2): the GM's Turn Console, a window that shows what the next turn will do for each character and room (pure forecast in `domain/forecast.ts`, following dnd5e's `advanceTurn` and the module's hold on unpaid rooms); a button under dnd5e's turn button and `api.bastion.console()`; it refreshes at most once a second and advances the turn with dnd5e's own call. The size budget went to 150 kB (decision 12)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `weeks`          | Done  |
| 2026-11-27 | M2 part 2, step 3 (8.1, 8.2): week plans. A `weekPlan` flag on the bastion actor holds, per room, queued orders and one repeating order (`domain/week-plan.ts`), each with dnd5e's usage config checked on every read (`domain/order-config.ts`). "Queue" on the Bastion tab opens dnd5e's own order dialog, relabelled, and saves its result after the crafting limits; owners and the GM reorder, repeat and remove. A removed facility's queue goes with it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `weeks`          | Done  |
| 2026-11-27 | M2 part 2, step 4 (8.1, 8.2): play through weeks. From the Turn Console, the GM plays 1 to 60 turns: per week, free rooms replay their next queued order through `activity.use()`, the turn ends as dnd5e's advance (manual) or after the clock moves and dnd5e's daily progress finishes (calendar), and deliveries are awaited. A preview shows orders by week and any shortfall; an order that would wait for money stops the run with five choices. One summary card per character replaces dnd5e's turn cards. Size budget 200 kB                                                                                                                                                                                                                                                                                                                                                                                                                | `weeks`          | Done  |
| 2026-11-27 | M2 part 2, step 5 (8.1, 8.2): time jumps. A clock change of a turn or more outside a run, on the active GM's client, opens "Play through weeks" with the missed weeks filled in; manual mode plays them without moving the clock again, calendar mode plays only the turns' ends                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `weeks`          | Done  |
| 2026-11-27 | Review round of M2 part 2 (code and security reviews, neither with critical or high findings): Back after missed weeks forgets the jump; summary counts costs that become paid; no stray rejection from a failed clock; Deposit writes the purse from a fresh read; empty runs refused; only the GM's event cards with known kinds count; replays must match the room's order; stored plans read with limits. Fresh clone: install and verify pass                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `weeks`          | Done  |
| 2026-11-27 | M4 part 3, plan: the roster and the Menagerie and War Room recruits, nine choices answered by the owner (13, items 20 to 29)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `roster`         | Done  |
| 2026-11-27 | M4 part 3, steps 1 to 3 (8.4): the rules for moves, swaps, Menagerie space and War Room troops (`domain/roster.ts`, `menagerie.ts`, `war-room.ts`, `recruit.ts`); moves, swaps and dismissals with the GM's client deleting dismissed staff (`foundry/roster.ts`); the roster window, its Staff buttons and `api.bastion.roster`. Size budget 225 kB                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `roster`         | Done  |
| 2026-11-27 | M4 part 3, steps 4 to 6 (8.2, 8.4): Menagerie recruits through dnd5e's Compendium Browser, priced by CR, space by size; War Room lieutenants and one army with a headcount, lieutenants in attacks; upkeep charged at every advance, purse first, with a card for what can't be paid. End-to-end tests for the roster, both recruits and upkeep                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `roster`         | Done  |
| 2026-11-27 | Review round of M4 part 3 (code and security reviews, neither with critical or high findings): armies count only when their actor is the character's own; failed upkeep payments go on a card; lieutenants join the current slots; repeated dismissals reach the GM; the recruit pass is used once, one picker per double click, refused orders clear their choice; the dead leave their rooms first; flooded slot lists are bounded; the GM deletes only staff owned like the character; creatures only from compendiums the players can see                                                                                                                                                                                                                                                                                                                                                                                                         | `roster`         | Done  |
| 2026-11-28 | Payments on the GM's client, plan (folded into this file and deleted; 13, items 30 to 37): eight choices answered by the owner (User#query, players Observers of the bastion actor, week plan on the character, staff left as is, refuse with no GM online, the rules set costs and days, compare running orders with the GM's records before each advance, running orders accepted at upgrade)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `gm-payments`    | Done  |
| 2026-11-28 | Payments on the GM's client, steps 2 to 4 (8.2, 9): the rules' gold and days per order and the GM's order record (`domain/room-order.ts`, `order-cost.ts`, `order-record.ts`); requests to the active GM's client through `User#query`, with a 20-second timeout, the asking user named by the server, one leading tab per GM user and a wait for startup (`gm-request.ts`, `gm-handlers.ts`, `tab-leader.ts`, `live-gm.ts`); locked results, deliveries and order records kept on the bastion actor, and waiting for payment read from the ledger, with every reader following (`room-store.ts`)                                                                                                                                                                                                                                                                                                                                                     | `gm-payments`    | Done  |
| 2026-11-28 | Payments on the GM's client, steps 5 and 6 (8.2): the GM's client records and prices every order by dnd5e's rules, corrects the card and the room, checks the crafting limits again and prices Menagerie recruits itself; a run's replays are priced by the rules; costly orders are refused with no GM online (`gm-record.ts`, `record-price.ts`, `order-facts.ts`, `live-costs.ts`). Pay, Forfeit, Waive, Disband and Deposit as requests, with no coin writes left on players' clients (`gm-settle.ts`). Size budget 270 kB                                                                                                                                                                                                                                                                                                                                                                                                                        | `gm-payments`    | Done  |
| 2026-11-28 | Payments on the GM's client, steps 7 to 9 (7.1, 8.2, 8.3): the check before each advance, with the GMs' hold card (Accept, Reset), and `advanceTurn` refused on players' clients (`domain/order-hold.ts`, `order-audit.ts`, `hold-card.ts`); players become Observers of their bastion actor, with Maintain and presence as requests (`gm-turns.ts`, `gm-owned.ts`), Take from storage (`storage-take.ts`) and the week plan on the character; the schema 2 migration (`migration.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `gm-payments`    | Done  |
| 2026-11-28 | Payments on the GM's client, steps 10 and 11 (9, 11): end-to-end specs with a GM and a player in two browsers (`tests/foundry/gm-payments.spec.ts`), the other specs brought to the schema 2 layout, the full suite (43 specs) passing; the README (what players notice, known limits) and PLAN.md 9                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `gm-payments`    | Done  |
| 2026-11-28 | Review round of payments on the GM's client (code and security reviews; neither found anything critical, the code review nothing high, the security review three high, fixed or accepted as recorded in 13, items 43 to 49): the bastion counts only as a group actor naming the character with no player at Owner, and is found again when its pointer is changed; each room is checked on its own and held if its check fails, on any GM's advance; unrecorded sales get the price cap; one open order entry per room and at most 20 requests per user in 10 seconds; the migration moves locked results only with their ledger entry and caps what it moves; Accept and Reset waive the room's earlier entry; one queue per character for requests, deliveries, facility removal, upkeep and the check. Bundle about 262 kB. The end-to-end suite (43 specs) passes after the fixes. Fresh clone: install with the frozen lockfile and verify pass | `gm-payments`    | Done  |
| 2026-11-28 | `main` fast-forwarded to `gm-payments` with the owner's OK; CLAUDE.md status brought up to date                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `main`           | Done  |
| 2026-11-28 | Room presets and the Bastion window, plan (folded into this file and deleted; 4.8 and 13, items 50 to 63): facts checked in the v14 and dnd5e sources (modifyBatch, undo history, levels, tags on copy, ApplicationV2 tabs and themes, templates and the size check); ten choices answered by the owner (two branches, the budget raised for now, what presets record and capture, automatic apply, copy later, four tabs, everything moves into the window, code and a stylesheet, no Tidy)                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `presets`        | Done  |
| 2026-11-28 | Room presets, step P2: a stylesheet (`styles/immersive-bastions.css`, bundled as `immersive-bastions.css` and listed in module.json `styles`) built on Foundry's theme variables, with a 12 kB style budget; the entry budget raised to 330 kB for this step (the owner's decision). Entry 262.5 kB, styles 1.2 kB                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `presets`        | Done  |
| 2026-11-28 | Room presets, step P3 (the rules, test first): a room's preset state and its fallbacks (`domain/preset-state.ts`); one test point per placeable type and the level check (`domain/room-geometry.ts`); the look a preset records per type, checked by kind and size, and the dotted update to restore it (`domain/preset-look.ts`); presets read from a region with limits (`domain/presets.ts`); capture, the update plan with missing and doubled tags, and a summary (`domain/preset-plan.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `presets`        | Done  |
| 2026-11-28 | Room presets, step P4 (Foundry, test first): tagged placeables and what lies in a room, read from documents (`preset-docs.ts`); the tag guard that clears a copied tag in `preCreate` (`preset-tags.ts`); capture, clear and forget missing (`preset-capture.ts`) and showing presets on every scene (`preset-apply.ts`), each in one `modifyBatch` call with `isUndo: true`; the active GM's watch, 250 ms after the first change and at most once a second (`preset-watch.ts`); a facility's preset state (`rooms.ts`); the world setting "Apply room presets automatically"; presets stored as lists, which Foundry replaces on update                                                                                                                                                                                                                                                                                                             | `presets`        | Done  |
| 2026-11-28 | Room presets, step P5: the GM's presets window, one per room, built in code with the stylesheet and dnd5e's look in light and dark (`presets-view.ts`, `presets-window.ts`): the room's state now and the state shown, "Show the current state", and per state Capture (asks before replacing), Show, Clear (asks first) and Forget missing, each button labelled with its state; opened from a "Presets" button in the region's "Bastion room" field and `api.bastion.presets(regionUuid)`, redrawn as rooms and placeables change, closed with its region (`presets-ui.ts`). Checked in the test Foundry: the stylesheet loads once Foundry restarts (it reads `styles` at launch)                                                                                                                                                                                                                                                                  | `presets`        | Done  |
| 2026-11-28 | Room presets, step P6: end to end with a GM and a player in two browsers (`tests/foundry/presets.spec.ts`): the GM captures idle and working from the region's "Presets" button and from the api on two scenes; the player's research order turns the room to working on both scenes at once (a tile shown, a door opened, a lamp brightened) and the player sees it; a copied tile loses its tag; a deleted door counts as missing until forgotten. The full suite: 45 of 46 passed; the roster's drag test failed once and passed on its own                                                                                                                                                                                                                                                                                                                                                                                                        | `presets`        | Done  |
| 2026-11-28 | Room presets, step P7: the README (what presets do, how to capture, `api.bastion.presets`, the setting, known limits)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `presets`        | Done  |
| 2026-11-28 | Review round of room presets (code and security reviews in parallel, neither with critical findings): findings and what was done in 13, items 64 and 65. The full end-to-end suite passes but for the roster's drag test, which passes on its own and after the presets spec                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `presets`        | Done  |
| 2026-11-28 | Review round of room presets, the fixes (13, items 64 and 65): on its own a room changes only what its last preset set, so the GM's own changes stay; a drawing with no text is captured; players' drawings take no part; tags looked up in a map, and runs start only for the bastion's ledger, holds and locked results, at most once a second; a batch per scene, `presetApplied` read back, and a failing room reported once until it works; capture tags at most 200 and says how many were left out, or that it wasn't saved; the window's busy guard survives redraws; windows close with their scene; a user connecting starts a run. The presets spec now captures a drawing with no text. Full suite: 46 passed; the roster's drag test failed in three of four full runs and never on its own (left for the Bastion window branch, where the roster moves). Bundle 295.9 kB                                                                | `presets`        | Done  |
| 2026-11-28 | Room presets, fresh-clone check in the scratchpad: install with the frozen lockfile and verify pass. The `presets` branch is done; the Bastion window follows on `bastion-window`, on top of it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `presets`        | Done  |
| 2026-11-28 | Bastion window, step W1: the window, one per character for its owners and the GM (`bastion-window.ts`, `bastion-ui.ts`), built from tab parts; tabs marked up for screen readers with arrow, Home and End keys (`bastion-tabs.ts`); the focus on the open tab when it opens (Foundry's `[autofocus]`), kept on the same control across redraws (`focus-keep.ts`) and given back on close; the Overview tab with the turn panel, the purse and Deposit, moved off dnd5e's Bastion tab (now `turn-panel.ts`, `deposit-panel.ts`), and what needs attention (`bastion-alerts.ts`); a "Bastion" button on the sheet and `api.bastion.open(characterUuid, tab)`. Specs that drive the sheet's turn panel follow in W4                                                                                                                                                                                                                                      | `bastion-window` | Done  |
| 2026-11-28 | Bastion window, step W2: the Rooms tab (`bastion-rooms.ts`, `bastion-rooms-view.ts`): per room its state in words with the map's symbol, a progress bar (`role="progressbar"`), what the next turn does, its staff, Storage, its orders through dnd5e's own use, and for the GM a Presets button per linked region (`linkedRegions`); the week plan moved off dnd5e's Bastion tab below the rooms (`planState` now in `plan-panel.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `bastion-window` | Done  |
| 2026-11-28 | Bastion window, step W3: the Staff tab, the roster drawn and wired in the window (`roster-panel.ts`, renamed from `roster-window.ts`; the roster window and `roster-ui.ts` are gone), opened by the sheet's Staff button, the Turn Console's button and `api.bastion.roster`; the Ledger tab (`bastion-ledger.ts`), a table of open entries then the last 50 settled, with Pay, Forfeit, Waive and Disband as requests to the GM's client                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `bastion-window` | Done  |
| 2026-11-28 | Bastion window, step W4: end to end with a GM and a player in two browsers (`tests/foundry/bastion-window.spec.ts`): the player opens the window from the sheet's button, the open tab has the focus and the arrow keys and End move between tabs; opens a room's storage from Rooms; pays a waiting cost from Ledger through the GM; the GM waives an entry; the player maintains from Overview. The plan, purse, turns, recruits and roster specs now use the window (the roster's drag test waits out the roster's redraw first). Full suite: 51 passed                                                                                                                                                                                                                                                                                                                                                                                            | `bastion-window` | Done  |
| 2026-11-28 | Bastion window, step W5: the README (the window and its tabs, where the turn panel, purse, week plan and roster went, `api.bastion.open`, what isn't built)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `bastion-window` | Done  |
| 2026-11-28 | Review round of the Bastion window (code and security reviews in parallel, neither with critical findings): findings and what was done in 13, items 66 and 67                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `bastion-window` | Done  |
| 2026-11-28 | Review round of the Bastion window, the fixes (13, items 66 and 67): the lost `bastion.actorName` and `bastion.generalStorage` strings restored, with a test that every whole key given to a localize call exists (`tools/lang/keys.test.ts`); a redraw drawing the same changes nothing, and typed values survive one; the window stays within the screen; the focus and its return reset on every open, falling back to the open tab; the Turn Console's rows get a Bastion button; the rooms' and ledger's buttons are labelled with their room; progress capped; escaped selectors; world actors only; the sheet's button only for owners and GMs. Full suite: 51 passed. Bundle 313.3 kB                                                                                                                                                                                                                                                         | `bastion-window` | Done  |
| 2026-11-28 | Room presets and the Bastion window, plan folded into this file and deleted (13, items 50 onward)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `bastion-window` | Done  |
| 2026-11-28 | Bastion window, fresh-clone check in the scratchpad: install with the frozen lockfile and verify pass. Waiting for the owner's OK to fast-forward `main`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `bastion-window` | Done  |
| 2026-11-28 | `main` fast-forwarded to `bastion-window` (room presets and the Bastion window) with the owner's OK; CLAUDE.md status brought up to date                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `main`           | Done  |
| 2026-11-28 | Shrinking the bundle, plan (folded into this file and deleted; 4.8 and 13, items 68 to 76): facts checked in the Vite 8, Rolldown and v14 sources and by a probe build (minifying and keeping names, what depends on class names, how Foundry serves and caches chunk files, the size check's regex, how windows open); six choices answered by the owner (not minified, the four windows on demand, open when loaded, hashed chunk names, entry budget back to 270 kB, 60 kB per chunk)                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `shrink`         | Done  |
| 2026-11-28 | Shrinking the bundle, step 2: the size check reads imports with Vite's `parseSync` (`tools/size/imports.ts`), so imports sharing a line and `../` paths count; each `import()` target is a chunk with its own budget (`chunkBudgetBytes`, 60 kB), counted without what the entry already loads; a missing or non-literal target fails; chunk names set to `[name]-[hash].js`. Entry 313,272 bytes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `shrink`         | Done  |
| 2026-11-28 | Shrinking the bundle, step 3: helpers the entry needs moved out of the window modules (`run-ask.ts`, `outcome-text.ts`, `bastion-tab-names.ts`, one `REFRESH_MS` in `throttle.ts`); the Bastion window's tabs gathered in `bastion-window-chunk.ts`. No change in behaviour; entry 313,476 bytes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `shrink`         | Done  |
| 2026-11-28 | Shrinking the bundle, step 4: the loader (`lazy-load.ts`): one load per window shared while it runs, forgotten on failure; a failed load is logged and a notification asks to reload (`windows.loadFailed`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `shrink`         | Done  |
| 2026-11-28 | Shrinking the bundle, step 5: the Bastion window loads on demand from `bastion-window-chunk-<hash>.js` (45.7 kB of a 60 kB chunk budget), opened when loaded, with the focus to return to recorded at the click (`focused.ts`) and the character checked again after the load. Vite's lib mode keeps the entry's exports strict, so Rolldown moved code the entry shares with the chunk into a third file loaded at startup; `preserveEntrySignatures: "allow-extension"` lets the entry export it to the chunk instead. Entry 270,328 bytes. The Bastion window's end-to-end spec passes                                                                                                                                                                                                                                                                                                                                                             | `shrink`         | Done  |
| 2026-11-28 | Shrinking the bundle, step 6: the Turn Console, run window and presets window load on demand (`console.ts`, `presets-ui.ts`), with the same checks before the load, one load shared while it runs, a failed load reported and retried, and the region checked again after the load; the entry budget back to 270 kB. Rolldown still puts code the entry shares with two or more window chunks into a file the entry imports at startup (`html-<hash>.js`, about 26 kB, counted with the entry) and code shared by the windows only into `throttle-<hash>.js` (counted with each chunk). Entry 250,327 bytes; chunks: Bastion window 46,277, console 7,168, run 9,699, presets 9,223. The console, run, presets and Bastion window specs pass                                                                                                                                                                                                          | `shrink`         | Done  |
| 2026-11-28 | Shrinking the bundle, step 7: end to end (`tests/foundry/lazy-windows.spec.ts`): a player's page fetches no window chunk at startup and only the Bastion window's when it opens; a console chunk blocked with `page.route` shows the notification, the next open loads it, and later opens fetch nothing more. Full suite: 53 passed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `shrink`         | Done  |
| 2026-11-28 | Shrinking the bundle, step 8: the README (each window loads its own file on its first open; what a failed load shows)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `shrink`         | Done  |
| 2026-11-28 | Review round of shrinking the bundle (code and security reviews in parallel, neither with critical or high findings), the fixes: a failed load is reported once however many opens waited; the console, run and presets windows check the GM again after their chunk loads; the size check stops on a built file importing one outside `dist`; the end-to-end spec checks the entry is fetched from one address, so chunks share its one copy; the build comment says code shared with several chunks still gets an extra file. Accepted: the api's answers mean "accepted", not "drawn". Entry 250,423 bytes; the window specs pass                                                                                                                                                                                                                                                                                                                  | `shrink`         | Done  |
| 2026-11-28 | Shrinking the bundle, plan folded into this file and deleted (4.8, 8.9, 13 items 68 to 76, 14)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `shrink`         | Done  |
| 2026-11-28 | Shrinking the bundle, after the review fixes: the full end-to-end suite (53) passes; fresh-clone check in the scratchpad: install with the frozen lockfile and verify pass. Waiting for the owner's OK to fast-forward `main`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `shrink`         | Done  |
| 2026-11-28 | `main` fast-forwarded to `shrink` (windows load on demand) with the owner's OK; CLAUDE.md status brought up to date                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `main`           | Done  |
