# Plan: calendar mode's midnights in the turn log

Status: approved by the owner on 2026-12-03, each choice as
recommended. Branch `midnights`, from `main`. The mockup, dark and
light: https://claude.ai/artifact/LtuWK3kaYiXTwSdALhDwuX (private). When
done, this file folds into PLAN.md (7.1, 8.1, 8.9, 11, 13, 14, 17) and
is deleted.

## 1. Goal

In calendar mode, dnd5e finishes orders at midnight as the clock moves,
not at the bastion turn's end. The turn log records only the turn's end
(PLAN.md 13, item 222), so a calendar-mode card on the History tab
misses the orders that finished during the days before it, and says so
in a note (item 247, "a gap stated, not fixed").

**Record what each day finishes, and show it on the History tab:** in a
"This bastion turn so far" card while the days pass, then on the card of
the bastion turn whose end follows them.

## 2. Facts (read in dnd5e 6.1.2 and the module, 2026-12-03)

- **dnd5e's days** (`CalendarData5e.handleTimePassage`, on the active
  GM's client): when the clock passes one or more midnights with the
  calendar on, dnd5e calls `advanceAllFacilities(actor, { duration:
midnights, performUpdates: false, summary: "auto", turn: false })` for
  each world actor with facilities, one call per time passage however
  many days it spans. The facilities' updates (progress, the order's
  reset) are written for all actors at once in one `modifyBatch`, after
  the loop. Then dnd5e fires `dnd5e.preCreateTimePassedMessage`, every
  time.
- **dnd5e's turn's end in calendar mode:** the GM's "Maintain Bastion"
  runs a turn with a duration of 0. The module's Turn Console run moves
  the clock the turn's days, waits for dnd5e's hook, then ends the turn
  the same way (PLAN.md 8.1).
- **The module's advance wrapper** (`completions.ts`, in the entry):
  for a turn's end on the active GM's client it opens the turn log's
  capture before the advance and closes it after (`turnLog.start`,
  `turnLog.end`); a day's advance is not a turn's end
  (`isTurnBoundary`), so nothing is captured. A finished order's
  results are saved on the facility and delivered once its progress
  reset is saved; for a day, that is when dnd5e's batch lands.
- **The turn log's writer** (`turn-log-write.ts`, in `turn-log-chunk`):
  a snapshot before, another once deliveries are done, the summary
  (orders completed, delivered items, gold in and out) from their
  difference, and an entry with the undo record. The snapshot holds
  every module flag on the bastion actor but the log itself; the undo
  may write any of them back except the anchors.
- **Calendaria** (not installed here) calls `advanceAllFacilities` on
  each day change with a duration of 1 and its updates written at once.

## 3. Decisions

### 3.1 Where a day's completions go

**Recommended: into the next bastion turn's entry, held on the bastion
actor until then.** On the active GM's client, a day's advance for a
character with an order under way is captured like a turn's end: a
snapshot before, another once dnd5e's batch has landed (its hook) and
deliveries are done, and the summary of their difference. When it
finished or delivered something, or moved gold, the summary is added
to a new flag on the bastion actor, `turnDays` (orders completed,
delivered items, gold; read with the log's limits). The turn's end puts
those lines first in its entry and deletes the flag in the same update.

Not chosen: an entry of its own per day (a day isn't a bastion turn; it
would push turns out of the 20 kept, and entries are keyed by turn).

### 3.2 Before the turn's end

**Recommended: a "This bastion turn so far" card at the top of the
History tab**, with a "Days passing" badge, the Calendar chip, the gold
chips, the orders completed and the items delivered, and a line saying the bastion turn's
end adds them to its card. Only while `turnDays` holds a line; the same
for the GM and the owners.

Not chosen: nothing until the turn's end (in calendar mode a GM may end
turns rarely; until then the tab would say nothing of the Smithy's
sword in storage).

### 3.3 How they show on the turn's card

**Recommended: in the same lists as the end's own,** the days' lines
first, no date per line. The Overview's "Last bastion turn" line counts
them too. A calendar-mode entry written from now on carries a marker
(`withDays`), so the old note ("this lists what the bastion turn's end
did") shows only on entries written before.

Not chosen: a separate "As the days passed" section (two lists of the
same kind on one card); a date per line (the entry would keep a time per
line, for little).

### 3.4 Which advances count as days

**Recommended: any advance on the active GM's client that isn't a
bastion turn's end and moves facilities a day or more, for a character
with an order under way.** That is dnd5e's calendar, and covers
Calendaria's daily advances (not installed here, so untested). A
character with no order running is skipped, so most bastions are never
touched.

### 3.5 Undo

**Recommended: the days are never undone** (item 222 stands). Undoing a
turn's end puts its days' lines back on the bastion actor, so they show
again in "so far" and go into the turn played again: the end's undo
record holds the deleted `turnDays` (the after-snapshot is read as if
the flag were already gone). The undo is refused as before once
anything changed since, a later day included.

### 3.6 Known limits, accepted

- Coins a player deposits while a day settles (seconds) count as gold
  gained that day, as on a turn's end.
- At most 30 lines of each kind are kept, as in an entry.
- A day that starts while a turn's end is being recorded for the same
  character is left to that turn's end, which sees its changes only if
  they land before it settles.

## 4. Code and size

| Part                   | Where                                                                                                                                      | Size, estimated                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| The day record's rules | `domain/turn-days.ts`: add a day's summary to the record, merge it into an entry; pure                                                     | In `turn-log-chunk`                |
| Reading it             | `domain/turn-log-read.ts`: `readTurnDays`, with the log's limits; `withDays` on an entry                                                   | Shared file, about 0.6 kB          |
| Capturing a day        | `foundry/turn-log-write.ts` (or a `turn-days-write.ts` beside it): start, wait for dnd5e's hook when the updates are deferred, settle, add | `turn-log-chunk`, about 2 to 3 kB  |
| The wrapper's day call | `completions.ts`, `turn-log-wiring.ts`: a day's advance on the active GM's client opens a day capture                                      | Entry about 0.2 to 0.4 kB, of 1.26 |
| Handing it on          | `turn-services.ts`                                                                                                                         | `gm-services`, about 0.1 kB        |
| The "so far" card      | `foundry/bastion-history.ts`, `domain/turn-history.ts`                                                                                     | Bastion window chunk, about 1 kB   |
| Strings                | Three or four in the language file                                                                                                         | Not in the budget                  |
| Styles                 | The History tab's cards, chips, labels and lists                                                                                           | 0                                  |

No new chunk. `turn-log-chunk` imports nothing new the entry and
`gm-services` both reach; the built file list is read after each step.

## 5. Steps

One commit each, tests first, `pnpm verify` before each commit (its exit
code read in its own step), the built file list read after each.

1. This plan and the mockup, approved.
2. The day record: its rules and reader (unit-tested: adding, merging,
   limits, malformed values left out, `withDays`), the day capture in
   `turn-log-chunk` (unit-tested with fakes: a day with an order
   finished, a deferred batch waited for, an idle character skipped, the
   turn's end taking the lines and deleting the flag, the undo record
   holding it), and the wrapper's day call in the entry.
3. The History tab: the "so far" card and the old note only on old
   entries; screenshots in the test Foundry, dark and light, sent to the
   owner before going on.
4. End to end, `tests/foundry/midnights.spec.ts` (GM and player):
   calendar mode on for the spec, "Confirm event effects" off and the
   event table cleared while it runs, as `revert.spec.ts` does, all put
   back after. An "E2E Midnights" character's Smithy has a craft order
   two days from done; the clock moves 3 days; the player's History tab
   shows the Smithy in "so far" and the item delivered; the turn's end
   (dnd5e's advance for that character, duration 0) puts them on the new
   card, without the old note, and "so far" is gone; the GM's undo puts
   them back in "so far". It deletes only its own "E2E Midnights"
   actors.
   **Your character:** moving the clock in calendar mode moves every
   character's facilities those days, yours included, as
   `run.spec.ts`'s calendar run already does (14 days). Before running
   the spec I'll check, read-only, whether an order of your "Player
   Character" would finish in those 3 days, and ask you if one would.
5. The README.
6. Reviews, a fresh-clone check, the full end-to-end suite, the plan
   folded into PLAN.md, CLAUDE.md's status, the owner asked before
   `main` is fast-forwarded.

## 6. Choices to approve

| #   | Choice                      | Recommended                                                                       |
| --- | --------------------------- | --------------------------------------------------------------------------------- |
| 1   | Where they go (3.1)         | Into the next turn's entry, held in a `turnDays` flag on the bastion actor        |
| 2   | Before the turn's end (3.2) | A "This bastion turn so far" card at the top of History                           |
| 3   | On the turn's card (3.3)    | Same lists, days first, no dates; the old note only on old entries                |
| 4   | What counts (3.4)           | Any non-turn advance of a day or more, on the active GM, with an order under way  |
| 5   | Undo (3.5)                  | Days never undone; undoing a turn's end puts its days' lines back in "so far"     |
| 6   | The end-to-end spec (5)     | Calendar on for the spec, 3 days, settings put back; your character checked first |
