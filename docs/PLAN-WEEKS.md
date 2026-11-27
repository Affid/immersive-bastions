# Plan: playing through weeks and the Turn Console (M2 part 2)

Approved by the owner, 2026-11-27. Branch `weeks`, from `main`.
When the work is done, the current facts move into docs/PLAN.md (8.1, 8.2, 17) and this file is deleted.

## Already decided by the owner (2026-11-27)

- During a run, events are collected for the end. The run stops only for
  real decisions.
- An order nobody can afford stops the run and asks.
- Revert last turn is a nice-to-have. It is not part of this round.

## What dnd5e 6.1.2 does (checked in the installed system)

| Fact                                                                                                                                                                                                                       | Why it matters                                                                |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Manual mode: the turn button calls `advanceAllBastions()`. Each character with facilities advances by the configured duration as a turn, and the time is added to the `bastionTurns` setting. The clock doesn't move.      | A week in manual mode is one `advanceAllFacilities` call per character.       |
| Calendar mode: progress moves when time passes (`handleTimePassage` calls `advanceAllFacilities` with `turn: false` and the number of midnights). The button is a turn boundary with duration 0.                           | A week in calendar mode is "move the clock 7 days, then a boundary".          |
| Progress is capped at the order's length: days past the finish are lost.                                                                                                                                                   | This is why weeks are played one at a time.                                   |
| A character has a Bastion tab, and moves with the calendar, only from level 5 (`availableForActor`).                                                                                                                       | Test heroes need class levels, above all for calendar mode.                   |
| An order is an activity `use()`: the dialog, then `dnd5e.preActivityConsumption` with the usage config, then `_finalizeUsage` writes progress, craft and trade data. The module's caps and payment hooks sit on this path. | A saved usage config can be replayed later, and the module's hooks still run. |
| Paying today: the owner's coins first, then the bastion's purse (`pursesFor`), wherever the owner is. An owner who is away and can't communicate can't issue orders at all.                                                | Step 1.                                                                       |

## Decisions (all answered by the owner, 2026-11-27)

| #   | Choice                                       | Decision                                                                                                                                                                           |
| --- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Paying while away                            | New setting "While away, pay only from the bastion's purse", default on. It applies even when the owner can communicate: a Sending spell doesn't carry coins.                      |
| 2   | Depositing coins while away                  | Not allowed while the rule in 1 is on, or the rule means nothing. The GM can always move coins.                                                                                    |
| 3   | Who enters the week plan, and how            | The owner (or the GM), on the Bastion tab. "Queue order" opens dnd5e's own order dialog. The module saves the choice instead of issuing it.                                        |
| 4   | How a room's queue works                     | One-off orders run in the order given. A room can also have one repeating order, which runs whenever no one-off order is left.                                                     |
| 5   | Queued orders on ordinary turns              | No. Queues are used only by "Play through weeks" for now. Standing orders on every turn could come later.                                                                          |
| 6   | Availability during a run                    | One choice per owner for the whole run: present, away but can communicate, away, out of commission. Prefilled from the Bastion tab. A change halfway means two runs.               |
| 7   | The clock in manual mode                     | A checkbox "Also move the game clock", off by default, like dnd5e's button. In calendar mode the clock always moves, since that is how progress happens there.                     |
| 8   | Chat cards during a run                      | dnd5e's turn cards are replaced by one summary card per character, whispered to its owners and the GMs. Bastion Event cards are still posted, since a bribe card has a Pay button. |
| 9   | A run cut short (reload, closed window)      | Weeks already played stay played. There's no resume. The summary covers the finished weeks.                                                                                        |
| 10  | Longest run                                  | 60 weeks: a fixed number in one named constant, not tied to any calendar's year.                                                                                                   |     |
| 11  | Where the GM opens the Turn Console          | A small button beside dnd5e's turn button, and `api.bastion.console()` for macros. "Play through weeks" opens from the console.                                                    |
| 12  | Bundle size (91 kB of the 100 kB budget now) | Raise the budget to 150 kB during development and keep one file. Shrinking it (loading windows on demand, minifying) is a separate step later.                                     |     |
| 13  | Time jumps made elsewhere                    | One clock change of 7 days or more, outside a run, offers to play the missed weeks. The offer opens the run window, already filled in.                                             |

## Steps (one commit each)

### Step 1: paying while away, and Deposit

- The setting from decision 1. `pursesFor` gets the owner's presence: away
  means the purse only. It covers all three places that pay: issuing an
  order, paying from the order card, and paying for locked results.
- **Deposit** on the turn panel of the Bastion tab: a small form with one
  field per coin, each capped at what the character holds. The coins leave
  the character first and then reach the purse. If the second write fails,
  they go back. Blocked while away (decision 2).
- Taking coins back out of the purse already works through dnd5e's own group
  transfer (PLAN.md 8.3).
- The user README gets a line on how paying works while away.

### Step 2: the dry run and the Turn Console

- **Forecast** (pure, in `domain/`): for each facility, what the next turn
  does. It follows dnd5e's `advanceTurn` cases:

  | Facility state         | Forecast                                       |
  | ---------------------- | ---------------------------------------------- |
  | Out of action (attack) | Repaired, order paused                         |
  | No order               | Idle (a special facility counts as Maintain)   |
  | Waiting for payment    | Waits, no progress                             |
  | Holding locked results | Blocks new orders until paid or forfeited      |
  | Order not done in time | N days left after the turn                     |
  | Order done in time     | Completes: item and quantity, or gold, or size |

- For each bastion: the turn mode (an undecided turn says "will Maintain and
  roll", per the settings), away and out of commission, the neglect count
  and the coming warning, unpaid entries and their total, locked results,
  deliveries that didn't finish, and whether this turn's event was rolled.
- **Console window** (GM only): one row per character, opening to its rooms.
  It's built in code like Modular A/V's windows (ApplicationV2,
  `_renderHTML` and `_replaceHTML`, no templates), with all text escaped.
  It refreshes on actor and item changes, at most once per second. It isn't
  a gate: dnd5e's button keeps working. A button in it advances the turn
  with dnd5e's own call.
- **Done.** As built: dnd5e's turn button is a full-width bar in the left
  column, so a square beside it would mean moving dnd5e's own element.
  The console button is a slimmer bar of the same look right under it, and
  takes its place when dnd5e's button is switched off in the settings
  (as in the test world). It shows for GMs while bastions are on.

### Step 3: week plans

- **Data:** a `weekPlan` flag on the bastion actor, per room: a list of one-off
  orders and at most one repeating order. Each entry keeps the activity id,
  the order, the saved usage config, the cost and a label. It's checked on
  every read, and anything unreadable is dropped with a warning.
- **Queueing:** "Queue order" beside each room on the Bastion tab runs dnd5e's
  order dialog. At `dnd5e.preActivityConsumption` the module checks the
  crafting caps, saves the config to the plan and cancels the use: no chat
  card, no progress, no cost.
- **List:** each room shows its queue, with remove, move up and down, and
  "repeat every week" (decision 4). The tab shows the cost of the one-off
  orders and the cost of one repeat.
- Owners and the GM can edit a plan.
- **Done.** As built:
  - The dialog is opened on its own (`create` on dnd5e's order dialog
    class, relabelled "Queue order"), not through `activity.use()`:
    `use()` refuses an order while the same order runs or the room is
    shut down (`canUse`), which is exactly when queueing matters. No hook,
    payment or chat card is involved; the crafting limits are checked on
    the result. Replay in step 4 stays `activity.use(config, { configure:
false })` once the room is free.
  - The queue lives in a "Week plan" section under dnd5e's facilities,
    one row per room with a "Queue" button per order; dnd5e's tiles have
    no room for a list.
  - Stored per room as `{ queue: [...], repeat: [one or none] }`: Foundry
    merges objects on update but replaces arrays, so nothing stale
    survives an edit.

### Step 4: play through weeks

- **Window** (GM only, from the console): the number of weeks (1 to 60), each
  owner's availability (decision 6), and the clock checkbox (decision 7).
- **Preview before the run:** for each owner, the orders that will be issued
  and roughly when, the total cost, and the money that can pay it (only the
  purse when away, decision 1). A shortfall shows up here, before the run.
- **Who gives orders:** owners who are present or can communicate. The others
  have Maintain weeks with one event roll each, and their queues wait.
- **Each week, in this order:**
  1. Free rooms take their next queued order. The saved config is replayed
     through `activity.use()` without the dialog, so the caps and payment
     hooks run on the GM's client as for any order.
  2. An owner with no order that week Maintains, and the event is rolled.
  3. Advance 7 days. Manual mode: `advanceAllFacilities` per character, as a
     turn (the clock moves only if the checkbox is on). Calendar mode: move
     the clock 7 days, wait for dnd5e's daily progress, then a turn
     boundary.
  4. Wait for completions and deliveries to finish before the next week.
- **Stops:** an order nobody can afford stops the run and asks the GM. The
  choices: try again (after a deposit), issue it waiting for payment (the
  room makes no progress), skip it this week, remove it from the plan, or
  stop the run. A failed step also stops the run, with its error.
- **Summary:** one card per character (decision 8): for each week, the orders
  issued, the results delivered, the costs paid, the event, and any warnings.
- Only the active GM can run it, and only one run at a time.
- **Done.** As built:
  - A week is one bastion turn of dnd5e's configured length (7 days by
    default).
  - Step 2 (Maintain) follows the same settings as an ordinary turn: an
    owner with no new order that week is undecided, and the turn's end
    makes it Maintain and rolls the event when "Maintain when no orders
    were given" and its roll are on (the defaults). A GM who switched
    automatic Maintain off isn't overridden.
  - Affordability is the module's own payment decision: the run stops
    where an issued order would have to wait for money. With "pay on
    completion" it doesn't stop; with "the GM decides" every cost stops it.
  - The run waits for each issued order's cost to be settled (the order
    hooks keep its promise), so the next order is checked against what's
    left. It waits for deliveries by polling the facilities' pending
    records, 30 seconds at most.
  - Calendar mode waits for `dnd5e.preCreateTimePassedMessage`, which dnd5e
    calls at the end of its time passage, after the facility updates are
    saved. dnd5e's "a bastion turn has passed" reminder is left out during
    a run, and each week is added to dnd5e's `bastionTurns` record, as its
    own button does.
  - Back-to-back weeks at one world time would look like repeats to the
    turn count; `advanceAllFacilities` gets the module's `runWeek` marker,
    which always counts.
  - During a run, dnd5e's turn cards (`bastionTurn` messages, from both
    modes) are held back; event cards still post. The summary card has one
    short line per week, since the chat column is narrow for a table.
  - Results in the summary come from the step 2 forecast taken just before
    the turn; costs from the ledger entries the week added; events from the
    event cards.
  - The size budget went to 200 kB (owner's choice, 2026-11-27).

### Step 5: time jumps made elsewhere

- On the active GM's client: one clock change of 7 days or more, outside a
  run, offers to play floor(days / 7) weeks (decision 13). The run window
  opens already filled in, with "time has already passed":
  - **Manual mode:** full weeks with progress, without moving the clock
    again.
  - **Calendar mode:** native progress has already moved, so the weeks play
    only events, Maintain and neglect.
- **Done.** As built: the active GM's client listens to `updateWorldTime`;
  a change of at least one turn (dnd5e's turn length), outside a run, with
  bastions on and at least one bastion, opens the run window with
  floor(days / turn length) weeks, at most 60, and a note that the time
  has passed. The run then gets `timePassed`: manual mode keeps the clock
  still; calendar mode issues no orders and only ends each turn. The run's
  own clock moves happen during the run and are ignored.

### Not in this round

Revert last turn; Tidy and Calendaria integration; events with choices;
standing orders on ordinary turns (decision 5); per-week availability;
shrinking the bundle (decision 12).

## Testing

- **Unit (Vitest), 80% or more:**
  - the purse rule;
  - checking deposit amounts;
  - every forecast case;
  - the queue rules;
  - cost totals for a run;
  - the order of a week's steps, with a fake port;
  - stopping and the choices offered;
  - detecting a time jump.
- **End-to-end (real Foundry):**
  - an away owner pays only from the purse;
  - a deposit;
  - the console shows a known forecast;
  - an order queued through the native dialog;
  - a 3-week run in manual mode that delivers a craft and rolls Maintain
    events;
  - an unaffordable order stops the run;
  - a 2-week run in calendar mode;
  - a 21-day jump offers 3 weeks.

## Risks and things to check first

| Risk                                                                                   | Check and fallback                                                                                                                                                                                                                                                            |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Replaying a saved usage config without the dialog may not behave like a real order.    | Lower than feared: the end-to-end tests already issue orders with `activity.use(config, { configure: false })`, and the module's hooks run. Checked again in step 3. Fallback: write the same facility updates `_finalizeUsage` writes, and record the ledger entry directly. |
| Calendar mode: knowing when dnd5e's daily progress has finished after the clock moves. | Tried first in step 4: the module already wraps `advanceAllFacilities`, so the run waits for that call (with a timeout), then for the item updates.                                                                                                                           |
| A player could edit a saved cost in their own plan.                                    | The GM sees every queued order and its cost in the preview before the run, and the caps are checked again on the GM's client. The known limit in PLAN.md 9 still applies.                                                                                                     |
| The bundle outgrows its budget.                                                        | Decision 12: the budget goes to 150 kB in the step that first needs it. Shrinking the file is its own step later.                                                                                                                                                             |     |

## Review round (after step 5)

A code review and a security review, two agents given the diff. Neither
found anything CRITICAL or HIGH. Fixed:

- After playing missed weeks, "Back" kept the clock jump, so the next run
  from the same window played as "time already passed".
- The summary counted a cost only when created and paid in the same
  week; it now counts each entry that becomes paid during the week
  (a cost deferred to completion, one the GM settles).
- A failed clock move in calendar mode left the time-passage wait to
  reject later with nobody listening.
- Deposit wrote a purse read before its first write; it now reads the
  purse again just before writing it, and a failure puts the coins back
  on top of what the character holds by then.
- A run with no valid owner is refused; a runner failure no longer leaves
  the window on "running"; the run window's setup follows changes like the
  console; with "the GM decides" payments the stop says so.
- Security: only the GM's own event cards with a known event kind count
  in the summary; a replayed entry must match its room's order; a stored
  plan is read up to a full queue per room and 50 rooms.

Left as known limits (for PLAN.md 9):

- Week plan edits are serialised per client: a player editing a room's
  queue while the GM's run takes an order from it, on another client, can
  overwrite the other's change.
- A week that fails after its turn played (for example deliveries that
  never finish) isn't in the summary card.
- A forged plan entry can carry a different cost; the GM's client then
  issues it at that cost. A player could already do this with their own
  `use()`, so it's within the documented limit.

## Process

One commit per step on `weeks`, with `pnpm verify` passing before each.
After step 5: a code review and a security review (two agents in parallel,
given the diff), CRITICAL and HIGH fixed, a fresh-clone check, then the
owner's OK before fast-forwarding `main`.
