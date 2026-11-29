# M6 part 2: benefits (plan)

Draft 2, 2026-11-29: the five choices answered by the owner (4). Folded into
docs/PLAN.md and deleted once built.

## 1. Goal

Three facilities give benefits nobody tracks today (docs/PLAN.md 8.6,
4.11): the Training Area's trainer, the Pub's drinks and the Meditation
Chamber's Fortify Self. Part 2 turns them into Active Effects on the
characters, timed in days so Foundry and dnd5e end them, with the
trainer, the drinks on tap and the Archive's reference books as modes on
the Rooms tab. Names and descriptions in our own words.

## 2. Facts (checked 2026-11-29)

### 2.1 The rules (DMG module 3.0.0, own words; 4.11)

| Facility           | What the text says                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Training Area      | One trainer of four, chosen when the room is added and switchable each bastion turn. Empower, 7 days: every character who trained there 8 hours a day gets the trainer's benefit for 7 days.                                                                                                                                                                                                  |
| Trainers           | Battle Expert: a reaction cuts damage from a weapon or Unarmed Strike by 1d4. Skills Expert: proficiency in Acrobatics, Athletics, Performance, Sleight of Hand or Stealth (the trainee picks). Unarmed Combat Expert: +1d4 bludgeoning on Unarmed Strikes that deal damage. Weapon Expert: one Simple or Martial weapon kind: proficiency, or its mastery if already proficient.             |
| Pub drinks         | One on tap (two when Vast), switched at the start of a bastion turn; a pint lasts 24 hours. Bigby's Burden: the enlarge half of Enlarge/Reduce. Kiss of the Spider Queen: Spider Climb. Moonlight Serenade: darkvision 60 ft, or 60 more. Positive Reinforcement: resistance to necrotic. Sterner Stuff: automatic success on saves against being frightened. No limit on drinkers is stated. |
| Fortify Self       | Not an order: the owner meditates in the chamber for 7 days; leaving the bastion voids it. Then advantage on two kinds of saves, rolled on a d6 (Str, Dex, Con, Int, Wis, Cha; a repeat is rerolled), for 7 days. Owner only.                                                                                                                                                                 |
| Archive books      | One reference book of five (three more when Vast): advantage on one Intelligence skill's Study checks while the owner and the book are in the bastion.                                                                                                                                                                                                                                        |
| DMG module's items | The Pub's activities cast the spells at their own durations (not 24 hours); the Training Area's four effects are text only and last 10,080 seconds. Neither is reused.                                                                                                                                                                                                                        |

### 2.2 Active Effects in Foundry v14 and dnd5e 6.1.2

| Question            | Answer                                                                                                                                                                                                                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Change schema       | v14: `system.changes[]` of `{ key, type, value, phase, priority }`; `type` is a string (`add`, `upgrade`, `override`...). Old numeric modes still load but are deprecated.                                                                                                                    |
| Duration            | `duration: { value: 7, units: "days" }`; the creating client sets `start` to the world time. The active GM's client marks it expired when time passes and dnd5e deletes it outside combat; in combat it stays, inactive. A GM must be online when time passes.                                |
| Keys                | Skill: `system.skills.<acr\|ath\|prf\|slt\|ste>.value` upgrade 1. Weapon: `system.traits.weaponProf.value` add `<base key>`; mastery: `system.traits.weaponProf.mastery.value` add `<base key>` (all 38 base weapons have one). Save advantage: `system.abilities.<ab>.save.roll.mode` add 1. |
| More keys           | Darkvision: `system.attributes.senses.ranges.darkvision` upgrade 60, or add 60. Climb: `system.attributes.movement.speeds.climb` upgrade `@attributes.movement.speed`. Size: `system.traits.size` add 1 (the token follows by default). Necrotic: `system.traits.dr.value` add `necrotic`.    |
| dnd5e's own effects | Enlarge/Reduce's "Enlarged" (SRD 5.2): size +1, advantage on Strength checks and saves, +1d4 weapon damage. Spider Climb: climb speed equal to walking. Darkvision, resistance and save advantage effects exist in `dnd5e.effects`. Frightened saves: no mechanism.                           |
| Who may write       | An actor's owners and GMs; the server refuses a player creating an effect on another user's character.                                                                                                                                                                                        |
| Display             | The sheet lists it under Temporary with the time left; a timed effect with an image shows on the token.                                                                                                                                                                                       |

## 3. Design

### 3.1 Modes on the Rooms tab (choice 3)

- Facility flags the owner writes, the guild's pattern (decision 88): the
  trainer, the drinks on tap (one, two when Vast), the Archive's books
  (one, three when Vast). Read with limits; a GM changes them any time.
- Recommended pace: the trainer is recorded with the Empower order (as
  the guild is), so switching between orders is free; the drinks change
  once per bastion turn by the owner; the books are picked once.
- The Archive's books are shown on the card with what they help; nothing
  automated (dnd5e can't tell a Study check).

### 3.2 Effects (choices 1, 5)

- One builder of effect data per benefit, mechanics only (`domain/`):
  name, a short description in our words, the changes, the duration,
  and a module flag (`benefit`: kind, room, character). Built on the
  active GM's client, which may write any character (choice 1).
- Drinks, 24 hours: Bigby's Burden copies Enlarged's changes; Kiss of the
  Spider Queen copies Spider Climb's; Moonlight Serenade upgrades
  darkvision to 60, or adds 60 when the drinker has some; Positive
  Reinforcement adds necrotic resistance; Sterner Stuff is described
  only.
- Trainers, 7 days: Skills Expert upgrades one skill; Weapon Expert adds
  the weapon's proficiency, or its mastery when the trainee is already
  proficient (checked when applied); Battle and Unarmed Combat Expert are
  described only.
- Fortify Self, 7 days: advantage on two saves.
- A new benefit replaces an earlier one of the same kind on that
  character (one training benefit, one effect per drink, one Fortify
  Self).

### 3.3 Pouring a drink (choice 2)

- "Pour" next to each drink on the Pub's card opens a dialog (the
  `outcome-ask` chunk) to pick the drinker; one request, `benefitAction`,
  to the active GM's client, which checks the Pub, the drink on tap, the
  caller and the drinker, then applies the effect.
- Recommended: the Pub's owners (and the GM) pour for any player
  character; the owner must be at the bastion (presence), the GM always
  can.

### 3.4 Training (choice 4)

- When Empower finishes at a Training Area (an outcome, as research),
  the GM's client leaves a training choice on the bastion actor with the
  recorded trainer, and a card. The owner (or the GM) answers from the
  card or the Overview: tick who trained among the player characters,
  and for Skills or Weapon Expert pick each trainee's skill or weapon.
- Recommended: it lapses at the end of the next bastion turn, as event
  choices do (decision 98), and nobody gets the benefit; a card says so.

### 3.5 Fortify Self (choice 5)

- "Meditate" on the Meditation Chamber's card (the owner at the bastion,
  or the GM) starts it: a record on the bastion actor with the days so
  far. Before each advance, on the GM's client in the character's queue
  (the visits' pattern): an owner away or out of commission voids it,
  with a card; otherwise the days are counted, and at 7 two different
  saves are rolled (a d6, a repeat rolled again) and the effect applied,
  with a card. "Stop" ends it early.
- Recommended: the saves are rolled, as the rules say.

### 3.6 Where things show

- Rooms tab: the modes, "Pour", "Meditate"/"Stop" and the meditation's
  days.
- Overview: training choices waiting for an answer, a meditation under
  way.
- Turn Console: a meditation's days and waiting training choices on the
  character's row.

### 3.7 Security

- The modes are flags the owner writes: read with limits; the trainer
  counts as recorded with the order. A forged room's benefits rest on
  owner data, as decision 94 has it.
- `benefitAction` checks the caller (an owner of the room's character or
  a GM), presence, the room's kind and mode, the drinker or trainees
  (characters, at most a party's worth), each skill and weapon against
  dnd5e's lists, and looks ids up as own keys.
- Effects carry only the module's own changes; no text from players.

## 4. Choices for the owner

| #   | Choice                        | Recommended                                                                         | Other options                                                                       |
| --- | ----------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 1   | Who applies the effects       | The active GM's client, through one request                                         | The player's own client for their own character (no pouring or training for others) |
| 2   | Who pours, for whom           | The Pub's owners and the GM, for any player character; the owner at the bastion     | Each player for their own character from any Pub; the owner for themselves only     |
| 3   | How often modes change        | Trainer recorded with the order; drinks once per turn; books once                   | Any time; all once per turn                                                         |
| 4   | Who trained, and when to tick | The owner ticks trainees (and their skill or weapon); lapses at the next turn's end | No deadline, the 7 days start when answered; the owner alone, no choice             |
| 5   | Fortify Self's two saves      | Rolled, as the rules say                                                            | The owner picks them                                                                |

Answers (the owner, 2026-11-29): every choice as recommended. 1: the active GM's client, through one request. 2: the Pub's owners and the GM pour for any player character, an owner at the bastion. 3: the trainer recorded with the order, drinks once per turn, books once. 4: the owner ticks trainees and their skill or weapon; it lapses at the next turn's end. 5: the two saves are rolled.

## 5. Steps

Each step one commit with a note below; test first; `pnpm verify` read
in its own step, then the commit; the size numbers read after each step.

1. This plan, approved; branch `benefits` from `main`.
2. Rules, test first, in `src/domain`: modes read with limits (drinks,
   trainer, books, counts by size, the once-per-turn rule); the effect
   builders (drinks, trainers, Fortify Self); the two saves' roll;
   training choices and meditation records read with limits; the
   `benefitAction` payload.
3. Modes on the Rooms tab; the trainer copied into the order record.
4. Effects on the GM's client and `benefitAction` (pour); "Pour" and the
   drinker dialog.
5. Training: the outcome, the choice and its card, the trainees' dialog,
   the effects, the lapse at a turn's end.
6. Fortify Self: Meditate and Stop, the days before each advance, the
   void when away, the effect.
7. The Overview and the Turn Console.
8. End to end with a GM and a player (`tests/foundry/benefits.spec.ts`,
   facility items by hand): a drink poured and gone after a day; a
   training answered and its effects; Fortify Self finished and voided;
   the modes. The full suite.
9. The README; code and security reviews in parallel; fresh clone; fold
   into PLAN.md; ask before fast-forwarding `main`.

## 6. Budget

Entry 270,088 of 300,000; chunks 90,000 each (Bastion window 64,645,
`gm-services` 70,725, Turn Console 13,294, `outcome-ask` 2,790). Estimate:
entry +3 to 4 kB (the request, the outcome kind, the check before an
advance), `gm-services` +10 kB, Bastion window +4 kB, `outcome-ask` +4 kB.
No budget needs raising. The built file list is read after each step for
the bundler's split (decision 115).

## 7. Risks and limits

- Effects end only when a GM's client sees the time pass; in combat an
  expired effect stays, inactive, until combat ends.
- Several benefits are described, not automated (Battle and Unarmed
  Combat Expert, Sterner Stuff, the Archive's books).
- The 8 hours of training a day and the owner staying in the chamber
  can't be checked; the owner's presence stands in for the latter.
- Bigby's Burden grows the token as dnd5e does for Enlarge.

## 8. Progress

| Date       | Step                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-29 | Step 1: facts checked (2); plan written; five choices answered by the owner (4)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 2026-11-29 | Step 2: the rules, test first: the modes read with limits, their slots by size, drinks once a turn and books only added (`domain/modes.ts`); the effects as v14 changes with dnd5e keys, Enlarged and Spider Climb copied (`domain/benefits.ts`); Fortify Self's two saves and its days (`domain/fortify.ts`); training choices, their lapse and the owner's answer (`domain/trainings.ts`); the request's payload (`domain/benefit-answer.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 2026-11-29 | Step 3: the modes on the Rooms tab (`room-modes.ts`, `room-modes-view.ts`): the trainer at any time, the drinks once per bastion turn, the books picked once and only added to (asked first), a GM any time; read with limits (`mode-read.ts`); the trainer copied into the order record with an Empower order                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 2026-11-29 | Step 4: effects on the GM's client (`benefit-effects.ts`: named and described from the language file, timed, marked with the module's flag, replacing one of the same slot); the `benefitAction` request (`benefit-wiring.ts`; `benefit-answer.ts` in `gm-services`): pour checks the Pub, the drink on tap, the owner at the bastion (a GM always) and the drinker, then a card; "Pour" on the Pub's card and the drinker dialog in `outcome-ask` (`room-pour.ts`, `askDrinker`), offering the player characters                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 2026-11-29 | Step 5: training: Empower at a Training Area is an outcome (`training-done.ts`): a choice on the bastion with the recorded trainer, and a card (none without a trainer); the owner or the GM says who trained from the card or the Overview (`training-list.ts`; the dialog in `outcome-ask`, `training-ask.ts`: the party ticked, a skill or a weapon each); the GM's client checks each trainee and pick, ends the choice, then applies the 7-day effects, Weapon Expert's mastery for a trainee proficient with the weapon's kind (`domain/weapons.ts`); unanswered, it lapses at the next turn's end with the event choices (`training-close.ts`). The dialog chunk keeps only dialogs: choosing trainees and the card's button sit in the entry (`train-choose.ts`), as the dialog chunk reaching `chat.ts` had split the entry again; the skill list is a module of its own and the weapon list is built in the chunk, to keep the entry small. Entry 280,878 bytes; `gm-services` 82,555; Bastion window 71,546; `outcome-ask` 7,190  |
| 2026-11-29 | Step 6: Fortify Self (`meditation.ts` in `gm-services`): Meditate and Stop on the chamber's card (an owner at the bastion, or a GM) through `benefitAction`; before each advance, in the character's queue, the days are counted, or the meditation is voided when the owner is away or out of commission (`meditation-wiring.ts`, after the visits); at seven, two different saves are rolled on a d6 and get advantage for 7 days. The helpers the benefit requests share moved to `benefit-common.ts`. Entry 281,553 bytes; Bastion window 76,872; `gm-services` 87,252 of 90,000                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-11-29 | Step 7: the Overview shows a meditation under way (`benefit-overview.ts`) under the trainings waiting for an answer; each Turn Console row counts waiting trainings and shows a meditation's days. The console reads waiting trainings from a file of their own (`training-read.ts`): reaching `training-list.ts` brought in the request code and split the entry again. Entry 281,609 bytes; Turn Console 18,000; Bastion window 77,757                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-11-29 | Step 8: end to end with a GM and a player (`tests/foundry/benefits.spec.ts`, 3 tests, facility items made by hand): a drink put on tap from the Rooms tab and locked for the turn, poured for the hero and gone a day later; the trainer picked, Empower recorded with it, the player answering from the card with Stealth and the 7-day effect; Fortify Self finished on fixed dice (Constitution, Wisdom), then voided when the owner is away. `lazy-windows.spec.ts` no longer lists files the bundler names. Full suite: 82 (80 in the full run, then the two lazy-windows tests after their fix)                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2026-11-29 | Step 9a: the README: the Benefits row, how to use modes, pouring, training and Fortify Self (item 16), known limits (effects end when a GM's client sees the time pass; what is described, not automated; what can't be checked)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 2026-11-29 | Step 9b: code and security reviews in parallel (no critical or high findings). Fixed: a benefit goes only to a player character unless a GM asks, checked on the GM's client (both reviews, medium); training a character the caller doesn't own keeps the training benefit it has, which only its owners or a GM replace (security medium); the GM's client keeps the different drinks each Pub poured per turn, no more than it has on tap, whatever the owner wrote (both reviews); the climbing speed is checked end to end, and matches the walking speed (code review medium: the value was right, the test hero had no walking speed); a lapsed training's button says so; the abilities moved beside the skills. Accepted: the per-user request limit covers repeated pours; re-pouring restarts the 24 hours, as the rules allow; a training is answered without the owner's presence; a training whose effect fails midway is spent (ended first, so it never applies twice); a GM may start a meditation for an owner who is away |
