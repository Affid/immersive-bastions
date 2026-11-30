# Plan: the GM confirms Bastion Events

Status: draft 2, 2026-11-30, with the owner's answers (4). Branch
`event-confirm`, from `main`. When done, this file folds into PLAN.md
(8.7, 9, 10, 11, 13, 14, 17) and is deleted.

## 1. Goal

Six Bastion Events apply as soon as they are rolled: Attack, Lost
Hirelings, Friendly Visitors, Refugees, Guest and Treasure. The settings
table (PLAN.md 10) plans "Confirm event effects", on in both presets, and
8.7 lists "GM confirmation before events apply" as later work. Build it:
with the setting on, such an event waits for a GM's Apply or Dismiss
before anything changes.

## 2. Facts checked

### 2.1 The rules (PLAN.md 4.10)

- The DM rolls once right after a Maintain order, one roll per character
  who maintains, and the event is resolved at once. Nothing in the rules
  is about the DM confirming; the setting is a table convenience.

### 2.2 Foundry v14.370

- `RollTable#draw({ displayChat, messageMode })`: `messageMode` is a key of
  `CONFIG.ChatMessage.modes` (`public`, `gm`, `blind`, `self`, `ic`);
  `rollMode` is deprecated since 14 (until 16). Without it, the message
  follows the drawing client's own `core.messageMode` setting.
- Our draw (`event-draw.ts`) passes only `displayChat: true`, so the
  DMG table's result card follows the GM's chat mode, usually public.

### 2.3 Our event flow today

- Every roll runs on the active GM's client, from `gm-services`:
  `rollBastionEvent` draws (twice with Inner Peace) and calls
  `applyRolledEvent`, the one place an event takes effect. Other roads to
  it: the reroll after a paid or waived opportunity (`event-settled.ts`),
  Inner Peace's pick (`event-answer.ts`) and Inner Peace's lapse or
  decline (`event-end.ts`).
- `applyRolledEvent` offers a choice for the four events that wait for the
  owner, applies the other six (`event-apply.ts`), posts a public card
  (flags `card: "event"` and the kind) and, after an attack, sends the
  visiting casters away (`onAttack`).
- One event per bastion and turn: the GM's state `rolledFor` against
  `turn`. A held event would still count as this turn's event.
- Open choices (`eventChoices` on the bastion actor, by id, at most 20;
  only the GM's client writes it) have buttons on their card and on the
  Overview, answered through the `eventAnswer` request in the character's
  queue. At each turn's end, before that turn's own roll, choices made in
  an earlier turn lapse (`closeDueChoices`). A run stops after a week
  that leaves a choice not open before it (`runChoices`). The Turn
  Console counts open choices per character.
- Runs collect event cards (`card: "event"`) for their summary card.
- Players are Observers of the bastion actor and read its flags. A player
  who reads the flag data can see a held event's name; hiding it on cards
  and windows is a courtesy, not a secret.
- A whispered chat message reaches every client's `game.messages` (seen
  end to end, 2026-11-30); only its recipients and author see it in the
  chat log (`visible`). The held card is hidden the same way.

## 3. Design

### 3.1 The setting

`confirmEvents`, "Confirm event effects": a world boolean in the settings
list. Default: on (choice 7).

### 3.2 A held event

With the setting on, an event that would take effect (choice 2) is held
instead:

- The GM's client writes an open choice of a new kind, `held`, holding
  the event, with the GM's turn count, in the same flag as the other
  choices (so the 20 limit, the reading with limits, the deadline and the
  run's stop all apply). A bastion with 20 open choices applies the event
  at once, as today.
- It whispers a card to the GMs: the event's name, "waiting for a GM",
  and the buttons Apply and Dismiss.
- **Apply:** the choice ends, then the event applies as if just rolled
  (its dice rolled now, per choice 1), and its usual card posts; after an
  attack the visiting casters leave, as today.
- **Dismiss:** the choice ends and nothing happens; a GM card says so.
- Only a GM answers: `eventAnswer` refuses anyone else (`forbidden`).
  The choice ends before the event applies, so a retried Apply finds it
  gone rather than applying twice (as decision 104 does for Inner Peace).
- Every road holds alike: the gate is in `applyRolledEvent`, so a roll at
  Maintain or a turn's end, a week of a run, the reroll after an
  opportunity, Inner Peace's pick and `api.rollEvent` all hold. Only the
  deadline's apply (choice 5) and the GM's own Apply bypass it.
- With the setting on, the table's draw message goes to GMs only
  (`messageMode: "gm"`), so the card doesn't give the event away
  (choice 3). Off, it stays as today.

### 3.3 Where the code goes

| Part                                                                   | Where                                                                   |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| The setting                                                            | entry (`settings.ts`)                                                   |
| The `held` kind and its event, read with limits; the `apply` answer    | entry (`domain/event-choices.ts`); `gm-services` (`choice-answer.ts`)   |
| Apply and Dismiss buttons, for GMs only, on the card and the Overview  | entry (`choice-buttons.ts`); Bastion window chunk (`bastion-choices`)   |
| Holding, the GM's card, the GM-only draw, Apply, Dismiss, the deadline | `gm-services` (`bastion-events.ts`, a new `event-held.ts`, `event-end`) |
| The run's stop: Apply, Dismiss or Stop                                 | `gm-services` (`run-choices.ts`)                                        |
| The Turn Console's list, Apply, Dismiss and "Apply all" (choice 4)     | entry (`console.ts`, `forecast.ts`); console chunk (`console-view.ts`)  |
| The run summary's line ("Attack, waiting for a GM")                    | entry (`run-control.ts`)                                                |

### 3.4 Size estimate (from the source size)

The bundle keeps comments and drops types and imports: built bytes are
about half the source bytes (entry 0.50, `gm-services` 0.52, measured on
today's source maps). Strings go to `lang/en.json`, which no budget
counts.

| File                 | Now      | New source | After (estimate)         | Budget |
| -------------------- | -------- | ---------- | ------------------------ | ------ |
| Entry                | 324.0 kB | about 3 kB | about 325.5 kB (326 max) | 340    |
| `gm-services`        | 117.0 kB | about 8 kB | about 121 kB             | 150    |
| Console chunk        | 16.4 kB  | about 2 kB | about 17.5 kB            | 150    |
| Bastion window chunk | 85.4 kB  | under 1 kB | about 85.6 kB            | 150    |

With dice rolled and shown before Apply (choice 1's other option), add
about 6 to 10 kB of source to `gm-services` (about 125 kB). No budget
needs raising either way. The built file list is read after each step
(PLAN.md 13, items 115 and 125).

## 4. Choices (answered by the owner, 2026-11-30, all as recommended)

1. **What waits: the event only.** The GM's card names the event; its
   dice are rolled when a GM presses Apply. Not chosen: rolling the dice
   at once and showing the outcome on the GM's card.
2. **Which events: the six that take effect** (Attack, Lost Hirelings,
   Friendly Visitors, Refugees, Guest, Treasure). The four that wait for
   the owner are offered at once, as today; a GM can decline them. Not
   chosen: every event but All is well.
3. **Who sees it: GMs only.** The card is whispered to GMs and, with the
   setting on, the table's draw message goes to GMs only; the owner sees
   the usual card when it applies. Not chosen: the owner's Overview
   saying an event is waiting, without its name.
4. **Where the GM confirms: the card, the Overview and the Turn
   Console.** The GM's card and the Overview's "Events waiting for an
   answer" (GMs only) have Apply and Dismiss; the Turn Console lists held
   events per character with Apply and Dismiss, and an "Apply all". Not
   chosen: the console only counting them.
5. **Unconfirmed at the deadline: it applies.** At the end of the next
   turn, as for other choices, it applies as it would without the
   setting; the lapse card names it, then its usual card posts. Not
   chosen: dropping it; never lapsing.
6. **Runs: stop and ask.** A week that leaves a held event stops the run,
   and the GM presses Apply, Dismiss or Stop in the dialog the run uses
   for choices (as decision 98). Stopping leaves it held. Not chosen:
   applying at once in runs.
7. **Default: on**, as the settings table has it for both presets. Not
   chosen: off.

## 5. Steps (one commit each, test first)

1. Plan (this file).
2. Rules and the GM side, one commit (the rules alone don't compile:
   the buttons, answers and run stop must handle the new kind): the
   `held` kind and its event in `domain/event-choices.ts` (read with
   limits), the `apply` answer in `domain/choice-answer.ts`, the setting;
   holding in `applyRolledEvent`, the GM's card, the GM-only draw, Apply
   and Dismiss through `eventAnswer` (GMs only), the deadline; the card's
   and the Overview's buttons for GMs only, and the run's Apply and
   Dismiss, so no commit shows a held event to its owner. Entry 325.1 kB,
   `gm-services` 119.2 kB.
3. (Folded into 2.)
4. Where it shows: the Turn Console's list with Apply, Dismiss and
   "Apply all" (choice 4), its count apart from the owner's choices, the
   run summary's line; `applied` and `dismissed` told as done. Entry
   325.5 kB, console chunk 18.9 kB (about 2.5 kB, over the estimate).
5. Runs: a run that stops for a held event, end to end in step 6.
6. End to end with a GM and a player (`tests/foundry/event-confirm.spec.ts`,
   without the DMG module's table, dice fixed): a Maintain's Attack held,
   the player sees no card and no Overview line, the GM applies it from
   the card and the defenders fall; Treasure dismissed from the Overview
   changes nothing; a held event left past the next turn's end applies;
   a player's forged Apply is refused; a run stops for a held event and
   the GM applies it; the setting off applies at once. Specs that test
   events' effects (`events.spec.ts`, `turns.spec.ts`,
   `staff-rest.spec.ts`) turn the setting off where they need it. Then
   the full suite.
7. README.
8. Reviews (code and security, in parallel, read-only, given the diff),
   fixes, the fresh-clone check, the fold into PLAN.md, CLAUDE.md's
   status.

## 6. Not in this plan

- Rerolling a held event, or applying a different one instead.
- Setting-book events and the Haunted rules.
- Presets that set every setting at once (PLAN.md 10).
- `api.rollEvent` keeps rolling outside the turn queue, as today.
