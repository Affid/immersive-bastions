# Plan: the setting books' facilities, part 3 (`khorvaire-rooms`)

Status: approved by the owner (2026-12-09), with the mockup "Immersive
Bastions: Khorvaire rooms (mockup)" and every recommendation in section 9.
On `khorvaire-rooms`, from `main`.

## 1. Goal

Part 3 of docs/PLAN.md 8.13: the results of Forge of the Artificer's ten
rooms, which part 1 only recognised. Part 1 already gave the Artificer's
Forge its magic crafts in half the days.

| Room               | Order    | What part 3 adds                                                                                         |
| ------------------ | -------- | -------------------------------------------------------------------------------------------------------- |
| Artificer's Forge  | Craft    | A magic item that regains charges in a rest at the bastion regains one more                              |
| Construct Forge    | Recruit  | Pick one of 8 constructs, each with its own days and cost; it joins as a defender                        |
| Dragonmark Outpost | Empower  | The owner's house (+1 renown); an extra level 2 slot after a long rest; House Favor once per renown rise |
| Inquisitive Agency | Research | Whom to watch, asked when issued; the GM answers in the lore journal                                     |
| Kundarak Vault     | Trade    | Buy and sell limits by level; its goods can be taken while the owner is away                             |
| Lyrandar Helm      | Empower  | Travel: the destination asked when issued; a Bastion Event as for Maintain                               |
| Manifest Zone      | Empower  | The linked plane; its Manifest Charm at the end of the rites                                             |
| Museum             | Research | Research as by Legend Lore; the treasure's origin; a charm after 7 days of study and a long rest         |
| Navigator's Helm   | Empower  | As the Lyrandar Helm                                                                                     |
| Orien Helm         | Empower  | As the Lyrandar Helm                                                                                     |

And, around them:

- **Bastions that travel** (section 5): what a helm's Travel means for the
  turn, the Agency, the Zone and the walls.
- **Open item 294:** a book item that comes with an order already set.
- **"2000 gp":** every gold figure gets its thousands separator.
- **`start.ts`** (791 of 800 lines) split first.

Budgets: raised as needed, as the owner decided on 2026-12-09 (decision
322; section 7).

## 2. Facts (read in the book's module 2.0.0, dnd5e 6.1.2 and `main`, 2026-12-09)

### 2.1 The ten rooms, in short

Read in the book's packs, copied to the scratchpad and opened with
`classic-level`: the "Bastions in Khorvaire" chapter (an introduction,
"Mobile Bastions", a table of the ten rooms, a page per room embedding
its item), the ten facility items and the 16 charm feats. The book stays
disabled in the test world. The module ships none of this text; the
cards say it in the module's own words.

| Room               | Level | Space   | Hirelings | Prerequisite (not checked)           | Order                           |
| ------------------ | ----- | ------- | --------- | ------------------------------------ | ------------------------------- |
| Dragonmark Outpost | 5     | Roomy   | 1         | Renown 10+ with a dragonmarked house | Empower: House Favor            |
| Kundarak Vault     | 9     | Cramped | 1         | Renown 15+ with House Kundarak       | Trade: Goods                    |
| Navigator's Helm   | 9     | Cramped | 1         | None                                 | Empower: Travel                 |
| Orien Helm         | 9     | Cramped | 1         | Renown 15+ with House Orien          | Empower: Travel                 |
| Artificer's Forge  | 13    | Roomy   | 2         | Artisan's Tools as a focus           | Craft: Magic Item               |
| Inquisitive Agency | 13    | Roomy   | 1         | None                                 | Research: Information Gathering |
| Lyrandar Helm      | 13    | Cramped | 1         | Renown 25+ with House Lyrandar       | Empower: Travel                 |
| Manifest Zone      | 13    | Vast    | 1         | A spellcasting focus                 | Empower: Manifest Charm         |
| Museum             | 13    | Roomy   | 1, 3 Vast | None                                 | Research: Specialized Lore      |
| Construct Forge    | 17    | Vast    | 2         | Artisan's Tools as a focus           | Recruit: Construct              |

- **Artificer's Forge:** its two magewrights craft a Common or Uncommon
  magic item (part 1). They can also help the owner craft a magic item by
  the DMG's rules, which divides the time by everyone working. Whenever a
  magic item in the bastion regains charges, it regains one more expended
  charge.
- **Construct Forge:** Recruit builds one construct from the book's table,
  in the days and for the gold the table gives (below). Constructs count
  as defenders and are lost like them; the owner can keep any of them off
  defence.
- **Dragonmark Outpost:** belongs to the owner's dragonmarked house; adding
  it raises the owner's renown with that house by 1. With any Dragonmark
  feat, a long rest in the bastion gives one extra level 2 spell slot, for
  spells prepared through a Dragonmark feat only. Empower, House Favor:
  one favor the owner's renown allows, not counted against their favors;
  not again until their renown with the house rises.
- **Inquisitive Agency:** Research, 7 days: about one person the owner
  names, within 10 miles of the bastion, over the 7 days before and the 7
  after: where they stay, what they spend on, whom they meet, where they
  show papers. The GM may rule some of it out of reach.
- **Kundarak Vault:** an extradimensional vault only the owner and its
  hireling open; the owner alone reaches it from any Kundarak bank. Trade,
  7 days: buy nonmagical goods up to 2,000 GP (5,000 from level 13), or
  sell at 20% over the price (50% from 13, 100% from 17).
- **Helms (Lyrandar, Navigator's, Orien):** each moves a mobile bastion
  (an airship or elemental galleon, a ship, a lightning rail cart).
  Empower, Travel: the hireling pilots it toward a destination the owner
  names, 8 hours a day, for the bastion turn, stopping early on arrival or
  if something stops it; the Orien Helm goes 30 miles an hour along
  conductor stones. Issuing it makes the GM roll a Bastion Event as if the
  owner had issued Maintain.
- **Manifest Zone:** linked to one of Eberron's planes, chosen when built.
  Empower, 7 days of rites: the owner gains that plane's Manifest Charm,
  which lasts until used, wherever the owner is.
- **Museum:** Research, 7 days: the hireling studies the treasures and
  learns about a question of ancient history as if by Legend Lore. Secrets
  of the Past: a treasure of one origin, chosen; after 7 days studying it
  and a long rest in the bastion, the owner gains that origin's charm, for
  7 days or until used, and no other from the Museum while one is held. A
  Vast Museum (2,000 GP to enlarge, dnd5e's own price) has two treasures of
  different origins and three hirelings (part 1).

### 2.2 The Construct Forge's table

| Construct                  | Days | Cost       | In                                                          |
| -------------------------- | ---- | ---------- | ----------------------------------------------------------- |
| Animated Armor             | 14   | 1,000 GP   | dnd5e's SRD (`dnd5e.actors24`, `mmAnimatedArmor0`)          |
| Animated Broom             | 7    | 250 GP     | Monster Manual module (`mmAnimatedBroom0`)                  |
| Animated Flying Sword      | 7    | 250 GP     | dnd5e's SRD (`mmAnimatedFlying`)                            |
| Animated Rug of Smothering | 21   | 2,000 GP   | dnd5e's SRD (`mmAnimatedRugOfS`)                            |
| Helmed Horror              | 42   | 5,000 GP   | Monster Manual module (`mmHelmedHorror00`)                  |
| Scarecrow                  | 14   | 1,000 GP   | Monster Manual module (`mmScarecrow00000`)                  |
| Shield Guardian            | 63   | 25,000 GP  | dnd5e's SRD (`mmShieldGuardian`)                            |
| Warforged Titan            | 250  | 200,000 GP | The book (`dnd-forge-artificer.actors`, `efaWarforgedTita`) |

The book notes that building a new Titan breaks a treaty that ended
Khorvaire's last war. The Monster Manual module isn't installed in the
test Foundry. All three packs are visible to players.

### 2.3 The charms

**Manifest Charms** (one per plane, 11; Kythri and Dal Quor have none):

| Plane     | What spending it does                                                         |
| --------- | ----------------------------------------------------------------------------- |
| Daanvi    | Ends Blinded, Deafened, Paralyzed or Poisoned on yourself                     |
| Dolurrh   | A Necromancy spell cast with a slot counts as one slot level higher           |
| Fernia    | The same, for a spell that deals Fire damage                                  |
| Irian     | The same, for a spell that restores Hit Points or deals Radiant damage        |
| Lamannia  | The same, for a spell that conjures or summons a Beast, an Elemental or a Fey |
| Mabar     | The same, for a spell that animates or summons Undead                         |
| Risia     | The same, for a spell that deals Cold damage                                  |
| Shavarath | On a Critical Hit, 10 extra damage of a type the attack dealt                 |
| Syrania   | A Bonus Action: a fly speed equal to your speed for 1 minute                  |
| Thelanis  | One target of an Enchantment or Illusion spell has Disadvantage on its save   |
| Xoriat    | When casting a spell with a slot, roll on the Wild Magic Surge table          |

**Museum charms** (one per origin, 5):

| Origin      | While held           | Spending it                                  |
| ----------- | -------------------- | -------------------------------------------- |
| Argonnessen | Draconic             | Dragon's Breath at level 4, on yourself only |
| Ashtakala   | Abyssal and Infernal | Ray of Sickness at level 4                   |
| Dhakaan     | Goblin               | Staggering Smite                             |
| Khyber      | Darkvision 120 feet  | Truesight 60 feet for 1 minute               |
| Xen'drik    | Giant                | A Bonus Action: Strength 25 for 1 hour       |

- Dragon's Breath and Ray of Sickness are in dnd5e's SRD spells;
  Staggering Smite isn't (the book links the Player's Handbook module's).
- The DMG's charm rules: casting from a charm needs no slot and no
  components, and a character can't benefit from two instances of the same
  charm at once.
- The book's 16 charm feats exist where the book is enabled. Some of their
  numbers differ from the text: Khyber's darkvision effect lasts 60
  seconds, the language effects 7 days whatever the charm's own end, and
  Xen'drik's language effect describes Draconic. The Manifest Zone item
  carries 13 untransferred plane markers (one blank, Shavarath twice), and
  its description's links to the charms are shifted by one row.

### 2.4 Bastions that travel ("Mobile Bastions")

- The DM decides whether a mobile bastion is allowed. It must be built in
  a vehicle and have a facility that moves it (one of the three helms).
- Characters who combine their bastions in one vehicle each need the same
  kind of helm, and all issue its Empower together; their hirelings then
  pilot in shifts, up to 24 hours a day with three.
- Travelling, the characters meet encounters and obstacles as on any
  journey; one may cost the bastion access to some facilities for a while,
  the helm included.
- Rooms may be a little larger or smaller to fit the vehicle; a mobile
  bastion can't have defensive walls.
- While the bastion travels, the Inquisitive Agency can't Research and the
  Manifest Zone can't Empower. After arriving, the Agency's first Research
  spends its 7 days building a new network, and the Zone's first Empower
  spends its 7 days linking to a plane (the same or another).

### 2.5 The books' items and dnd5e

- The ten items have the book's identifiers and no subtype, except the
  Artificer's Forge (`workshop`, part 1).
- The Kundarak Vault's item comes with `progress` 0 of 7 and order Trade
  (stock 2,000, profit 20%); the Manifest Zone's with 0 of 7 and order
  Empower. The other eight have an order and no days, so they are idle.
  dnd5e never sets progress on a new item itself (item 294).
- The Construct Forge's item has no defenders' places (`defenders.max`
  null). dnd5e's sheet, dnd5e's attack and the module's `defenderSlots`
  all ignore a room without places.
- The Dragonmark Outpost's item carries a disabled effect adding 1 to
  `spell2.max`. In dnd5e 6.1 a slot's max is worked out in the final
  phase of effects, so a change to it needs `phase: "final"` (to check in
  the test Foundry before step 12).
- Dragonmark feats are feats of subtype `dragonmark` (the twelve marks and
  the aberrant mark); the subtype is kept on the item with the book
  disabled.
- **Rests:** `dnd5e.preRestCompleted(actor, result)` runs on the resting
  client before the updates; recovered uses are in `result.updateItems` as
  the new `system.uses.spent`. A long rest recovers `dawn` and `day` uses
  only when dnd5e's daily recovery is manual (or the calendar is off);
  otherwise dnd5e recovers them at sunrise or midnight on the GM's client.
- **Renown:** dnd5e sums renown items per faction on every actor; the
  `renownScore` setting only shows the tab, the dialog and faction actors.
  "House Cannith" makes the identifier `house-cannith`.
- The book's house perks let a character with renown 10+ issue an order to
  their house as if it were a special facility. That is not a room; this
  plan leaves it out.

### 2.6 The module today (`main` after `faerun-rooms`)

What part 3 reuses. Chunks in brackets: entry, GM (`gm-services`), window
(the Bastion window chunk), ask (`outcome-ask`).

| Pattern               | Where                                                                                                                                                                                                                                                             |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Order results         | `completions.ts` runs each finished order once on the active GM's client: recruits to `recruitDone` (entry; `IN_GM_CHUNK` names the GM's kinds), other orders to `outcomeOf` (entry) and `outcomeDone` (GM), as the Faerûn rooms' `book-outcome-done.ts`.         |
| Questions when issued | `research.ts` `KINDS` (a lore topic; `legendLore` for the Archives), `order-questions.ts` (the noble's `news`), asked in ask, copied into the order record by the GM's client, replayed by the week plan; `askGmQuestion` makes the hidden page and request (GM). |
| Prices and days       | `gm-record.ts` prices every order by `ruleCost` (entry); `bookOrder` gives a room one gold and days pair; a creature's price comes from its challenge rating (`creatureCost`); `correctRoom` writes the days.                                                     |
| Creature rooms        | `CreatureRoom` (`menagerie.ts`, entry): the picker in dnd5e's Compendium Browser, the stored uuid, the import (`recruitCreature`), the defence flag (`defends`), the week plan and its replay.                                                                    |
| Trade limits          | `storehouse.ts`, `storehouse-limits.ts` (GM), `storehouse-watch.ts` (entry): the Storehouse's limits by owner level, only ever raised.                                                                                                                            |
| Rests                 | The rest dialog's box (entry), `restAction` after `dnd5e.restCompleted` (entry), `rest-answer.ts` and `OwnerGrant` (GM), `REST_ROOMS` (entry), `restMarks`.                                                                                                       |
| Charms                | `CHARM_SPECS` (`charms.ts`, in the chunk GM and the Charm items window share), built in `rest-items.ts` (GM): a cast of an SRD spell or a potion's activities, one use, 7 days or until used, removed by `rest-items-watch.ts`; the GM's own item per key.        |
| Modes                 | Flags on the facility, written by the owner's client (`room-modes.ts`, window): the Archive's books and the Workshop's tools are picked once by the owner, changed by a GM.                                                                                       |
| Day counts            | Fortify Self's meditation and the Necropolis's returns: counted before each advance, on the active GM's client, the work loaded from GM only when there is some.                                                                                                  |
| Maintain's event      | The turn record (`turnRecord`): an open Maintain rolls at the GM's lock or at the turn's end, in `closeBastionTurn`, once per GM turn (`rollOnce`), inside the turn log's snapshot, so Undo covers it.                                                            |
| Walls                 | The GM's state `walled`, set on the Overview's "Where is" card (window); `attack.ts` takes 2 dice off (GM).                                                                                                                                                       |
| Refusals              | The `preUseActivity` veto (`orders.ts`, `recruitVeto`, entry), e.g. `necropolis-full`.                                                                                                                                                                            |
| Undo                  | Bastion and facility flags are captured and put back; a bastion flag is named in the preview through `RECORDS` (`turn-lines.ts`), a facility flag gets the generic line.                                                                                          |

### 2.7 Size today

| Part                 | Used     | Budget | Left    |
| -------------------- | -------- | ------ | ------- |
| Entry                | 363.1 kB | 365 kB | 1.9 kB  |
| Bastion window chunk | 160.0 kB | 165 kB | 5.0 kB  |
| GM chunk             | 151.6 kB | 165 kB | 13.4 kB |
| `outcome-ask`        | 13.4 kB  | 165 kB | plenty  |
| Charm items window   | 13.9 kB  | 165 kB | plenty  |
| Stylesheet           | 15.9 kB  | 16 kB  | 0.1 kB  |

## 3. Before the rooms

### 3.1 `start.ts` split (13, item 331)

`start.ts` is 791 of 800 lines and part 3 adds to its wiring. First, with
no change in behaviour:

| File            | About     | What                                                                                                                                       |
| --------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `start-deps.ts` | 275 lines | `StartEnv`, the deps builders (payments, queues, turn, roster, runner, console, Bastion window, audit), `startedCategories` with a setter  |
| `start-gm.ts`   | 245 lines | `gmActions`, `adoptionActions`, `setUp`, `migrate`, `staffAll`, `onFacilityCreated`, `listenForDocuments`                                  |
| `start.ts`      | 275 lines | `startEarly`, `categoryLookup`, `completionDeps`, `StartUi`, `installRequests`, `startModule`, and re-exports for `index.ts` and the tests |

`start-deps.ts` imports neither of the others; `start-gm.ts` imports
`start-deps.ts`. All three stay in the entry (the windows import only
types). The bundle doesn't change size.

### 3.2 Gold figures with thousands separators

- **Today:** about 50 places put gold into user text with `String()`, so
  the cost notice says "2000 gp" (`orders.corrected`), as do the ledger,
  the Turn Console, the History tab, runs, holds, adoption and event
  cards.
- **Recommended: fix it in this branch, everywhere.** This branch brings
  25,000 GP constructs, a 200,000 GP Titan and the Vault's 5,000 GP limit,
  so one notice would show "200000 gp". One helper, `goldText(n)`, using
  dnd5e's `formatNumber` (the user's language, so "2,000" in English),
  falling back to `String` if dnd5e's helper is missing; every gold figure
  shown to users goes through it.
- **Where:** in the small shared file the chunks already import with
  `escapeHtml` (`html.ts`), so the built file list doesn't change.
- Not chosen: only `orders.corrected` (the other 49 would still differ);
  a later branch of its own (the new prices would ship without it).

### 3.3 Ready-made orders (open item 294)

- **Today:** a Kundarak Vault or Manifest Zone added from the book shows as
  working (0 of 7) and its order, issued by nobody, runs: the GM's client
  holds or records it before the next advance, and the GM resets it from
  the card.
- **Recommended:** a `preCreateItem` hook (entry) on the creating client:
  a facility created on a character with an order and days but no
  progress (`progress.value` 0, `max` above 0) is created idle
  (`updateSource` clears `max` and `order`). No GM needed, no second
  update, no race with the audit.
- **Adoption is safe:** existing items never fire create hooks, dnd5e never
  sets progress on a new item, and the module never creates facilities
  (its facility items are compendium entries; a copy dragged from them is a
  creation, which is what this catches).
- Rooms added before this keep the GM's Reset, as now.
- Not chosen: clearing on the GM's client at login (it can't tell a
  ready-made order from a free one a player issued with no GM online).

## 4. What each room gets

### 4.1 Artificer's Forge

- **One more charge:** a long or short rest at the bastion (the rest
  dialog's box), by the owner, with a usable Forge (built, not shut):
  each of the owner's magic items (dnd5e's magic property or a rarity)
  that regains item uses in that rest regains one more, up to its max.
- **How:** in `dnd5e.preRestCompleted` on the resting client (entry), the
  module lowers `system.uses.spent` by one more in `result.updateItems`,
  only where the rest already lowered it. The items' ids go with
  `restAction` (`charged`); the GM's client names them from the
  character's own items, so no player text reaches the card, which says
  "One more charge: Wand of Magic Missiles (Artificer's Forge)".
- The Forge joins `REST_ROOMS`, so its owner sees the box; its rest line
  on the card (`rests.room`) comes with that, in step 7.
- **Crafting assistants:** the module doesn't track the owner's own
  crafting by the DMG's rules; the card's about line says the magewrights
  divide that time.
- **Known limits:** only the owner's own items (party members resting
  there aren't the module's rest); dawn and day charges dnd5e recovers at
  sunrise or midnight (calendar on, automatic recovery) get no extra
  charge; items kept in the bastion's storage don't recharge in dnd5e.

### 4.2 Construct Forge

- **A creature room** (`CreatureRoom`), as the Menagerie and the Grove, so
  the stored choice, the import, the defence flag, the Staff tab, the
  week plan and its replay come along.
- **Choosing:** Recruit opens the module's own list (ask): the 8
  constructs with their days and cost, one radio each; one whose pack
  isn't there is shown disabled with "Needs the Monster Manual module" or
  "Needs Forge of the Artificer". The choice is stored as the compendium
  uuid of the first pack that has it (`dnd5e.actors24`, then
  `dnd-monster-manual.actors`, then `dnd-forge-artificer.actors`), so the
  rest of the creature room's path is unchanged.
- **Price and days:** a table in the entry keyed by the document id, read
  by `ruleCost` (gold, and new `recruitDays`, exact). The player's
  confirmation, the week plan and the GM's recording show the same.
  A GM's own order keeps the numbers the GM typed, as for any order.
- **When done:** the GM's client imports the construct and places it as a
  defender. The Forge's places grow to hold it (`defenders.max` raised to
  the count, never lowered), as the book sets no limit; a construct lost
  in an attack leaves its place empty. No space check.
- **Off defence:** each construct, as a Menagerie creature, with the Staff
  tab's toggle.
- **Fix on the way:** the week plan prices a queued creature by its
  challenge rating even at the Grove, which is free (`queue-order.ts`);
  the plan's price comes from the room's own rule now.
- Not chosen: dnd5e's Compendium Browser locked to the eight ids (the
  `arbitrary` filter is untested, the browser shows only packs enabled in
  its sources, and it can't show the days and cost before the choice).

### 4.3 Dragonmark Outpost

- **The house:** a mode on the Rooms tab, one of the 13 dragonmarked
  houses, picked once by the owner after a confirmation (a GM may change
  it), as the Archive's books. The list starts on the house of the owner's
  mark when only one house has it.
- **+1 renown:** the first time a house is saved, the active GM's client
  (watching the flag) gives the owner a renown item with dnd5e's Renown
  on (faction `house-<name>`, value 1, flag `renown` with the room's uuid,
  the Tournament Field's builder); with it off, a card says to note it.
  The room is marked so it happens once.
- **The extra slot:** after a long rest at the bastion, if the owner has a
  feat of subtype `dragonmark`: an effect (kind `room`, slot
  `room.dragonmark-outpost`) adding 1 to `spell2.max` in the final phase,
  and the GM's client adds 1 to `spell2.value`. It lasts until the next
  long rest: one at the bastion keeps it (dnd5e has already refilled the
  slot), one elsewhere takes it off and lowers `value` to the new max. Its
  description says it is for spells from a Dragonmark feat only.
- **House Favor:** at the Empower's end, a card: the owner may call in one
  favor from the house that their renown allows, not counted against
  their favors. With dnd5e's Renown on, the GM's client notes the owner's
  renown with the house on the room (`favorAt`), and the order is refused
  until it is higher ("House Favor used at renown 12. It can be asked
  again once your renown with House Cannith rises."). With Renown off, the
  room card says it was used and the table keeps track.
- The Outpost joins `REST_ROOMS`.
- **Checked in the test Foundry (step 12, dnd5e 6.1.2, Foundry v14.370):**
  a level 5 wizard has 3 level 2 slots. An effect adding 1 to
  `system.spells.spell2.max` in the default phase (`initial`) leaves 3:
  dnd5e works the max out at the start of the final phase, over it. With
  `phase: "final"` on the change it reads 4. A long rest with the effect
  refills the slots to 4 and keeps the effect. Deleting the effect brings
  the max back to 3 but leaves the value at 4 (dnd5e doesn't clamp a
  levelled slot's value), so the GM's client lowers it. The book's own
  disabled effect has no phase, so it wouldn't work even if enabled.
- **As built (step 12):**
  - The entry reads a house from its flag as any lower-case word (the
    13 houses and the marks are the Bastion window's alone), to keep the
    entry small; the window only saves one of the 13.
  - At the active GM's login, an Outpost with a house and no `renownGiven`
    gets its renown, for a house saved while no GM was online.
  - The favor's card names "their dragonmarked house" while none is
    picked; then, as with Renown off, the table keeps track.
  - Joining `REST_ROOMS` gives the card its rest line now (a string);
    step 14 can reword it.

### 4.4 Inquisitive Agency

- **Asked when issued:** whom to watch (a note of a new kind, `watch`,
  with one field, the research topic's cleaning and limits), in the week
  plan too, as the noble's news.
- **At the end:** a hidden page in the character's lore journal with the
  person and what the agents look for (in the module's words: where they
  stay, what they spend, whom they meet, where they show papers, within 10
  miles, the 7 days before the order and its 7 days), and a request of
  kind `watch` the GM answers with Write, Answered, Drop
  (`askGmQuestion`). No die.
- **After the bastion moves** (section 5): the first Research builds the
  network: no question is asked, and its end card says the network is
  ready. Refused while the bastion travels.

### 4.5 Kundarak Vault

- **Limits by level,** as the Storehouse's (decision 310): purchases up to
  2,000 GP, 5,000 from level 13; sales at +20%, +50% from 13, +100% from
  17; only ever raised, on the active GM's client at class changes and at
  login. A table per room kind in `storehouse.ts`.
- **Kundarak Access:** taking goods out of the vault's storage works while
  the owner is away (the Storage tab's take checks the room), since the
  owner reaches it from any Kundarak bank. Other rooms' storage stays
  closed while away.
- Only the owner (and GMs) can take from it, as for any room.

### 4.6 The three helms

Section 5.

### 4.7 Manifest Zone

- **The plane:** a mode on the Rooms tab, one of the 11 planes with a
  charm, picked once by the owner (a GM may change it), and again when
  the Zone must relink after a move. Its Empower is refused until a plane
  is picked ("Pick the Manifest Zone's plane first").
- **At the Empower's end:** the owner gains the plane's Manifest Charm,
  wherever they are, with no end but its use. If the owner still holds
  that plane's charm, nothing new (the card says so), as the DMG allows one
  instance of a charm at a time.
- **After a move** (section 5): the first Empower relinks (7 days, no
  charm); the plane can be changed before it is issued. Refused while the
  bastion travels.
- As built (step 10): the plane is the facility flag `plane`, read with
  `readPlane` (`khorvaire-charms.ts`). The entry's veto (`zoneVeto`,
  `orders.ts`) only checks that a plane is set, to stay small; the GM's
  client reads the plane at the Empower's end (`manifest-done.ts`), so a
  GM's change during the rites counts, and an unknown one gives a card
  and no charm. Step 13 adds the relink there, the re-pick to
  `planeCard` and `canPickPlane`, and the travel refusal next to
  `zoneVeto`.

### 4.8 Museum

- **Research:** a lore topic answered as by Legend Lore, as the DMG's
  Archive and the Cult of the Dragon Archive (`KINDS`, `legendLore`).
- **The treasure:** a mode on the Rooms tab: one origin, two different
  ones when Vast, picked once by the owner (a GM may change them).
- **Study:** "Study" and "Stop" on the Museum's card, as the Meditation
  Chamber's Meditate (for a Vast Museum, which treasure). The days are
  counted before each advance on the active GM's client; an owner away or
  out of commission loses the study. Refused while the owner holds a
  Museum charm.
- **The charm:** after 7 days of study, the owner's next long rest at the
  bastion gives the origin's charm, for 7 days or until used, and ends the
  study. The rest card says so; the card shows "Studied: ready at your
  next long rest here".
- Not chosen: a tick in the long rest dialog ("I studied the treasure
  these 7 days"), cheaper (about 2 kB less) but leaves the counting to
  the table.
- As built (step 11): Study and Stop go through `benefitAction`
  (`study`, `endStudy`); the study is the bastion flag `study`, the
  treasures the facility flag `origins`. A finished study stays while
  the owner is away; it ends with its Museum, and its origin stays as
  studied if a GM changes the treasures. While the owner holds a Museum
  charm, or the Museum is shut, the long rest gives nothing and the
  study waits (the rest card says so for the charm). It cost the
  entry 0.5 kB, the GM chunk 5.5 kB and the window chunk 5.8 kB, each
  with 1.6 kB of shared rules.

## 5. Bastions that travel

What the module does, and what stays the table's.

| Topic                 | The module                                                                                                                                                       |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which bastion travels | One with a helm (the three kinds). The GM decides whether helms are allowed, by giving the room or not                                                           |
| Travel                | A helm's Empower: the destination asked when issued (a note of kind `travel`), shown on the helm's card while it runs and on its end card                        |
| The Bastion Event     | One per bastion turn, as for Maintain: an open Travel marks the turn record, and the event rolls at the GM's lock or at the turn's end                           |
| While travelling      | The Agency's Research and the Zone's Empower are refused ("The bastion is travelling")                                                                           |
| After arriving        | When a Travel order ends, the bastion's Agency and Zone are marked to settle (`unsettled`); their next order settles them in 7 days and gives nothing else       |
| Walls                 | A bastion with a helm has no walls: the attack ignores `walled`, and the Overview's walls box is replaced by a line saying why                                   |
| Not the module's      | Moving maps, tokens or scenes; speeds and distances (the Orien Helm's 30 miles an hour is on its card); stopping early; combined bastions and shifts; encounters |

- **The event's moment.** The book rolls when the order is issued. Since
  0.2.0 an open order can be cancelled and issued again, so a roll at
  issue could be repeated. As for Maintain, the roll waits until the order
  can't change: the GM's lock, else the turn's end, which for a 7-day
  Travel is also the order's end. It then sits inside the turn log's
  snapshot, so "Undo last turn" and the History tab cover it, and "Confirm
  event effects", held events and runs work as for Maintain.
- **One event a turn:** two helms travelling in one turn still roll once
  (`rollOnce`); Travel and Maintain can't both happen (orders bar
  Maintain). Cancelling the Travel clears the mark.
- **The mark:** `travel: true` in the turn record (`TurnRecord`,
  `NEW_TURN`, `readTurnRecord`), read by `closeTurn` and the GM's lock.
- **Settling:** a facility flag `unsettled`, set on every Agency and Zone
  of the bastion when a Travel order finishes, cleared by the end of their
  next order (which the GM's client records as settling, so no question is
  asked and no result given). A room built after the move isn't marked.
  The undo preview names both flags.
- **Presence:** an owner aboard is at the bastion; presence stays the
  owner's and the GM's choice, as today.
- **Losing access to a room on the journey:** the GM shuts it with dnd5e's
  own "disabled", as for any room.
- As built (step 13): the GM's client keeps `settling: true` in the
  settling order's record, so an Agency's Research issued before the move
  ended still gives its report. With "Change orders" off there is no
  lock, so the event rolls at the turn's end. While a Zone is unsettled
  and idle, its owner may pick its plane again. The Overview's walls line
  and the destination on the helm's card came with this step; the
  "Travelling" and "Settles" lines on the Agency and the Zone are step
  14's.

## 6. Shared decisions

### 6.1 The module's own charms and effects, the GM's items allowed

- **Recommended:** as part 2 (decision 323), the module builds every
  effect and charm itself, named and described from the language file;
  the GM may pick another item per charm in the "Charm items" window (16
  more rows), such as the book's own charm feats.
- **New charm kinds** (`CharmSpec`, built in `rest-items.ts`):
  - a cast at a set level (Dragon's Breath and Ray of Sickness at 4);
  - an effect while held (a language, darkvision 120);
  - spending it for a timed effect (Syrania's fly speed for 1 minute,
    Khyber's truesight for 1 minute, Xen'drik's Strength 25 for 1 hour);
  - description only, spending its one use (the other Manifest Charms,
    and Staggering Smite, which isn't in the SRD).
  - As built (step 9): the effect while held is a part any of the
    module's own kinds can carry, as the Museum's charms pair it with a
    cast, a timed effect or a note. A timed charm keeps its effect on the
    item, inert and marked; the active GM's client puts it on the holder
    when the charm is spent, just before the watch removes it (dnd5e's
    card can't apply an effect of an item already deleted). Xen'drik's
    Strength is an upgrade to 25, never lowering a higher score.
- **Keys:** a charm key per plane and per origin (`manifestFernia`,
  `museumKhyber`), apart from the room kinds; "held" is per key, so the
  same charm isn't given twice.
- **Ends:** a Manifest Charm has none but its use; a Museum charm 7 days
  or its use; the existing watch removes a spent one.
- Not chosen: the book's charm feats by reference (they exist only with
  the book enabled, and some of their numbers differ from its text, 2.3).

### 6.2 Rolls and order changes

- No room here rolls a die at its end except the helms' Bastion Event
  (section 5), which waits until the order can't change.
- **Cancel and change:** a cancelled Travel clears the turn's mark; a
  cancelled settling order leaves the room unsettled; a cancelled Construct
  Forge recruit refunds as any order; a changed order asks its question
  again (the Agency's whom, a helm's destination, the construct).
- **The turn log:** every new flag (`travel` in the turn record,
  `unsettled`, `favorAt`, `renownGiven`, the Museum's `study`) is a
  bastion or facility flag, captured and put back by Undo; the preview
  names the travel mark, the settling and the study.

### 6.3 Cards

- The ten about lines say what the module does, in its own words (strings
  only).
- State lines while they matter, as boxed lines (`.ib-note`) or plain
  lines: a helm's destination while it runs; "Travelling" on the Agency
  and the Zone; "Settles in its next order" after a move; the Zone's plane
  and a held Manifest Charm; the Museum's origins and its study's days;
  the Outpost's house and a used favor; the construct being built ("Shield
  Guardian, day 12 of 63").
- The rest line for the Outpost, the Museum and the Artificer's Forge, as
  the other rest rooms.
- The Overview's walls box gives way to a line for a mobile bastion.
- No new styles: the cards' existing lines, badges, notes and buttons (the
  stylesheet has 0.1 kB left).

### 6.4 Whose benefit

| Room                  | Who                                                          |
| --------------------- | ------------------------------------------------------------ |
| Artificer's Forge     | The owner's magic items, on the owner's rests at the bastion |
| Outpost, Zone, Museum | The owner                                                    |
| Agency                | The character's lore journal                                 |
| Construct Forge       | The bastion's defenders                                      |

### 6.5 What ships

- Identifiers, numbers (days, costs, limits, levels, distances) and the
  effects' and charms' mechanics, as facts, as the DMG's already are.
- No book text: descriptions, effects and items stay in the book. The
  constructs' names and the planes' and origins' names are names.
- Tests never need the book: rooms made by hand with the identifiers,
  constructs from dnd5e's SRD.

### 6.6 The test world

As parts 1 and 2: the book installed but not enabled; specs make rooms by
hand; enabled only for the manual check at the end, with the owner's OK
then.

### 6.7 Known limits, accepted

- Prerequisites (renown, a focus) aren't checked, as for the DMG's rooms.
- A House Favor's use is tracked only with dnd5e's Renown on.
- The Agency's and the noble's answers, the journey and its encounters
  stay with the GM; the module asks and says.
- The extra charge covers the owner's items on the owner's rests at the
  bastion, not sunrise recoveries.
- The Dragonmark slot can't be limited to Dragonmark spells; its
  description says so.
- The Manifest Charms that change a spell's level or a save are
  description only; the player applies them.

## 7. Code and size

The bundle isn't minified, so sizes are estimated from the source.

| Part              | Where                                                                                                                                  | Size, estimated                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `start.ts` split  | three files                                                                                                                            | none                                                    |
| Gold figures      | `goldText` in `html.ts`; about 50 call sites                                                                                           | entry 0.2 kB, chunks about none                         |
| Ready-made orders | `preCreateItem` in `start-gm.ts`                                                                                                       | entry 0.4 kB                                            |
| Kinds and routes  | `domain/khorvaire-rooms.ts`; `outcomeOf`, `recruitDone`, `REST_ROOMS`, research `KINDS`                                                | entry 0.8 kB                                            |
| Agency            | the `watch` note and request; `researchDone`'s branch                                                                                  | entry 0.4, GM 1.5, ask 0.3 kB                           |
| Vault             | tables by kind (`storehouse.ts`); the take while away                                                                                  | GM 0.4, entry 0.2 kB                                    |
| Artificer's Forge | `preRestCompleted` (entry), the rest card line (GM)                                                                                    | entry 0.6, GM 0.3 kB                                    |
| Construct Forge   | the table, `recruitDays`, the pack lookup (entry); the list dialog (ask); places (GM)                                                  | entry 1.6, ask 1.5, GM 0.5, window 0.3 kB               |
| Charms            | 16 specs and three new kinds (`charms.ts`, shared by GM and the Charm items window); builders (`rest-items.ts`)                        | GM 5, window 0.4 kB (the keys)                          |
| Manifest Zone     | the plane mode (window); the veto (entry); the charm at the end (GM)                                                                   | entry 0.4, GM 1, window 1 kB                            |
| Museum            | the origins mode, Study and Stop (window); the day count hook (entry); the count and the charm at the rest (GM)                        | entry 0.8, GM 2, window 1.5 kB                          |
| Outpost           | the house mode (window); the flag watch and the favor veto (entry); renown, the slot effect, the favor card (GM)                       | entry 0.8, GM 2, window 1 kB                            |
| Travel            | the turn record's mark, `closeTurn`, the lock, cancel, the question, the vetoes (entry); the end, settling, walls (GM); lines (window) | entry 1.6, GM 1.5, window 1.2, ask 0.3, turn log 0.3 kB |
| Cards             | `bastion-rooms.ts`, `bastion-rooms-view.ts`                                                                                            | window 1 kB                                             |
| Strings           | about 140 in the language file                                                                                                         | not in the budget                                       |

So, about:

| Part                 | Now      | After    | Budget now | Recommended     |
| -------------------- | -------- | -------- | ---------- | --------------- |
| Entry                | 363.1 kB | 370.8 kB | 365 kB     | 372 kB          |
| GM chunk             | 151.6 kB | 165.8 kB | 165 kB     | 170 kB (chunks) |
| Bastion window chunk | 160.0 kB | 166.6 kB | 165 kB     | 170 kB (chunks) |
| `outcome-ask`        | 13.4 kB  | 15.6 kB  | 165 kB     |                 |
| Stylesheet           | 15.9 kB  | 15.9 kB  | 16 kB      | unchanged       |

- **Raise, as decision 322 allows:** the entry to 372 kB and the chunks to
  170 kB, each in the first step that needs it, said in its commit and the
  progress notes. A step that needs more says so before raising further.
- Each step reads the sizes and the built file list (a module the entry,
  a window chunk and the GM chunk all reach can split the entry). New
  domain files read by the window and the GM stay out of the entry.
- Not chosen now: moving these rooms' GM work into a chunk `gm-services`
  loads on first use (the `turn-log-chunk` pattern); it waits for the
  optimizing step, before the module is announced widely.

## 8. Steps

One commit each, tests first, `pnpm verify` before each. Steps 6, 7 and 8
are independent and can be built in parallel worktrees; 10, 11 and 12
need 9; 13 needs 5 and 10.

1. This plan and the mockup, once approved.
2. **`start.ts` split** (`refactor:`), no change in behaviour or size.
3. **Gold figures** (`fix:`): `goldText` and every user-facing gold
   figure; tests that read "2000" now read "2,000".
4. **Ready-made orders** (`fix:`, item 294): the `preCreateItem` clear,
   with a test for adoption's case (an existing item untouched).
5. **The rooms and research.** `khorvaire-rooms.ts`; the Museum's Legend
   Lore research; the Agency's `watch` question, page and request; the
   entry's budget raised if this is the step that needs it.
6. **The Kundarak Vault.** Limits by level; the take while away.
7. **The Artificer's Forge.** The extra charge on rests at the bastion; the
   rest card line.
8. **The Construct Forge.** The table, the list dialog, prices and days,
   the places, the off-defence toggle; the queued Grove's price fix.
9. **Charms.** The new kinds, the 16 keys and specs, the Charm items rows.
10. **The Manifest Zone.** The plane mode, the veto, the charm at the
    Empower's end.
11. **The Museum.** The origins mode, Study and Stop, the day count, the
    charm at the long rest.
12. **The Dragonmark Outpost.** First a check in the test Foundry that a
    final-phase change raises `spell2.max`. The house mode and its renown,
    the slot after a long rest, House Favor and its veto.
13. **Travel.** The destination, the turn's mark and the event, the
    vetoes, settling, walls.
14. **Cards.** The about lines and state lines; the walls line. Screenshots
    dark and light, sent before going on.
15. **End to end.** `khorvaire-rooms.spec.ts` with a GM and a player, rooms
    made by hand, "Confirm event effects" off, the event table cleared,
    dice fixed:
    - the Construct Forge: an Animated Flying Sword picked (250 GP, 7
      days), built, defending, taken off defence; a missing pack's row
      disabled;
    - the Vault's limits at levels 9 and 13; a take while away;
    - a wand's extra charge after a long rest at the bastion, none away;
    - the Zone's plane, its charm, none twice; the Museum's study, the
      charm after the long rest, Study refused while held;
    - the Outpost's renown item with Renown on, the slot after a long rest
      and its removal after one elsewhere, the favor refused until renown
      rises;
    - the Agency's question and the GM's request; the Museum's topic;
    - a helm's Travel: the destination, one event at the turn's end, the
      Agency refused while travelling and settling after, walls ignored;
    - a ready-made order cleared when a Vault item is added.
16. **Wrap-up.**
    - The README (the rooms, bastions that travel, the limits).
    - Code and security reviews in parallel; fix CRITICAL and HIGH.
    - A fresh-clone check and the full end-to-end suite.
    - The manual check with the book enabled, with the owner's OK then.
    - This plan folded into PLAN.md (4.13, 8.13, decisions from 335) and
      deleted; CLAUDE.md's status brought up to date.
    - Then I ask before fast-forwarding `main`.

## 9. Choices to approve

| #   | Choice                   | Recommended                                                                                                                                             |
| --- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `start.ts` (3.1)         | Split into three files first, no change in behaviour                                                                                                    |
| 2   | "2000 gp" (3.2)          | Fixed in this branch, every gold figure, with dnd5e's number format                                                                                     |
| 3   | Ready-made orders (3.3)  | Cleared on the creating client when the room is added; older rooms keep the GM's Reset                                                                  |
| 4   | Charms and effects (6.1) | The module's own, with new charm kinds; the GM may pick the book's charm feats in the Charm items window                                                |
| 5   | Artificer's Forge (4.1)  | One more charge for the owner's magic items in rests at the bastion; sunrise recoveries not covered                                                     |
| 6   | Construct Forge (4.2)    | The module's list with days and cost; a creature room whose places grow; off defence as the Menagerie                                                   |
| 7   | Dragonmark Outpost (4.3) | The house picked once with +1 renown; the slot until the next long rest; House Favor refused until renown rises, with Renown on                         |
| 8   | Inquisitive Agency (4.4) | Whom asked when issued; the GM answers in the lore journal                                                                                              |
| 9   | Kundarak Vault (4.5)     | The Storehouse's limits pattern with the Vault's numbers; its goods taken while away                                                                    |
| 10  | Manifest Zone (4.7)      | The plane picked once (again after a move); its charm at the Empower's end, until used, never twice at once                                             |
| 11  | Museum (4.8)             | Legend Lore research; origins picked once; Study counted like meditation, the charm at the next long rest; not a tick in the rest dialog                |
| 12  | Bastions that travel (5) | Destination asked; one event as for Maintain, at the lock or the turn's end; the Agency and the Zone refuse while travelling and settle after; no walls |
| 13  | Size (7)                 | The entry to 372 kB, the chunks to 170 kB, when first needed; no new styles                                                                             |
