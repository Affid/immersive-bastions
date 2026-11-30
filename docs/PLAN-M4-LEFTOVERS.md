# Plan: M4's leftovers

Status: draft 2, 2026-11-30, with the owner's answers (5). Branch
`m4-leftovers`, from `main`. When done, this file folds into PLAN.md
(8.1, 8.4, 9, 11, 13, 14, 17) and is deleted.

## 1. Goal

Two things are left of M4 (PLAN.md 8.4, "Not built"):

1. **Queueing Menagerie and War Room recruits** in the week plan. Their
   Queue buttons are left out (`PICKED_RECRUITS` in `queue-order.ts`):
   the creature or the troops are picked when the order is issued, and a
   run replays an order without asking. Research already solves the same
   problem by asking its note when queued (decision 112).
2. **An army leaving on campaign.** The rules have nothing for it (5.4);
   today the GM changes the headcount or disbands.

## 2. Facts checked (in the source, 2026-11-30)

### 2.1 Issuing a recruit today

- `installRecruitPicker` (`recruit-pick.ts`, entry) stops dnd5e's use of
  a Menagerie's or War Room's recruit in `dnd5e.preUseActivity`, on every
  client with the dialogs (the GM's too), unless the facility holds a
  one-time pass (`takePass`).
- The pickers ask first: the Menagerie opens dnd5e's Compendium Browser
  (`browseActor`), checks CR, size and space (`checkCreature` against
  `housedSizes`) and confirms with the price; the War Room asks a
  lieutenant, soldiers or mounted soldiers with a count
  (`troop-pick.ts`, `ask`), offering only what can be had now.
- `issueNoted` (`recruit-issue.ts`) saves the choice in the facility's
  `recruit` flag, gives the pass and calls `use({ costs }, { configure:
false })`; a refused use clears the flag.
- The GM's client copies the flag into its order record
  (`recruitPrice`, `record-price.ts`; a creature read from its source and
  priced by CR there). Completion reads only the record (`recruitOf`) and
  checks again: a full Menagerie leaves the creature without a room, a
  War Room with ten lieutenants or an army refuses with a warning
  (`troops.ts`). Owners read the record (they observe the bastion
  actor), so the running recruit is known on their client.

### 2.2 The week plan and the run

- A queued order (`domain/week-plan.ts`) holds the activity id, the
  order, a cut-down usage config, a label and, for research, its `note`
  or, for a Garden's Change, its `garden`; every read is checked.
- `queueOrder` (`queue-order.ts`, in the Bastion window chunk) asks the
  note or the Garden's types itself, else opens dnd5e's dialog.
- `replay` (`run-issue.ts`, entry, the active GM's client) saves a
  research note on the room, marks the use as a replay (the rules price
  it) and calls `use(config, { configure: false })`. A recruit at a
  Menagerie or War Room would meet the picker there and open the GM's
  Compendium Browser or troop dialog mid-run.
- A refused replay stops the run with Retry, Skip, Remove and Stop
  (`choicesFor("refused")`). The preview and the money stop read the
  plan's own gold.

### 2.3 The army

- One army per War Room: a Guard actor and a flag with guards and horses
  (`troops.ts`). Upkeep is 1 gp a day per guard and per horse, charged
  at every advance, purse first (`upkeep.ts`); a shortfall asks the GM to
  disband or keep it. The Staff tab shows it with its daily upkeep; the
  GM changes the headcount or disbands.
- Soldiers don't defend: attacks count only defender slots and guest
  mercenaries (8.4). Nothing in the module reads where the army is.

## 3. Size (estimated from the source)

Built bytes are about half the source's in the entry and 0.6 of it in
the window chunks (measured on today's build).

| Part                  | Source      | Entry (325.4 of 340) | Bastion window (85.5 of 150) | `gm-services` (119.4 of 150) |
| --------------------- | ----------- | -------------------- | ---------------------------- | ---------------------------- |
| Queueing recruits     | 7 to 8 kB   | +2.5 to 3 kB         | +1 to 1.5 kB                 | 0                            |
| Campaign, chosen (4a) | README only | 0                    | 0                            | 0                            |
| Campaign, marker (4b) | about 4 kB  | +1 kB                | +1 kB                        | 0                            |

The entry ends near 328 kB. No budget needs raising.
`gm-services` gains nothing: the GM's recording already copies the
choice, and the replay sits beside the run in the entry.

## 4. Design

### 4.1 Queueing

- The Queue button comes back for the Menagerie's and War Room's recruit
  (`PICKED_RECRUITS` goes). Queueing asks what issuing asks, through the
  same pickers, split into a choosing part and an issuing part:
  - Menagerie: dnd5e's browser, locked as today; the confirmation says
    "Queue" and gives the price by CR and the space left after what is
    ahead (choice 1).
  - War Room: the troop dialog, offering what can be had after what is
    ahead (choice 1).
- The queued order keeps the choice (`recruit`, read with
  `readRecruitChoice`, kept only on a recruit of a room of the matching
  kind), the turn's days and, for a creature, its price by CR, so the
  preview and the money stop work as for any order. Labels: "Recruit:
  Brown Bear", "Recruit: a lieutenant", "Recruit: 300 soldiers", "Recruit:
  60 mounted soldiers".
- What is ahead (`domain/recruit-ahead.ts`): the room now, plus the
  running recruit from the order record, plus the recruits queued before
  this one: their creatures' sizes, their lieutenants, and whether
  soldiers are already coming.

### 4.2 Replaying

- `run-recruit.ts` (entry, beside the run): for a recruit with a choice
  at a Menagerie or War Room, the active GM's client checks it against
  the room now (choice 2), saves it in the room's `recruit` flag, issues
  past the picker once (the pass from `recruit-issue.ts`) and as a
  replay, and clears the flag if the use is refused. The GM's recording
  and completion then work as for an order the owner issued: the creature
  is read from its source and priced there, and completion checks again.
- An entry without a choice (one queued before this step can't exist;
  a forged one can) is refused like a stale entry.

### 4.3 The army on campaign

Nothing in code (choice 4). The README tells the GM how to
run a campaign with what exists: the army stays on the Staff tab while
away; upkeep goes on, since the rules charge it every day; losses are a
headcount change; a patron who feeds the army is a Waive on the upkeep
entry; Disband when it doesn't come back. The "not built" lines go, and
decision 77 is closed.

## 5. Choices (answered by the owner, 2026-11-30, all as recommended)

1. **What the queue offers: the room after what is ahead.**
   The dialog counts the running recruit and the recruits
   queued before this one, so "a lieutenant, then 300 soldiers" can be
   queued with two lieutenants, and a second Large creature isn't
   offered space the first will take. Not chosen: the room as it is
   now, as when issuing (simpler by about 1 kB of source, but "a
   lieutenant, then soldiers" caps the soldiers at today's lieutenants).
2. **A queued recruit that can't be had when its week comes: the run
   stops and asks**, as for any refused order: Retry,
   Skip, Remove, Stop, with a notification saying why (full Menagerie,
   ten lieutenants, an army already, more soldiers than the lieutenants
   muster, the creature gone). Not chosen: mustering as many
   soldiers as can be had and stopping only for the rest; skipping it
   with a line in the summary.
3. **Repeating: allowed, as for any order.** A repeating
   lieutenant or creature recruits until the room is full; then the run
   stops once and the GM removes it. Not chosen: no Repeat for
   these recruits.
4. **The army on campaign: nothing in code, a README paragraph**
   (4.3). Not chosen: (b) an "On campaign" marker the
   GM sets on the Staff tab, shown there, on the Overview and on the
   Turn Console, changing nothing else (about 1 kB in the entry and 1 kB
   in the window); (c) (b) plus upkeep paused while away, as a setting
   (a house rule; the rules charge every day).

## 6. Steps (one commit each, test first)

1. Plan (this file).
2. Rules: `recruit` on a queued order (`domain/week-plan.ts`), what is
   ahead (`domain/recruit-ahead.ts`); unit tests first.
3. Queueing: the pickers' choosing split from issuing (`recruit-pick.ts`,
   `troop-pick.ts`), taking what is ahead; `queue-order.ts` asks through
   them and saves the choice with its label's words; the Queue buttons
   back; the Bastion window gets the troop dialog. Unit tests first.
4. Replaying: `run-recruit.ts` and its call from `replay`; unit tests
   first.
5. End to end (`tests/foundry/recruit-queue.spec.ts`, "Confirm event
   effects" off while it runs, as `events.spec.ts` does): the player
   queues a creature through dnd5e's browser and a lieutenant then
   soldiers through the troop dialog; a 2-week run brings the creature,
   the lieutenant and the army; a queued recruit that can't be had stops
   the run and the GM skips it.
6. README: queueing recruits; the campaign (choice 4).
7. Reviews (code and security, in parallel, read-only, given the diff),
   fixes, the fresh-clone check, the full end-to-end suite, the fold into
   PLAN.md, CLAUDE.md's status.

## 7. Not in this plan

- Queueing a Teleportation Circle's or Guildhall's recruit differently:
  they queue today (the Circle asks nothing; the guild is the room's).
- Rules for armies on campaign (none exist).
- Minifying and lower budgets (PLAN.md 13, item 107).
