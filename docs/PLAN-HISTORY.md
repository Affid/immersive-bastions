# Plan: the History tab

Status: draft 1, 2026-12-02. Branch `history`, from `main`. Each choice
below has a recommendation; nothing is built until the owner approves
this plan and the mockup. The mockup, dark and light, the GM's and the
player's view side by side:
https://claude.ai/artifact/CAWv4uP41eJoM3dk9npvTC (private). When done, this file folds into PLAN.md (7.1, 8.1, 8.7,
8.9, 9, 10, 11, 13, 14, 17) and is deleted.

## 1. Goal

- **A History tab** in the Bastion window that reads the turn log
  (`turnLog`, 7.1), newest bastion turn first, for the character's
  owners and the GM. It only reads: no button in it writes anything.
- **`api.bastion.open(characterUuid, "history")`** opens the window on it.
- Not in scope: changing what the log records. Section 3 found two gaps
  where the tab would show something wrong or thin; 3.10 recommends
  fixing one (cheap) and leaving the other (costly), each with its cost.

## 2. What the log holds (read from the code, 2026-12-02)

| Field       | What it is                                                                                                                                                                                                                                     |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| key, `turn` | The GM's turn count for that bastion after the turn (`gm-state.ts`). It counts the same turns as the bastion's own `turn.index`, which the header shows as "Bastion turn N" (`bastion-summary.ts`), so entry N is the turn the header called N |
| `at`        | World time when the turn's work started, in seconds. A run in manual mode plays its weeks at one world time                                                                                                                                    |
| `days`      | The days the turn moved facilities along; 0 in calendar mode, where the days pass with the clock before the turn's end                                                                                                                         |
| `mode`      | The turn's mode before its end: `orders`, `maintain` or `undecided` (no order given; the end applies Maintain when that setting is on)                                                                                                         |
| `event`     | The Bastion Event whose card the GM's client posted during the turn, or the held event the turn left (`turn-summary.ts`)                                                                                                                       |
| `held`      | The event waits for a GM's Apply or Dismiss. Never cleared afterwards                                                                                                                                                                          |
| `completed` | Orders running before the turn that it finished: facility id, its name then, dnd5e's order key. At most 30                                                                                                                                     |
| `delivered` | Items new or stacked higher in the bastion's storage or on the character: name and quantity. At most 30                                                                                                                                        |
| `gold`      | `{ in, out }` in gp: the change of the purse and the change of the character's coins, each netted. A 120 gp sale and 140 gp upkeep both from the purse show as 20 gp out                                                                       |
| `undo`      | The undo record, on the newest entry only (GM data, up to 64,000 characters)                                                                                                                                                                   |
| `noUndo`    | Why there is none: `big`, `late`, `mixed`, `unreadable`                                                                                                                                                                                        |

At most 20 entries; an undone turn's entry is deleted, and the turn
played again takes the same key. The log is in the bastion actor's
flags, which its owners read as Observers (9).

**Two gaps found while reading:**

1. **Events rolled at Maintain are missing.** Choosing Maintain rolls
   the event at once (`maintain` in `turn-engine.ts`), days before the
   turn's end. The writer only listens for event cards while the turn's
   end runs (`turn-log-write.ts`), and a held event made at Maintain is
   already in the "before" snapshot, so `heldOf` doesn't see it as new.
   So a Maintain turn, the one turn whose event matters most, logs no
   event. Only an undecided turn that the end turns into Maintain gets
   its event logged.
2. **Calendar mode lists almost no orders.** There, orders finish and
   deliver at midnights as the clock moves, outside the turn's end, and
   the log records only the end (decision 222). A calendar-mode row has
   the mode, the event and the end's gold (upkeep, the event's gold),
   and usually no completed order. The same holds for a run's weeks in
   calendar mode.

## 3. Decisions

### 3.1 What a turn's row shows

**Recommended:** a card per turn, all open, newest first, built only
from the entry:

- Title: "Bastion turn 12", and on the right the in-game date of `at`,
  in the date format the user picked in dnd5e's calendar preferences
  (`game.time.calendar.format`, as dnd5e's calendar HUD does). No date
  when dnd5e's calendar can't format it.
- Badges, each an icon and a word: the mode ("Orders given",
  "Maintain", "No orders given"), the days ("7 days", or "Calendar"
  when 0), and the gold ("120 gp gained", "140 gp spent"; none when 0).
- "Bastion Event: Attack", when there is one (3.3 for held ones).
- "Orders completed": a line per order, "Smithy: Craft", in dnd5e's
  order names.
- "Delivered": a line per item, "2 × Longsword".
- "No order completed and nothing delivered." when both are empty.
- For the GM only, a note (3.3).

Not chosen: a table with a row per turn (orders and deliveries don't
fit in cells at 640 px); turns folded under a summary line (the
console's `<details>` style is scoped to the console, and moving it
costs stylesheet bytes; most turns are three or four lines anyway).

No new style: each turn is an `.ib-card` (`.ib-section` has no gap
between its lines, and giving it one would cost bytes and change the
windows that use it), the rest `.ib-card-title`, `.ib-row`, `.ib-badge`,
`.ib-chip`, `.ib-label`, `.ib-list`, `.ib-note`, `.ib-muted`, all
already shared.

### 3.2 What a player would expect that the log doesn't hold

| Thing                                     | Where it is today                                                                       | Recommended                                                                                                   |
| ----------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Ledger entries paid                       | The Ledger tab, with its own dates and status                                           | A line at the top of the tab: "Payments and debts are on the Ledger." with a button that opens the Ledger tab |
| Upkeep                                    | Paid from the purse at the turn's end, so in the row's gold; the entry on the Ledger    | Nothing more                                                                                                  |
| Staff hired or lost                       | A recruit is a completed order; losses come from an Attack or Lost Hirelings, the event | Nothing more                                                                                                  |
| Research answered                         | The lore journal; the GM answers between turns, not in one                              | Nothing                                                                                                       |
| dnd5e's turn card, the run's summary card | Chat                                                                                    | No link: the log keeps no message id, dnd5e's cards are held back during a run, and chat gets cleared         |

Not chosen: adding ledger ids, staff changes or message ids to the log
(a log change, more bytes in a flag every client loads, for data the
Ledger and chat already show).

### 3.3 What a player sees and what only the GM sees

| Part                                 | Player (owner)                            | GM                                                                                                    |
| ------------------------------------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| A held event, waiting                | "Bastion Event: waits for a GM", no name  | "Bastion Event: Attack" and a "Waits for a GM" badge, with "Apply or Dismiss it on the Overview."     |
| A held event, decided                | "Bastion Event: decided by a GM", no name | "Bastion Event: Attack", no badge                                                                     |
| The newest entry with an undo record | Nothing                                   | Note: "This bastion turn can be undone from the Turn Console."                                        |
| `noUndo`                             | Nothing                                   | Note: "This bastion turn can't be undone:" and the reason, in the console's words (`revert.noUndo.*`) |
| Older entries                        | The same as the GM, but for held events   | No undo note (only the last turn can be undone)                                                       |

**Recommended: nothing moves.** The held event's name and the undo
record stay in the bastion's flags, which owners can read. This was
accepted when each was built (8.7; decision 236, L5; 9, known limits),
and there is nowhere better: a world setting or a GM-only document
reaches every client's data too, as the GMs' whispered card does
(4.10). The tab hides them from players as the cards and the Overview
do (decision 167's rule), which is all the module promises.

Not chosen: moving the undo record into a world setting (no more hidden,
and the undo would need its own migration).

### 3.4 A held event decided after the turn

**Recommended: the row stops saying it waits; the entry doesn't learn
the outcome.** The tab sees whether the event still waits from the open
choices (`eventChoices`): a `held` choice with that event whose `turn`
is the entry's turn minus one (the GM's count when it was made) is
still open. Once a GM applies or dismisses it, the row says "decided by
a GM" to players and just the event to the GM. Applied events post
their usual card for everyone, so players learn what happened there;
dismissed ones stay unnamed, as decision 167 wants.

Not chosen: the entry learns `applied` or `dismissed` when a GM
answers. It would let a player's row name an applied event. Cost: a
write to the log in `eventAnswer`'s Apply and Dismiss (in `gm-services`,
about 0.5 kB), a new field read with limits, and a rule to find the
entry from the choice. Worth it only if players miss the name.

### 3.5 An undone turn

**Recommended: nothing.** The entry is deleted today and the turn played
again takes its number, so there is no gap to explain; the undo's card
in chat tells the owners what was undone.

Not chosen: an "undone" row. The log would have to keep the entry under
another key, so the turn played again doesn't overwrite it, and every
reader would have to skip it (a log change for little).

### 3.6 Turns before the log existed, and worlds adopted later

**Recommended:**

- An empty log: "No bastion turns recorded yet. Each bastion turn from
  now on is listed here, newest first." This covers a new bastion, an
  adopted one (its count starts at the first meeting, 8.10) and a world
  whose turns were all played before `revert`.
- A log whose oldest entry is past turn 1: a last line, "Bastion turns
  before turn 8 aren't listed." It covers turns played before the log
  existed and turns past the 20 kept, without telling them apart.

Not chosen: a separate message for each case (the tab can't tell a turn
before the log from one that dropped off the end).

### 3.7 Calendar mode and runs of several weeks

**Recommended: a row each, no grouping.**

- **Calendar mode** (`days` 0): the days badge says "Calendar", and the
  row has a note: "In calendar mode orders finish as the days pass; this
  lists what the bastion turn's end did." This is gap 2 (section 2),
  stated rather than fixed (3.10).
- **Runs:** each week is a bastion turn with its own entry. The log
  doesn't mark a run, and in manual mode its weeks share one date, so
  the rows show the same date; the run's summary card in chat groups
  them already.

Not chosen: grouping a run's weeks (needs a run marker in the log).

### 3.8 How many

**Recommended: keep 20, fixed; no setting.** Every client loads the
bastion actor's flags, 20 turns are 20 weeks of play, and the undo needs
only the newest. A setting costs entry bytes (registration and its
check, about 0.4 kB of the 1.8 kB left) for a number few tables would
change. "History length" in PLAN.md 10 becomes "not built: the log keeps
20 turns".

If the owner wants one anyway: a world number, 5 to 50, default 20,
read by `addEntry` and the readers; lowering it drops the oldest at the
next turn's write.

### 3.9 Where else it's reached

| Place                               | Recommended | Why                                                                                                                                                                                                                                                             |
| ----------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api.bastion.open(uuid, "history")` | Yes         | Asked for. `"history"` joins `BASTION_TABS` (`bastion-tab-names.ts`, in the entry, a few bytes)                                                                                                                                                                 |
| The Overview                        | Yes         | A note at the end of "This bastion turn": "Last bastion turn (12): orders given, 2 orders completed, 1 item delivered, Attack." and a History button. Players open the window on the Overview after a turn; this is where they look. The held event follows 3.3 |
| The header's turn badge             | No          | Badges are states, never buttons, in every window; one clickable badge would be the only one                                                                                                                                                                    |
| The Turn Console's row              | No          | The row's Bastion button opens the window, History is one click on; the console's undo preview already shows the newest turn                                                                                                                                    |

The Overview's button selects the tab the way the guide's "?" links do
(`wireTabs` hands back the way to show a tab).

### 3.10 The two gaps (changes to what the log records)

**Gap 1, events rolled at Maintain: recommended to fix.** A Maintain row
without its event is wrong, not just thin.

- The event card a roll posts (`applyRolledEvent` and the held card in
  `event-held.ts`, in `gm-services`) gets a `turn` flag, the GM's count
  then, except when a GM's Apply posts it later (`confirmed`).
- At the turn's end, when no event came during the end and the GM's
  state in the "before" snapshot says this turn's event was rolled
  (`rolledFor` equals `turn`), the writer takes the newest GM-made event
  or held card for that character whose `turn` flag is the snapshot's
  turn (`turn-log-write.ts`, which already has the chat messages
  through its handover). A held card sets `held` too.
- Cost: about 0.1 kB in `gm-services`, 0.5 kB in `turn-log-chunk`,
  nothing in the entry. Entries written before stay as they are.

Not chosen: keeping the rolled kind in the GM's state (it lives in the
entry's `turn-engine.ts`, about 0.3 kB of entry, and the undo's
allowlist for the GM's state would need the new field).

**Gap 2, calendar mode: recommended to state, not fix** (3.7). Fixing it
means recording each midnight's completions and deliveries somewhere
(a pending list on the bastion actor, written by the completion code in
the entry, folded into the next entry and cleared), about 1 to 1.5 kB
of entry of the 1.8 kB left, plus its own undo rules. A later item if
calendar-mode tables ask for it.

### 3.11 Redraws, keyboard and screen readers

- **Redraws:** the window already redraws on `updateActor`, at most once
  a second, keeping the open tab, the scroll and the focus (8.9). The
  log is written once the turn has settled (up to 30 seconds after, 8.1),
  so the new row appears then, with the header's new turn number shown a
  moment earlier. No "being recorded" line: the tab can't tell a turn
  still being recorded from one whose entry never came.
- **Tabs:** History goes between Ledger and Guide (Guide stays last, so
  End still reaches it), with the same `role="tab"` markup, arrow keys,
  Home and End (`bastion-tabs.ts`). The tab bar wraps if seven tabs
  don't fit at 640 px (it already has `flex-wrap`); the screenshots will
  show.
- **The panel:** turns are an `<ol>` labelled "Bastion turns, newest
  first", each an `<li>` whose card starts with an `<h3>` "Bastion turn
  12", so a screen reader can move turn by turn by heading. Badges are
  words with an `inert` icon, never colour alone. The lists under
  "Orders completed" and "Delivered" are lists with a label. The only
  controls are the Ledger button and, on the Overview, the History
  button; both name where they go.

## 4. Code and size

| Part                       | Where                                                                                                                                                                                                  | Size, estimated from the source |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------- |
| The entry's summary reader | `domain/turn-log-read.ts`, split out of `domain/turn-log.ts`: the entry's fields read with limits, no undo record (`hasUndo` is only whether one is there). `turn-log.ts` keeps `readUndo` and adds it | Moved, not new                  |
| The tab's model            | `domain/turn-history.ts`: rows newest first for a viewer (player or GM), held events open or decided from the choices, the "before turn N" line                                                        | Window chunk, about 2 kB        |
| The tab                    | `foundry/bastion-history.ts` (the `TabPart`) and `foundry/history-date.ts` (dnd5e's date format, failing to no date), in the window's chunk                                                            | About 4 kB                      |
| The Overview's line        | `foundry/bastion-overview.ts`, reusing the tab's model                                                                                                                                                 | About 0.6 kB                    |
| The tab's name             | `bastion-tab-names.ts`, in the entry                                                                                                                                                                   | About 10 bytes                  |
| Gap 1                      | `bastion-events.ts`, `event-held.ts` (`gm-services`); `turn-log-write.ts`, `domain/turn-summary.ts` (`turn-log-chunk`)                                                                                 | 0.1 kB and 0.5 kB               |
| Styles                     | None                                                                                                                                                                                                   | 0                               |

**The chunk rule** (13, items 115 and 185): the window must not reach
`domain/turn-log.ts`, which imports the undo reader. It imports
`turn-log-read.ts`, which imports only `events.ts` (already in the
entry). Since the window's chunk and `turn-log-chunk` will both import
`turn-log-read.ts`, the bundler should put it in a small shared file of
its own (about 2 kB, like `next-steps`), which neither the entry nor
`gm-services` imports. The built file list is read after each step;
the entry's own files must stay as on `main`.

Expected after the branch: the entry about 348.2 kB (no change worth
counting, 1.8 kB still left), the Bastion window chunk about 111 kB of
150, the new shared reader about 2 kB, `turn-log-chunk` about 44 kB
(its reader moved out), `gm-services` about 123.9 kB, the stylesheet
unchanged at 15.15 kB. No budget raised.

## 5. Steps

One commit each, tests first, `pnpm verify` before each commit (its
exit code read in its own step), the built file list read after each.

1. This plan and the mockup, approved.
2. The summary reader split out of `turn-log.ts`; the tab's model
   (`turn-history.ts`), unit-tested: newest first, the viewer's view of
   held events and undo notes, open or decided, the "before turn N"
   line, malformed entries left out.
3. Gap 1: the event card's `turn` flag; the writer finds a Maintain
   event; unit tests for both.
4. The History tab, its name, `api.bastion.open(uuid, "history")`, the
   strings in dnd5e's words; unit tests for the view (player and GM,
   empty, calendar, escaping).
5. The Overview's line and its History button.
6. Screenshots in the test Foundry, dark and light: the History tab as
   GM and as a player, the empty state, the Overview's line. Sent to
   the owner before going on.
7. End to end, `tests/foundry/history.spec.ts` (GM and player, facility
   items made by hand, "Confirm event effects" off and the event table
   cleared while it runs, as `revert.spec.ts`, turned on only for the
   held event's test and put back): a turn whose craft is delivered
   shows its row to the player, with no undo note, and to the GM with
   one; a Maintain turn's event is in its row; a held Attack is unnamed
   for the player until a GM dismisses it, then "decided"; the
   Overview's History button and the keyboard reach the tab; an undone
   turn's row goes. Cleanups touch only the spec's own "E2E" documents.
8. The README: the History tab, what it lists and what it doesn't
   (calendar mode, payments on the Ledger).
9. Code and security reviews in parallel (read-only, given the diff,
   told not to switch branches or check out commits); CRITICAL and HIGH
   fixed; a fresh-clone check in the scratchpad; the full end-to-end
   suite (126 tests plus the new ones); this plan folded into PLAN.md
   and deleted; CLAUDE.md's status updated; the owner asked before
   `main` is fast-forwarded.

## 6. Choices to approve

| #   | Choice                           | Recommended                                                                |
| --- | -------------------------------- | -------------------------------------------------------------------------- |
| 1   | A turn's row (3.1)               | An open card per turn: title and date, badges, event, completed, delivered |
| 2   | What the log doesn't hold (3.2)  | A line pointing to the Ledger; nothing added to the log                    |
| 3   | GM-only parts (3.3)              | Held events unnamed for players; undo notes for the GM; nothing moves      |
| 4   | A held event decided later (3.4) | The row stops saying it waits; the entry doesn't learn the outcome         |
| 5   | An undone turn (3.5)             | Nothing shown                                                              |
| 6   | Empty and partial logs (3.6)     | One empty text; "before turn N aren't listed"                              |
| 7   | Calendar mode and runs (3.7)     | A row each; a calendar note on rows with no days                           |
| 8   | How many (3.8)                   | 20, fixed, no setting                                                      |
| 9   | Where else (3.9)                 | The api and the Overview's line; not the header badge or the console       |
| 10  | Gap 1, Maintain events (3.10)    | Fixed: event cards carry the turn, the writer looks back                   |
| 11  | Gap 2, calendar mode (3.10)      | Stated in the row, not fixed                                               |
