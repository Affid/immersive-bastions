# Plan: the setting books' facilities, part 1 (`book-rooms`)

Status: approved by the owner on 2026-12-03 with the mockup "Immersive
Bastions: Book rooms (mockup)", each choice in section 8 as recommended.
Built on `book-rooms`, from `main`.

## 1. Goal

The rest of M7 (docs/PLAN.md 12) without Ravenloft: the special
facilities of _Forgotten Realms: Heroes of Faerûn_ and _Eberron: Forge of
the Artificer_. The owner bought both on 2026-12-03; they are installed
in the test Foundry (not enabled in the test world).

There are 18 rooms, and three parts (section 3). This plan details part
1:

- the module knows each book room for what it is;
- it stops applying a DMG room's rules to the three book rooms that
  borrow a DMG room type;
- the rooms get the book's staff, prices and days;
- the Facilities tab says what each room does.

Parts 2 and 3 get plans of their own.

## 2. Facts (read in the books' modules, dnd5e 6.1.2 and the module, 2026-12-03)

### 2.1 The books

- The owner's account owns 9 paid D&D modules. Of the setting books,
  _Adventures in Faerûn_ has no bastion rules (a page per region
  retelling the DMG's events, one renown reward). _Heroes of Faerûn_ and
  _Forge of the Artificer_ add facilities. Neither has a Bastion Events
  table, and neither registers anything with dnd5e's facility config:
  their scripts add tools, languages, a feat type and journal sheets.
- The 18 facility items. "Space" and "Hirelings" are the items' own
  numbers, which the books' descriptions contradict once (marked):

| Book    | Room                                   | dnd5e subtype | Order    | Level    | Space                | Hirelings      |
| ------- | -------------------------------------- | ------------- | -------- | -------- | -------------------- | -------------- |
| Faerûn  | Amethyst Dragon Den                    | none          | Empower  | 5        | Cramped (text: Vast) | none (text: 1) |
| Faerûn  | Cult of the Dragon Archive             | `arcaneStudy` | Research | 13       | Roomy, can grow      | 1              |
| Faerûn  | Emerald Enclave Grove                  | `menagerie`   | Recruit  | 9        | Vast                 | 2              |
| Faerûn  | Harper Hideout                         | none          | Empower  | 5        | Roomy                | 1              |
| Faerûn  | Lords' Alliance Noble Residence        | none          | Recruit  | 9        | Vast                 | 1              |
| Faerûn  | Order of the Gauntlet Tournament Field | none          | Empower  | 9        | Vast                 | 1              |
| Faerûn  | Red Wizard Necropolis                  | none          | Recruit  | 5        | Roomy, 8 defenders   | 1              |
| Faerûn  | Zhentarim Travel Station               | none          | Research | 5        | Vast                 | 2              |
| Eberron | Artificer's Forge                      | `workshop`    | Craft    | 13       | Roomy                | 2              |
| Eberron | Construct Forge                        | none          | Recruit  | 17       | Vast                 | 2              |
| Eberron | Dragonmark Outpost                     | none          | Empower  | 5        | Roomy                | 1              |
| Eberron | Inquisitive Agency                     | none          | Research | 13       | Roomy                | 1              |
| Eberron | Kundarak Vault                         | none          | Trade    | 9        | Cramped              | 1              |
| Eberron | Lyrandar, Navigator's and Orien Helms  | none          | Empower  | 13, 9, 9 | Cramped              | 1              |
| Eberron | Manifest Zone                          | none          | Empower  | 13       | Vast                 | 1              |
| Eberron | Museum                                 | none          | Research | 13       | Roomy, can grow      | 1 (Vast: 3)    |

- Every item has a dnd5e identifier: `harper-hideout`,
  `artificers-forge`, and so on.
- The books ship effects and items a later part can hand out by
  reference:
  - Harper Training's three skill proficiencies (set to 10,080 seconds,
    2.8 hours, where the book says 7 days);
  - Zhentarim Reconnaissance's Survival advantage;
  - the Dragonmark Outpost's level 2 slot;
  - 11 Manifest Charms and 5 Museum charms as feat items.
- The DMG's crafting rule for helpers: "Divide the time needed to create
  an item by the number of characters working on it."
- The Grove's 12 creatures are Plants, Fey and one Celestial (the
  Unicorn).
  - Nine are in dnd5e's SRD monsters. The Myconid Adult, the Myconid
    Sprout and the Pixie come from the Monster Manual.
  - dnd5e's Treant is Huge, where the book's table says Large.

### 2.2 dnd5e

- An Empower, Research or Recruit order ends with nothing but the
  progress reset and the turn's summary card. Craft and Trade are
  handled generically. So, without the module, the 15 rooms with their
  own rules do nothing by themselves.

### 2.3 The module today (an audit of `main`, and a screenshot)

- It tells rooms apart by `system.type.subtype` only, in a dozen tables
  (crafting limits, tool crafts, research rooms, rest rooms, recruits,
  the Menagerie, the slot table, the cards' lines).
- A room with no subtype gets:
  - hirelings up to its own count;
  - 0 GP for an Empower, Research or Recruit order;
  - nothing at the order's end;
  - no line on its card saying what it does.

  No code path throws.

- The three borrowed rooms get DMG rules that are wrong for them:
  - **Cult of the Dragon Archive** (Arcane Study): the Arcane Study's
    long-rest charm, and its card's lines ("makes Arcane Focus, Book").
    Its research asks no topic.
  - **Emerald Enclave Grove** (Menagerie):
    - the Menagerie's prices, 50 to 3,500 GP, where the book has none;
    - its limits: CR 3, up to Large, room for 4 Large where the Grove
      has 2 or one Huge;
    - no d2 roll on whether the creature accepts.
  - **Artificer's Forge** (Workshop):
    - only "implements" from level 9, where the book allows a Common or
      Uncommon magic item of any kind;
    - the Workshop's tool lists and its six tool slots;
    - the short-rest Heroic Inspiration;
    - accepted items shared with Workshops.
- The module checks no DMG prerequisites (faction, renown, focus), so
  not checking the books' is consistent.

### 2.4 Size

- The entry has 1.07 kB left of 350 kB. These rules run in it:
  - `caps.ts`, `room-crafts.ts` and `room-craft-check.ts`;
  - `rest-rooms.ts`;
  - `staff.ts`;
  - `record-price.ts`, `recruits.ts`, `recruit-pick.ts` and
    `creatures.ts`;
  - `research-ask.ts`.
- The research rooms' table is in a small chunk of its own (`research`);
  the cards' lines are in the Bastion window chunk.
- The schema migration (`migration.ts`, 4.3 kB in the entry) runs once,
  on the active GM's client at login, and only does anything for a world
  with schema 1 bastions.

## 3. Three parts

| Part | Branch            | What                                                                                                                                                                                                                                                                                                                                                                                           |
| ---- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `book-rooms`      | Both books. The module knows each room, the borrowed three get their own rules (Archive topics, the Grove's recruits, the Forge's crafts), staff, prices and days follow the book, each card says what the room does. This plan.                                                                                                                                                               |
| 2    | `faerun-rooms`    | Heroes of Faerûn's results: Psionic Defenses and Harper Training as timed effects (the book's own effects, 7 days); the Noble Residence's Inspiration after a long rest and its visiting noble; the Necropolis's undead defenders (4 an order, 8 at most, back after 14 days); Zhentarim Reconnaissance; the tournament's renown line; the knight's die off attack losses.                     |
| 3    | `khorvaire-rooms` | Forge of the Artificer's results: Construct Forge recruits (its list, days and gold, as defenders); the Museum's and Manifest Zone's charms (the book's own charm items, the treasure and the plane as room modes); the Dragonmark Outpost's slot after a long rest; Agency and Museum research topics; the Kundarak Vault's limits and profit by level; the helms' event roll as if Maintain. |

Part 1 first, so no table that owns these books gets a wrong DMG rule,
then the books in the order bought. Each part reuses what M4 and M6
built: research topics, timed effects, rest benefits, charms, recruit
pickers and room modes.

## 4. Decisions for part 1

### 4.1 Knowing a book's room

- **Recommended:** by dnd5e's identifier, as dnd5e itself links
  advancement and scale values. A room's kind is:
  - its identifier, when it has no subtype or is one of the three
    borrowed rooms (`cult-of-the-dragon-archive`,
    `emerald-enclave-grove`, `artificers-forge`);
  - otherwise its subtype, as today.

  Every table that reads a subtype reads the kind instead, through one
  helper (`domain/room-kind.ts`).

- The entry lists only the three borrowed identifiers. A room with no
  subtype is its identifier, and only the tables that know the books'
  identifiers act on it.
- Rejected: the source compendium id (`_stats.compendiumSource`). It is
  missing on items made by hand or copied between worlds.
- Accepted limit: a homebrew room with the same identifier counts as the
  book's. A GM can change the identifier.

### 4.2 The borrowed three get their own rules

| Room                       | Part 1                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cult of the Dragon Archive | Research asks a topic and writes the hidden page the GM answers, as at the Library (the book: lore as if by Legend Lore). No Arcane Study charm, card lines or crafting limits.                                                                                                                                                                                                                                                                                                                                                                    |
| Emerald Enclave Grove      | The recruit picker is dnd5e's Compendium Browser, locked to the Grove's creatures: Plants, Fey and Celestials, Tiny to Huge. The book's list of 12 is shown as a hint. The order is free and takes 7 days; at its end the GM's client rolls a d2, and on an odd number the creature declines (a line on the turn's card). Space is one Huge or two Large; four Small or Medium, or eight Tiny, fill a Large one's place, each counted by its own stat block's size. Creatures defend, and the owner can take one off defence, as at the Menagerie. |
| Artificer's Forge          | A Common or Uncommon magic item of any kind, nothing ordinary. No owner level, since the room is level 13, and no "the owner casts" reminder, since its hirelings have the spells. Half dnd5e's crafting days, rounded up: two hirelings, by the DMG's rule for helpers. No tool lists or modes, no short-rest Inspiration. An item a GM accepts here is remembered for the Forge alone.                                                                                                                                                           |

### 4.3 Staff, prices and days by the book, all 18

- **Hirelings.** The book's number where the item lacks it or contradicts
  it:
  - Amethyst Dragon Den: 1, where the item has none;
  - Museum: 3 once enlarged to Vast, through the slot table's rules rows,
    as the DMG's rooms on enlarge.

  The item's own space stays as the GM has it.

- **Orders.**
  - The Tournament Field's Empower costs 2,000 GP in prizes and takes 14
    days (7 for word to spread, 7 for the tournament).
  - The Noble Residence's Recruit takes 14 days (7 to arrive, 7 staying).
  - The others keep dnd5e's 7 days, with no gold. Recruits and trades
    priced per choice (Construct Forge, Kundarak Vault) come in part 3.
- A GM's own order keeps the typed numbers, as today.

### 4.4 What each card says

- A line under the room's name: the book's short name ("Heroes of
  Faerûn", "Forge of the Artificer").
- An about line in the module's own words:
  - for the borrowed three, what the module does now;
  - for the rest, the room's order and that its result is applied by
    hand.

  Parts 2 and 3 change these lines as they automate each room.

- The Grove shows its space ("Room for 2 Large or 1 Huge"). The Forge
  shows "Crafts Common and Uncommon magic items" in place of the
  Workshop's tools.

### 4.5 What ships

- Identifiers, numbers, the Grove's creature types and sizes, and its 12
  creature names for the hint. These are facts, as the DMG's prices and
  rows already are.
- No book text. The books' descriptions, effects and charm items stay in
  the books; parts 2 and 3 refer to them by id.
- Tests never need the books. Unit tests and specs make rooms by hand
  with the identifiers.

### 4.6 Room in the entry

- **Squeeze first, as the owner asked, and raise nothing.** The schema
  migration loads only when a bastion still has an old schema. The entry
  checks the version, about 0.2 kB, and imports `migration.ts` only
  then. That frees about 4 kB, measured in step 2.
- Part 1 adds about 2.5 kB to the entry:
  - the kind helper and the three identifiers;
  - the Forge's limits and halved days;
  - the Grove's picker, price and space;
  - the d2 at the end;
  - the books' staff and order numbers.

  After part 1 the entry should have about 2.5 kB left.

- The cards' lines go in the Bastion window chunk and the Archive's topic
  in the `research` chunk.
- Parts 2 and 3 will need more room. Their plans will name the next
  squeeze, such as the GM's week runs (about 12 kB, GM only) moving to a
  chunk, or ask you.

### 4.7 The test world

- **Recommended:** the books stay installed but not enabled in the test
  world. They open a changelog window at the GM's first login and
  redirect PHB and Monster Manual links, which could disturb the 136
  specs.
- The specs make rooms by hand.
- For the screenshots and one manual check with the real items, the
  books are enabled while checking and disabled after, with your OK at
  that point.

### 4.8 Known limits, accepted

- Renown isn't tracked: dnd5e has none. The Tournament Field's renown and
  the Dragonmark Outpost's favour are lines on the card, in parts 2 and 3.
- Prerequisites aren't checked, as for the DMG's rooms.
- Mobile bastions (Eberron) aren't modelled beyond the helms' event roll
  in part 3. Travel stays with the table.
- The Artificer's Forge's Charge Refreshment (+1 charge for magic items
  in the bastion) isn't planned. It would need watching every item's
  recharge.
- The books' data mistakes (the Amethyst Den's space, the Harper effect's
  duration) are worked around in the module, never written into the
  owner's items.

## 5. Code and size

| Part             | Where                                                                                                                                      | Size, estimated                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| The squeeze      | `foundry/start.ts`: check the schema, import `migration.ts` on demand                                                                      | Entry about -4 kB                  |
| Room kinds       | `domain/room-kind.ts`; the subtype reads in caps, room crafts, rest rooms, research, recruits, the Menagerie, the slot table go through it | Entry about 0.5 kB                 |
| The books' rooms | `domain/book-rooms.ts`: identifiers, book, hirelings, order gold and days; read by staff and pricing                                       | Entry about 0.6 kB                 |
| The Forge        | `caps.ts`, `room-crafts.ts`, the craft days                                                                                                | Entry about 0.4 kB                 |
| The Grove        | `domain/grove.ts` (sizes, space, the d2), `recruit-pick.ts`, `record-price.ts`, `creatures.ts`, `recruits.ts`                              | Entry about 1 kB                   |
| The Archive      | `domain/research.ts`                                                                                                                       | `research` chunk, under 0.1 kB     |
| Cards            | `facility-about.ts`, `bastion-rooms.ts`                                                                                                    | Bastion window chunk, about 1.5 kB |
| Strings          | About 30 in the language file                                                                                                              | Not in the budget                  |
| Styles           | The cards' existing lines and chips                                                                                                        | 0                                  |

## 6. Steps

One commit each, tests first, `pnpm verify` before each.

1. This plan and the mockup, once approved.
2. **The squeeze.** The migration loads on demand. Tests: it still runs
   for a schema 1 bastion and is never imported otherwise. Read the
   entry's size and the built file list.
3. **Room kinds and the books' numbers.**
   - `room-kind.ts` and `book-rooms.ts`; every subtype read goes through
     the kind.
   - Staff (Amethyst Den 1, Museum Vast 3).
   - Order gold and days (Tournament Field, Noble Residence).
   - Tests for each table: a book room no longer matches the DMG room it
     borrows.
4. **The borrowed three.**
   - The Archive's topic.
   - The Grove's picker, price, space, d2 and defenders.
   - The Forge's limits, halved days, no tools, no Inspiration.
5. **Cards.** The book line and about lines for all 18, the Grove's
   space, the Forge's line. Screenshots dark and light, sent before
   going on.
6. **End to end.** `book-rooms.spec.ts`, with a GM and a player and rooms
   made by hand. Settings as revert.spec.ts does: "Confirm event effects"
   off, the event table cleared, dice fixed.
   - The Grove's recruit, accepted on an even d2 and joining as a
     defender, declined on an odd one.
   - The Forge refusing a Rare item and an ordinary one, taking an
     Uncommon one in half the days.
   - The Archive asking a topic.
   - The Tournament Field's order charged 2,000 GP over 14 days.
7. **Wrap-up.**
   - The README.
   - Code and security reviews in parallel; fix CRITICAL and HIGH.
   - A fresh-clone check and the full end-to-end suite.
   - The manual check with the books enabled.
   - This plan folded into PLAN.md (a new 8.13, decisions from 277) and
     deleted; CLAUDE.md's status brought up to date.
   - Then I ask before fast-forwarding `main`.

## 7. Parts 2 and 3

Outlined in section 3. Each gets its own plan and mockup when part 1 is
in `main`, with the facts above.

## 8. Choices to approve

| #   | Choice                       | Recommended                                                                                                                       |
| --- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The split (3)                | Three parts: both books' recognition first, then Heroes of Faerûn, then Forge of the Artificer                                    |
| 2   | Knowing a room (4.1)         | dnd5e's identifier for rooms with no subtype and the three borrowed ones; the subtype otherwise                                   |
| 3   | The borrowed three (4.2)     | Their own rules now: Archive topics, the Grove's own recruits with a d2, the Forge's magic crafts                                 |
| 4   | The Grove's picker (4.2)     | Locked to Plants, Fey and Celestials, Tiny to Huge, the book's 12 shown as a hint; names not checked, so it works in any language |
| 5   | Staff, prices and days (4.3) | The book's numbers where the item lacks or contradicts them; the owner's items never changed                                      |
| 6   | Cards (4.4)                  | A book line and an about line per room, in the module's words                                                                     |
| 7   | Room in the entry (4.6)      | Squeeze: the migration loads on demand (about 4 kB); no budget raised                                                             |
| 8   | The test world (4.7)         | Books installed, not enabled; specs make rooms by hand; enabled only for the manual check, with your OK                           |
