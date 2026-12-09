# Plan: the setting books' facilities, part 2 (`faerun-rooms`)

Status: approved by the owner on 2026-12-09 with the mockup "Immersive
Bastions: Faerûn rooms (mockup)", each choice in section 8 as
recommended. Built on `faerun-rooms`, from `main`.

## 1. Goal

Part 2 of docs/PLAN.md 8.13: the results of the six Heroes of Faerûn rooms
that part 1 only recognised. Part 1 already gave the other two (the Cult of
the Dragon Archive's topics, the Emerald Enclave Grove's recruits) their
rules.

| Room                                   | Order    | What part 2 adds                                                                               |
| -------------------------------------- | -------- | ---------------------------------------------------------------------------------------------- |
| Amethyst Dragon Den                    | Empower  | Psychic resistance for the owner, 7 days, after the 7 days of training                         |
| Harper Hideout                         | Empower  | A d2 for a visiting Harper; those who trained pick a skill, 7 days                             |
| Lords' Alliance Noble Residence        | Recruit  | Heroic Inspiration after a long rest; a d2 for a visiting noble whose news the GM answers      |
| Order of the Gauntlet Tournament Field | Empower  | Its knight takes a die off attacks; the tournament's renown, through dnd5e's renown if it's on |
| Red Wizard Necropolis                  | Recruit  | Up to 4 undead defenders, 8 at most; each one lost comes back 14 days later                    |
| Zhentarim Travel Station               | Research | Advantage on Survival for the owner's journey; a travel pace line after a long rest            |

Budgets: raised as needed, as the owner decided on 2026-12-09 (optimizing
waits until before the module is announced widely, section 4.7).

## 2. Facts (read in the book's module 2.1.1, dnd5e 6.1.2 and `main`, 2026-12-09)

### 2.1 The six rooms, in short

Read in the book's facility items. The module ships none of this text;
the cards say it in the module's own words.

- **Amethyst Dragon Den** (level 5): Empower, Psionic Defenses. The owner
  trains 8 hours a day for 7 days, then has resistance to psychic damage
  for 7 days.
- **Harper Hideout** (level 5): Empower, Harper Training. Roll any die:
  odd, nobody comes and the order gives nothing; even, a friendly Harper
  stays 7 days. Anyone who trains with them 8 hours on each of those days
  gains proficiency in Deception, Investigation or Performance (their
  choice) for 7 days. The Harper doesn't defend and leaves at once if the
  bastion is attacked. The hideout's Alarm and its location rules are
  story, not mechanics.
- **Lords' Alliance Noble Residence** (level 9): after a long rest in it,
  the owner gains Heroic Inspiration. Recruit, Visiting Noble: the owner
  gives up the rooms for 14 days and invites a noble from a Lords' Alliance
  settlement they choose. A d2: odd, nobody accepts; even, the noble arrives
  within 7 days and stays 7. The noble can tell where any creature the
  owner knows is, if it is within 50 miles of that settlement, not hidden
  by magic and not somewhere the GM rules out, and where it was in the 7
  days before the noble left. The noble doesn't defend and leaves at once
  if the bastion is attacked.
- **Order of the Gauntlet Tournament Field** (level 9): its hireling is a
  knight, not a defender; while the bastion has the knight, an attack rolls
  one die fewer for lost defenders. Empower, Hold Tournament: 2,000 GP of
  prizes, 14 days (part 1 already charges both); at the end the owner's
  renown with the Order of the Gauntlet rises by 1.
- **Red Wizard Necropolis** (level 5): room for 8 defenders. Recruit,
  Undead Defenders: up to 4 undead defenders each time; the order can't be
  given while it's full. An undead defender destroyed comes back 14 days
  later, unless the room is shut down or full then.
- **Zhentarim Travel Station** (level 5): a long rest at the bastion makes
  the group's travel pace one step faster (Slow to Normal, Normal to Fast).
  Research, Reconnaissance, 7 days: for the next journey, the owner has
  advantage on Wisdom (Survival) checks to forage or navigate.

### 2.2 The book's own effects

- Harper Training carries three effects (proficiency in each skill), set to
  10,080 seconds (2.8 hours), where the book says 7 days.
- Zhentarim Reconnaissance carries one effect: advantage on every Survival
  check (dnd5e can't limit it to foraging and navigating), with no end.
- The other four rooms carry none.
- The effects live on the book's items, so they exist only where the book
  is enabled and the room came from its compendium.

### 2.3 dnd5e's renown (6.1)

- A world setting, "Renown" (`renownScore`), off by default, in dnd5e's
  variant rules.
- With it on, characters have a Renown tab. Renown is a sum of "renown"
  items on the character, each with modifiers `{faction, value}`. A faction
  is an identifier; a "faction" actor in the world gives it a name
  (its identifier, or its name made into one: "Order of the Gauntlet" is
  `order-of-the-gauntlet`).
- None of the installed books ships faction actors or renown items for the
  bastion rooms. A renown item for an identifier no faction actor has shows
  the identifier as its name.

### 2.4 The module today (`main` after 0.2.0)

What part 2 reuses. Chunks in brackets: entry, GM (`gm-services`), window
(the Bastion window chunk), ask (`outcome-ask`).

| Pattern            | Where                                                                                                                                                                                                                                                                                                       |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Order results      | `completions.ts` runs each finished order once on the active GM's client. Recruits go to `recruitDone` by kind (entry), the GM's kinds listed in `IN_GM_CHUNK`; other orders to `outcomeOf(kind, order)` (entry) and `outcomeDone` (GM).                                                                    |
| Trainings          | `training-done.ts` (GM) leaves a choice on the bastion; the owner or a GM ticks who trained and picks a skill in `trainee-dialog.ts` (ask); `benefitAction` puts a 7-day effect on each (`benefits.ts`, `benefit-effects.ts`); unanswered, it lapses at the next turn's end. The skill list is fixed today. |
| d2 at the end      | The Grove (`grove-done.ts`) and the Circle (`circle.ts`), both GM.                                                                                                                                                                                                                                          |
| After an attack    | `onAttack(character, bastion)` (GM), used today to end the Circle's visits.                                                                                                                                                                                                                                 |
| Attack dice        | `attack.ts` (GM): 6, minus 2 for full walls, minus one per War Room lieutenant (`diceReduction`).                                                                                                                                                                                                           |
| Defenders          | A Barrack's recruit adds up to 4 entries of one shared defender actor per bastion, within its places (`staff.ts`, entry), only with auto-staffing on. Nothing refuses it when full. The Staff tab shows a repeated actor once, with its count.                                                              |
| Countdowns         | The Circle's visit: days on the bastion, taken off before each advance (`visit-watch.ts`, entry, loading the GM's chunk only when there is one).                                                                                                                                                            |
| Asking when issued | The Garden's Change (`garden-ask.ts`, entry; dialog in ask): its own hook by kind and order, a note on the room, `issueNoted`; the week plan asks the same (`queue-order.ts`, window) and a run replays it.                                                                                                 |
| Lore requests      | `research-done.ts` (GM): a hidden page in the character's lore journal and a request the GM answers with Write, Answered, Drop. Requests don't depend on the order, only the room.                                                                                                                          |
| Rest benefits      | `REST_ROOMS` (entry) decides who sends `restAction`; `rest-benefits.ts` and `rest-answer.ts` (GM) give the Workshop's Heroic Inspiration after a short rest, unless the owner has it, and write the rest card's lines.                                                                                      |
| Refusing an order  | `orders.ts` (entry), the `preUseActivity` veto, today for awaiting payment, locked results and a Guildhall without its guild.                                                                                                                                                                               |
| Cards              | `bastion-rooms.ts` (window): the book chip, the about line (`books.about.<kind>`, all six saying "apply its result by hand"), state lines such as a visit's days or the running research.                                                                                                                   |
| Presence           | `presenceOf(bastion)` (entry): away, out of touch, out of commission.                                                                                                                                                                                                                                       |

### 2.5 Size today

| Part                 | Used     | Budget | Left   |
| -------------------- | -------- | ------ | ------ |
| Entry                | 359.4 kB | 360 kB | 0.6 kB |
| Bastion window chunk | 157.4 kB | 160 kB | 2.6 kB |
| GM chunk             | 135.7 kB | 160 kB | 24 kB  |
| `outcome-ask`        | 13.0 kB  | 160 kB | plenty |
| Stylesheet           | 15.9 kB  | 16 kB  | 0.1 kB |

The budgets are in `packages/core/package.json` (`immersiveBastions`).

## 3. What each room gets

### 3.1 Amethyst Dragon Den

- When its Empower finishes, the GM's client gives the owner resistance to
  psychic damage for 7 days: an effect named and described from the
  language file, as the module's other benefits.
- Only if the owner is at the bastion then (not away, not out of
  commission), since the training is 8 hours a day there. Otherwise the
  card says the training didn't happen.
- Its own slot: a new Den training replaces an older one only.

### 3.2 Harper Hideout

- **The d2 at the end** of the Empower, on the GM's client, as the Grove
  and the Circle roll theirs. Odd: the card says no Harper came. Even: the
  Harper stayed, and those who trained are asked.
- **An attack** while the order runs sends the Harper away: the room's
  order is marked, and at the end it gives nothing, with a card line.
- **Who trained:** the Training Area's choice, as it is. The owner or a GM
  ticks the player characters who trained (the owner ticked first), each
  with Deception, Investigation or Performance. 7 days. Unanswered, it
  lapses at the next turn's end, as trainings do. It shows where trainings
  show (the Overview, the Turn Console's count).
- **Its own slot:** a Harper training replaces an older Harper training,
  never the Training Area's, so both can last together.
- The skill list becomes one per trainer, so the Training Area's
  Skills Expert keeps its five and the Harper gets its three.

### 3.3 Lords' Alliance Noble Residence

- **Heroic Inspiration** after a long rest at the bastion, unless the owner
  has it, as the Workshop's after a short rest. Resting at the bastion
  counts as resting in the room. Not while its Recruit runs: the owner gave
  the rooms to the noble.
- **Asking when issued.** The Recruit asks two short notes: whom the owner
  wants news of (one or more creatures they know) and from which settlement
  the noble comes. The same cleaning and limits as a research topic. The
  week plan asks the same and a run replays it, as the Garden's Change.
- **The d2 at the end** of the 14 days. Odd: nobody accepted. Even: the
  noble came and stayed.
- **An attack** during the noble's stay (the order's second week) sends
  them away, as at the Harper Hideout. One in the first week, before they
  arrive, doesn't.
- **The news:** a hidden page in the character's lore journal, with the
  question, the settlement and what the noble can tell (in the module's
  words: within 50 miles of the settlement, not hidden by magic, and the 7
  days before they left), and a request the GM answers with Write,
  Answered, Drop, as research. The card to the owners says the GM will
  answer.

### 3.4 Order of the Gauntlet Tournament Field

- **The knight:** while a Tournament Field has its hireling and isn't shut,
  an attack rolls one die fewer, as for a War Room lieutenant. The attack's
  card names it. Several Tournament Fields: one die each, as lieutenants.
- **The tournament's end:** a card says the owner's renown with the Order of
  the Gauntlet rose by 1.
- **With dnd5e's Renown on,** the owner also gets a renown item, "+1 Order
  of the Gauntlet" (faction `order-of-the-gauntlet`, the identifier dnd5e
  makes from that name), named from the language file, with dnd5e's renown
  icon. It shows on the character's Renown tab, under the GM's faction actor
  if one has that identifier. With Renown off, the card alone.

### 3.5 Red Wizard Necropolis

- **Recruit:** up to 4 undead defenders, within its places (8 on the book's
  item), as the Barrack's recruit and under the same auto-staffing setting.
- **Their actor:** one shared "Undead defender" actor per bastion, apart
  from the Barrack's, so the Staff tab shows them as their own row with a
  count.
- **Refused when full:** the order is refused when issued ("The Red Wizard
  Necropolis is full: 8 of 8 defenders"); a run stops for one, as for a
  recruit that can't be had.
- **Coming back:** each undead defender of a Necropolis lost in an attack
  is recorded on the bastion with 14 days to go, taken off before each
  advance as the Circle's visits are. At 0 it rejoins its room if the room
  is built, not shut and has a free place; otherwise it is lost for good.
  One card per advance says who came back or was lost. Removing the
  Necropolis drops its returns. The turn log names the change, so Undo
  last turn puts it back.
- **On its card:** "Coming back: 2 undead defenders, in 7 days".

### 3.6 Zhentarim Travel Station

- **Reconnaissance:** when its Research finishes, the owner gets advantage
  on Survival checks (`system.skills.sur.roll.mode`). dnd5e can't limit it
  to foraging and navigating; the effect's description says the book does.
- **No fixed end:** it lasts until the journey ends, so the owner (who owns
  their character) or the GM deletes it then; the card says so. Not chosen:
  7 days (the journey may be later or longer), or ending at the next long
  rest at the bastion (the party may rest at home before leaving).
- No topic is asked.
- **Travel pace:** a long rest at the bastion adds a line to the rest card,
  "Your group's travel pace can be one step faster on the road". No effect:
  dnd5e has no travel pace.

## 4. Shared decisions

### 4.1 The module's own effects, not the book's

- **Recommended:** the module builds every effect itself, as for the
  Training Area and the Pub: mechanics only, named and described from the
  language file, timed so Foundry and dnd5e end them, put on by the active
  GM's client through `benefitAction`.
- So the rooms work when the book is installed but not enabled, or when a
  GM made or imported the room by hand, and the Harper's 7 days are right.
- Not chosen: copying the book's effects by reference (the outline in
  part 1's plan). They exist only with the book enabled and its items used,
  and the Harper's last 2.8 hours.

### 4.2 The d2 at the end, not when issued

- **Recommended:** the Harper's and the noble's d2 at the order's end, as
  the Grove's and the Circle's. The book rolls when the order is issued,
  but since 0.2.0 an open order can be cancelled and issued again, so a
  roll at issue could be repeated until it's even.
- The outcome is the same: nothing on odd, the visitor's benefit on even.
  The cards say a d2 at the end decides.
- Not chosen: rolling when orders lock (the GM's lock or the first day of
  progress). It's the book's moment without the repeat, but it needs a
  hook at each lock for two rooms.

### 4.3 Whose benefit

| Room             | Who                                                          |
| ---------------- | ------------------------------------------------------------ |
| Den, Zhentarim   | The owner                                                    |
| Harper           | Player characters the owner or a GM ticks; a GM may tick any |
| Noble Residence  | The owner (Inspiration); the news is the character's lore    |
| Tournament Field | The owner (renown)                                           |

### 4.4 Cards

- The six about lines say what the module now does, in its own words
  (strings only).
- State lines, while they matter: the Noble Residence's question and
  settlement while its Recruit runs; the Necropolis's returns.
- The Noble Residence's and the Station's rest benefits in the card's rest
  line, as the other rest rooms.
- No new styles: the cards' existing lines and badges.

### 4.5 What ships

- Identifiers, numbers (days, dice, counts, the skill list) and the
  effects' mechanics. These are facts, as the DMG's already are.
- No book text: descriptions, effects and items stay in the book.
- Tests never need the book: rooms made by hand with the identifiers.

### 4.6 The test world

As part 1: the book installed but not enabled; specs make rooms by hand;
enabled only for the manual check at the end, with your OK then.

### 4.7 Size

- **Raise, as the owner decided on 2026-12-09:** the entry to 365 kB in the
  first step that needs it. The window chunk should fit its 2.6 kB; if it
  doesn't, 165 kB. The stylesheet stays (no new styles).
- Each step reads the sizes and the built file list; a step that needs more
  says so in its commit and the progress notes.
- Part 3 (Forge of the Artificer) will need its own raise. Optimizing
  (minifying, chunk splits, lower budgets) waits until the features are
  done, before the module is announced widely.

### 4.8 Known limits, accepted

- Prerequisites (faction membership) aren't checked, as for the DMG's
  rooms.
- The Station's travel pace and the noble's news stay with the table and
  the GM; the module only says them and asks.
- An undead defender placed by hand doesn't come back; only the module's
  own undead defenders do.
- Reconnaissance's advantage covers every Survival check.
- The renown item uses `order-of-the-gauntlet`; a GM's faction actor with
  another identifier doesn't collect it (the README says so).

## 5. Code and size

| Part             | Where                                                                                                                                       | Size, estimated                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| The rooms        | `domain/faerun-rooms.ts`: the six kinds; `outcomeOf`, `recruitDone`, `IN_GM_CHUNK`, `REST_ROOMS` learn them                                 | Entry about 0.8 kB                |
| Effects          | `domain/benefits.ts`: the Den's resistance, Reconnaissance with no end, the Harper's skills; `benefit-effects.ts`                           | GM about 2 kB                     |
| Den and Station  | `book-outcome-done.ts`: the Den's and Reconnaissance's ends                                                                                 | GM about 1.5 kB                   |
| Harper           | the d2, the attack mark, trainings with a skill list per trainer (`skills.ts`, `trainings.ts`, `train()`, `trainee-dialog.ts`)              | GM about 2 kB, ask about 0.3 kB   |
| Noble Residence  | `noble-ask.ts` (entry, the Garden's pattern), its dialog (ask), the queue (window), the d2 and the news request (`research-done.ts` helper) | Entry about 1.5 kB, GM about 2 kB |
| Rests            | `rest-benefits.ts`, `rest-answer.ts`: Inspiration and the pace line                                                                         | GM about 0.8 kB                   |
| Tournament Field | `attack.ts`: the knight's die; the renown item                                                                                              | GM about 1.5 kB                   |
| Necropolis       | `staff.ts` (recruit, actor), `orders.ts` (veto), `undead-return.ts` (GM), the countdown hook beside the visits'                             | Entry about 1.2 kB, GM about 3 kB |
| Cards            | `bastion-rooms.ts`, `bastion-rooms-view.ts`: the question line and the returns line                                                         | Window about 1.2 kB               |
| Strings          | About 45 in the language file                                                                                                               | Not in the budget                 |

So the entry grows by about 3.5 kB (365 kB leaves about 1.5 kB), the GM
chunk by about 15 kB (about 9 kB left), the window chunk by about 1.5 kB.

## 6. Steps

One commit each, tests first, `pnpm verify` before each.

1. This plan and the mockup, once approved.
2. **The rooms and the effects.** `faerun-rooms.ts`; the routes; the
   benefit kinds with an effect that has no end; the entry's budget raised
   if this is the step that needs it.
3. **The Den and the Station.** The resistance with the presence check,
   Reconnaissance, the pace line on the rest card.
4. **The Harper Hideout.** The skill list per trainer, the d2, the attack
   mark, the Harper's training with its own slot.
5. **The Noble Residence.** Inspiration after a long rest (not while
   recruiting), the question when issued and queued, the d2 with the
   second-week attack, the news request.
6. **The Tournament Field.** The knight's die and its card line, the
   renown card and item.
7. **The Necropolis.** Its recruit and actor, the refusal when full, the
   returns and their card, Undo's naming.
8. **Cards.** The about lines, the question line, the returns line.
   Screenshots dark and light, sent before going on.
9. **End to end.** `faerun-rooms.spec.ts` with a GM and a player, rooms
   made by hand, "Confirm event effects" off, the event table cleared, dice
   fixed:
   - the Harper's d2 odd and even, trainees ticked, the 7-day proficiency;
   - the noble's question asked, the hidden page and the GM's request on
     an even d2; Inspiration after a long rest, not while recruiting;
   - the Necropolis recruiting 4, refused when full, an undead defender
     lost in an attack coming back after 14 days;
   - the knight's die in an attack, the renown item with Renown on;
   - the Den's resistance and Reconnaissance's advantage.
10. **Wrap-up.**
    - The README.
    - Code and security reviews in parallel; fix CRITICAL and HIGH.
    - A fresh-clone check and the full end-to-end suite.
    - The manual check with the book enabled, with your OK then.
    - This plan folded into PLAN.md (8.13, decisions from 321) and
      deleted; CLAUDE.md's status brought up to date.
    - Then I ask before fast-forwarding `main`.

## 7. Part 3

Forge of the Artificer's results (`khorvaire-rooms`), outlined in 8.13,
with its own plan and mockup once part 2 is in `main`.

## 8. Choices to approve

| #   | Choice                      | Recommended                                                                                                    |
| --- | --------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 1   | Effects (4.1)               | The module's own, from the language file; not the book's                                                       |
| 2   | When the d2 is rolled (4.2) | At the order's end, so cancelling and issuing again can't repeat it                                            |
| 3   | The Den (3.1)               | Resistance for the owner, 7 days, only if at the bastion when the training ends                                |
| 4   | The Harper (3.2)            | The Training Area's choice with the Harper's three skills, its own slot; an attack sends the Harper away       |
| 5   | The Noble Residence (3.3)   | Inspiration after a long rest except while recruiting; the question asked when issued; the GM answers the news |
| 6   | The Tournament Field (3.4)  | The knight's die in attacks; renown as a card, plus dnd5e's renown item when that setting is on                |
| 7   | The Necropolis (3.5)        | The Barrack's recruit with its own actor, refused when full; the 14-day return                                 |
| 8   | Reconnaissance (3.6)        | Advantage on Survival with no fixed end, deleted when the journey ends; the pace as a rest card line           |
| 9   | Size (4.7)                  | The entry to 365 kB when first needed; the window chunk to 165 kB only if needed; no new styles                |

## 9. Notes from building

### Steps 2 and 3

- **Kinds:** `domain/faerun-rooms.ts` holds the six kinds as constants.
  `book-rooms.ts` and `book-numbers.ts` keep their string keys, so the
  window chunk doesn't reach the new file and later steps rebase cleanly.
- **Routes with their outcomes:** step 2 built the kinds and the effects;
  the Den's and the Station's routes in `outcomeOf` came with step 3, with
  the work they lead to, so no commit routes an order to nothing. The
  outcome kinds are `den` and `reconnaissance`; `outcome-done.ts` sends
  both to `book-outcome-done.ts` (GM chunk). Its deps
  (`BookOutcomeDeps`) add the GM's state, `gm`, which `outcome-wiring.ts`
  passes, for whether the owner is out of commission.
- **Effects:** a book room's benefit is of kind `room`, named by the room's
  kind: slot `room.<kind>`, keys `benefits.name.room.<kind>` and
  `benefits.text.room.<kind>`, an icon per room (`roomBenefit(kind)` in
  `domain/benefits.ts`). A benefit with no fixed end has `duration: null`
  and its effect is made without one.
- **Cards:** each result posts its own card from the room, as the Training
  Area's and the Observatory's do (keys `faerun.card.*`), rather than a
  line on the turn's card as the mockup showed.
- **Rests:** `OwnerGrant` has `pace`, true after a long rest at the bastion
  with a usable Station; the rest card's line is `rests.card.pace`, the
  room card's note `rests.room.zhentarim-travel-station`. The rest
  dialog's hint now names the Station's travel pace.
- **Size:** no budget raised. The entry grew 0.4 kB and fits its 360 kB;
  the next step that needs more raises it to 365 kB (4.7). The built file
  list is `main`'s.

| Part                 | Before   | After    | Budget |
| -------------------- | -------- | -------- | ------ |
| Entry                | 359.4 kB | 359.7 kB | 360 kB |
| GM chunk             | 135.7 kB | 138.0 kB | 160 kB |
| Bastion window chunk | 157.4 kB | 157.4 kB | 160 kB |
| Stylesheet           | 15.9 kB  | 15.9 kB  | 16 kB  |

### Steps 4 and 5

- **Harper training:** a Training whose trainer is `harper`
  (`domain/skills.ts`'s `HARPER`), never one of `TRAINERS`. The skills are
  one list per trainer (`skillsFor`): the Skills Expert's five, the
  Harper's `dec`, `inv` and `prf`. The Harper's effect is the room's own
  (kind `room`, slot `room.harper-hideout`), so it replaces only an older
  Harper training. `training-done.ts`'s `leaveTraining` is shared by both
  rooms; the Harper's card is `faerun.card.harperCame`, and it carries the
  "Who trained?" button as the Training Area's does.
- **Visitors an attack sends away** (`domain/visitors.ts`,
  `foundry/visitors.ts`, GM chunk): `event-wiring.ts` composes the
  attack's handler, so visiting casters leave and then the GM chunk's
  `visitorsAttacked` marks each room whose visitor is there: the
  Harper's Empower from day 0, the noble's Recruit from day 7 of 14. The
  mark is the bastion flag `departed.<facilityId>`, whose value is the
  order record's `issuedAt`; at the order's end `takeDeparted` removes it
  and counts it only when it matches the running order, so a mark left
  from an older order gives nothing. Cancelling the order and removing
  the room clear it too; the undo preview names it (`departed`).
- **The noble's question reuses research's note** instead of a
  `noble-ask.ts` of its own: a note of kind `news` (`who`, `place`) in
  the same facility flag `researchNote`, asked by the same hook, dialog,
  week plan and replay. Which orders ask is in
  `domain/order-questions.ts` (`questionKinds`, `asksQuestion`,
  `questionFits`, `questionDays`), apart from `research.ts`, which the
  dialogs' chunk reads, so that chunk reaches none of the entry's rules.
  The Recruit is issued with the book's 14 days. `asksNote` stays
  research's alone, so the outcomes don't change.
- **The news:** `noble-done.ts` (GM chunk), from `recruitDone` through a
  new `gmServices.nobleDone`; `RecruitDeps` gained `turnOf` for the
  request. `research-done.ts` exports `askGmQuestion` (page, request,
  card) and `RoomContext`; research uses it too. The request's kind is
  `news`, with Write, Answered and Drop; its topic is whom.
- **Inspiration:** `OwnerGrant.noble`, after a long rest at the bastion
  with a usable residence whose Recruit isn't running, unless inspired;
  the rest card's line is `rests.card.noble`, the room card's note
  `rests.room.lords-alliance-noble-residence`.
- **Not yet:** the room card's line for the noble's question while the
  Recruit runs is step 8; `bastion-rooms-view.ts` skips a `news` note
  until then.
- **Size:** no budget raised. The built file list is `main`'s.

| Part                 | Before   | After    | Budget |
| -------------------- | -------- | -------- | ------ |
| Entry                | 359.7 kB | 361.4 kB | 365 kB |
| GM chunk             | 138.0 kB | 143.5 kB | 160 kB |
| Bastion window chunk | 157.4 kB | 157.6 kB | 160 kB |
| `outcome-ask`        | 13.0 kB  | 13.4 kB  | 160 kB |
| Stylesheet           | 15.9 kB  | 15.9 kB  | 16 kB  |

### Steps 6 and 7

- **Tournament Field:** each field that keeps its hireling and isn't shut
  takes a die off an attack, one per field, with a card line naming it
  (`events.attack.knight`, `knightRooms` in `attack.ts`). Hold Tournament
  has the outcome kind `tournament` (`tournament-done.ts`, GM chunk). With
  dnd5e's `renownScore` on, the owner gets a renown item: faction
  `order-of-the-gauntlet`, value 1, dnd5e's renown icon, flag `renown` set
  to the room's uuid. With it off, the card alone says to note it.
- **Necropolis:** its recruit adds up to 4 entries of a shared "Undead
  Defender" actor (role `defender`, kept in the bastion flag
  `undeadActor`); recruiting needs auto-staffing on, as for the Barrack. A
  full room refuses the recruit (`orders.veto.necropolis-full`). Undead
  destroyed in an attack or a Request for Aid (the book says any destroyed
  undead defender returns; this plan said attacks) are recorded in
  `undeadReturns` as `{ [facilityId]: daysLeft[] }`, each 1 to 14, at most
  8 per room and 16 rooms; days come off before each advance
  (`returnsBeforeAdvance` in `visit-watch.ts`, then `passReturns` in the GM
  chunk), one card per room. Removing the room drops its returns; Undo's
  preview names them.
- **Merge:** the two steps were built in parallel and put in one line; the
  merge needed only small conflict fixes.
- **Size, after the merge:** entry 362.7 kB, GM chunk 149.6 kB, window
  chunk 157.6 kB, stylesheet 15.9 kB; the built file list is `main`'s.

### Step 8

- **Three fixes first,** a commit each:
  - **A Necropolis made without its places** (no `system.defenders.max`)
    had none, so its recruit added nobody and its refusal said "0 of 0".
    `bookDefenders` (`domain/book-numbers.ts`) gives the book's 8; the
    refusal counts them, and the first recruit writes them on the item,
    as the first hire writes a book room's hirelings, so dnd5e's attacks
    count its undead. An item's own number stays.
  - **The noble's attack timing.** At a turn's end dnd5e's
    `advanceAllFacilities` moves the rooms first; the module's turn end
    (`recordActorTurn`, then `onTurn`: choices lapsing, a held event among
    them, then `closeBastionTurn` rolling an automatic or open Maintain's
    event) comes after it, so an event there saw the turn's days: a
    Recruit issued that turn was at day 7, and an attack of its first
    week counted. A Maintain issued during a turn rolls before the turn's
    days, as before. An attack now carries the GM's turn count it belongs
    to (a held one's own when a GM applies it, else the turn now), and
    `visitorLeaves` compares it with the order record's `turn` (read raw
    in `foundry/visitors.ts`, since the entry's reader leaves it out): the
    noble leaves only from the turn after the Recruit's and from its day
    7 (which still matters when the calendar moves day by day), the
    Harper from the Empower's own turn, so an attack rolled before it was
    issued no longer counts. Without either turn, the days alone decide.
  - **The GM's answer to a noble's news** has its own words
    (`research.card.newsAnswered`, `newsAnsweredGone`, `newsDropped`).
- **Cards:** the six about lines say what the module does, in its words.
  `researchField` also takes a running Recruit's note, as recorded, else
  the room's own, and a `news` note shows as a boxed line ("News asked:
  who. From: place."). `returnsField` reads `undead-returns.ts`; the
  Necropolis's boxed line counts the undead coming back and the soonest's
  days, "the first in" when they differ (`bastion.rooms.returns.same`,
  `first`). Boxed lines use the existing `.ib-note`; no new styles. The
  rest lines already showed (`REST_ROOMS`); the Residence's is shorter.
- **Size:** the built file list is unchanged: `undead-returns.ts` moved
  from the GM chunk into the chunk the window and GM chunks share
  (`live-spells`), which the window chunk now counts. That took the
  window chunk 25 bytes over 160 kB, so the chunk budget is 165 kB, as
  4.7 allowed.
- **Screenshots** (dark and light, GM and player, a window 900 wide with
  every card and 640 wide scrolled to the Residence and the Necropolis;
  the Staff tab; the Overview): six rooms made by hand, played through a
  turn end (the Harper came, the Necropolis made without places rose 4
  undead and got its 8) and an attack (2 undead destroyed, coming back in
  14 days; the noble, in the turn after the Recruit's, marked as gone). No
  overflow or colour faults in the new lines. Seen, not changed: the
  default actor image is white, so the Staff tab's portraits are blank
  circles in the light theme (dnd5e's icon, as before).
- **Not done:** an event rolled at the end of the noble's second turn
  comes after the Recruit has finished and rolled its d2, so it can't
  send the noble away; a held event that lapses at a turn's end carries
  the turn now, not its own (the same result for these rooms).

| Part                 | Before   | After    | Budget |
| -------------------- | -------- | -------- | ------ |
| Entry                | 362.7 kB | 363.1 kB | 365 kB |
| GM chunk             | 149.6 kB | 150.6 kB | 165 kB |
| Bastion window chunk | 157.6 kB | 160.0 kB | 165 kB |
| Stylesheet           | 15.9 kB  | 15.9 kB  | 16 kB  |

### Step 9

- **The spec:** `tests/foundry/faerun-rooms.spec.ts`, a GM and a player
  (Player1), one hero with the six rooms made by hand with the book's
  identifiers (no subtype, as the book's items; the Necropolis without
  its places), a Training Area set to Skills Expert, and a friend owned
  by Player2 to tick at the Hideout. The book stays disabled. Settings
  as `book-rooms.spec.ts` ("Confirm event effects" off, the event table
  cleared), plus "Roll an event for that Maintain" off, so a quiet
  turn's end rolls no event and the fixed dice go to the rooms;
  auto-staffing on; dnd5e's Renown set by the test that needs it. All
  put back afterwards. A turn has ended when the GM's turn count for the
  bastion moves. The spec deletes its cards, the hero's lore journal (and
  the lore folder if left empty), its actors, its character folder and
  its bastion's entry in the GM's state (`bastionState`).
- **Eight tests:**

| Test                                                   | Checks                                                                                                                                                                          |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No Harper on an odd d2                                 | The card ("No Harper came ... (d2: 1)"), no training waiting, no benefit                                                                                                        |
| A Harper's trainees, beside a Training Area's training | The dialog offers `dec`, `inv`, `prf`; the hero (Deception) and the friend (Performance) get 7-day proficiency in the room's slot; the hero's Skills Expert training stays      |
| The noble's question, no Inspiration while it runs     | The dialog's who and place, recorded with 14 days; the room card's "News asked" line; a long rest at the bastion gives no Inspiration                                           |
| A noble on an even d2, then Inspiration                | A `news` request, its page in the hero's lore journal hidden from the player, the GM's card with Answered; Inspiration after the next long rest                                 |
| The Necropolis's recruits and refusal                  | 4, then 8 undead (the book's 8 written on the item), one "Undead Defender" actor; a third recruit refused with "is full: 8 of 8 defenders"                                      |
| The knight's die and an undead coming back             | An Attack on fixed dice: the knight's line and "Rolled 5d6"; one undead lost, `undeadReturns` at 14, the card's "Coming back" line; 7 after a turn, back in its place after two |
| The tournament's renown                                | With Renown off, the card alone; on, the renown item (`order-of-the-gauntlet`, 1) and its card                                                                                  |
| The Den, the Station and the pace line                 | Psychic resistance for 7 days; Reconnaissance with no end and `sur.roll.mode` 1; the long rest card's pace line                                                                 |

- **Runs:** the spec alone five times: 8 of 8; then 7 of 8 twice, after
  a stricter check on Reconnaissance that wrongly expected an untimed
  effect's `duration.value` to be null (Foundry prepares it on an actor
  as `Infinity`; the check now reads `isTemporary` and `remaining`); then
  8 of 8 twice. Each run's teardown found nothing to delete. The whole
  suite once: 176 of 176 in 15.5 minutes, the Request for Aid test among
  them.
- **Found:** no bug in the module. Seen in the shared world, not made by
  this spec and left as they are: folders "E2E Revert Hero" (14), "E2E
  Revert Keep" (14) and "E2E History Kira" (2) and 12 of their cards,
  all from 2026-12-02, before the suite's teardown existed (it only
  deletes what a run made); and the GM's state (`bastionState`) keeps an
  entry for each bastion actor ever deleted, 1,067 now, about 22 more
  per full run, since the module doesn't drop one when its bastion goes
  and the other specs don't either. This spec drops its own; the module
  could drop an entry when its bastion actor is deleted (left open).

### Reviews

- **Code review:** no critical or high findings. Fixed, a commit each:
  - **M1, rising undead lost on a failed write.** `passReturns` wrote
    the shorter returns before any room rose, so a failed rise lost
    those due, and one failing room stopped the rest. Now each room
    rises on its own before the write; a room whose undead fail to
    take their places is reported (`onError`) and keeps them at 1 day,
    so the next advance tries again. A failed card is reported; those
    back stay back.
  - **M2, burying before recording.** `buryAndRecord` records the
    undead's return first, then buries; a failed record buries nobody.
    Should the burying fail after it, those recorded rise only into
    free places (`rejoining`).
  - **L3, a mark for an order with no record.** An order without a
    record (a macro's, one held at adoption) is no longer marked when
    an attack comes, and `sentAway` never counts a mark for one.
  - **L4, the knight's line when it changes nothing.** A knight's line
    shows only for a die it took off, after the walls and the
    lieutenants; lieutenants are as before.
- **Code review, accepted:** L5 the noble's page string
  (`faerun.news.tells`) as rules facts in the module's words; L6 one
  renown item per tournament (renown is a sum); L7 `start.ts` at 791 of
  800 lines, to split before the next feature.
- **Security review:** no critical or high findings. Fixed: L2b, with
  the code review's M1. Accepted: M1 up to 12 trainees per training, as
  the rules give no limit (the Training Area the same); L2 the
  Necropolis's places editable by its owner, as any item; L3 renown
  items; L4 the residence's order read from the item; L5 control
  characters in typed text, escaped anyway; L6 benefits on other
  players' characters, as before.
