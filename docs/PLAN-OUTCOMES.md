# M6: facility outcomes (plan)

Draft 2, 2026-11-29: the six choices answered by the owner (6). Folded into
docs/PLAN.md and deleted once part 1 is built.

## 1. Goal

Several special facilities do nothing when their orders finish, or give
benefits nobody tracks (docs/PLAN.md 8.6, Appendix A). M6 makes them do
what the 2024 DMG says, in six areas: lore, benefits, rest benefits and
charms, the Gaming Hall's winnings, room modes, and the tools' craft lists.
All of it is described in our own words; the DMG text stays in the DMG
module.

## 2. Facts (checked 2026-11-29)

Checked by three agents in copies of the packs, never the live ones. Full
reports in the session's scratchpad; what matters is here.

### 2.1 The DMG module 3.0.0 (own words, numbers only)

The facility rules live only in the items' descriptions; the journal embeds
them, so the two can't differ. No item stores a player's choice (Workshop
tools, Archive book, Pub drink, Garden type, trainer).

| Facility (subtype)                 | What the text says                                                                                                                                                                                                                                            | On the item                                                                                                         |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Library (`library`)                | Research, 7 days: one topic (a legend, event, place, person, creature type or famous object); up to three true facts the DM picks.                                                                                                                            | Nothing                                                                                                             |
| Archive (`archive`)                | Research, 7 days: what Legend Lore would reveal. Passive: one reference book of five (three more when Vast), advantage on one Intelligence skill's Study checks while owner and book are in the bastion.                                                      | Nothing                                                                                                             |
| Pub (`pub`)                        | Research, 7 days: spies report events within 10 miles, and can find a creature the owner knows within 50 miles. One drink on tap (two when Vast), 24 hours, switched at a turn's start; five drinks.                                                          | Four drink activities (two casts, two 24-hour effects); the fifth drink has none                                    |
| Trophy Room (`trophyRoom`)         | Research, 7 days: Lore (a legend, creature or famous object; up to three facts), or Trinket Trophy (a die: even, a Common implement from the DMG's "Implements - Common" table, `dmgImplementsCom`).                                                          | Nothing                                                                                                             |
| Gaming Hall (`gamingHall`)         | Trade, 7 days: d100 for winnings: 1-50 1d6 x 10 gp, 51-85 2d6 x 10, 86-95 4d6 x 10, 96-100 10d6 x 10.                                                                                                                                                         | Nothing (the table `dmgGamingHallWin` is in `tables`)                                                               |
| Training Area (`trainingArea`)     | Four trainers (not five): Battle, Skills, Unarmed Combat, Weapon Expert; switched each turn. Empower, 7 days: everyone who trained 8 hours a day gets the trainer's benefit for 7 days.                                                                       | One activity with four text-only effects, 10,080 seconds long (2.8 hours, likely meant as 7 days)                   |
| Meditation Chamber                 | Empower is Inner Peace (built). Fortify Self is not an order: 7 days of the owner's meditation, voided by leaving; then advantage on two random saves (d6, rerolling a repeat) for 7 days.                                                                    | Nothing                                                                                                             |
| Theater (`theater`)                | Empower: 14 days of rehearsal, then shows. Contributors make DC 15 Performance checks; more successes than failures give the owner and each contributor a Theater die (d6, d8 from level 13, d10 from 17), spent on one D20 Test; a new one replaces the old. | A Performance check activity                                                                                        |
| Observatory (`observatory`)        | Charm after a long rest in the Observatory: Contact Other Plane. Empower, 7 nights: a die, odd gives the owner or another creature a Charm of Darkvision (3 uses), Heroism or Vitality (who picks isn't said).                                                | Nothing                                                                                                             |
| Sanctum (`sanctum`)                | Charm after a long rest in the bastion: Heal. Empower, 7 days: the owner or a named character gains temp HP equal to the owner's level at each long rest, anywhere.                                                                                           | Word of Recall cast; a temp HP activity                                                                             |
| Demiplane (`demiplane`)            | Empower, 7 days: the owner gains 5 x level temp HP after each long rest inside the Demiplane. Fabrication is an action, not an order.                                                                                                                         | Fabricate (1 use a long rest); a temp HP activity                                                                   |
| Arcane Study, Sanctuary, Reliquary | Charm after a long rest in the bastion: Identify, Healing Word, Greater Restoration. 7 days or until used; not regained while held.                                                                                                                           | Nothing                                                                                                             |
| Workshop (`workshop`)              | Six of eleven artisan's tools (nine when Vast), crafting what they can make. After a short rest in the Workshop: Heroic Inspiration, once per long rest.                                                                                                      | Nothing                                                                                                             |
| Sacristy (`sacristy`)              | After a short rest in the bastion: one spent spell slot of level 5 or lower, once per long rest.                                                                                                                                                              | Nothing                                                                                                             |
| Garden (`garden`)                  | Four types (decorative, food, herb, poison), each with its own harvest; changing type takes 21 days. A Vast Garden is two gardens.                                                                                                                            | Nothing; dnd5e's `change` order stores no type                                                                      |
| Charms                             | Modelled: `feat` items of type supernaturalGift, subtype charm, in the `equipment` pack ("Facility Charms": `dmgArcaneStudyCh`, `dmgObservatoryCh`, `dmgReliquaryChar`, `dmgSanctuaryChar`, `dmgSanctumCharm0`; plus Darkvision, Heroism, Vitality).          | Cast activities using one item use; no duration; the Sanctum Charm has no use limit; no facility links to its charm |

### 2.2 dnd5e 6.1.2 and Foundry v14.370

| Question                  | Answer                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Research, empower, change | Finish with no effect; completion resets `progress` to empty, so nothing on the facility says which order ended. The module's completion wrapper already sees the order (`TurnResult.order`). The `change` order stores only `progress.order: "change"`: no type is picked.                                                                                   |
| Effect durations          | `{ value, units, expiry, expired }`, units from years to seconds, rounds and turns. Every client checks on world time changes; only the active GM's client writes `duration.expired`, and dnd5e then deletes the effect outside combat. A 7-day effect on an actor ends on its own when time passes 7 days. An effect on an item never starts, so never ends. |
| Rest expiry               | dnd5e's `shortRest` and `longRest` expiry events clear the effect at that rest, on the resting client; such an effect can't also last 7 days. A module may register its own expiry events.                                                                                                                                                                    |
| Rest hooks                | `dnd5e.preRestCompleted(actor, result, config)`, `dnd5e.restCompleted(actor, result, config)`, `dnd5e.groupRestCompleted(group, results)`; only on the resting client (a group rest: whoever clicks). `result.type` is "short" or "long". Rests know nothing of place. A field added to the rest dialog lands in `config`.                                    |
| Temp HP                   | Only a higher amount replaces; a long rest resets temp HP to 0, so a grant goes in `preRestCompleted` through `result.updateData`, or after the rest.                                                                                                                                                                                                         |
| Charms in dnd5e           | The feature type exists (`supernaturalGift`, subtype `charm`). `uses.max` with no recovery never comes back. Feats can't delete themselves when spent (only consumables can).                                                                                                                                                                                 |
| Inspiration, slots        | `system.attributes.inspiration` (boolean); `system.spells.spellN.value` (clamp to `max`).                                                                                                                                                                                                                                                                     |
| Advantage, bonus dice     | `system.abilities.<ab>.save.roll.mode` add 1; a die as a formula on `...save.roll.bonus`.                                                                                                                                                                                                                                                                     |
| Journals                  | Players can't create journal entries by default (Trusted can). An entry shows in the sidebar with OBSERVER; pages inherit it unless set, and a page below OBSERVER is hidden. A GM's edit redraws open sheets. `Journal.show(entry, { users })` opens it for chosen users.                                                                                    |
| Whispers, to-dos          | A whisper is seen by its author and recipients. Core has no lasting to-do store.                                                                                                                                                                                                                                                                              |
| Bastions and rests        | Nothing: no bastion benefit on rests.                                                                                                                                                                                                                                                                                                                         |

### 2.3 The tools' craft lists

| Question                  | Answer                                                                                                                                                                                                                                                                                                                        |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| In SRD 5.2.1?             | Yes, in full (CC-BY-4.0, pages 93 and 94; page 103: the GM assigns a tool to unlisted items). Answers the open question in docs/PLAN.md 13.                                                                                                                                                                                   |
| In dnd5e?                 | Yes: the `equipment24` tool items (`phbtul*`, SRD 5.2) carry a "Craft:" line of `@UUID` links, and `content24` repeats the lists. Six links point into the legacy `dnd5e.items` pack.                                                                                                                                         |
| Linking tools to crafting | Nothing in dnd5e: `CONFIG.DND5E.crafting` holds costs only, the facility's `craft` is `{ item, quantity }`, and no Workshop tool choice is stored. A veto fits `dnd5e.preActivityConsumption`, which the module already uses.                                                                                                 |
| Matching an item          | All 98 craft entries match `equipment24` items: 31% by type keys (`system.type.baseItem` on weapons, armor, shields and tools; ammunition by subtype; foci by uuid), 69% by `system.identifier` only (slugs such as `ball-bearings`), plus 23 aliases for the legacy pack's identifiers. Potion of Healing is marked magical. |
| Harvest items             | The Laboratory's, Greenhouse's and Garden's items are all in `equipment24` (bouquets aren't items).                                                                                                                                                                                                                           |

## 3. Parts

The split the owner chose (choice 1). Each part is a branch from `main`, reviewed
and checked as before. Shared pieces are built by the first part that
needs them.

| Part             | What it covers                                                                                                                                                                                                                                                                                          | New shared pieces                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 1. `lore`        | Lore: Library, Archive, Trophy Room, Pub research (a question when issued, an answer from the GM). The Trophy Room's trinket. The Gaming Hall's winnings.                                                                                                                                               | A note asked before an order; outcomes when research, empower or trade orders finish; the GM's to-do list; the lore journal |
| 2. `benefits`    | Effects that last: Training Area (trainer, trainees, 7 days), Pub drinks (pour, 24 hours), Fortify Self (meditate 7 days, then 7 days of advantage). Modes on the Rooms tab: Pub drinks, trainer, Archive books.                                                                                        | Effects on characters, timed by Foundry; modes on the room card (the guild's pattern); a "who benefits" pick                |
| 3. `rests`       | After rests at the bastion: the five facility charms, Workshop inspiration, the Sacristy's slot; Sanctum and Demiplane temp HP for 7 days after Empower. The Observatory's 50% charm. The Theater's rehearsal and dice.                                                                                 | Charm and die items (granted, spent, expired); rest hooks                                                                   |
| 4. `room-crafts` | The tools' craft lists for ordinary items (Smithy, Laboratory, Workshop's chosen tools). The Garden's type (picked on the card; dnd5e's change order picks the new one). Harvest limits by Garden type, Greenhouse and Laboratory poisons. Fixed lists: Arcane Study, Sanctuary, Sacristy, Scriptorium. | Tool lists read from dnd5e; the Workshop's tools as a mode                                                                  |

Why this order: lore is the plainest outcome and builds the pieces every
later part reuses (outcomes on completion, the GM's to-do). Benefits come
next because they add Foundry effects and modes, which rests reuse. Tool
lists stand apart and could go at any point.

Not in M6: the Greenhouse's daily fruit, the Demiplane's fabrication and
the Sanctum's Word of Recall (the DMG module's own activities cover the
last two), the Sacristy's extra holy water dice, setting-book facilities
(M7).

## 4. Part 1: lore and order results

### 4.1 What each room does

| Room        | Order    | Asked when issued                                  | When it finishes (active GM's client)                                                                         |
| ----------- | -------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Library     | Research | A topic                                            | A lore question for the GM (up to three facts)                                                                |
| Archive     | Research | A topic                                            | A lore question for the GM (what Legend Lore would reveal)                                                    |
| Trophy Room | Research | Lore (a topic) or Trinket                          | Lore: a question for the GM. Trinket: 1d2; even, a Common implement goes into the Trophy Room's storage (4.4) |
| Pub         | Research | A creature to look for (optional)                  | A spies' report for the GM: events within 10 miles, and where the creature is if within 50 miles              |
| Gaming Hall | Trade    | Nothing; the order costs nothing and sells nothing | d100, then the band's dice x 10 gp into the bastion's purse; a card with the rolls                            |

The texts are our own and short: the room, the order, the numbers.

### 4.2 Asking when issued

- The recruit pickers' pattern (`recruit-issue.ts`): dnd5e's use of a
  research order at these four rooms is stopped, a small dialog asks, the
  answer is saved on the facility (the owner owns it), and the order is
  issued through `use()` with a one-time pass, so vetoes, the record and
  the audit run as for any order.
- The note: a topic of 1 to 200 characters, plain text, with
  `[ ] { } @ < >` dropped (decision 95's rule for names, plus angle
  brackets); for the Trophy Room, Lore or Trinket; for the Pub, an optional
  creature name.
- The GM's client copies the note into the order record when it records the
  order (`gm-record.ts`), or when the check before an advance records a free
  order (`order-audit.ts`). The recorded copy counts; editing the flag after
  changes nothing.
- The dialog sits in a new on-demand chunk, `outcome-ask`, for M6's player
  dialogs (choice 6).
- In the week plan (choice 5): queuing research at these rooms
  asks the same question and keeps the note with the queued order; a repeat
  reuses it; a run replays it without asking.

### 4.3 Outcomes on completion

- `completions.ts` runs recruits through `recruitOnce`: marked done first,
  the GM's chunk loaded first, a failed load leaves it for the next start.
  The same path gets a general "outcome" for research, empower and trade
  orders that have a recipe (subtype and order), before the order record
  is cleared, so the recorded note is still there.
- The recipes live in `gm-services` (GM-only); the table of which rooms
  have one is in the entry (small).
- Gaming Hall: the GM's client prices its trade at 0 and clears dnd5e's
  pending trade, so dnd5e adds no sale gold; the winnings go into the purse
  with a ledger-free credit, as sale gold does. To check in step 1: what
  dnd5e's trade dialog shows for a Gaming Hall, and whether the module
  must issue it without the dialog.

### 4.4 The Trophy Room's trinket

- 1d2 on the GM's client (as the item rolls it); odd: nothing, on a card.
- Even, with the DMG module: a draw from `dmgImplementsCom`; the result's
  `@UUID` link (parsed as the category tables are, 8.5) names the item,
  which goes into the Trophy Room's storage through the existing delivery.
- Even, without the table (choice 4): a to-do for the GM,
  "Pick a Common implement", which opens dnd5e's Compendium Browser locked
  to Common magic items; the pick goes into the same storage.

### 4.5 Lore questions and answers (choice 2)

- **Record:** a waiting question on the bastion actor (`research`, by id, at
  most 50; read with limits, written only by the GM's client): room, kind
  (lore, spies, trinket pick), the note, the GM's turn count and the world
  time.
- **Journal:** one journal entry per character ("Bastion lore: <name>"),
  created by the GM's client in a folder "Bastion lore"; the character's
  player owners are Observers. Each question gets a page titled with the
  room and topic, holding the question; the page is hidden from players
  (`ownership.default` 0) until answered. The GM writes the answer in the
  page with Foundry's editor (links and all).
- **Answered:** the GM presses "Answered" (on the to-do or the card): the
  active GM's client makes the page visible (inherits the entry), brings
  the entry's Observers up to date, removes the record, and whispers a card
  to the owners and GMs with a link to the page.
- **The owner sees** the question on the room's card while the order runs,
  and under "Waiting for the GM" on the Overview until answered; answered
  pages stay in the journal, which is the history.
- **No deadline:** a question waits until the GM answers or drops it.

### 4.6 The GM's to-do (choice 3)

- "For the GM" on the Turn Console (per character, with a count on the
  row) and on the GM's Overview: lore and spies questions ("Write" opens
  the page, "Answered", "Drop"), and trinket picks ("Pick", "Nothing").
- GM actions go through the active GM's client as one request,
  `researchAction` (GM only), like Waive and Accept.
- Later parts add their own entries (a Theater's result, an Observatory
  charm's recipient). The guild cards that tell the GM what to decide stay
  cards.

### 4.7 Security

- The note comes from a flag the owner writes: read with limits (length,
  characters, kind), escaped in HTML, and stripped of enricher characters
  before it goes into a page title, a page or a card.
- A forged note can only reach the owner's own lore journal and the GM's
  to-do; the per-user request limit and the 50-question cap bound a flood.
- `researchAction` checks the caller is a GM, the character, its bastion,
  and that the record id is an own key (`Object.hasOwn`).
- A player can't create journals; only the GM's client creates them, and
  only the character's owners get OBSERVER.

## 5. Later parts (outline; their choices are asked when each starts)

### 5.1 Part 2: benefits

- Effects go on the character actor, never on an item, with a duration in
  days, so Foundry and dnd5e end them; a GM must be online when time
  passes (as for everything the module does).
- Names and descriptions in our own words; the DMG module's training
  effects are not reused (wrong duration, no changes).
- Training Area: the trainer is a mode on the room's card (changed once a
  turn by the owner, any time by the GM). When Empower finishes, the owner
  ticks who trained (any player character); each gets a 7-day effect:
  Skills Expert (the trainee picks one of five skills: proficiency),
  Weapon Expert (a weapon kind: proficiency, or its mastery if already
  proficient), Battle and Unarmed Combat Expert (described, no automation
  dnd5e can express simply).
- Pub: one drink on tap (two when Vast) as a mode; "Pour" on the card for
  a character the user owns (the GM: any); a 24-hour effect with numbers
  computed when poured (darkvision 60 or +60, climb speed equal to walking
  speed, resistance to necrotic; Bigby's Burden and Sterner Stuff
  described).
- Fortify Self: "Meditate" on the Meditation Chamber's card starts 7 days;
  an advance while the owner is away voids it; after 7 days, two distinct
  saves at random and a 7-day advantage effect.
- Archive books: a mode (one book, three when Vast), shown on the card;
  no automation (dnd5e can't tell a Study check).
- Choices then: who may be a trainee; who may pour and for whom; whether
  modes change once a turn or any time.

### 5.2 Part 3: rests, charms and the Theater

- Rest benefits on the resting client through `dnd5e.restCompleted` (it
  owns the character): the facility charms after a long rest, Workshop
  inspiration and the Sacristy's slot after a short rest (once per long
  rest), Sanctum and Demiplane temp HP while their 7-day effect lasts (a
  timed effect on the character marks the benefit and ends on its own).
- "At the bastion" is the owner's presence; rests know no place.
- Charm items: the DMG module's when installed (uses fixed to 1 where
  missing), else built from dnd5e's SRD spells; not granted again while
  held; the GM's client deletes them when spent or after 7 days.
- Observatory Empower: 1d2; odd, the owner picks one of three charms and
  who gets it (an open choice, as Magical Discovery).
- Theater Empower: the owner ticks the contributors, the GM's client rolls
  their DC 15 Performance checks; more successes give each contributor and
  the owner a Theater die item, replacing an older one, spent from its
  activity.
- Choices then: DMG charm items or always our own; presence or a checkbox
  in the rest dialog; the Sacristy's slot picked or the highest spent;
  who picks the Observatory's charm; how the Theater's checks are rolled.

### 5.3 Part 4: room crafts

- Tool lists read at runtime from dnd5e's own tool items (the "Craft:"
  links, SRD 5.2.1 data dnd5e ships), matched by type keys, identifier,
  aliases and compendium source; a GM-editable override; unknown items
  refused unless the GM allows them. Magic items keep the category caps.
- The Workshop's tools: six of eleven (nine when Vast), picked on the
  card as the guild is; the GM can change them.
- The Garden's type: picked once on the card; dnd5e's change order asks
  for the new type and applies it when the order finishes.
- Harvest limits: the Garden's yield by type, the Greenhouse's five
  options; quantities as the rules give them.
- Choices then: read from dnd5e or ship a frozen mapping; how strict an
  unknown item is; whether harvest quantities are capped or only the items.

## 6. Choices for the owner

| #   | Choice                              | Recommended                                                                              | Other options                                                             |
| --- | ----------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1   | The split and the first part        | Four parts as in 3; lore first                                                           | Benefits first; rests first; room crafts first                            |
| 2   | Where lore answers go               | A journal page per question, hidden until the GM marks it answered, and a whispered card | A whispered card only, the answer typed in a dialog; a page shown at once |
| 3   | The GM's to-do                      | "For the GM" on the Turn Console and the GM's Overview                                   | A window of its own; cards only                                           |
| 4   | The trinket without the DMG's table | The GM picks in dnd5e's Compendium Browser, locked to Common magic items                 | A card for the GM, nothing automated; no trinket without the table        |
| 5   | Research in the week plan           | Asked when queued, kept with the queued order; a repeat reuses it                        | Lore rooms' research can't be queued yet; queued with no question         |
| 6   | Where the new player dialogs load   | A new on-demand chunk, `outcome-ask`                                                     | Inside `event-ask`; in the entry                                          |

Answers (the owner, 2026-11-29): every choice as recommended. 1: four parts, `lore` first. 2: a hidden page per question, shown when answered, with a whispered card. 3: "For the GM" on the Turn Console and the GM's Overview. 4: without the table, the GM picks in the Compendium Browser. 5: research is asked when queued and kept with the queued order. 6: a new `outcome-ask` chunk.

## 7. Steps (part 1)

Each step is one commit with a progress note below; test first; `pnpm
verify` read in its own step, then the commit; the size check's numbers
read after each step.

1. This plan, approved; branch `lore` from `main`. Facts to check before
   step 3: dnd5e's trade dialog at a Gaming Hall; the Compendium Browser's
   lock for Common magic items; how a research order is used (any dnd5e
   dialog to replace).
2. Rules, test first, in `src/domain`: the recipe table (subtype and order
   to outcome), notes read with limits, waiting questions read with limits
   and capped, the Gaming Hall's bands, the trinket's roll, the topic's
   cleaning.
3. Asking when issued: the research intercept and the `outcome-ask`
   dialog; the note on the facility; the GM's record and the audit copy it;
   the Gaming Hall's trade priced at 0 with no pending trade; the week
   plan's queued note.
4. Outcomes on completion, in `gm-services`: the general outcome path in
   `completions.ts`; lore and spies records and journal pages; the
   trinket (table draw into storage, or a pick to do); the Gaming Hall's
   winnings and card.
5. The GM's side: `researchAction` (answered, drop, pick, nothing); the
   "For the GM" list on the Turn Console and the Overview; the owner's
   "Waiting for the GM" and the room card's topic; the answered card.
6. End to end with a GM and a player (`tests/foundry/lore.spec.ts`,
   facility items made by hand, no DMG module): a Library question asked,
   finished, answered and read by the player; a Pub report; a trinket
   picked by the GM; the Gaming Hall's winnings on fixed dice; a queued
   research replayed in a run. `outcome-ask` added to
   `lazy-windows.spec.ts`. The full suite (74 plus the new ones).
7. The README.
8. Code and security reviews in parallel, given the diff; fix critical,
   high and small real medium findings.
9. Fresh clone in the scratchpad; this plan folded into docs/PLAN.md and
   deleted; CLAUDE.md status; ask before fast-forwarding `main`.

## 8. Budget

Entry 260,706 of 300,000 bytes; chunks 90,000 each (Bastion window
57,969, `gm-services` 52,998 with the `event-ask` file it shares,
`event-ask` 8,555); CSS 4,111 of 12,000.

| Where                | Part 1 adds (estimate)                                       |
| -------------------- | ------------------------------------------------------------ |
| Entry                | 2 to 3 kB: the intercept, the recipe table, the outcome hook |
| `gm-services`        | 8 to 10 kB: outcomes, journal, winnings, `researchAction`    |
| Bastion window chunk | about 2 kB: the to-do and waiting lists                      |
| Turn Console chunk   | 1 to 2 kB: "For the GM"                                      |
| `outcome-ask`        | about 3 kB                                                   |

No budget needs raising for part 1.

## 9. Risks and limits

- Effects end only when a GM's client sees the time pass (part 2).
- Rest benefits trust the owner's presence, not the room rested in
  (part 3).
- The note is the owner's data, as the guild is: a player could forge a
  topic, which only reaches their own journal and the GM's list.
- A research order issued with no GM online asks the question as usual;
  the GM's client copies the note at the next check before an advance.
- dnd5e may later store a Garden type or tool lists of its own; the
  module's would then step aside.

## 10. Progress

| Date       | Step                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-11-29 | Step 1: facts checked (2); plan written; six choices answered by the owner (6)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 2026-11-29 | Step 2: the rules, test first: research notes read and cleaned, what each room asks (`domain/research.ts`); the recipe table (`domain/outcomes.ts`); the Gaming Hall's bands (`domain/gaming-hall.ts`); waiting requests read with limits and capped (`domain/research-requests.ts`); the note kept in order records and queued orders. Facts for step 3: a Gaming Hall's trade dialog offers only Fully Stock, so pricing it at 0 and clearing the pending trade is enough; dnd5e always opens its dialog for research, so the recruit pattern (ask, then issue without it) fits; the browser's Common lock is `rarity: { common: 1, _blank: -1 }`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2026-11-29 | Step 3: asking when issued: research at the Library, Archive, Trophy Room and Pub stops dnd5e's use, asks its note in the new `outcome-ask` chunk (`outcome-ask.ts`, `live-form.ts`), saves it on the facility and issues the order as the recruit pickers do (`research-ask.ts`, `issueNoted` in `recruit-issue.ts`); the GM's record and the check before an advance copy the note (`research-note.ts`); queuing research asks the same note and keeps it with the order, and a run saves it on the room before replaying; a Gaming Hall's trade is priced at 0 and its Fully Stock deal cleared (`freeTrade`, `clearTrade`). Entry 266,178 bytes; Bastion window chunk 59,268; `outcome-ask` 2,790                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2026-11-29 | Step 4: outcomes on completion: `completions.ts` runs an order's own work once (`runOnce`, recruits and outcomes alike; marked first, the GM's chunk loaded first, a failed outcome reported); in `gm-services`: research becomes a hidden page in the owner's lore journal and a request on the bastion (`research-done.ts`, `lore-journal.ts`, `live-journal.ts`), the Trophy Room's hunt rolls 1d2 and draws the DMG's Common implements table into the room's storage or leaves the pick to the GM, the Gaming Hall's winnings go into the purse (`winnings-done.ts`); each with a card to the owners and GMs. Found while measuring: the GM chunk importing `domain/outcomes.ts`, which the entry also imports, made the bundler split about 59 kB of the entry into shared files (3 kB more in import and export lines); the entry now passes the outcome's kind instead. Entry 268,197 bytes; `gm-services` 61,778                                                                                                                                                                                                                                                |
| 2026-11-29 | Step 5: the GM's side: one GM-only request, `researchAction` (`research-wiring.ts`; the work in `gm-services`, `research-answer.ts`): Answered shows the page to the owners (it takes the entry's readers) and tells them with a link, Drop sets it aside, Pick puts the GM's Common item from dnd5e's browser into the room's storage, Nothing found ends a trinket; "Write" opens the page on the GM's client. The buttons (`research-buttons.ts`) on the research card, under "For the GM" on the GM's Overview and on each Turn Console row (with a count); the owner sees "Waiting for the GM" on the Overview and the running research on the room's card; cards redraw when a request ends. The buttons are GM-only code in `gm-services`; the entry asks it to draw a card's and to wire the Overview's and the Turn Console's (`gmResearchCard`, `gmResearchWire`). The list's HTML (`research-list.ts`) is a file the Bastion window, the Turn Console and `gm-services` share; the Turn Console's chunk reaching `chat.ts` had set off the bundler's split again. Entry 269,547 bytes; Bastion window chunk 64,644; Turn Console 13,293; `gm-services` 70,252 |
| 2026-11-29 | Step 6: end to end with a GM and a player (`tests/foundry/lore.spec.ts`, 5 tests, facility items made by hand): a Library topic asked, finished, answered and read by the player through a link; a Pub report counted on the Turn Console and dropped from the Overview; the trinket hunt finding nothing, then the GM's pick (the DMG table hidden); the Gaming Hall's 90 gp on fixed dice, its Fully Stock deal cleared at no cost; research queued with its topic and replayed by a run. `outcome-ask` and `research-list` added to `lazy-windows.spec.ts`. The run found: dnd5e's browser lists nothing for the trinket without the item types locked (now physical types); research used without dnd5e's dialog (other specs, macros) was stopped by the question (now it goes through, with no topic). Full suite: 79 passed                                                                                                                                                                                                                                                                                                                                       |
| 2026-11-29 | Step 7: the README: the Research and Gaming Hall rows, how to ask and answer research (item 15), known limits (research without dnd5e's dialog has no topic; the topic is the owner's flag; the journal's readers), the `outcome-ask` chunk and the shared research list                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 2026-11-29 | Step 8: code and security reviews in parallel (no critical or high findings). Fixed: the room's note is cleared once the GM's client records the order, so a later research used without the question can't reuse it (code review medium, security low); a Gaming Hall wins only for a trade the GM's client recorded at no cost and with no deal, so a costly trade switched to a Gaming Hall wins nothing (security medium, in part); the lore folder is made once when two journals are made at once (code review low). Already handled: a player's look-alike research card gets no buttons, as module cards count only when a GM wrote them (security medium). Accepted: outcomes of rooms an owner forged rest on owner-written data, as decision 94 has it (documented); the lore journal's readers are only ever added (both reviews; documented); dropped pages stay hidden; a pick delivers, then ends the request; room names in page titles are shown escaped                                                                                                                                                                                                |
