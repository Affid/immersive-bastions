# Plan: revert last turn, and a turn log

Status: draft 1, 2026-12-02. Branch `revert`, from `main`. The owner
asked for the plan and an HTML mockup first, then left for six hours
saying to work on alone. So every choice below is Claude's
recommendation, and the code was built on these recommendations, one
commit per step, open to revision when the owner is back (as decisions
9 and 10 were in 2026-11). The mockup of the console's preview, dark
and light: https://claude.ai/artifact/EQBoLSE6sfXB5oivRNua97 (private).
When done, this file folds into PLAN.md
(7.1, 8.1, 8.9, 9, 10, 11, 13, 14, 17) and is deleted.

## 1. Goal

- **Undo the last bastion turn:** the GM undoes it from the Turn
  Console, with a preview of what will and won't be undone and a
  confirmation inside the window. An `api.bastion` action does the same
  for macros.
- **A turn log** on the bastion actor, written by the active GM's
  client at each turn's end, shaped so a History tab can read it later.
  The tab itself is not part of this branch.

## 2. What a turn changes (read from the code, 2026-12-02)

Three read-only searches went through dnd5e 6.1.2's `dnd5e.mjs` and the
module's turn code; the facts below carry file names so they can be
checked again.

### 2.1 When the turn's work runs

| Mode     | Call                                                                                                                      | What it does                                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Manual   | dnd5e's turn button: `confirmAdvance`, `advanceAllBastions`, then `advanceAllFacilities(actor)` per character, one by one | The days and the turn's end in one call                                                                                 |
| Calendar | Each midnight: `advanceAllFacilities(actor, { duration: midnights, turn: false, performUpdates: false })`                 | Progress only; not a turn's end                                                                                         |
| Calendar | dnd5e's turn button: the same chain with duration 0                                                                       | The turn's end only: dnd5e repairs shut facilities, clears stale orders and posts its card; the module's turn work runs |
| Either   | A week of "Play through weeks": `advanceAllFacilities(actor, { runWeek: true, summary: false })`                          | As a manual turn; the run replays queued orders before it and, in calendar mode, moves the clock first                  |

Inside the module's wrapper of `advanceAllFacilities` (`completions.ts`),
in order: the check before an advance (`audit`, any GM), the visits'
and meditation's days (`beforeAdvance`), dnd5e's own advance (each
facility's `advanceTurn` wrapped, then one batch update of the
facilities, then dnd5e's card), upkeep (`onAdvance`), then, on the
active GM's client at a turn's end only, the turn count and the turn
work (`recordActorTurn`: the lapse of old choices, then
`closeBastionTurn`: neglect, the event, the turn record, the GM's
state). Deliveries, recruits and outcomes run afterwards in the
character's queue, once dnd5e's batch update reaches the GM's client.

### 2.2 dnd5e's writes

| What                | Where                                                                                                                                                                                                                                                                                                |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Facility progress   | `system.progress` (value, max, order, paid); a finished order resets to 0 / null / "" / false                                                                                                                                                                                                        |
| Repair              | `system.disabled` back to false at a turn's end (not on the calendar's midnights)                                                                                                                                                                                                                    |
| Build, enlarge      | `system.building.built`, `system.size`                                                                                                                                                                                                                                                               |
| Craft               | `system.craft.item` to null (the quantity stays)                                                                                                                                                                                                                                                     |
| Trade               | `system.trade.pending` cleared; `trade.stock.stocked`, `trade.stock.value`, `trade.creatures.value` by the order                                                                                                                                                                                     |
| Its card            | One `bastionTurn` message per character, speaker the character: orders, `items[{ uuid, quantity, claimed }]`, `gold{ value, claimed }`. The module marks them claimed when it takes the results (`preCreateChatMessage`). Claiming from the card creates the item on whatever sheet it is dropped on |
| Its record of turns | The world setting `dnd5e.bastionTurns` (world times), appended once per press of its button, after every character, not awaited; the module appends one per week of a run                                                                                                                            |
| Nothing else        | `advanceTurn` creates no items, touches no coins and no other document; recruit, research, empower and change only reset progress                                                                                                                                                                    |

dnd5e keeps no earlier values anywhere. Its data model accepts every
earlier value back (`progress.value` down to 0, `max` a number or null,
`order` any text, `built` false, a known size).

### 2.3 The module's writes during a turn

| Step                      | Documents and fields                                                                                                                                                                                                                           | Record of what it made                                          |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Check before an advance   | Holds and order records on the bastion; free orders recorded (the facility's days, quantity, a capped sale); the turn record set to Orders; Inner Peace; a Sanctum's or Demiplane's rite effects (old ones deleted); hold cards                | Holds and records carry the world time                          |
| Visits                    | `visits.<facility>.daysLeft` counted down, ended visits deleted, a card each                                                                                                                                                                   | None                                                            |
| Meditation                | `meditation.days` up; at seven, the record deleted, the owner's Fortify Self effect created (an older one in the same slot deleted), a card                                                                                                    | The effect names its slot and bastion                           |
| Results kept for delivery | `deliveries.<facility>.<key>` added, then removed once delivered                                                                                                                                                                               | The only list of what was delivered, removed at the end         |
| Delivery                  | Items created in a room's container (or on the character), or stacked onto a matching item (quantity up); gold into the purse (or the character); a container made the first time                                                              | Items carry only `sourceUuid`; stacks don't say what they added |
| Locked results            | `lockedResults.<facility>`, the ledger entry, a locked card                                                                                                                                                                                    | The entry id and time                                           |
| Nothing made              | The owed entry waived                                                                                                                                                                                                                          | Time                                                            |
| Order record              | `orderRecords.<facility>` removed when the order is done                                                                                                                                                                                       | Removed whole                                                   |
| Recruits                  | Barrack defenders appended to `defenders.value`; a creature, lieutenant or army actor created and put in the slots; the army flag; the shared defender actor made once; the facility's `recruit` flag removed; a visit (Teleportation Circle)  | None tie an actor to the turn                                   |
| Guildhall                 | 500 gp into the purse, or barrels created in storage (no module flag), a card                                                                                                                                                                  | None                                                            |
| Outcomes                  | Research: a request, a hidden page in the lore journal (the journal and its folder the first time), a card; the trinket; trainings, gifts, Theater choices; the Gaming Hall's winnings into the purse                                          | Requests and choices carry the turn                             |
| Upkeep                    | Ledger entries (source upkeep), paid from the purse, then the character's coins; an unfed card                                                                                                                                                 | `createdAt`                                                     |
| Lapse of old choices      | Choices, trainings and Theater choices deleted; opportunities and bribes declined; a room shut for an unpaid bribe; a held or Inner Peace event applied; a lapse card                                                                          | Deleted whole                                                   |
| Neglect                   | A warning card (no module flag); `abandoned` in the GM's state                                                                                                                                                                                 | None                                                            |
| The event                 | `rolledFor` in the GM's state; the table's draw card; a choice (held, Inner Peace, opportunity, bribe, discovery, aid) and its ledger entry; the event card                                                                                    | Choices carry the turn                                          |
| The event's effects       | Gold into the purse (visitors, refugees, a guest); `guests`; an art object in general storage (no flag); a shut room (lost hirelings, no defenders left); `defenders.value` without the dead; a dead creature's `status`; the Armory unstocked | None                                                            |
| The turn's end            | `turn` (index, time), `turnRecord` (mode back to undecided), the GM's state (`turn`, `idleTurns`, `abandoned`)                                                                                                                                 | Earlier values overwritten                                      |
| Slot table                | After an enlarge, the room's slots raised and hirelings hired (`slot-watch.ts`), outside any queue                                                                                                                                             | None                                                            |
| Folders                   | A new actor filed in the character's folder (the folder made when first needed)                                                                                                                                                                | None                                                            |

What a turn never does: delete an actor or a stored item, change
presence, or touch the week plan. Neglect never touches staff; lost
hirelings only shut a room. A run's own writes (presence before the
first week, replayed orders, the week plan, the clock, the summary
card) happen before each week's advance or after it, not inside it.

### 2.4 What follows

Almost nothing a turn writes says what it made or what was there
before. Recording an undo step at each of the sixty-odd writes would
touch thirty files and would break the next time a write is added.

**Recommendation: snapshots.** The active GM's client reads the
bastion's documents just before the turn's work and again once it has
settled, and keeps the difference. Every write is covered, including
dnd5e's, whatever code made it. Not chosen: an undo step per write.

## 3. Decisions

### 3.1 Native progress (8.1 said revert leaves it alone)

Leaving dnd5e's progress alone does not leave a consistent world. If
the module takes back a finished order's results but the facility stays
reset, the order is lost. If it keeps the results and the order runs
again, they are delivered twice. A shut room stays repaired, and a
built facility stays built with its gold refunded.

**Recommendation:** the snapshot covers each facility's
`system.progress`, `craft`, `trade`, `building`, `size`, `disabled`,
`hirelings`, `defenders` and the module's flags on it, and the undo
puts them back. 8.1's line changes.

### 3.2 The snapshot

What is read, before and after, for the character whose turn it is:

| Document                                         | What                                                                                                                         |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| The bastion actor                                | The module's flags (not the turn log itself), the purse, each item's name, quantity and container                            |
| The character                                    | Its coins, each item's name, quantity and container, the facilities' fields above, the effects that carry the module's flags |
| The module's staff of that character (`staffOf`) | Name and the module's flags                                                                                                  |
| The GM's state for the bastion                   | The world setting's entry                                                                                                    |
| The lore journal                                 | Its pages: name, text, who can see it                                                                                        |
| dnd5e's card of that turn                        | Whether its items and gold are claimed                                                                                       |

What is kept, the **undo record:** each changed field with its value
before and after; each document made, with what it looked like; each
document deleted, whole, so it can be made again (only the module's
effects are ever deleted in a turn). Coins as before and after per
coin.

**Start:** on the active GM's client, inside the wrapper, after the
check before an advance (that check's bookkeeping belongs to orders
given before the turn, as a player's order does) and before the days
pass. Only for a turn's end that isn't a repeat, only for a character
whose bastion already exists.

**End:** after the turn work, once the character's deliveries are done
(polled, as a run waits for them, 30 seconds at most) and the
character's queue is empty. The wrapper doesn't wait for it, so
dnd5e's next character isn't held up. The slot table's work after an
enlarge moves into the character's queue (it is the one write that ran
outside any queue), so the end waits for it too. If the end can't be
read in time, the log keeps the turn's summary without an undo record.

### 3.3 What can't be undone cleanly

Candidates: an item a player took or used, gold already spent, an
actor deleted since, a card or choice already answered, a page the GM
answered, a new order on a facility the turn changed.

**Recommendation: all or nothing, per character.** Before writing
anything, the GM's client compares every part of the record with the
world now. A field counts as matching when it still holds its value
after the turn, or already holds its value before it. A document the
turn made must still be there, unchanged in what was recorded. If
anything doesn't match, nothing is undone for that character, and the
preview names each thing that blocks it, in the GM's words ("Potion of
Healing is no longer in storage", "Smithy has a new order").

Two exceptions, because they change for reasons unrelated to the turn:

- **Coins** (the purse, the character's) go back by the difference,
  coin by coin, so a deposit since doesn't block. It blocks only when a
  coin would go below zero ("The purse no longer holds the 120 gp the
  turn brought").
- **A renamed staff actor** still matches (players may rename their
  staff, 7.4); its name stays as the player chose.

Not chosen: undoing what matches and skipping the rest with a note. A
half-undone turn can leave an order running whose results stay in
storage, which then arrive twice.

### 3.4 One character or every character

The log is per bastion and the undo works per character, all or
nothing for each. **Recommendation:** the console's preview lists every
character whose last turn has an undo record, each ticked when it can
be undone; Undo undoes the ticked ones. dnd5e's button advances every
bastion at once, so that is the usual case, and one tick serves the
case of one character set up wrong. The `api.bastion` action takes one
character.

### 3.5 Calendar mode and the clock

**Recommendation:** the clock never goes back. In calendar mode the
undo covers the turn's end only (dnd5e's turn button with duration 0:
repair, stale orders, the lapse, neglect, the event, the counts); the
days that passed and their progress stay, as the clock does. In manual
mode the turn's days are part of the turn and are undone. A run that
moved the clock leaves it moved. Moving the clock back would rerun
dnd5e's time hooks, end effects early, and fight calendar modules.

### 3.6 How far, and how much the log keeps

- **The last turn only.** The undo record is kept for the newest turn;
  undoing it removes that entry. A run's weeks are each a turn, so after
  a run the last week can be undone; the week before it usually can't,
  because the last week's replayed orders changed the rooms first.
  Not chosen: a whole run as one step, which would also have to undo the
  replayed orders, their payments and the week plan.
- **Size:** at most 20 entries (section 10's "history length" can
  make this a setting with the History tab; a fixed 20 now). The undo record
  at most 64,000 characters of JSON, 400 changed fields, 100 documents
  made and 10 deleted; a bigger turn gets a summary without an undo
  record, and the console says it is too big to undo.
- **Read with limits** like the other records (`domain/turn-log.ts`):
  each entry and each value checked by type and length; a field path
  allowed only under the prefixes of 3.2 for its kind of document; a
  document id 16 letters and digits. An unreadable entry is dropped; an
  unreadable undo record counts as none.

### 3.7 The turn log's shape

A flag `turnLog` on the bastion actor, an object keyed by turn number
(Foundry merges objects on update and replaces arrays):

| Field       | What                                                            |
| ----------- | --------------------------------------------------------------- |
| `turn`      | The GM's turn count after this turn                             |
| `at`        | The world time                                                  |
| `days`      | The days it moved facilities (0 in calendar mode)               |
| `mode`      | Orders or Maintain, as the turn ended                           |
| `event`     | The Bastion Event's kind, and whether it waits for a GM         |
| `completed` | The orders that finished: facility id, name, order (at most 30) |
| `delivered` | Items: name and quantity (at most 30)                           |
| `gold`      | Gold into and out of the purse and the character, in gp         |
| `undo`      | The undo record, on the newest entry only                       |

7.1's two unbuilt flags, `history` and `turnLog`, become this one flag.

### 3.8 The console's part

- **Button:** "Undo last turn" in the toolbar after "Play through
  weeks", shown when any character's last turn has a record.
- **Preview:** a card at the top of the console, inside the window
  (the mockup). Per character: a tick, the portrait and name, the turn
  and its date, "Will be undone" (a line per facility, items out of
  storage, gold back, staff removed, the event and its effects, choices
  back or removed, the counts), and, when blocked, "Can't be undone"
  with the reasons and the tick off. Then one line on what an undo
  never changes: the clock, dnd5e's record of turns, chat cards.
- **Confirmation:** the card's own "Undo the ticked turns" and Cancel;
  no Foundry dialog.
- **Afterwards:** a card whispered to each character's owners and the
  GMs: "The GM undid bastion turn 12 of Kira's bastion", with the
  preview's lines. The turn's own cards stay as a record; their buttons
  already refuse what is gone (an entry or choice no longer there). The
  GM sees a notice with the count.
- **dnd5e's card with results left to claim** (delivery left in chat):
  the undo marks its items and gold claimed, so nothing from an undone
  turn can be taken; one with something claimed since blocks the undo.

### 3.9 The macro action

`api.bastion.revert(characterUuid)`: GM only, no preview; it asks the
active GM's client and answers `"reverted"` or why not (`"busy"`,
`"missing"`, `"stale"`, `"changed"`, `"forbidden"`, `"no-gm"`), and
logs the blocking reasons for `"changed"`.

### 3.10 When it's refused

| When                                     | Answer                          |
| ---------------------------------------- | ------------------------------- |
| Not a GM                                 | `forbidden`                     |
| No active GM                             | the usual "no GM online" notice |
| A run is under way                       | `busy`                          |
| The turn is still being recorded         | `busy`                          |
| No undo record (an old turn, a big turn) | `missing`                       |
| A newer turn than the preview showed     | `stale`                         |
| The character or its bastion is gone     | `missing`                       |
| Anything changed since (3.3)             | `changed`, with the list        |

The request carries the turn number the GM saw, so an undo sent from
an old preview can't undo a newer turn.

### 3.11 Never undone

The clock and the calendar's days; `dnd5e.bastionTurns` (only dnd5e's
reminder reads it, and the turn will be played again); chat cards; a
RollTable's drawn results; folders, the lore journal and storage
containers the turn made (empty and harmless, made again when needed);
the check before an advance; events rolled at Maintain during the turn
(the owner's choice, like an order); a run's replayed orders, presence
and week plan.

### 3.12 Writing the undo

On the active GM's client, in the character's queue and its bastion's
turn queue, after checking again: facilities (one batch), the
character's coins and effects (made ones deleted, deleted ones made
again with their ids), staff (made ones deleted, changed flags put
back), stored items (made ones deleted, stacks back), pages, dnd5e's
card, then the bastion actor in one update (flags, purse, the entry
removed), then the GM's state. Only documents the record names and
that belong to this character and bastion; ownership is never written.
A write that fails stops the undo; the GM's card says what was undone
and what wasn't, and the record is dropped, so it isn't tried twice.

### 3.13 Where the code goes

- `gm-services` (GM-only work): reading snapshots, the diff, the
  summary, the log, the undo plan, the undo itself, the card, the
  request's work.
- The entry: two calls in the wrapper (start, end), the request's name
  and its registration (as `researchAction`), `api.bastion.revert`, the
  console's two functions (preview and undo) handed over through its
  deps, the slot table's watch moved into the queue. About 2 kB of the
  5.4 kB left.
- The console's chunk: the button and the preview card. The pure
  rules (`domain/turn-log.ts`, `domain/turn-diff.ts`) are imported only
  by `gm-services`; the console gets the preview as data, so no module
  is shared by the entry, the console and `gm-services`.
- Styles: the preview uses the existing cards, labels, lists, badges
  and buttons; at most a few lines, within the 0.85 kB left.

### 3.14 Known limits

- A player's request that lands in the few seconds between the turn's
  start and its settled end counts as part of the turn and is undone
  with it.
- A player who claimed dnd5e's card's results onto another actor before
  the undo (delivery left in chat) blocks it, since the item can't be
  found.

## 4. Steps

One commit each, tests first, `pnpm verify` before each commit.

1. This plan and the mockup.
2. `domain/turn-log.ts`: the log's shape, reading with limits, adding
   an entry (20 kept, the undo record only on the newest).
3. `domain/turn-diff.ts`: snapshots, their difference, the summary, the
   undo plan (matching, coins by difference, blockers).
4. The log written at each turn's end (`gm-services`), the wrapper's
   start and end, the slot table's watch in the queue.
5. The undo: the request, its writes and card, `api.bastion.revert`.
6. The console's button and preview; screenshots dark and light, sent
   to the owner.
7. End to end (`tests/foundry/revert.spec.ts`), "Confirm event effects"
   off while it runs: a manual turn whose craft is delivered and whose
   upkeep is paid, undone (progress, item, purse back); blocked after
   the player takes the item; an attack undone; calendar mode's turn
   end undone with the clock unmoved; the macro action; a player
   refused.
8. README; code and security reviews; a fresh clone; the full suite;
   this plan folded into PLAN.md and deleted; CLAUDE.md's status.
