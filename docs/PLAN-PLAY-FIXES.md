# Plan: fixes from the owner's play (`readable`, `map-labels`, `order-changes`, `storage-tab`, `draw-rooms`)

Status: approved by the owner on 2026-12-08, with the answers in section 10. Five branches, section 3. The mockup of C, D and E,
"Immersive Bastions: Order changes, Storage tab, Draw rooms (mockup)",
approved by the owner on 2026-12-08, with one change to D's purse
(section 7).

## 1. Goal

The owner's table played a session on 0.1.1 and found seven problems:

1. Some buttons, or groups of them (Save for the Workshop's tools), don't
   read as buttons, and players can't find them.
2. A Storehouse's goods are only visible deep in the facility's sheet.
3. A Barrack shows its defenders but not how many places it has.
4. An order can't be cancelled or changed, Maintain above all. Players
   should choose, cancel and change their orders, and the GM then locks
   them until they are done.
5. A room's label on the map is sometimes missing for a player.
6. Binding rooms means drawing every region by hand and picking its
   facility in the region's settings, 16 times over.
7. Players can't see their bastion's storage without a battle map. A
   proper tab, by room, with the purse.

## 2. Facts (read 2026-12-08, dnd5e 6.1.2, Foundry v14.370)

### 2.1 Buttons

- `.ib-btn` (gold border) and `.ib-primary` (gold fill) are the module's
  button looks. dnd5e's own `.dnd5e2 button` gives a light grey border on
  the card's light background, which barely shows.
- Buttons without either class: `room-modes-view.ts` (Save, Pour,
  Meditate, Stop), `rest-overview.ts` (a rest's pick), `research-list.ts`
  (the GM's research buttons), `training-list.ts` (Choose), `run-view.ts`
  (Play, Stop, Back in the run window). The rest use `.ib-btn`, `.ib-link`,
  `.ib-fname`, `.ib-tile` or a tab's role.

### 2.2 Trade and defenders on facilities

- `system.trade.stock {stocked, value, max}` is the goods' worth and the
  limit in gold; `trade.profit` the sale's premium in percent;
  `trade.pending {operation, value, creatures, stocked}` what a running
  Trade order buys or sells; `trade.creatures {value, max}` the livestock.
  dnd5e's own facility list showed "value / max" for stock (the list the
  module hides since `ux`, decision 199), so the figure went with it.
- dnd5e never changes `trade.stock.max` or `trade.profit` by level. The
  DMG module's Storehouse holds `stock.max` 500 and `profit` 10; the
  module's facility maker the same (`domain/facility-kit.ts`).
- The rules (DMG 2024, read in the installed DMG module): the Storehouse's
  purchases up to 500 GP, 2,000 GP from level 9 and 5,000 GP from level 13;
  its sales at 10 percent over the price, 20 from level 9, 50 from level
  13 and 100 from level 17. dnd5e's order dialog lets a purchase reach
  `stock.max - stock.value`.
- `defenders {value, max}`: the card says "N defenders" only when N is
  above 0, never the maximum; the Overview's figure counts defenders
  only. The Staff tab shows the maximum (`roster-view.ts`).

### 2.3 Labels on the map

- A player sees a room's label when: the region isn't hidden
  (`region.hidden`, which GMs always see through), the player owns the
  facility's character (setting `overlayVisibility`, default "owners"),
  the region has a canvas object, and no later label covers it.
- Foundry v14 makes a region's canvas object only while its level is
  viewed (`CanvasDocument#viewed`, `PlaceablesLayer#viewedDocuments`), and
  draws it asynchronously; a level change redraws the canvas
  (`canvasReady`). Placeables fire `drawRegion` and `destroyRegion`.
- The overlay redraws 50 ms after `canvasReady` and region changes and
  reads `region.object.center`; nothing redraws it when an object is
  drawn later. Labels are 220 px wide whatever the room's size.
- The region's "Bastion room" field lists "Character: Facility" for every
  character with facilities, so two actors of the same name look alike.

### 2.4 Orders

- dnd5e writes an order onto the facility when it is used: `progress
{value: 0, max: days, order, paid: false}`, the craft, the trade
  (`_finalizeTrade`: sold livestock leave `trade.creatures.value` at
  once and sit in `trade.pending.creatures`), the build's
  `building.size`; a special facility's Enlarge changes `size` at once.
- The active GM's client records each order (`gm-record.ts`): a ledger
  entry, an order record (`orderRecords`), the card marked, then pays
  (`payments.ts`, owner's coins then the purse) or waits. The ledger keeps
  one `payerUuid`, not how the coins were split.
- Ledger moves (`domain/ledger.ts`): awaiting to paid, waived, refunded
  or declined; paid to refunded. Nothing cancels an order today; PLAN.md
  8.2 has a refund table that was never built.
- Maintain (`turn-engine.ts`): one click, no confirmation, bars other
  orders this bastion turn and rolls the Bastion Event at once on the
  GM's client (`rollOnce`, once per turn by `rolledFor`).

### 2.5 Storage and regions

- Each room's storage is a container on the bastion actor (flagged with
  the facility's UUID), made at its first delivery; "General storage" for
  the rest. Players are Observers of the bastion actor. A drag from
  storage onto a character is stopped and the GM's client moves the item
  (`storage-take.ts`, request `take`).
- A room is a region with the flag `facilityUuid`, set from the region's
  configuration (`region-binding.ts`).

## 3. Branches and how the work is split

| Branch          | Items   | Size   | Mockup |
| --------------- | ------- | ------ | ------ |
| `readable`      | 1, 2, 3 | small  | no     |
| `map-labels`    | 5       | small  | no     |
| `order-changes` | 4       | large  | yes    |
| `storage-tab`   | 7       | medium | yes    |
| `draw-rooms`    | 6       | medium | yes    |
| `staff-slots`   | 8, 9    | small  | no     |

- **In parallel** (owner: "if it can be parallelized, do that"):
  `readable` and `map-labels` are built at the same time by two agents in
  their own git worktrees, while the mockups of the other three are made.
  Once the mockups are approved, `order-changes`, `storage-tab` and
  `draw-rooms` are built the same way.
- **One line at the end:** before the reviews each branch is rebased onto
  the one before (`readable`, `map-labels`, `order-changes`,
  `storage-tab`, `draw-rooms`), so `main` can still fast-forward.
- **One test Foundry:** only one agent at a time links its build into it
  and runs end-to-end tests; the others run unit tests only. The main
  session runs the full end-to-end suite on the rebased line.
- Each branch then has the usual code and security reviews in parallel
  and a fresh-clone check; `main` is fast-forwarded only with the
  owner's OK.

## 4. A: `readable` (items 1, 2, 3)

1. **Buttons look like buttons.** Every action button in the module's
   windows and cards gets `.ib-btn`, and a step's main action
   `.ib-primary`: the files in 2.1. A mode's Save turns primary once a
   pick differs from what is saved. A unit test fails on any
   `<button` in a view module without a class, so new ones can't slip
   back. After the build: screenshots of every Bastion window tab, the
   Turn Console and the run window, dark and light, as the GM and a
   player, sent to the owner.
2. **Trade figures on the facility's card and tile** (any facility with
   them, as dnd5e's list did): "Goods worth 120 of 500 gp, sold at +10%"
   when `trade.stock.max` is set; "Creatures: 2 of 3" when
   `trade.creatures.max` is set; while a Trade order runs, what it buys
   or sells ("Buying goods worth 200 gp").
3. **Defenders with their places:** "Defenders: 5 of 12" on the card and
   the tile whenever `defenders.max` is above 0, even at 0, drawn as
   slots like the hirelings; the Overview's figure "5 / 12" over all
   facilities.
4. **The Storehouse's limits by level** (owner: yes). The DMG Storehouse
   (room kind `storehouse`, no book room) gets `trade.stock.max` 500,
   2,000 or 5,000 and `trade.profit` 10, 20, 50 or 100 by the
   character's level (2.2). Written by the active GM's client, in
   `gm-services`: at login, when a Storehouse is made, and when a
   character's class levels change. It only raises a number below the
   level's, never lowers one, so a GM's higher house number stands.

**Notes from building** (`readable`, 2026-12-08):

- **Buttons.** The source test (`tools/source/button-classes.test.ts`)
  allows the tabs and four files whose buttons sit in someone else's
  markup: chat cards' `card-buttons` (`html.ts`, `choice-buttons.ts`,
  `rest-choose.ts`), which dnd5e styles as its own cards' buttons, and
  the Presets button in Foundry's region configuration
  (`region-binding.ts`). The research and training buttons, shared by
  chat cards and windows, got `ib-btn` too: no rule of the module
  matches in chat, so they keep dnd5e's look there. The Actors
  directory's Bastions button is made with `createElement` and stays
  Foundry's.
- **Main actions:** Write and Pick (research), a rest's pick, Who
  trained? and the run window's Play. Pour, Meditate and Stop stay
  plain, as a card's orders are its main buttons.
- **The run window** got the `immersive-bastions-window` class only,
  not `dnd5e2`, so its fields keep their look.
- **Save turns primary** when a select's value differs from the option
  drawn `selected`, on `change` and when drawn. The Bastion window now
  puts kept values back before wiring its panels (it was after), so a
  pick kept over a redraw keeps Save gold; no panel's wiring writes
  values.
- **Trade** is put in words in the entry (`trade-text.ts`), which
  `sheet-model.ts` and the Facilities tab share, as `outcome-text.ts`,
  so no file is shared by the window and sheet chunks alone. Added: a
  stocked facility without a limit (the Armory) says dnd5e's "Fully
  stocked"; a sale at cost (profit 0 or unset) leaves out "sold at".
  Numbers aren't grouped (5000), as the module's other gold figures.
- **Defenders** show when a facility has places or has defenders, as
  the roster does (so "Defenders: 3 of 0" can show). Slots are drawn
  up to 25, the slot table's most; hirelings share that cap (it was
  12). `slotsHtml` is in `html.ts`, which the entry and both chunks
  already share. The sheet's figure is the count alone when no facility
  has places. The slot styles moved to the shared scope for the tiles;
  the stylesheet's size is unchanged, so its budget stays 16 kB.
- **The Storehouse.** The login sweep runs in the active GM's `setUp`,
  after the bastions are set up and on its one load of `gm-services`;
  the watch (`storehouse-watch.ts`, in the entry) only listens to
  `createItem` (any facility or class), `updateItem` (a class's
  `system.levels`) and `deleteItem` (a class). Foundry resets the actor
  before those hooks, so `details.level` is current. The raise runs in
  the character's queue, as the slot table's does.
- **End-to-end, unrun:** `revert.spec.ts`'s Storehouse holds level 9's
  numbers now (profit 20, limit 2,000), so the raise writes nothing
  there, and its sale pays 60 gp instead of 55.
- **Sizes** after the four steps: entry 354.1 kB (5.9 kB left), Bastion
  window chunk 120.0 kB, `gm-services` 128.2 kB, `sheet-bastion`
  16.1 kB, stylesheet 15.4 kB; no new file in the build.
- **Open:** the screenshots for the owner (every Bastion window tab,
  the Turn Console and the run window, dark and light, GM and player),
  as the test Foundry was the other branch's.

## 5. B: `map-labels` (item 5)

The owner's report: a room of the player's own character; the GM saw its
label, the player saw her other rooms' labels but not this one; the
region's "Bastion room" was set. So the visibility setting isn't the
cause (it stays "owners", owner). Likeliest: the region is hidden, or
it is bound to a facility of another actor with the same name.

1. **Reproduce** each cause in 2.3 in the test Foundry with a GM and a
   player in two browsers, and record which shows the owner's symptom.
2. **Tell the GM who sees the label,** in the region's "Bastion room"
   field: "Players don't see this label: the region is hidden", "Only
   the owners of Hero see this label: Ann", "No player owns Hero", and
   which character's facility it is (with the actor's folder when two
   characters share a name).
3. **Redraw when regions are drawn:** on `drawRegion` and
   `destroyRegion` as well, and the label's place from the region's own
   shapes when it has no canvas object yet.
4. **Labels no wider than their room** (at most 220 px, at least 120 px),
   the text wrapping.
5. Whatever else the reproduction finds.

### Notes from building (2026-12-08)

- **Reproduced** in the test Foundry, a GM and Player1 in two browsers
  drawing the canvas (`joinWorld(browser, name, { canvas: true })`), on
  a scene with two levels, Ground (its initial level) and Upstairs. The
  player owns one character; another character has the same name:

  | Cause                                                                                          | GM sees           | Player sees                                     | The owner's symptom |
  | ---------------------------------------------------------------------------------------------- | ----------------- | ----------------------------------------------- | ------------------- |
  | The region is hidden                                                                           | yes               | no                                              | yes                 |
  | Bound to the same-named character the player doesn't own                                       | yes               | no                                              | yes                 |
  | The region is on Upstairs only; GM on Upstairs, player opening the scene on Ground             | yes               | no; her rooms on every level and on Ground show | yes                 |
  | Token vision on, her only token Upstairs; GM opening on the initial level, a region on it only | yes               | no                                              | yes                 |
  | Two 220 px labels 50 px apart                                                                  | both, one on top  | the same                                        | no                  |
  | A region's object drawn after the overlay's redraw                                             | not seen          | not seen                                        | no                  |
  | Basic facilities (Kitchen, Bedroom, Storage)                                                   | like special ones | like special ones                               | no                  |

  A region moved onto the player's level by an update got its label at
  once (the `updateRegion` redraw; the object is made in the same tick).
  One exploration run looked as if a label showed another room's name:
  the test had taken `createEmbeddedDocuments`' results in the order
  asked, which Foundry doesn't promise; the spec now finds items by name.

- **The owner's case:** the region was not hidden, bound to Audrey's
  Kitchen, which Audrey owns, and its `levels` held one level, the one
  the GM was viewing. v14 gives a region drawn on the canvas the level
  being viewed (`RegionPalette._getDefaultLevelData`); a region with no
  levels shows on every level. Each user's client views its own level
  (`Canvas._determineInitialLevel`, `Scene#_getAvailableLevels`): a GM
  the level last viewed in the session, else the scene's initial level;
  a player the same if she may view it, else the nearest level she may;
  with token vision, only levels where she sees a token of hers. A GM
  changing level doesn't move the players. So the likeliest explanation:
  Audrey's map showed another level of the scene than the GM's, and her
  other rooms were on every level or on hers.
- **Decisions:**
  - Labels still show only on the level the map shows. The field's line
    says "Only on Upstairs: players who view another level of this scene
    don't see this label." before who sees it; clearing the region's
    levels shows it on every level.
  - The line's cases, first match: the facility is gone (the list then
    showed "Not a bastion room" although the region was bound); the
    region is hidden; it is on none of the scene's levels; then the
    levels, if not all, and who: GMs only or everyone (the setting), the
    owners by name (`FoundryPort.ownerNames`, users with Owner, GMs left
    out), or nobody. It changes with the choice; the form redraws it
    after a save.
  - Same-named characters in the list: "Name (folder)", or
    "Name (actor id)" when the folders don't tell them apart.
  - A label's place comes from `region.bounds` (the document's shapes)
    when `region.viewed`, never from `region.object`: that getter makes
    an object outside the layer when read early, and was all 0.1.1
    looked at. `api.bastion.rooms()` gives `width` as well.
  - Label width: the room's, within 120 and 220 px, `breakWords` on.
  - `map-labels.spec.ts` (5 tests, about three minutes with two canvases).
    A client drawing the world's active scene holds socket events back
    until it is done, so the spec waits for the canvas and for the new
    scene before viewing it.
    `pnpm test:foundry map-labels` in a worktree called `wt-map-labels`
    runs every spec, as each path matches: use
    `tests/foundry/map-labels`.
- **Sizes:** the entry 350,759 to 353,063 bytes (6.9 kB left), the
  stylesheet unchanged at 15,365, no new chunk and no split.

## 6. C: `order-changes` (item 4)

The owner's model, approved: players choose, cancel and change their
orders; the GM locks them until they are done.

- **Setting** "Players can change orders until a GM locks them" (world,
  on by default). Off: as today, except that Maintain asks for a
  confirmation first, and only a GM cancels.
- **Open and locked:** an order is open from its record until it locks.
  It locks at a GM's **Lock orders** (the Turn Console's toolbar for
  everyone, a character's row for one) or at its first progress (a
  calendar midnight that moves it, or the bastion turn's end), whichever
  comes first. The record keeps `lockedAt`, written only by the GM's
  client. An order issued after a lock is open again until the next. A
  run's orders (the week plan) lock as they are issued. So an open order
  has made no progress, and a full refund is always right.
- **The owner, while open:** **Cancel order** and **Change order** on the
  facility's card (Facilities tab) and in the Overview's next steps, with
  a line saying until when it can change. Change cancels, then opens
  dnd5e's order choice for that facility.
- **Cancel** is a request to the active GM's client (`gm-services`),
  which checks the caller owns the character and the order is open (a GM
  may cancel any order), then in the character's queue:

| Order               | Cancelling puts back                                                    |
| ------------------- | ----------------------------------------------------------------------- |
| Craft               | the cost refunded; the craft cleared                                    |
| Harvest             | the craft cleared                                                       |
| Build (basic)       | the cost refunded; the facility stays unbuilt with no order             |
| Enlarge, basic      | the cost refunded; the size stays                                       |
| Enlarge, special    | can't be cancelled: it is done at once                                  |
| Trade, buy          | the cost refunded; `trade.pending` cleared                              |
| Trade, sell         | sold livestock back in `trade.creatures.value`; `trade.pending` cleared |
| Recruit             | a Menagerie price refunded; the record's choice dropped                 |
| Research            | the question's hidden page in the lore journal deleted                  |
| Change (Garden)     | the Garden's type before the order (kept on the record when issued)     |
| Empower, other free | the progress cleared                                                    |

- **Money:** a paid entry goes to `refunded` and its coins back where
  they came from. Payments start recording the split on the entry
  (`paidFrom`: copper from the character and from the purse); an older
  entry refunds into the purse. An awaiting entry goes to a new status,
  `cancelled`, shown as "Cancelled" on the Ledger.
- **Afterwards:** the progress, order record and hold cleared; the order's
  card marked "Cancelled" with its buttons gone; the bastion turn back to
  undecided when no other order was given in it.
- **Maintain** (setting on) is open too: **Give orders instead** takes it
  back, and its Bastion Event is rolled when it locks (a GM's Lock orders
  or the bastion turn's end), not at the click.
- **The GM:** Cancel on any order at any time; on a locked one a tick
  "Refund the cost" (off once it has made progress); **Unlock** on a
  character's row lets its owner change again.
- **Where the code goes:** the owner's buttons in the Bastion window's
  chunk; the request's name in a small entry file; the GM's work in
  `gm-services`; the card's "Cancelled" line in the entry; Lock and
  Unlock in the Turn Console's chunk.
- **Tests:** the lock and refund rules in the domain; the GM's action;
  end to end, a player cancels a paid craft and gets the coins back,
  takes Maintain back, and can't cancel after the GM's lock.

**Notes from building (2026-12-09).**

- The entry grows by 1,449 bytes over the branch's base (350,759 to
  352,208), under the 1.5 kB asked. The GM's work is in
  `order-change-chunk`, which `gm-services` loads on first use; the
  entry hands it `orderKit` (payments, owner check, presence, the event
  roll) in `order-change-wiring.ts`, with the request's name. Also in
  the entry: the setting, the record's card, turn and run lock in
  `gm-record.ts`, the payment's owner share, the Garden's types before,
  and the card's "Cancelled" line.
- The record's `lockedAt`, `messageId` and `turn` are read only by the
  chunks (`order-records.ts`); the entry's reader leaves them out.
- Orders lock before each advance as the turn log starts on the active
  GM's client (`startTurnLog`), before its snapshot, so an undo keeps
  them locked. Taking Maintain back is the same request, `how: "back"`.
- `paidFrom` is the copper from the owner's coins only; the rest came
  from the purse.
- A Garden's types before a Change are kept on the facility
  (`gardenBefore`, written by every applied Change), not on the record,
  which the entry reads. Cancelling a Change not applied yet changes no
  types.
- An order with days done counts as locked whatever its record says:
  records from before this branch have no `lockedAt`.
- The GM's client writes the card's line in its own words on the card's
  flag ("Cancelled by Arin Vale. 15 gp refunded."); the entry shows it
  escaped. The mockup's struck-through order line is left out, for the
  entry's budget.
- Maintain's question with the setting off is asked in the Bastion
  window's and the sheet's chunks (`maintain-ask.ts`).
- The cancel dialog's first line uses dnd5e's order name and the item
  ("Crafting: Longsword."), not the mockup's "Crafting a Longsword.".
  A GM also gets Change order on an open order.
- Unlock shows on a row with locked records; a Maintain locked by Lock
  orders stays locked, since its event was rolled.
- The rules the GM's chunk and both windows use land in a small shared
  chunk, `order-records` (4.7 kB); the windows share the dialog through
  `room-visits`. Bastion window chunk 133.3 kB, Turn Console 59.8 kB.
- `tests/foundry/order-changes.spec.ts` is written but not run (the test
  Foundry was in use). `turns.spec.ts`, `history.spec.ts` and
  `event-confirm.spec.ts` now turn the setting off, since they expect
  Maintain to roll its event at once; the first two press its new
  question. Those changes are not run either.

## 7. D: `storage-tab` (item 7)

- A **Storage** tab after Facilities (Overview, Facilities, Storage, Plan,
  Staff, Ledger, History, Guide); `api.bastion.open(uuid, "storage")`; a
  "?" to a short Guide line.
- The purse first, working in place (owner, on the mockup: "The purse
  in D can be fully functioning", in the coin row of the character
  sheet's inventory): dnd5e's coin icons with each denomination's
  count, as on the character's sheet; a Deposit row (a number per coin,
  through the existing deposit request) and a Take row that moves coins
  from the purse to the character (a new request to the GM's client,
  refused while the owner is away as Deposit is; the GM can always move
  coins). The Overview keeps its Deposit. Then a section per room with storage: each item's
  picture, name and quantity, **Take** (moves it to the character through
  the existing `take` request) and a drag as from the container's sheet;
  "Open" for the container's sheet. General storage last. Rooms with
  nothing stored on one line.
- For the owners and the GM; redrawn with the window's hooks.

### Notes from building (`storage-tab`, 2026-12-08)

- **Take for coins** is a new request, `takeCoins`. The entry only
  registers it (`take-coins-wiring.ts`, checking the caller owns the
  character); the work is in `gm-services` (`take-coins.ts`). It plans
  with `planDeposit` the other way round (`domain/take-coins.ts`, kept
  out of the entry), re-reads the purse, writes the purse first and
  then the character, and puts the coins back in the purse if the
  character's write fails. It is refused while the owner is away under
  the same rule as Deposit (the setting "While away, pay only from the
  bastion's purse"); the GM always can. Reading a request's coins moved
  to `readCoinRequest` in `domain/deposit.ts`, shared by both.
- **The coin rows** are dnd5e's `section.currency`, so the coin icons
  and their look come from dnd5e's own styles: the purse's counts are
  read-only fields, the rows number fields capped at what there is. The
  Storage tab's fields are named `data-ib-coins-in` and
  `data-ib-coins-out`, apart from the Overview's `data-ib-deposit`,
  because the window keeps typed values by attribute across all its
  tabs. Both rows and the Overview's Deposit share `coin-row.ts`, which
  now clears the fields once sent, so a second press can't send the
  same coins twice (the Overview's Deposit kept them before).
- **A container inside a storage** is listed as one row with Open (its
  sheet), not Take: `take` moves one item, and taking a container
  would leave its contents behind. Simpler and safe; the container's
  sheet still allows a drag.
- **Not listed:** items loose on the bastion actor, outside every
  storage. The module never puts any there (deliveries go into a
  facility's container or the general storage); a GM's hand-dropped
  item stays reachable from the actor's sheet.
- A Storehouse's goods line is `goodsLine` from `trade-text.ts`, now
  exported, so it reads as on the Facilities card: numbers as stored
  ("2000", not "2,000").
- The Overview's purse card keeps Deposit; its "General storage" button
  became "Storage", a tab link shown always (the tab lists every
  storage), so `wireGeneralStorage` went. The guide has an eighth
  section, Storage, after Money; its "?" sits beside the Storage tab's
  purse.
- **Sizes:** the entry grew 559 bytes (356,387 to 356,946 of 360,000):
  the request's registration and the tab name. The Bastion window
  chunk is 128,880 bytes, `gm-services` 129,594, the stylesheet 15,496
  (one rule for the coin row's wrap), so the budget raise to 18,000 the
  owner approved wasn't needed. The built file list is as before: no
  new split.
- `tests/foundry/storage-tab.spec.ts` was written but not run (the
  test Foundry was in use); `bastion-window.spec.ts` now reaches the
  general storage through the Storage tab, and `ux.spec.ts` counts
  eight guide sections. Neither was run either.

## 8. E: `draw-rooms` (item 6)

- GM only: **Draw on map** on each facility's card, and **Draw rooms on
  this scene** on the Facilities tab for every facility of the character
  not yet bound on the viewed scene.
- It switches to the Regions layer's rectangle tool and shows a banner
  over the canvas: "Draw: Smithy (3 of 16)", with Skip and Stop. The next
  region the GM draws on that scene gets the facility's name and binding
  (in `preCreateRegion` on the GM's own client), then the next facility
  follows. Stop, Esc or leaving the scene ends it. Any region tool works.
- In a new chunk only GMs load. To check first in v14: the tool names,
  and that drawing creates the region without opening its settings.
- Not chosen: regions placed automatically as squares by facility size
  (rooms on maps are rarely square, and moving and reshaping a region in
  v14 is slower than drawing it).

### Notes from building (2026-12-09)

- **Checked in v14's source** (14.370):
  - The Regions control is `regions` (`RegionLayer.prepareSceneControls`);
    its drawing tools are `rectangle`, `circle`, `ellipse`, `cone`,
    `ring`, `line`, `emanation`, `polygon` and `grid` (each
    `creation: true` with its `shapeData`), beside `select`,
    `templateMode`, `hole`, `snap`, `togglePalette` and `clear`.
    `canvas.regions.activate({ tool })` switches layer and tool.
  - Drawing makes the region at once: the Regions layer keeps
    `confirmBeforeCreation: false` (Tiles, Notes and Sounds open their
    sheet first), so `PlaceablesLayer#_commitDragLeftDrop` calls
    `RegionDocument.create(preview.document, { parent, controlObject })`
    and no configuration opens.
  - `preCreateRegion` runs only on the creating client
    (`ClientDatabaseBackend#preCreateDocumentArray`), with the pending
    document; its `updateSource` changes what is sent (the documents are
    the operation's data), and the hook's options are copied back onto
    the operation (`Object.assign(operation, options)`).
  - A drawn region is selected after it is made
    (`controlObjectAfterCreation`, `CanvasDocument._onCreateOperation`),
    and while a region is selected or its sheet is open, the next drawing
    becomes one more shape of it (`ShapeLayer#_onDragLeftStart`,
    `_commitDragLeftDrop`). So the hook sets `options.controlObject =
false`, and the mode releases selected regions when it starts. A
    room of two shapes: select it and draw, which adds to it and leaves
    the queue where it is.
  - A region gets the viewed level (`RegionPalette._getDefaultLevelData`),
    left as Foundry does. The banner names that level ("Level: Upstairs")
    when the scene has more than one; the region field's line from
    `map-labels` says the rest.
  - Template mode (on for players, off for GMs by default:
    `#templateMode = !game.user.isGM`) gives a region a measured
    template's look and flags; the mode turns it off.
  - Esc is Foundry's dismiss key (`ClientKeybindings._onDismiss`): it
    cancels a drag, closes the main menu, a context menu, a tour or the
    windows, releases selected objects, else opens the main menu. The
    mode listens on the window in the capture phase only while drawing,
    only to Esc without a modifier, outside fields and not during a drag
    (`canvas.currentMouseManager`: Foundry's Esc then cancels the
    drawing under way, a polygon say), and stops that one Esc there, so
    it doesn't also close the Bastion window or open the menu.
- **Choices the plan didn't settle:**
  - A region counts when the GM's own client draws it on the canvas, on
    the drawing's scene, and it isn't a room yet: Foundry's drawing asks
    to select it (`controlObject`); a paste, an undo or a region made by
    code without that option doesn't count.
  - A region tool already in use on the Regions layer is kept;
    otherwise the rectangle.
  - The queue moves on in `preCreateRegion`, before the server answers:
    a creation that fails (rare for a GM) or one undone with Ctrl+Z
    still counts in the notice. A facility deleted meanwhile is skipped.
  - The notice also names the facilities left when the drawing is
    stopped early: "No room drawn on Keep. Not drawn: Smithy, Bedroom."
  - A Draw button pressed while drawing ends that drawing (with its
    notice) and starts the new one; one mode serves every Bastion window.
  - The "On the map" line and the Draw buttons are the GM's only (scene
    names can give things away). The line sits above the card's small
    buttons, where Presets and Draw on map are, names each scene once
    and adds "not on Keep yet" when the facility isn't on the viewed
    scene. With no scene viewed, the slot bar says "View a scene to draw
    rooms on it." with no button; with every facility drawn, "Keep:
    every facility is drawn." with none.
  - "Draw rooms on this scene" takes the facilities in the cards' order.
  - The banner goes in Foundry's `#ui-top`, the top centre over the
    canvas: a group labelled "Drawing rooms", its line a `role="status"`,
    Skip's label naming the facility. It carries `dnd5e2` and
    `immersive-bastions-sheet`, so Skip and Stop take the shared `ib-btn`
    style, and a class of its own for its box.
  - The Bastion windows redraw on `createRegion`, `updateRegion`,
    `deleteRegion` and `canvasReady`, registered in the window's chunk.
- **Loading:** the mode is a chunk, `draw-rooms`, that the Bastion
  window's chunk loads on the first press (`room-draw-live.ts`, with
  `lazyUse`); players never fetch it. At first it imported `flags.ts`
  and `types.ts`, and the bundler split the entry's shared `types` file
  (a new `room-store` file). Now the window's chunk hands it the
  binding flag's key and a facility check (`DrawRules`, as `adopt-kit.ts`
  does), and the tab's words live in `domain/draw-place.ts`, so the
  chunk imports only `constants` and `html` and shares no module with
  the window's chunk (the size check would count that chunk in it).
- **Sizes:** the entry 356,952 to 356,986 bytes (34 more, 3.0 kB left);
  the Bastion window chunk about 4.5 kB more (106.4 to 110.9 kB as a
  file, 132,992 counted with its imports); `draw-rooms` 7,803; the
  stylesheet 15,365 to 15,762 of its 16,000 (not raised); no new split.
- `tests/foundry/draw-rooms.spec.ts` (four tests, a GM drawing the
  canvas, rectangles dragged with the mouse) was written but not run:
  the test Foundry was in use.

## 9. Budgets and release

- The stylesheet budget goes from 16 kB to 18 kB (approved with the
  plan): D and E need styles, and 0.6 kB is left. The entry has 9.2 kB
  left; C's GM work goes in `gm-services` and E in its own chunk.
- 0.1.2 after A, B and F (section 11), so the fixes reach the table
  quickly; 0.2.0 after C, D and E. Pushing and publishing each need the owner's OK.
- Decided with the owner on 2026-12-09, before eight hours away: 0.1.2 is
  fast-forwarded, pushed and published once every check passes, without
  waiting; 0.2.0 is built, reviewed and checked, with screenshots, then
  waits for the owner's OK. If C, D and E don't fit the entry's 360 kB, its
  budget goes to 365 kB, noted in PLAN.md; slimming waits for the
  optimizing step.

**Putting C, D and E together (2026-12-09).** D was rebased onto `main`
after 0.1.2, E onto D and C onto E; the conflicts were the places all
three add to (the GM's actions, the Facilities cards, the language
file, the README's table), each kept whole.

| Measure              | Size     | Budget                     |
| -------------------- | -------- | -------------------------- |
| Entry                | 359.4 kB | 360 kB (365 kB not needed) |
| Bastion window chunk | 157.4 kB | 150 kB, now 160 kB         |
| GM chunk             | 135.7 kB | the chunk budget           |
| `order-change-chunk` | 13.7 kB  | the chunk budget           |
| Stylesheet           | 15.9 kB  | 16 kB                      |

- The Bastion window's chunk is over 150 kB only with all three: the
  Storage tab, the Facilities tab's drawing lines and the order cards.
  A chunk the window loads on demand is counted with what it imports
  from the window's chunk, so moving code out of it doesn't lower the
  count: `queue-order.ts` loaded on the first "Plan an order" made the
  window 151.4 kB and its own chunk 158 kB. The chunk budget is at 160
  kB in a commit of its own, for the owner to approve with 0.2.0;
  otherwise the split waits for the size check to count a nested chunk
  without its importer, or for minifying.
- The three end-to-end specs ran for the first time and needed fixes
  in the tests only: the drawing follows the character's order of
  facilities, which Foundry keeps rather than creation's; a facility's
  storage is made with the facility, so the test fills that one;
  dnd5e's `use` needs the order's costs; the Overview's cards repeat
  the order buttons in a hidden panel; an unlock writes `null`, which
  the module reads as open.
- Code and security reviews of `main...order-changes`, neither with
  critical or high findings. Fixed: a cancel clears the room before its
  refund (a room that can't be cleared refunds nothing, so a refunded
  order never runs on) and writes its books in the bastion's turn
  queue, where a turn's close writes the turn record; orders lock
  before an advance in the character's queue, so a cancel asked for
  first finishes before anything moves and one asked for later finds
  the order locked; a take reads its item again in the queue, so two
  takes of one item move it once; "Give orders instead" is refused
  while the owner can't reach the hirelings, as a cancel is. Accepted:
  the order change's queue key read before the payload is checked (the
  serializer drops a key when its task ends, and anything but a
  character's uuid is refused before any write); coins written whole
  from a read in the character's queue, as payments always have been;
  the two-actor writes of Take and coins without a transaction (each
  puts back what it took when its second write fails); a region change
  redrawing open Bastion windows (typed values and focus are kept).

## 10. The owner's answers (2026-12-08)

1. The missing label was on a room of the player's own character; the GM
   saw it; the player saw her other rooms; the region was bound.
2. Label visibility stays as it is ("owners").
3. The lock model as recommended: a GM's lock or the first progress,
   whichever comes first.
4. The module applies the Storehouse's higher limits by level.
5. Build it with agents, in parallel where it can be.
6. The mockup: "all is nice", except that the Storage tab's purse works
   in place, in the style of the character sheet's coin row (section 7).

## 11. F: `staff-slots` (items 8 and 9, added 2026-12-08)

The owner remembered two more problems from the same session, and
approved this section ("yes") on 2026-12-08:

8. After dismissing a hireling, a player can't see how to add a custom NPC
   in its place.
9. A hireling with no room can't be moved into one.

Facts (read 2026-12-08):

- Dropping an actor onto a facility's occupant slots was only possible on
  dnd5e's facility lists, which the module hides since `ux` (decision
  199; PLAN.md 8.9 "Gone from the sheet"). Nothing replaced it, so a
  freed place can't be filled from the module's windows.
- The Staff tab's "Staff with no room" section (`roster-view.ts`
  `unplacedSection`) offers only Dismiss: no "Move to" list, and its rows
  can't be dragged onto a room.
- Auto-staffing (`staff.ts` `staffFacility`) hires up to a facility's
  slots; dismissing deletes only the module's own hirelings.

What changes:

- **Hirelings with no room** get the same "Move to" list as the others
  (rooms with a free place), and their rows drag onto a room.
- **A free hireling place** shows as a row, "Free place", with **Hire** (a
  new hireling named as auto-staffing names them, made by the active GM's
  client and filed in the character's Bastions folder) and **Add an NPC**
  (a list of the NPC actors the user owns; every NPC for the GM), and a
  hint that an NPC can also be dragged there from the Actors directory or
  a compendium.
- **A custom NPC goes in as it is:** it is linked, never deleted when
  dismissed (only the module's own hirelings are), and its ownership is
  left alone. An actor from a compendium is first copied into the world by
  the GM's client (players usually can't create actors) and filed in the
  character's Bastions folder.
- **The same rules as moves:** never more than the facility's slots,
  lieutenants and the War Room as today, and nothing while the owner is
  away and out of touch or out of commission.
- Shipped in 0.1.2 with A and B: it restores something `ux` took away. No
  mockup; screenshots of the Staff tab, dark and light, go to the owner.

**Notes from building** (`staff-slots`, 2026-12-08):

- **A compendium NPC becomes the character's hireling:** the copy gets
  the module's flags, is owned like the character, is filed in its
  folder by the folder watch and is deleted when dismissed, as a
  Menagerie copy is. Only world NPCs go in as they are (no flags,
  ownership untouched, never deleted). The staff-ownership sync and
  `retiring` only touch actors with the module's flags, so they leave a
  world NPC alone; a test checks a player's dismissal keeps it.
- **What the GM's client refuses** (`staff-add-npc.ts`): an actor that
  isn't an NPC, a world actor the caller can't observe (a GM may add
  any), a compendium the caller can't see, any of the module's actors
  except the character's own hireling with no facility, and an NPC
  already working in any bastion. It reads the facility and its free
  places itself, and the owner's presence from the bastion and the GM's
  state.
- **One queue:** Hire and Add an NPC fill a place in the facility's
  staffing queue (`staffQueue`, `staff.ts`), so a request and
  auto-staffing never fill the same place twice.
- **Free places** show only to those who may fill them (the owner while
  present or in touch, and the GM), one row per place, at most 12, as
  the roster's slot dots. The drag hint shows once under a facility with
  free places. A hireling with no facility can be moved, not swapped,
  and only a hireling with no status (not departed or dead).
- **Add an NPC** leaves out the module's actors and those already in this
  bastion; when none is left it says so and points to a compendium. Its
  dialog is `live-form.ts`, which `outcome-ask` already used: the
  bundler now puts it in a small shared file, `live-form` (0.9 kB),
  loaded with either chunk. The entry isn't split.
- **A drop** reads Foundry's drag data (`text/plain`, `{type: "Actor",
uuid}`); a facility without a free place warns before asking.
- **End-to-end, unrun:** `roster.spec.ts` adds Hire (filed in the
  hero's folder), the Move to list of a hireling with no facility, Add
  an NPC with a player's own NPC kept when dismissed, and a Guard
  dropped from `dnd5e.actors24`. Its cleanup now deletes the hero's
  folder too.
- **Sizes:** entry 354,648 bytes, 565 over the branch's base (354,083):
  the request's name, its caller check and six names the chunks import.
  Bastion window chunk 128.5 kB, `gm-services` 132.8 kB, stylesheet
  15.4 kB (unchanged; no new class).
- **Open:** the screenshots of the Staff tab for the owner, dark and
  light, as the test Foundry was another branch's.

**Decided with the owner on 2026-12-09** (after the reviews):

- **Auto-staffing fills a facility once,** when it is built or enlarged
  (owner: "once on build and enlarge"). The code review found that every
  active GM login filled each special facility's free places again, so a
  place a player freed for their own NPC was refilled. Auto-staffing now
  marks the facility it fills (the facility flag `staffed`); the login
  sweep staffs only a facility with no mark and no hirelings, one built
  while no GM was on. A facility staffed before 0.1.2 and since emptied by
  dismissals has no mark and is filled once more at the first login.
  Filling a place by Hire, Add an NPC or the GM's button marks the
  facility too (follow-up review), and the GM's client counts at most 12
  free places, as auto-staffing fills, since the item's slots are the
  owner's to edit (follow-up security review).
- **A button for the GM to staff a facility** (owner: "A button for DM to
  staff a facility", on the Staff tab): "Hire for every free place",
  beside a facility with free places, sends a hire per place through the
  active GM's client and stops at a refusal.
- **The reviews** (code and security, no critical or high). Fixed: Add an
  NPC asked Observer on the GM's side but listed only owned NPCs, so a
  forged request could add an NPC the player merely observes; the GM's
  side now asks ownership too. A player gets one answer ("That NPC isn't
  yours to add.") for an actor that is gone or not theirs, and a pack they
  can't see is refused before anything is read from it. A world NPC is
  checked again in a turn of its own, so two characters asking for it at
  once don't both get it. A hireling or compendium copy made for a place
  is deleted if the facility's update fails. Accepted: a drop on the War
  Room says "full" in the player's client, where the GM's side says
  "fixed"; no rate limit on the request, which free places bound; the
  label's 120 px minimum is wider than the smallest rooms, so it stays
  readable.
- **Follow-up reviews** of these fixes and the two changes above (code
  and security, no critical, high or medium beyond the mark): the cleanup
  of a made actor no longer hides the facility's error; the GM's button
  stopping at a refusal is tested.
- The Storehouse's limits, end to end on 2026-12-09 in the test Foundry:
  a class raised from level 8 to 9 gave 2,000 gp at +20%; a second class
  reaching 13 gave 5,000 gp at +50%; deleting it left them.
