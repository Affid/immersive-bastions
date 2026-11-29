# M6 part 4: room crafts

Status: approved, 2026-11-29 (six choices answered, section 3; every
choice as recommended but the Garden's). Branch
`room-crafts`, on top of `main`. Folded into PLAN.md and deleted when the
branch is done.

## 1. Goal

Each crafting and harvesting room makes only what the 2024 DMG lets it
make, with less typing:

- **Tool lists for ordinary items:** the Smithy makes what Smith's Tools
  can make, the Laboratory what Alchemist's Supplies can make, the
  Workshop what its chosen artisan's tools can make.
- **The Workshop's tools:** six of eleven artisan's tools, nine when Vast,
  stored on the room.
- **The Garden's type:** decorative, food, herb or poison, stored on the
  room; dnd5e's Change order switches it when issued, and its 21 days keep
  the room busy.
- **Harvest limits:** a Garden harvests what its type gives, a Greenhouse
  a Potion of Healing (Greater) or one of four poisons, in the rules'
  numbers.
- **Fixed recipes:** the Laboratory's three poisons (half price, 7 days)
  and the other craft rooms' own items, at their own price and days.

Magic items keep today's rules (5.3, 8.5: level 9, Common or Uncommon, the
room's category). The "Crafting caps" setting still switches everything
off.

Out of scope: the Scriptorium's book replicas and paperwork, the
Sacristy's extra holy water dice, the Reliquary's talisman (not an item),
the decorative Garden's bouquets (not an item), the Greenhouse's daily
fruit, two orders at once in a Vast Garden, and tools no room uses
(Herbalism Kit, Poisoner's Kit and the like).

## 2. Facts (checked 2026-11-29 in copies of the packs and dnd5e 6.1.2)

Mechanics in our own words, numbers and names only; PLAN.md 4.11 and 5.3
have the rest.

| Question                  | Answer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The tools' "Craft:" lines | In `dnd5e.equipment24`'s tool items (SRD 5.2.1, CC-BY-4.0). 87 `@UUID` links across 17 tools, six into the legacy `dnd5e.items` pack (Portable Ram, Glass Bottle, Crossbow Bolt Case, Iron Pot, both lanterns). Some entries are plain text, not links: Smith's Tools "any Melee weapon except Club, Greatclub, Quarterstaff and Whip, Medium armor except Hide, Heavy armor"; Woodcarver's "Ranged weapons except Pistol, Musket and Sling", "Arcane Focus", "Druidic Focus"; Jeweler's "Arcane Focus, Holy Symbol"; Painter's "Druidic Focus, Holy Symbol"; Calligrapher's "Spell Scroll".                                                                                                            |
| Matching an item          | `system.identifier` is shared by dnd5e's, the Player's Handbook's and the DMG module's copies (`caltrops`, `rope`...). The legacy pack's identifiers differ (`lantern-hooded` against `hooded-lantern`), so they need aliases. Weapons carry `system.type.value` (`simpleM`, `martialM`, `simpleR`, `martialR`) and `baseItem` (`club`, `whip`, `pistol`...); armour `light`, `medium`, `heavy` and `baseItem` (`hide`). Foci: `CONFIG.DND5E.focusTypes` lists the arcane and druidic foci and holy symbols by uuid; their identifiers are `crystal`, `orb`, `rod`, `staff`, `wand`, `sprig-of-mistletoe`, `wooden-staff`, `yew-wand`, `amulet`, `emblem`, `reliquary`, plus the "(Varies)" gear items. |
| When the check runs       | The player's veto (`dnd5e.preActivityConsumption`) is synchronous, so it reads items with `fromUuidSync`; the GM's client checks again when it records the order (`gm-record.ts`, in the entry) and before each advance (`order-audit.ts`). A craft the limits refuse at recording is cleared from the room.                                                                                                                                                                                                                                                                                                                                                                                            |
| The Workshop (DMG module) | Roomy, 3 hirelings, can enlarge. Six of eleven artisan's tools "chosen when you added the Workshop": Carpenter's, Cobbler's, Glassblower's, Jeweler's, Leatherworker's, Mason's, Painter's, Potter's, Tinker's, Weaver's, Woodcarver's. Vast: three more tools. Nothing on the item stores them.                                                                                                                                                                                                                                                                                                                                                                                                        |
| The Garden (DMG module)   | Roomy, can't enlarge; the module's note says to add a second Garden instead. Type chosen when added; Change takes 21 days and blocks the room. Harvest, 7 days, free: decorative 10 Perfume or 10 Candles (or 10 bouquets, not an item); food 100 Rations; herb 10 Healer's Kits or 1 Potion of Healing; poison 2 Antitoxin or 1 Basic Poison. A Vast Garden is two gardens, each with its own type and harvest.                                                                                                                                                                                                                                                                                        |
| The Greenhouse            | Harvest, 7 days, free: 1 Potion of Healing (Greater), or 1 of Assassin's Blood, Malice, Pale Tincture, Truth Serum.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| The Laboratory            | Craft what Alchemist's Supplies can make (dnd5e's rules), or 1 of Burnt Othur Fumes, Essence of Ether, Torpor: 7 days, half the poison's price.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Other craft rooms         | Arcane Study: an Arcane Focus (free, 7 days) or a blank Book (10 gp, 7 days). Sanctuary: a Druidic Focus (wooden staff) or a Holy Symbol (free, 7 days). Sacristy: Holy Water (free, 7 days). Smithy: what Smith's Tools can make. Scriptorium: spell scrolls (already checked), book replicas and paperwork.                                                                                                                                                                                                                                                                                                                                                                                           |
| The items in dnd5e        | All in `equipment24`: `perfume`, `candle`, `rations`, `healers-kit`, `potion-of-healing`, `antitoxin`, `poison-basic`, `greater-potion-of-healing`, `assassins-blood`, `malice`, `pale-tincture`, `truth-serum`, `burnt-othur-fumes`, `essence-of-ether`, `torpor`, `holy-water`, `book`. The poisons have no rarity; the healing potions are magical (Common, Uncommon).                                                                                                                                                                                                                                                                                                                               |
| dnd5e's harvest order     | The dialog takes any item and any quantity (default 1) and saves them in `system.craft`; completion delivers exactly that. It costs nothing by the module's rules today.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| dnd5e's Change order      | Only Gardens have it (`dnd5eFacChange`), 21 days (`CONFIG.DND5E.facilities.orders.change.duration`); it stores `progress.order: "change"` and no type, and finishes with no effect.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| dnd5e's crafting price    | `getCraftCost`: a mundane item costs half its price and takes price / 10 days (Burnt Othur Fumes: 250 gp, 50 days; an Arcane Focus crystal: 5 gp, 1 day). The GM's client only raises days today; a guild assignment's rolled days are already set exactly.                                                                                                                                                                                                                                                                                                                                                                                                                                             |

## 3. Choices (answered by the owner, 2026-11-29)

Every choice as recommended except the Garden's (4).

1. **Where the tool lists come from:** a mapping in the code. Tool key to
   item identifiers, plus the few kind rules (melee weapons, armour kinds,
   ranged weapons, foci), from SRD 5.2.1 (CC-BY-4.0, credited in the
   README). The check stays synchronous and needs no loading at startup.
   About 3 kB in the entry. (Not chosen: reading dnd5e's tool items'
   links at startup.)
2. **An ordinary item no list knows** (homebrew, another module's item):
   the order waits for the GM. It is issued, and the GM's client holds it
   (a new hold reason, `unlisted`) with a card naming the item. Accept
   lets it run at dnd5e's price and remembers the item for rooms of that
   type (a hidden world setting), as the SRD has the GM assign a tool to
   unlisted items; Reset clears it. An item the lists give to another tool
   is always refused, naming the tools that can make it. (Not chosen:
   refused; allowed with a notice.)
3. **The Workshop's tools:** a mode on the Rooms tab, the Archive books'
   pattern. Six of the eleven (nine when Vast), picked once and then only
   added to; a GM changes them at any time. A Workshop with no tools
   picked refuses ordinary crafts, saying where to pick them. (Not chosen:
   once a turn; not stored.)
4. **The Garden's type:** set when the Change order is issued; the 21 days
   only keep the room busy. The type is picked once on the Rooms tab while
   the Garden has none. After that, dnd5e's Change order asks the new type
   when issued (the research note's pattern, the dialog in `outcome-ask`)
   and the owner's client writes it once the order is saved; queuing a
   Change in the week plan asks it too, and a run writes it when it
   replays the order. A Vast Garden has two types, and the order names
   which one changes. (Recommended was: kept in the order record and set
   by the GM's client when the 21 days end; not chosen either: a mode
   changed at any time.)
5. **Harvest limits:** the item checked, the quantity set by the rules.
   The item must be one the room's type gives (by identifier; the player's
   veto refuses others). The GM's client sets the quantity to the rules'
   number when it records the order, whatever was typed. A Vast Garden
   harvests from either type; with the same type twice, the number
   doubles. (Not chosen: a cap the player types under; any quantity.)
6. **Fixed recipes:** the rooms' own items at their own price and days.
   The Laboratory makes its tool's list or its three poisons (half price,
   7 days); the Arcane Study an Arcane Focus (free) or a Book (10 gp); the
   Sanctuary a wooden staff or a Holy Symbol (free); the Sacristy Holy
   Water (free); all in 7 days, set exactly by the GM's client as rolled
   guild days are. Their magic items keep dnd5e's price. (Not chosen: the
   poisons only; lists priced by dnd5e's rules.)

## 4. Decided by Claude (open to revision)

- An item counts as magical as today (`mgc` or a rarity) and then follows
  the category rules, never the tool lists. So the Herb Garden's Potion of
  Healing is a harvest item only, and the Smithy can't make a magic sword
  through Smith's Tools' "any Melee weapon".
- Matching, first hit wins: the GM's remembered items, the identifier
  (with aliases), the weapon or armour kind and base item, then the focus
  uuids from `CONFIG.DND5E.focusTypes` and the item's compendium source.
- A Garden with no type refuses harvest, saying where to pick it.
- The Garden's types live in a facility flag the owner writes, read with
  limits, the same trust as the room's other owner data (decision 94).
  Once a Garden has a type, only a GM or a saved Change order changes it.
- The checks run in the three places they already run (the player's veto,
  recording, the check before an advance), so a forged item or quantity
  never runs.
- New player dialogs go in `outcome-ask`, window code in the Bastion
  window chunk, GM-only work (Accept's memory) in `gm-services`. Rules the entry needs and the GM chunk also uses go in
  small files of their own (13, item 140).

## 5. Steps (one commit each)

1. `chore`: the chunk budget to 150 kB (the owner, 2026-11-29); this plan.
2. The rules, test first: the tool lists and aliases
   (`domain/tool-crafts.ts`); which tools make an item
   (`domain/craft-match.ts`); what each room may craft or harvest, the
   recipes' gold and days, and the harvest numbers
   (`domain/room-crafts.ts`); the Workshop's tools and the Garden's types
   read with limits (`domain/modes.ts`); the GM's remembered items
   (`domain/craft-allowed.ts`); the `unlisted` hold reason.
3. The checks: the item's identifier, kinds and source read in
   `candidate.ts`; the player's veto, recording and the check before an
   advance (`orders.ts`, `record-price.ts`, `gm-record.ts`,
   `order-audit.ts`); recipe prices and exact days (`order-cost.ts`); the
   harvest quantity set at recording.
4. Modes on the Rooms tab: the Workshop's tools and the Garden's type,
   with what the room can make on its card (`room-modes.ts`,
   `room-modes-view.ts`).
5. The Garden's change: asked when issued and when queued
   (`garden-ask.ts`, the dialog in `outcome-ask`), written once the order
   is saved, and by a run when it replays a queued Change.
6. Unlisted items: the hold, its card, Accept and its memory.
7. The language file, the README, an end-to-end spec
   (`tests/foundry/room-crafts.spec.ts`): a Smithy refusing Rope and taking
   Caltrops, a Workshop's tools, a harvest at the rules' number, a Garden
   change after 21 days, a Laboratory poison in 7 days.
8. Docs: fold this plan into PLAN.md and delete it; CLAUDE.md's status.

Then the usual: code and security reviews in parallel, fixes, a
fresh-clone check, and asking before fast-forwarding `main`.

## 6. Size

Estimated first: the entry 6 to 9 kB, to about 307 of 320 kB. Measured
after step 3: the entry grew 18.6 kB, to 318.7 kB (the new rule files
with their comments, since the bundle isn't minified, and the tool lists
now in use; no bundler split). The owner raised the entry budget to
340 kB (2026-11-30), as decisions 107 and 136 did. Still to come: the
Garden's ask wiring in the entry (2 to 4 kB), the modes in the Bastion
window chunk (2 to 4 kB), the Garden's dialog in `outcome-ask` (1 to
2 kB). The built file list is read after each step.
