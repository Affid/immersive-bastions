# Plan: Bastion Events with choices

Status: draft 2, 2026-11-29, with the owner's answers (4). Branch `events`,
from `main`. When done, this file folds into PLAN.md (4.x, 8.4, 8.6, 8.7,
8.9, 9, 11, 13, 14, 17) and is deleted.

## 1. Goal

Three Bastion Events only post a note today, and one facility rule isn't
built. Resolve them, reusing the ledger, the requests to the active GM's
client, the bribe's card, dnd5e's Compendium Browser, the defender roster
and delivery to storage:

1. Extraordinary Opportunity
2. Magical Discovery
3. Request for Aid
4. Inner Peace (Meditation Chamber)

Plus one gap found on the way: an unpaid bribe (Criminal Hireling) never
has an effect.

## 2. Facts checked

### 2.1 The DMG module 3.0.0 (mechanics in our own words)

- The Bastion Events table (`dmgBastionEvents`, 1d100): the 11 result ids
  and ranges match Appendix B. Each result is text holding only the
  event's name. The full rules are on the journal page "Bastion Events"
  (`content` pack, `dmgBastions00000.KiujX8sthhH791vM`).
- General: the DM rolls once right after a Maintain order; the event is
  resolved at once; one roll per character who maintains, even in a
  combined bastion.

| Event / benefit           | What the DMG says                                                                                                                                                                                                         | Where our summary was off                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Extraordinary Opportunity | Optional. Whoever takes it pays 500 gp; paying is what triggers a new roll on the table. The new roll can be anything, harmful results included; Extraordinary Opportunity again is rerolled. Declining: nothing happens. | The reroll is part of the deal, and it can bring an Attack.                   |
| Magical Discovery         | The hirelings find or make an Uncommon magic item of the player's choice, free. It must be a Potion or a Scroll; an Uncommon Spell Scroll is a scroll of a level 2 or 3 spell.                                            | The text doesn't say where it goes. Storage is our choice.                    |
| Request for Aid           | Optional. Helping means sending one or more defenders and rolling 1d6 each. 10 or more: solved, and the owner earns 1d6 x 100 gp. Less: still solved, half the reward, and one of the bastion's defenders is killed.      | It says "one of your defenders", not "one of those sent". Nobody picks.       |
| Inner Peace               | Starts when the owner issues the Empower order to the Meditation Chamber. The next Bastion Events roll may be rolled twice, and the owner picks either result. Used once.                                                 | The Empower trigger, the single use, and that rolling twice is optional.      |
| Criminal Hireling         | Pay a 1d6 x 100 gp bribe to keep the hireling, or it is arrested. If that leaves a room with no hirelings, the room can't be used next turn. The hireling is then replaced for free.                                      | Our bribe works, but nothing happens when it isn't paid (2.3).                |
| Armory                    | While stocked, any event that rolls dice to decide defender losses rolls d8 instead of each d6; the stock is then used up.                                                                                                | Applies to Request for Aid too (the attack code already does it for attacks). |

- The Meditation Chamber (`dmgMeditationCha`): subtype
  `meditationChamber`, Cramped, 1 hireling, order `empower`, no
  activities. Its other benefit (Fortify Self) is M6 work.
- Other facilities that touch events: the War Room's lieutenants (attack
  dice), the Menagerie's creatures (defenders unless taken off), the
  Teleportation Circle's caster (never defends). All built.
- Uncommon potions: 12 in the DMG module's `equipment`, 9 in dnd5e's
  `equipment24`, 17 in the legacy `items`. No Uncommon scroll items
  exist except dnd5e's generic "Spell Scroll, 2nd Level" and "3rd Level",
  which hold no spell. The DMG's own "Spell Scroll" item has no rarity.

### 2.2 dnd5e 6.1.2

- Nothing for Bastion Events: no table, roll, hook or string for these
  events or Inner Peace.
- Compendium Browser locks (`compendium-browser.mjs`): `types:
new Set(["consumable"])`, the consumable kind is the set filter `type`
  (`potion`, `scroll`, ...; positive values combine with OR), rarity is
  `rarity` (`uncommon`, ...). `exclusive: true` greys out the locked
  choices, but rarity's "Mundane" box (`_blank`) isn't one of them, so the
  lock must add `_blank: -1`. No option to choose packs: it shows packs
  the user can see and that dnd5e's source setting enables. The lock is
  only UI; the GM's client checks again.
- `selectOne` returns one uuid or null; a closed window can still return a
  ticked item. Untrusted.
- Spell scrolls: `Item5e.createScrollFromSpell(spell, {}, { dialog: false })`
  builds an unsaved scroll from a compendium spell, with a cast activity
  pointing at the spell. The base scroll per level comes from
  `CONFIG.DND5E.spellScrollIds`; levels 2 and 3 give Uncommon.
- `system.rarity` is a getter over `system.rarities` (a set). Read
  `rarity`; raw pack indexes still hold the old string.

### 2.3 Our event flow today

- Every roll goes through `rollBastionEvent` on the active GM's client,
  inside the bastion's turn queue: Maintain chosen (rolled at once), a
  turn end (`closeBastionTurn`, after dnd5e's advance), the schema 1
  leftover at login, and each week of a run. `api.rollEvent` rolls on any
  GM's client, outside the queue.
- One event per bastion and turn: `turnRecord.eventRolled` and the GM's
  state `rolledFor` against `turn`.
- Events apply at once. Nothing confirms or batches them in the Turn
  Console; the "Confirm event effects" setting in PLAN.md 10 doesn't
  exist. Not changed by this plan.
- The bribe: an awaiting ledger entry (source `bribe`) on a random special
  room, with Pay (owner or GM) and Waive (GM) on the public event card and
  in the Ledger tab, settled by the existing `settle` request (owner's
  coins first, then the purse; the purse only while away). Unpaid, it
  stays open forever and changes nothing.
- The ledger already has an `event` source; nothing writes it.
- Runs: event cards are collected for the summary card; the run never
  stops for an event (decision 14).
- Defenders for attacks: `defenderSlots` (every entry of special rooms'
  `defenders.value`, without Menagerie creatures taken off defence) plus
  guest mercenaries; `pickVictims` and `removeDefenders` are private in
  `attack.ts`.
- Delivery: `deliver()` copies a compendium item into a room's or the
  general container, stacking. The Circle's `readSpell` (private, in
  `circle-cast.ts`) accepts only a compendium item the asker can see but
  not own.

## 3. Design

### 3.1 Open choices

An event that needs the owner's answer leaves an **open choice** on the
bastion actor (a new flag, `eventChoices`, keyed by id; only the GM's
client writes it, players read it as Observers). Each holds its kind
(`opportunity`, `aid`, `discovery`, `peace`, `bribe`), the GM's turn
count when it was made, the event card's id, and per kind a ledger entry
id (opportunity, bribe), a room (bribe) or the two rolled events (peace).
It is read with limits like every flag (at most 20 open per bastion).

- **Who answers:** an owner of the character, or a GM. An owner who is
  away and out of touch, or out of commission, can't; the GM answers for
  them (as with staff moves). An owner in touch by magic can; anything
  they pay comes from the purse only (the existing rule).
- **How:** buttons on the event card, and the same buttons on the Bastion
  window's Overview, under what needs attention, so a card that scrolled
  away isn't lost. Answers go to the active GM's client through one new
  request, `eventAnswer`; paying uses the existing `settle` request.
- **Deadline:** the end of the next bastion turn, checked at each turn end
  before that turn's own roll. In a run, the run stops for a new choice and
  the GM answers it (choice 1).
- **Shown:** the Overview (with buttons), the Turn Console ("waits for the
  owner's choice"), and a run's summary card.

### 3.2 Per event

| Event                     | On the roll                                                          | The owner's answer                                                            | Unanswered at the deadline                              |
| ------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------- |
| Extraordinary Opportunity | An awaiting 500 gp entry (source `event`), Pay and Decline           | Paid (or waived by a GM): the GM's client rolls again, rerolling this event   | Declined, nothing happens                               |
| Magical Discovery         | "Pick a potion" and "Pick a spell scroll"                            | The item goes into the bastion's general storage                              | Never lapses                                            |
| Request for Aid           | "Send defenders" and "Don't help"; no defenders: a note, no choice   | The ticked defenders roll; reward into the purse; low total: one of them dies | Declined, nothing happens                               |
| Inner Peace               | Two events drawn, a button for each                                  | The picked event applies as if rolled                                         | The first applies                                       |
| Criminal Hireling         | As today (a room with hirelings), plus a choice record for the bribe | Pay as today                                                                  | Arrested; a room left with no hireling shuts for a turn |

Every choice also has "Decline" for the owner and the GM.

### 3.3 Where the code goes

| Part                                                                                                 | Where                                                                | Why                                                |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------- |
| Rules: choices read with limits, deadlines, defaults, rerolls, aid dice, discovery checks            | `domain/event-choices.ts`, `domain/events.ts`, `domain/discovery.ts` | Pure, unit-tested                                  |
| Card buttons for open choices, the request's payload check, the turn end's call                      | entry (`chat.ts`, a small `event-choices-read.ts`, `turn-engine.ts`) | Everyone renders cards; turn ends run in the entry |
| Making choices, answering them, closing them at the deadline, the reroll, aid, discovery, the scroll | `gm-services` (new `event-answer.ts`, `event-close.ts`)              | GM-only                                            |
| The dialogs: the defenders to tick, the two pickers, confirmations (players, and the GM in a run)    | a new on-demand chunk, `event-ask`, through `lazyUse`                | Only on a click                                    |
| The run's stop for a new choice                                                                      | the run engine (entry) asks; the question is in `event-ask`          | The run engine runs in the entry today             |
| Overview lines and buttons, the console's line                                                       | the Bastion window chunk, the console chunk                          | Where they show                                    |

- `defenderSlots` and the victim removal in `attack.ts` are exported (or
  moved to `defenders.ts`) and reused; `readSpell` in `circle-cast.ts`
  becomes a general `readCompendiumItem` for potions and spells.
- The Inner Peace charge is set where the GM's client writes an order
  record (`gm-record.ts`, and the free-order record in `order-audit.ts`),
  so run replays and orders recorded later count too.
- A new ledger status, `declined` (from `awaiting`), for an opportunity or
  a bribe not taken, with its word in the Ledger tab.

### 3.4 Size estimate

| File                 | Now   | After (estimate) | Budget |
| -------------------- | ----- | ---------------- | ------ |
| Entry                | 259.6 | about 264 kB     | 270    |
| Bastion window chunk | 56.9  | about 57.8 kB    | 60     |
| Console chunk        | 8.2   | about 8.5 kB     | 60     |
| `gm-services`        | 16.5  | about 28 kB      | 60     |
| `event-ask` (new)    | 0     | about 4 kB       | 60     |

If the entry or the window chunk would go over, the work moves to a chunk
first; no budget is raised without asking.

## 4. Choices (answered by the owner, 2026-11-29)

1. **Deadline: the run stops and the GM answers.** Outside a run, an open
   choice lasts until the end of the next bastion turn, then its default
   applies (3.2). In a run, a week that leaves a new open choice stops the
   run before the next week (as an order nobody can pay for does), and the
   GM answers each choice there for the owner, or stops the run (the
   choices then stay open as usual). A Magical Discovery can also be left
   to the owner, since it never lapses. Choices that were open before the
   run close at the first week's end, their usual deadline. Recommended
   was: the run never stops, and choices made in a run wait until the
   first turn end after it.
2. **Extraordinary Opportunity's payment: the bribe's pattern** (as
   recommended). Rolling it writes an awaiting ledger entry (source
   `event`, 500 gp) and the card offers Pay and Decline. Pay goes through
   the existing `settle` request (owner's coins first, then the purse; the
   purse only while away); once paid, the GM's client rerolls. A GM's
   Waive takes it for free and also rerolls.
3. **Request for Aid: the owner ticks each defender to send.** A dialog
   lists the bastion's defenders as an attack counts them, one row per
   slot (Barrack defenders numbered, Menagerie creatures that defend by
   name, then guest mercenaries), each with a box. The GM's client checks
   each ticked slot still holds that defender, rolls a d6 each (a d8 with
   a stocked Armory, which is then used up), puts the reward in the purse,
   and on a low total one of those ticked dies, at random. Recommended
   was: a count, with the GM's client picking who goes.
4. **Magical Discovery: two pickers, no lapse** (as recommended). "Pick a
   potion": dnd5e's Compendium Browser locked to Uncommon potions. "Pick a
   spell scroll": locked to spells of level 2 or 3; the GM's client makes
   the scroll with dnd5e's own scroll maker. Either goes into the general
   storage. Only compendium items the owner can see but not change (a GM:
   any compendium). It stays open until picked or declined.
5. **Inner Peace: on issue, the first applies** (as recommended). The
   charge starts when the GM's client records an Empower order on a
   Meditation Chamber (run replays too); one charge, no stacking; shown on
   the Overview. The next event roll for that character draws two events
   and the card offers both (the same event twice applies at once).
   Unpicked at the deadline, the first applies.
6. **The unpaid bribe: fixed with the deadline** (as recommended).
   Unpaid by the end of the next turn, or declined, the entry is declined,
   the hireling is arrested and replaced for free, and a room left with no
   other hireling is shut for the following turn (as Lost Hirelings does).
   The random room is picked among rooms with hirelings.

## 5. Steps (one commit each, test first)

1. Plan (this file).
2. Test fixes (optional): the dice comments in `turns.spec.ts` and
   `run.spec.ts` (0.001 rolls the highest face, so their events roll 100,
   Treasure); a shared `searchBrowser` helper in `tests/foundry/world.ts`
   that fills and presses a key, used by `recruits.spec.ts` (whose search
   didn't filter) and `staff-rest.spec.ts`. Run those specs.
3. Rules: `domain/event-choices.ts` (the record, read with limits, which
   close at a turn end, defaults), rerolls and aid dice in
   `domain/events.ts`, `domain/discovery.ts` (an Uncommon potion, a level 2
   or 3 spell), the `declined` status.
4. The GM side, making and closing: choices written when rolled, cards
   with their buttons' data, the deadline at a turn end outside runs and
   its defaults, the bribe's effect (choice 6). In `gm-services`.
5. The GM side, answers: `eventAnswer` (decline, send, pick, choose), the
   reroll after an opportunity is paid or waived, the Armory, the scroll
   maker, the Inner Peace charge.
6. The player side: card buttons, the `event-ask` chunk (the defenders
   to tick, the pickers), the Overview's lines and buttons, the console's
   line.
7. The run: a week that leaves a new choice stops the run, and the GM
   answers it there (or leaves a discovery to the owner, or stops); the
   summary's line.
8. End to end with a GM and a player (`tests/foundry/events.spec.ts`,
   without the DMG module's table, dice fixed): pay an opportunity and see
   the reroll; decline one; one left open closes at the next turn; tick
   defenders with high and low dice; pick a potion and a spell scroll in
   the browser and find them in storage; Empower, then pick one of two
   events; an unpaid bribe shuts its room; an owner away and out of touch
   is refused and the GM answers; a run stops for a choice and the GM
   answers it. `event-ask` added to the chunk list in
   `lazy-windows.spec.ts`. Then the full suite.
9. README.
10. Reviews (code and security, in parallel, read-only), fixes, the
    fresh-clone check, the fold into PLAN.md, CLAUDE.md's status.

## 6. Not in this plan

- Confirming or batching events in the Turn Console (PLAN.md 8.7, 10).
- Fortify Self and the other M6 outcomes.
- Setting-book events and the Haunted rules.
- `api.rollEvent` keeps rolling outside the turn queue, as today.

## 7. Progress

| Date       | Step                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-29 | 1: plan, six choices answered by the owner (4)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-11-29 | 2: the dice comments in `turns.spec.ts` and `run.spec.ts` say what the dice roll (100, Treasure); `searchBrowser` in `world.ts` presses a key after typing, used by `recruits.spec.ts` and `staff-rest.spec.ts`; those specs and `run.spec.ts` pass (22)                                                                                                                                                                                                                                                                                                                                                               |
| 2026-11-29 | 3: the rules, test first: open choices read with limits, their deadlines and lapses (`domain/event-choices.ts`); the owner's answers read with limits and matched to each kind (`domain/choice-answer.ts`); the potion and spell checks (`domain/discovery.ts`); aid dice with the Armory and the opportunity's redraw (`domain/events.ts`); the `declined` ledger status                                                                                                                                                                                                                                              |
| 2026-11-29 | 4a (refactor): the events' draw, plain events and defenders in files of their own (`event-draw.ts`, `event-apply.ts`, `defenders.ts`); rolls load `gm-services`, so the event code left the entry (259,613 to 249,980 bytes; `gm-services` 26,869)                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-11-29 | 4b: choices made on the roll (`event-offers.ts`: the opportunity's 500 gp entry, discovery, aid when there are defenders, the bribe on a room with hirelings), Inner Peace's two draws (`inner-peace.ts`), and the deadline at each turn's end in the character's queue (`event-close.ts`, `event-end.ts`: declined entries, the arrest, Inner Peace's first roll), all in `gm-services`                                                                                                                                                                                                                               |
| 2026-11-29 | 5: the answers on the GM's client (`event-answer.ts`, request `eventAnswer`): decline (`event-end.ts`), Inner Peace's pick, the ticked defenders for aid with the Armory (`aid-send.ts`), a potion or a scroll made by dnd5e into general storage (`discovery-give.ts`, `live-scroll.ts`), compendium items checked as for the Circle (`compendium-pick.ts`); a paid or waived opportunity rolls again and a paid bribe ends its choice (`event-settled.ts`, through `settle`); an owner away and out of touch can't pay or answer; Empower at a Meditation Chamber charges Inner Peace when recorded                  |
| 2026-11-29 | 6: the player side: the choice's buttons on its card and on the Overview, for the owner and the GM (`choice-buttons.ts`, `bastion-choices.ts`), redrawn when the choice changes; the dialogs in a new `event-ask` chunk loaded on the first click (`event-ask.ts`, `live-ticks.ts`): defenders to tick, dnd5e's browser locked to Uncommon potions or to spells of level 2 and 3, a confirmation; the Turn Console counts the choices waiting; Inner Peace shows on the Overview. Entry 261,403, Bastion window chunk 58,008, `event-ask` 8,848, `gm-services` 44,605                                                  |
| 2026-11-29 | 7: a week of a run that leaves a new choice stops the run (`run-control.ts`, `settleChoices`): the GM answers each in a dialog for the owner (pay, decline, send, pick, take), leaves a discovery to the owner, or stops (`run-choices.ts`, in `gm-services`). The summary needs no new line: the run answers or stops                                                                                                                                                                                                                                                                                                 |
| 2026-11-29 | 8: end to end with a GM and a player (`tests/foundry/events.spec.ts`, 11 tests, without the DMG module's table): opportunity paid and rerolled, declined, lapsed; defenders ticked with high and low dice; a potion and a dnd5e scroll picked in the browser; Empower then a pick of two events; an unpaid bribe shuts its room; an owner away and out of touch refused while the GM answers; a run stops for a choice. `event-ask` added to `lazy-windows.spec.ts`. Full suite: 74 passed                                                                                                                             |
| 2026-11-29 | 9: the README (the Events and Play through weeks rows, how to answer an event, known limits, the `event-ask` chunk)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2026-11-29 | 10: code and security reviews in parallel (no critical or high findings). Fixed: a run asks only about choices its week left, not those open before it (code review, medium); Request for Aid sends no more defenders than the event counted when it was rolled (security, medium); choice ids are looked up as own keys, so "constructor" is just gone (security, medium); a failed reroll after a paid opportunity tells the GM; dead exports removed. Accepted: Inner Peace is charged from the owner's facility data, as every order is (decision 94); a hand-edited choice record that can't be read stays unread |
