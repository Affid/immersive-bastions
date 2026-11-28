# Plan: payments on the GM's client

Status: draft 2, 2026-11-28, with the owner's choices (section 4).
Branch: `gm-payments`, from `main`. Folded into PLAN.md and deleted when
the step is done.

## 1. Goal

Close the known limit in PLAN.md 9: costs, the ledger and the crafting
limits run on the acting user's client, so a player can bypass them. After
this step, the active GM's client works out every cost from the rules,
takes the money, keeps the books and delivers the results. Players ask it
to, and it checks who is asking.

## 2. Facts (checked in the source on 2026-11-27)

### 2.1 Foundry v14 `User#query`

| Question              | Answer                                                                                                                                                                                                                                          |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Call                  | `user.query(name, data, { timeout })`. The name must be in `CONFIG.queries` on both clients; module names need the module id as prefix.                                                                                                         |
| Who is asking         | The handler gets `(data, { user, timeout })`. `user` comes from the server (the socket's session), so it can't be forged.                                                                                                                       |
| Errors                | A handler that throws sends back its message only; the caller gets a plain `Error`. No handler for the name: no reply at all.                                                                                                                   |
| Timeout               | None by default. A user who disconnects at the wrong moment leaves the promise unsettled even with a timeout. We need our own timeout around it.                                                                                                |
| Data                  | Both ways must be JSON. Documents arrive as plain objects.                                                                                                                                                                                      |
| Target                | Must be active, or the call throws at once. Querying yourself works.                                                                                                                                                                            |
| Several tabs          | Every tab of the target user runs the handler; the first answer wins. A GM with two tabs would pay twice unless we guard it.                                                                                                                    |
| Who may ask           | The permission `QUERY_USER` (players have it by default; a GM can take it away). Nothing else limits who asks whom.                                                                                                                             |
| `game.users.activeGM` | The active GM with the highest role, then the lowest id. Assistant GMs count. No hook when it changes; `userConnected` fires for other users.                                                                                                   |
| GM still loading      | The server marks the GM active on connect. Queries wait in the GM's socket buffer and run after `game.ready` but before the `ready` hook. So `CONFIG.queries` must be filled in `init`, and our handler must wait until the module has started. |
| Socket instead        | `game.socket.emit("module.immersive-bastions")` also tells the receiver who sent it (server-set), but has no reply, so we would build our own request ids and answers. It needs `"socket": true` in module.json.                                |

### 2.2 Permissions

- **Observer** can read an actor, its items and flags, and open its sheets
  and its containers' sheets. It can't update the actor, its coins or its
  flags, and can't create, change or delete its items. The server checks
  this, not only the sheet.
- **Dragging out of an observed actor** onto your own character makes a
  copy; the original stays. With Shift (move), dnd5e then tries to delete
  the original, which fails and leaves both.
- dnd5e's currency transfer credits the target first and the source last,
  so from an observed actor it would make coins. The observer's sheet hides
  the button.
- **Ownership:** a non-GM can't change another user's entry or the default
  in `ownership`; the server refuses. They can change their own entry only.
  `flags.core.sheetClass` is not protected.
- **Chat messages:** the author and GMs may update them. Players author
  their own order cards, so they can edit a card's cost and paid state.
- **World settings:** GMs only (Assistants need `SETTINGS_MODIFY`, which
  they have by default).

### 2.3 dnd5e orders

- **dnd5e's order dialog shows gold and days as plain number fields to
  every user**, prefilled from dnd5e's rules. The module takes the gold as
  typed. So today any player can issue a craft at 0 gp and 1 day, without
  developer tools.
- `activity.use()` runs on the issuing user's client: it creates the order
  card (authored by that user) and updates the facility. Hooks see a copy of
  the facility from before the order. The gold is never stored on the
  facility; days become `progress.max`.
- Turns advance on the GM's client only (`confirmAdvance` needs a GM; the
  calendar path runs on the active GM). `advanceTurn` never checks
  `progress.paid`.
- What the GM can recompute:

| Order                         | Gold from the rules                                       | Days                     | What the GM must be told                                 |
| ----------------------------- | --------------------------------------------------------- | ------------------------ | -------------------------------------------------------- |
| Craft                         | dnd5e's `getCraftCost` of the item                        | from the same call       | whether the base item is bought (a choice, not a number) |
| Harvest                       | 0                                                         | the turn's length        | nothing                                                  |
| Build                         | dnd5e's size table for the chosen size                    | the same table           | nothing                                                  |
| Enlarge                       | next size minus current size                              | basic: table; special: 0 | nothing                                                  |
| Trade, buy goods              | the goods bought                                          | dnd5e's default          | nothing                                                  |
| Trade, buy livestock          | the creatures' prices added, rounded down                 | dnd5e's default          | nothing                                                  |
| Trade, sell livestock         | 0; the sale price is typed and becomes gold at completion | dnd5e's default          | nothing: price recomputable from the creatures sold      |
| Trade, "Fully Stock"          | no rule in dnd5e ("input the required cost")              | dnd5e's default          | cannot be recomputed                                     |
| Recruit, Menagerie            | the module's price by challenge rating                    | dnd5e's default          | the creature (checked)                                   |
| Recruit, Barrack and War Room | 0                                                         | dnd5e's default          | nothing                                                  |
| Change, empower, research     | 0                                                         | dnd5e's order duration   | nothing                                                  |

- Harvest lets the user pick any item and quantity. Nothing checks it
  today; it stays outside this step (section 8).

### 2.4 What players' clients write today

The full list has 24 writes. In short:

| Document                 | Written from a player's client today                                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Bastion actor (Owner)    | ledger entries (created and paid), purse, items delivered on Pay, week plan, turn record, `eventPending`, presence                       |
| Character and facilities | coins (paying, Deposit), `awaitingPayment`, `progress.paid`, `lockedBatch` cleared, `recruit`, slot lists (moves and dismissals), `army` |
| Order card               | `costs.paid`                                                                                                                             |
| Staff actors             | `status: "departed"`                                                                                                                     |

Already GM-only: completions and upkeep, events and attacks, the run,
recruits at completion, deleting staff, waive, out of commission, walls,
the GM state setting.

Worst case found: the GM's client, at startup, delivers whatever the
`pendingDeliveries` and `lockedBatch` flags on a facility say. Those
flags sit on the player's own facility, so a forged record makes the GM's
client deliver any item, or any amount of gold into the purse.

## 3. What this step can and can't protect

A player owns their character and its facilities. Foundry lets them change
those freely, with or without the module: their coins, a facility's
progress, its slot lists. No module can stop that, and this step doesn't
try.

What it does make sure of:

1. **The rules set the price.** Costs and days come from dnd5e's rules on
   the GM's client, not from what was typed in the dialog. The GM's own
   numbers are kept, for house rules.
2. **One writer for the books.** Only the active GM's client writes the
   ledger, the purse, the room storage, and the records of what the module
   will deliver. Players can read them.
3. **Nothing costly completes without its cost on the books.** Before each
   advance, the GM's client compares each running order with what it
   recorded. An order it has no record of, or one that changed since,
   waits for the GM.
4. **Nothing forged is delivered.** Deliveries, locked results and recruit
   choices come from the GM's records, not from flags on the player's
   facility.
5. **No double payments.** One client pays, one request at a time per
   bastion.

## 4. Choices

Each has a recommendation. The owner chose the recommended option for all
eight on 2026-11-28, and the design in section 5 follows them.

| Choice                    | Owner's answer                                 |
| ------------------------- | ---------------------------------------------- |
| C1 Transport              | `User#query`                                   |
| C2 Access                 | Observer                                       |
| C3 Week plan              | On the character                               |
| C4 Staff                  | Leave moves and dismissals as they are         |
| C5 No GM online           | Refuse with a message; free orders still work  |
| C6 Numbers differ         | The rules win; card and room corrected         |
| C7 Before each advance    | Compare with the GM's records; Accept or Reset |
| C8 Running orders upgrade | Accept as they are                             |

**C1. Transport.** (a) `User#query` to the active GM. (b) A module socket.
Recommended: (a). The server tells the handler who asked, the answer and
errors come back without our own bookkeeping, and module.json needs no
change. We add our own timeout and a guard against duplicate GM tabs.

**C2. Players' access to the bastion actor.** (a) Observer: they see the
purse, the storage and the ledger, and change them only through requests
to the GM. (b) Stay Owner, and move the books into a GM-only world setting;
the purse and storage stay editable by the owner.
Recommended: (a). It is the only way the purse and storage are kept by the
GM. A world setting would put every bastion's books into one value that
every client downloads, and that an Assistant GM may be unable to write.
The cost of (a): taking goods out of storage, Deposit, Maintain and
presence all need a GM online, and players can't put items into storage
themselves (the GM can; a "Send" is left for later).

**C3. Where the week plan lives.** (a) Move it to the character, so owners
edit it with no GM online; the GM recomputes costs when a run issues an
entry, so a forged entry gains nothing. (b) Keep it on the bastion actor,
with each edit a request to the GM; this also fixes the edit race in
PLAN.md 9, but planning then needs a GM online.
Recommended: (a).

**C4. Staff moves and dismissals.** (a) Leave them as they are: moves
change only the owner's own facilities, which they could edit anyway, and
dismissals already go through the GM's checks before an actor is deleted.
(b) Send both through the GM: one transport for everything, but moves
then need a GM online and protect nothing more.
Recommended: (a).

**C5. No GM online.** (a) Refuse, with "needs a GM online": paying,
forfeiting, Deposit, taking goods, Maintain, presence, and issuing orders
that cost something by the rules. Free orders still work. (b) Let costly
orders be issued anyway; the GM's client records their cost when it next
logs in, and they are paid then.
Recommended: (a), as PLAN.md 9 already decided ("no offline queue in v1").

**C6. When a player's numbers differ from the rules.** (a) The rules win:
the GM's client sets the card's cost and days and the room's days to the
rules' numbers, records the rules' cost, and tells the player. (b) Refuse
the order: the GM's client clears it from the room and tells the player
(livestock already sold can't simply come back). (c) Add the setting
"Players may set costs" (PLAN.md 8.2, never built), default off; when on,
the player's numbers stand.
Recommended: (a), and leave (c) out until a table asks for it. Orders
without a rule ("Fully Stock") wait for the GM, who pays or waives them,
as with the "GM decides" setting.

**C7. Checks before each advance.** (a) Before each advance and when the
GM logs in, the GM's client compares each running order with its record.
An order that costs something and has no record, or one that changed
since (another item, size or trade), stops making progress, and the GMs get
a card: "Accept" records it at the rules' cost, "Reset" clears the order.
(b) Check only when the order is recorded: simpler, but a player who edits
the facility or removes the module's hooks skips the cost. (c) Like (a),
and also check that enough days passed since the order was recorded.
Recommended: (a). (c) would catch a player who edits a facility's
progress to finish early, but GMs move progress by hand too, and the false
alarms would cost more than they catch.

**C8. Running orders when a world upgrades.** (a) Accept them as they are:
the migration writes a record for each running order, with its ledger entry
when there is one. (b) Check them like any other order: running orders that
cost something and have no ledger entry (issued before the module, or
typed as free) wait for the GM.
Recommended: (a). Nothing changes under a table's feet mid-order.

## 5. Design

### 5.1 Requests to the GM

- `foundry/gm-request.ts` (client side): `askGm(action, payload)`.
  - No active GM: refuse with "needs a GM online".
  - This client is the active GM: run the handler directly, as itself.
  - Otherwise `activeGM.query("immersive-bastions.request", ...)` with a
    request id, inside our own 20-second timeout. On timeout: "The GM's
    client hasn't answered; it may still go through." The windows redraw
    from the documents anyway.
  - `QUERY_USER` taken away: refuse with a message saying so.
- `foundry/gm-handlers.ts` (GM side): one query name, registered in
  `init`, and a table of actions. Each action checks its payload (types,
  lengths, counts) and the asking user, which comes from the server.
  - It waits until the module has started (queries can arrive before the
    `ready` hook).
  - It runs one request at a time per bastion (the existing `serial.ts`).
  - It answers `{ ok: true, ... }` or `{ ok: false, code }`; the caller
    shows the localized message. Throwing is kept for bugs.
  - **Duplicate GM tabs:** the browser's Web Locks pick one leading tab
    per GM user; the others answer late, after the leader, whose answer
    Foundry takes. (Built this way instead of handled ids in local
    storage, which Chrome syncs between tabs only eventually.) Web Locks
    need https or localhost; without them every tab answers, as before.
- Who may ask what:

| Action                                                         | Who                                                                   |
| -------------------------------------------------------------- | --------------------------------------------------------------------- |
| record order, pay, forfeit, Deposit, take, Maintain, presence  | an owner of the character, or a GM, under the presence rules as today |
| waive, disband for upkeep, headcount, accept or reset an order | a GM                                                                  |

For every action the GM's client checks that the bastion and the
character point at each other, that the facility belongs to the
character, and that items belong to that bastion.

### 5.2 Where records live

| Record                 | Today                                       | After                                                                                                             |
| ---------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Ledger                 | bastion actor, owners write                 | bastion actor, the GM writes; players are Observers                                                               |
| Purse, room storage    | bastion actor, owners write                 | the same, the GM writes                                                                                           |
| Waiting for payment    | facility flag `awaitingPayment`             | read from the ledger: the room's order entry is awaiting                                                          |
| Locked results         | facility flag `lockedBatch`                 | bastion actor flag `locked.<facilityId>`                                                                          |
| Deliveries in progress | facility flag `pendingDeliveries`           | bastion actor flag `pending.<facilityId>`                                                                         |
| Order record (new)     | none                                        | bastion actor flag `orders.<facilityId>`: what the GM recorded                                                    |
| Recruit choice         | facility flag `recruit`, read at completion | still asked for on the facility; the GM copies it into the order record at issue, and completion reads the record |
| Turn record, presence  | bastion actor, owners write                 | bastion actor, the GM writes on request                                                                           |
| Event request          | `eventPending` flag                         | gone: Maintain is a request, and the GM rolls at once                                                             |
| Week plan              | bastion actor                               | the character (C3)                                                                                                |

An order record holds what the GM checked: `{ entryId, order, craftItem,
quantity, buildingSize, trade: { operation, value, creatures, stocked },
days, costGp, recruit, issuedAt, by }`, read with limits like every flag.

### 5.3 Issuing an order

1. **Player's client, before the dialog** (`dnd5e.preUseActivity`): the
   vetoes as today (Maintain, away, waiting for payment from the ledger,
   locked results, crafting limits). These are for honest play; the GM
   checks again.
2. **After the dialog** (`dnd5e.preActivityConsumption`): the same rules
   function the GM uses gives the cost. If it costs something and no GM is
   online, refuse (C5).
3. **After dnd5e saves the order** (`dnd5e.postUseActivity`): ask the GM
   to record it, sending the facility, the card and the base-item choice.
   Nothing else: no amounts.
4. **GM's client:**
   - checks the user, the character, the facility, and that the room runs
     that order;
   - works out gold and days from the rules (`domain/order-cost.ts`, with
     dnd5e's own `getCraftCost` and size table read through the port);
     a GM who typed numbers in their own dialog keeps them;
   - checks the crafting limits; a refused craft is cleared from the room
     and the player told;
   - raises the room's days to the rules' days when shorter, lowers a
     livestock sale price to the creatures' worth when higher, and writes
     the rules' cost and days onto the card (C6);
   - for a Menagerie recruit, reads the creature itself (challenge rating,
     size, space, visible compendium) and prices it;
   - writes the order record and the ledger entry, then pays, waits, or
     defers as the payment setting says, from the owner's coins and the
     purse (purse only while away, as today);
   - answers with what happened, and the player's client shows it.
5. **A run's replays** (on the GM's client, from a player's plan) are
   recomputed like a player's order; only numbers a GM typed are kept.

### 5.4 Paying, forfeiting, waiving

- The card's Pay and Forfeit buttons and the upkeep card's Pay become
  requests. The GM's client re-reads the entry, takes the coins, writes the
  purse and the entry in one update, releases the room and delivers locked
  results from its own record.
- Waive stays GM-only and runs on the GM's client.
- dnd5e's own Pay buttons stay hidden on cards the module tracks.

### 5.5 Checks before each advance (C7)

- The completion wrapper on the GM's client runs the check before dnd5e
  moves any room: for each running order, compare the room with its order
  record (order, item, quantity, size, trade, days at least as recorded).
- Free orders with no record pass, after the crafting limits.
- An order that costs something and has no record, or one that changed,
  stops making progress. The GMs get a card: Accept (record it at the
  rules' cost, as a new entry the owner pays) or Reset (clear the room's
  order).
- Rooms wait for payment by the ledger, not by a facility flag, so
  removing a flag frees nothing.
- `advanceTurn` called on a player's client (another module's button, a
  macro) is refused with a notice: only the GM's client completes orders.

### 5.6 Storage and Deposit

- **Take:** an item dragged from a bastion actor onto a sheet the player
  owns (`dropActorSheetData`, and `dnd5e.dropItemSheetData` for container
  sheets) is stopped on the player's client and sent to the GM as a request
  to move it: created on the target with its contents, then deleted from
  storage. Refused while the owner is away, as Deposit is. The GM's own
  drags stay dnd5e's.
- **Deposit:** a request; the GM's client checks the coins against the
  character's, moves them, and puts them back if the second write fails.

### 5.7 Turn record, presence, recruit choices

- Maintain and presence become requests. Maintain rolls the event at once
  on the GM's client, which replaces the `eventPending` flag and its
  listener.
- Recruit choices are still made on the player's client (Compendium
  Browser, troop dialog). Only the GM's copy in the order record counts.

### 5.8 Migration to schema 2 (the first migration)

On the active GM's `ready`, before anything else the module does, for each
character's bastion with `schemaVersion` below 2:

1. Owners of the character become Observers of the bastion actor;
   `syncOwnership` does the same from now on. Staff actors stay owned like
   the character (names and portraits).
2. `lockedBatch` and `pendingDeliveries` move from the facilities to the
   bastion actor, through the existing readers and their limits.
3. `awaitingPayment` flags are removed; the ledger says it now.
4. The week plan moves from the bastion actor to the character (C3).
5. Each running order gets an order record, with its ledger entry when
   there is one (C8). A Menagerie recruit's choice is copied in once.
6. `schemaVersion` becomes 2. The GMs get one whispered note saying what
   moved.

### 5.9 What players will notice

- Costs and days follow the rules, whatever is typed in dnd5e's dialog.
- Paying, Deposit, taking goods out of storage, Maintain and presence
  need a GM online.
- Players can't drop items into storage themselves; the GM can.
- Answers take a moment longer (one round trip to the GM's client).

## 6. Steps

One commit per step on `gm-payments`, tests first, `pnpm verify` exit 0
read in its own step, commit in a separate command.

1. `docs:` this plan, with the owner's answers.
2. `feat:` the rules for costs and days per order, and order records (pure:
   `domain/order-cost.ts`, `domain/order-record.ts`).
3. `feat:` requests to the GM: the client call with its timeout, the GM's
   action table, user checks, one at a time per bastion, the duplicate-tab
   guard, the wait for startup.
4. `refactor:` records move to the bastion actor (locked results,
   deliveries in progress, order records); waiting for payment read from
   the ledger. Every reader follows (vetoes, forecast, map labels, run,
   cards).
5. `feat:` the GM records orders: recompute, correct, check limits,
   record, pay; run replays recomputed; Menagerie recruits priced by the
   GM; costly orders refused with no GM online.
6. `feat:` Pay, Forfeit, upkeep Pay and Deposit as requests; no more coin
   writes on players' clients.
7. `feat:` the check before each advance, with the Accept and Reset card;
   `advanceTurn` refused on players' clients.
8. `feat:` players become Observers: Maintain and presence as requests,
   the week plan on the character, Take from storage.
9. `feat:` the schema 2 migration.
10. `test:` end-to-end specs for the main flows with a GM and a player in
    two browsers, and the existing specs brought in line.
11. `docs:` README (what players notice, known limits), PLAN.md 9.

Then the code and security reviews (two agents, given the diff), fixes,
the fresh-clone check, the plan folded into PLAN.md and deleted, CLAUDE.md
status, and asking before fast-forwarding `main`.

## 7. End-to-end tests (GM and Player1 in two browsers)

1. The player issues a craft with 0 gp and 1 day typed: the card and the
   room show the rules' cost and days; the player's coins pay.
2. The player sees the purse and the storage, and an update to the bastion
   actor from the player's page is refused.
3. An order waiting for payment: the player's Pay on the card goes through
   the GM.
4. Deposit through the GM; refused while away.
5. Take: dragging an item from a room's container onto the character moves
   it.
6. The player swaps the craft item on their facility after it was
   recorded: at the next advance the room waits, the GM's card appears, and
   Accept charges the rules' cost.
7. Pay on completion: locked results live on the bastion actor; Pay
   delivers them.
8. A Menagerie recruit: changing the facility's `recruit` flag after
   issuing doesn't change the creature that arrives.
9. With the GM's page closed: Pay and Deposit say "needs a GM online"; a
   free order still works.
10. Migration: a world written the schema 1 way (flags on the facility,
    players Owner) comes back from the GM's reload as schema 2, with a
    running order accepted.

## 8. Not in this step, and limits after it

- A player can still edit their own character's coins and their
  facility's progress (finish early), as without the module.
- Harvest: dnd5e lets the user pick any item and quantity. Limits for it
  belong with M6 (outcomes and full caps).
- "Send" into storage for players.
- Two browsers logged in as the same GM, or two tabs on a table served
  over plain http (no Web Locks), can still both run a request.
  The module's other active-GM work (deliveries, upkeep) has the same limit
  with two tabs today; this step guards only requests.
- An Assistant GM as the active GM may lack `SETTINGS_MODIFY`, so the
  GM-only world setting (turn count, events) can't be written. Existing;
  noted, not fixed here.

## 9. Risks

- **Size:** the bundle was 209 kB of the 225 kB budget, and 236 kB after
  step 5. The owner raised the budget to 270 kB for this step
  (2026-11-28); shrinking stays its own step.
- **dnd5e's private bits:** livestock prices use a protected method of the
  order dialog; the module computes them the same way itself, and a
  self-check at startup compares the size table and `getCraftCost` with
  what the rules function expects.
- **Order of hooks:** the order record and the check before each advance
  must run before dnd5e moves rooms and before delivery. Covered by the
  wrapper order and tested.
- **Reviews of earlier steps** relied on flags on facilities in places
  this step moves; each reader changes in step 4, in one commit.

## 10. Progress (kept current, to pick up after a break)

Steps 1 to 11 are committed on `gm-payments`, each after `pnpm verify`
exited 0. The full end-to-end suite (43 specs, about 2.5 minutes) passed
after step 10.

| Step | Commit    | What                                                                                   |
| ---- | --------- | -------------------------------------------------------------------------------------- |
| 1    | `df22bc4` | This plan, with the owner's eight answers                                              |
| 2    | `fc61dd9` | `domain/room-order.ts`, `order-cost.ts`, `order-record.ts`                             |
| 3    | `c02f5d5` | `gm-request.ts`, `gm-handlers.ts`, `tab-leader.ts`, `live-gm.ts`                       |
| 4    | `0f77f9b` | `room-store.ts`: locked results, deliveries, records on the bastion                    |
| 5    | `78bf442` | `gm-record.ts`, `record-price.ts`, `order-facts.ts`, `live-costs.ts`                   |
| 6    | `7073c79` | `gm-settle.ts`: Pay, Forfeit, Waive, Disband, Deposit as requests                      |
| 7    | `8d1adc3` | `domain/order-hold.ts`, `order-audit.ts`, `hold-card.ts`                               |
| 8    | `781a642` | Observer ownership, `gm-turns.ts`, `gm-owned.ts`, `storage-take.ts`, plan on character |
| 9    | `9b8fa42` | `migration.ts`, schema 2                                                               |
| 10   | `4d0c1a4` | `tests/foundry/gm-payments.spec.ts`; the other specs follow the new layout             |
| 11   | `ad857c2` | README and PLAN.md 9                                                                   |

Decided while building (the owner was told in the session):

- The size budget is 270 kB for this step (owner, 2026-11-28); 257.6 kB
  after step 9.
- The two-tab guard elects one leading tab per GM user with Web Locks
  instead of keeping handled request ids in local storage (5.1).
- Containers can't be taken out of storage yet; their contents can.
- Held rooms show as waiting in the console, on the map and in a run's
  preview; a new order replaces a hold.
- Not built: the startup self-check of dnd5e's size table (section 9).
  The live lookups fail closed instead: with no sizes, a build or enlarge
  is unpriced and waits for the GM.

Still to do, in order:

1. Code review and security review (two agents, given the diff); fix
   CRITICAL and HIGH, and real MEDIUM findings when small; commit the
   fixes with `fix:` after `pnpm verify`; run the end-to-end suite again.
2. Fresh-clone check in the scratchpad: `git clone` the repo at
   `gm-payments` into a new folder, `pnpm install --frozen-lockfile`,
   `pnpm verify`.
3. Fold this plan into PLAN.md (7.1, 7.2, 8.2, 8.3, 9, 13 as decisions
   30 to 37, 17 progress rows) and delete this file; update CLAUDE.md's
   status and its "Where to pick up" (budget 270 kB).
4. Ask the owner before fast-forwarding `main`.

### Review findings (2026-11-28)

Code review: no CRITICAL or HIGH. To fix:

- M1: Accept and Reset on a hold leave the room's earlier open order
  entry awaiting (charged twice, or the room stays blocked after Reset).
  Close open `source: "order"` entries of the facility in the same update.
- M2: the check before an advance doesn't share the request queue, so it
  can race a recording (spurious hold, record without its entry). Run it
  through the same serializer, keyed by bastion id.
- L1: `how` in `gm-settle.ts` must be a string.
- L5: the doc comment above `auditDeps` in `start.ts` belongs to
  `gmActions`; note why the request and turn queues must stay separate.

Accepted, not fixed: M3 (editing `progress.value` to finish early; the
owner chose no time check, C7), L2 (a second GM's advance skips the
check), L3 (old flags left if their cleanup fails; nothing reads them),
L4 (a Deposit or Take retried after a timeout can run twice; noted in
the README).

Security review: three HIGH, two MEDIUM. Decided while the owner was
away (open to revision):

- H1 (fix): a player who changes the `bastionActor` pointer on their own
  character hides the bastion, so held and unpaid rooms advance and a new
  empty bastion is made. The bastion is found only if it is a group actor
  with the character's `ownerUuid` and no player at Owner; when the
  pointer doesn't lead to one, the GM's client looks for it among the
  world's actors and puts the pointer back. The migration finds schema 1
  bastions the old way.
- H2 (fix): the check before an advance stops at the first room that
  throws, then advances anyway. Each room is checked on its own and held
  if its check fails; the check runs on any GM's advance, and startup
  goes on past a failing character.
- H3 (partly accepted): a sale's gold comes from the facility's
  livestock and stock, which are the owner's data (dnd5e's own sheet lets
  owners add livestock). That is no worse than editing their own coins,
  which section 3 accepts. Fixed: an unrecorded sale found before an
  advance gets the same cap on its price as a recorded one. Documented in
  section 8 and the README.
- M1 (fix): forged order cards can flood the ledger. Recording refuses a
  room that already has an open order entry, and the GM's client takes at
  most a set number of requests per user in a short time.
- M2 (fix): the migration trusted schema 1 flags players could write.
  Locked results move only with an open locked ledger entry for that
  room; delivery records and item lists are capped in the readers; the
  GMs' note counts what was dropped.
- L1, L2, L4, L5 (fix): `how` must be a string; an enlarge's record
  compares the size; the record re-reads the room inside the queue; a
  client that isn't the active GM refuses at once instead of waiting.
- L3 (accepted): a Menagerie creature's compendium is checked for the
  players' sight at completion, not when the order is recorded.

Code review M1 and M2 are fixed together with these: Accept and Reset
waive the room's earlier open order entry; one queue, keyed by
character, serves requests, deliveries, facility removal, upkeep and the
check before an advance.
