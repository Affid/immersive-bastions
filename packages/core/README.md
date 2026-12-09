# Immersive Bastions

2024 DMG bastions for the dnd5e system (Foundry VTT v14, dnd5e 6.1), with
less bookkeeping and rooms on your own maps. The module builds on dnd5e's
own bastion: facilities, orders and bastion turns work as before, and the module
takes care of what dnd5e leaves to you.

It never generates art or maps, and it ships no DMG text. With the official
Dungeon Master's Guide module installed, it uses its facility items, its
Bastion Events table and its magic item tables (the Trophy Room's
trinkets come from its Common implements). Without it, the GM can make
the facility items in a few clicks: one for each facility dnd5e lists,
with the rules' numbers and no DMG text.

## Install

It needs Foundry VTT v14 (14.367 or later) and the dnd5e system 6.1. In
Foundry's setup screen, open Add-on Modules, press Install Module and
paste this manifest URL:

```
https://raw.githubusercontent.com/Affid/immersive-bastions/manifests/immersive-bastions/module.json
```

Foundry's Update button then finds new versions. Back up your world
before turning the module on for the first time.

## What it does

| Area                 | What happens                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Storage              | Each character with facilities gets a bastion actor: a purse and one container per facility, so goods stay at the bastion. It and the character's hirelings and defenders are filed in a folder of the character's own inside a "Bastions" folder; actors a GM filed elsewhere stay where they are. Players see it but change it only through the GM's client: Take on the Bastion window's Storage tab, or a drag from storage onto the character's sheet, moves it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Finished work        | Crafted and harvested items go into the facility's container, sale gold into the purse. dnd5e's bastion turn card marks them claimed. Interrupted deliveries resume when the GM logs in.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Costs                | dnd5e's order dialog lets anyone type a cost; the module charges what dnd5e's rules say (the item's craft cost, the size table, the livestock's worth) and fixes the card and the facility to match. The GM's client records it in the ledger and pays it at once from the owner's coins, then the bastion's purse, or the facility waits (and makes no progress) until it's paid from the order card. With "pay on completion", finished items stay locked until paid or forfeited. A GM's own typed numbers stand.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Checks               | Before each advance, the GM's client compares every running order with what it recorded. An order it never recorded, or one changed since (another item, size or deal), makes no progress until a GM accepts it at the rules' price or resets it, from a card only GMs see.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Paying while away    | An owner who is away pays from the bastion's purse only: their coins travel with them. Before leaving, they deposit coins into the purse from the Bastion window; back home, they can take them out again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Crafting limits      | Orders the DMG doesn't allow are refused: magic items above Uncommon, magic items before level 9, items from another facility's category, magic items in a Laboratory or Sanctuary, scrolls above level 3 or off the Cleric and Wizard lists. Ordinary items follow the tools' craft lists (SRD 5.2.1): a Smithy makes what Smith's Tools make, a Laboratory what Alchemist's Supplies make, a Workshop what its chosen tools make; another tool's item is refused, naming the tools that make it. An item no list knows (homebrew, another module's) waits for the GM, whose Accept lets it run and lets facilities of that type make it from then on.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Facility crafts      | The Laboratory's three poisons cost half their price and take 7 days; the Arcane Study makes an Arcane Focus (free) or a Book (10 gp), the Sanctuary a wooden staff or a Holy Symbol (free), the Sacristy Holy Water (free), each in 7 days. A Garden harvests what its type gives, a Greenhouse a Potion of Healing (Greater) or one of four poisons, and the GM's client sets the harvest to the rules' number (100 Rations, 10 Healer's Kits...). The Workshop's six tools (nine when Vast) and the Garden's type are picked on the facility's card; a Garden's Change order asks the new type, which counts at once while the facility is busy for 21 days.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Turns                | Each bastion turn is an Orders turn or a Maintain turn. Maintain bars other orders and rolls the Bastion Events table; an absent owner always maintains.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Changing orders      | An order stays open until a GM locks orders on the Turn Console (for everyone or one character) or it makes progress (a day in calendar mode, or the bastion turn's end); a run's orders lock as they are issued. While open, its owner cancels it with a full refund, the coins back where they came from, or changes it, from the facility's card or the Overview's next steps. Maintain stays open too: "Give orders instead" takes it back, and its Bastion Event is rolled when it locks. A GM cancels any order at any time, with a "Refund the cost" tick, and Unlock lets an owner change orders again. The order's card says "Cancelled", and so does the Ledger for one not paid yet.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Events               | Attacks, lost hirelings, visitors, refugees, guests and treasure wait for a GM's Apply or Dismiss (only GMs see them), then are applied for you. Events that need the owner's answer wait on their card and on the Bastion window's Overview: an Extraordinary Opportunity (pay 500 gp, and another event is rolled), a Request for Aid (tick the defenders to send), a Magical Discovery (an Uncommon potion, or a scroll of a level 2 or 3 spell, picked in dnd5e's Compendium Browser) and a criminal hireling's bribe. Left unanswered to the end of the next bastion turn they lapse, and an unpaid bribe shuts its facility for a bastion turn; a discovery waits. After an Empower order at a Meditation Chamber (Inner Peace), the next event is rolled twice and the owner picks one.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Research             | The Library, Archive, Trophy Room and Pub ask what to look into when their research order is issued or planned: a topic, the Trophy Room's trinket hunt, or a creature for the Pub's spies. When the order finishes, the question becomes a page in the character's lore journal, hidden from the players until the GM writes the answer and marks it answered; the player then gets a card with a link. The trinket hunt rolls a die: on an even roll a Common implement from the DMG's table goes into the Trophy Room's storage, or the GM picks one in dnd5e's Compendium Browser.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Gaming Hall          | Its trade order costs nothing and sells nothing. When it finishes, a d100 sets how many d6 the house wins, times ten in gold, into the bastion's purse.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Benefits             | The Training Area's trainer, the Pub's drinks on tap and the Archive's reference books are chosen on the facility's card (drinks once a bastion turn, books once). Pouring a drink, a finished training and Fortify Self become Active Effects on the characters, timed in hours or days so Foundry ends them: Bigby's Burden grows the drinker as Enlarge does, Kiss of the Spider Queen gives a climbing speed, Moonlight Serenade darkvision, Positive Reinforcement necrotic resistance; Skills Expert a skill and Weapon Expert a weapon's proficiency or mastery; Fortify Self advantage on two saves rolled on a d6. A new benefit replaces an older one of the same kind.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Rests                | A rest at the bastion (a box in dnd5e's rest dialogs, ticked when the owner is home) gives the owner each charm facility's charm after a long rest: Arcane Study (Identify), Sanctuary (Healing Word), Reliquary (Greater Restoration), Sanctum (Heal) and Observatory (Contact Other Plane), cast without a spell slot from dnd5e's own spells, for 7 days or until used. A short rest gives the Workshop's Heroic Inspiration and the Sacristy's spell slot (picked in the dialog), once per long rest. The Sanctum's and Demiplane's Empower give temporary hit points at long rests for 7 days; the Observatory's may give a charm the owner picks; the Theater's gives Theater dice. The GM can give other items as the charms.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Neglect              | An owner marked out of commission (dead, captured or lost) for as many bastion turns as their level gets warned, then the bastion is noted as abandoned.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Hirelings            | Special facilities get hireling actors up to their slots when built, named and owned like the character; a War Room starts with two lieutenants. A place freed later stays free for the owner to fill from the Staff tab (a facility built while no GM was online is staffed at the next login). A Barrack's recruit order adds up to four defenders, all entries for one shared "Bastion Defender" actor. Enlarging a facility raises its slots to the GM's slot table (the rules' numbers to begin with: a Vast Pub has four hirelings, a Vast Barrack 25 defenders) and hires for the new hireling slots.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Bastion tab          | dnd5e's Bastion tab shows the module's overview in place of dnd5e's facility lists. Until the first special facility, "Start your bastion" counts the facilities chosen and opens dnd5e's own picker. Then: the bastion turn and what waits, the purse, special facilities of those allowed, hirelings, defenders of their places (5 / 12), the next three steps with their buttons, and a tile per facility saying what the end of the bastion turn does to it, its trade and its defenders of their places; a tile opens the Bastion window at that facility. "How bastions work" opens the window's guide.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Bastion window       | One window per character, for its owners and the GM, opened from "Manage bastion" on dnd5e's Bastion tab: Overview (next steps, the bastion turn, Orders and Maintain, presence, the purse, Deposit, what needs attention), Facilities (how many of those allowed, choosing more through dnd5e's own picker, and a card per facility: its state, progress, the next bastion turn, its trade (goods of their limit and the price they sell at, creatures of their places, what a running Trade order buys or sells), hirelings and defenders as slots of their places, storage and orders, the GM's presets), Storage (coins, items), Plan (planned orders), Staff (the roster), Ledger (what is owed and paid), History (the last 20 bastion turns, newest first, and what each did) and Guide (bastions in short sections, in the module's own words, each ending with what the module does; a "?" beside each part of the window opens the matching section). Each facility's card says in a line what it is for.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Storage tab          | The Bastion window's Storage tab starts with the purse, in the character sheet's coin row, with a Deposit row and a Take row that moves coins back to the character (neither while the owner is away; the GM always can). Then a section per facility with something stored: each item with Take, which puts it in the character's inventory (a drag onto the sheet does the same), a container inside with Open. A Storehouse shows its goods, the general storage comes last (a Treasure, a Magical Discovery and a removed facility's goods wait there), and facilities with nothing stored share a line.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Roster               | Everyone in a character's bastion, facility by facility, on the Bastion window's Staff tab: move or swap hirelings between facilities (a list, or drag and drop), put a hireling with no facility into one, never over a facility's slots, and dismiss hirelings and defenders. A free hireling place can be filled: Hire makes a new hireling, Add an NPC lists the NPCs the user owns (every NPC for the GM), or an NPC is dragged there from the Actors directory or a compendium. An NPC added this way is linked as it is, keeps its ownership and is never deleted when dismissed; one from a compendium is copied in as the character's hireling. The GM can also "Hire for every free place" of a facility at once. It replaces dnd5e's combined defender list, which can remove the wrong defender.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Menagerie            | Its recruit order opens dnd5e's Compendium Browser on creatures of challenge rating 3 or less, Large or smaller, from every source it shows. The price follows the challenge rating; the creature joins when the order completes, as a defender. Space goes by size: four Large, and four Small or Medium share one Large's space. On the Staff tab the owner can take a creature off defence: it then neither counts nor dies in attacks.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| War Room             | Its recruit order adds a lieutenant (a copy of the Warrior Veteran, up to ten) or musters soldiers, on foot or mounted, into one army actor with a headcount. Each lieutenant takes a die off an attack.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Teleportation Circle | Its recruit order rolls 1d2 when it completes: on an even roll a caster visits for 14 days (counted down as bastion turns pass, and ended by an attack). The owner, at the bastion, asks from the Facilities tab for one Wizard spell up to level 4 (8 from level 17), picked in dnd5e's Compendium Browser from a compendium the owner can see but not change; the GM's client checks it, takes its costly components' price from the purse, then the owner's coins, and posts a card for the GM to play it out.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Guildhall            | The owner picks the guild once on the facility's card (the GM can change it). Each recruit order is one assignment: the Bakers' guild pays 500 gp into the purse, the Brewers' guild leaves 50 barrels of ale in the Guildhall's storage, and the others end with a card telling the GM what to decide. Adventurers' and Thieves' assignments take 1d6 + 1 days.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Upkeep               | An army eats 1 gp a day per guard and per horse, charged at every advance: from the bastion's purse first, then the owner's coins. What can't be paid waits on a card where the GM disbands the army or keeps it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Rooms on the map     | A scene region can be linked to a facility: the GM draws them from the Facilities tab, one facility after another, or links a region by hand. Its label shows what the room is doing, how far along, and what holds it up; clicking it opens the room's storage, or the room's card in the Bastion window when it has no storage yet.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Room presets         | For each state of a room (idle, working on an order, waiting for payment, finished work waiting, out of use, no hirelings, being built), the GM arranges the room on the map and captures it: which tiles, lights, sounds and drawings show, tiles' images and opacity, lights' brightness and colour, sounds' files and volume, doors open or shut. When the room's state changes, the GM's client shows that arrangement on every scene where the room is linked.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Turn Console         | The GM sees what the next bastion turn will do, before it happens: for each character, badges for the bastion turn's mode, presence, unpaid gold and what waits for the GM or the owner, then how the bastion turn ends, neglect and unpaid costs; for each facility, progress, completion and what it hands over, repairs and holds. A setup checklist (bastions on, turn length and calendar, where facilities come from, the events table, Confirm event effects, each with its fix) and "How to run a bastion turn" in three steps help a new GM; characters who could start a bastion are named.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Facility items       | Without the DMG module, the GM makes an item for each facility dnd5e lists, in a "Bastion facilities" compendium, with the rules' numbers, dnd5e's names and Foundry icons, so dnd5e's picker finds them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Setting books        | The facilities of Heroes of Faerûn and Forge of the Artificer are known by dnd5e's identifier, so none gets a DMG facility's rules. Each card names its book and says what the module does with it. The Cult of the Dragon Archive asks a research topic, answered as by Legend Lore. The Emerald Enclave Grove's recruit opens dnd5e's Compendium Browser on Plants, Fey and Celestials up to Huge, free; a d2 when it completes decides whether the creature comes, and it defends as a Menagerie's would; two Large or one Huge fill it. The Artificer's Forge crafts any Common or Uncommon magic item, nothing ordinary, in half dnd5e's days. The Tournament Field's Empower costs 2,000 gp over 14 days, the Noble Residence's Recruit takes 14 days; the Amethyst Dragon Den gets the hireling its item lacks, a Vast Museum three. Heroes of Faerûn's rooms give their results: the Amethyst Dragon Den psychic resistance for 7 days; the Harper Hideout a visiting Harper on an even d2, whose trainees each pick Deception, Investigation or Performance for 7 days; the Noble Residence Heroic Inspiration after a long rest, and a visiting noble on an even d2 whose news, asked when the order is issued, the GM answers in the lore journal; the Tournament Field's knight takes a die off attacks, and its tournament gives +1 renown (a dnd5e renown item when dnd5e's Renown is on); the Red Wizard Necropolis raises up to 4 undead defenders, 8 at most, each one destroyed coming back after 14 days; the Zhentarim Travel Station advantage on Survival for a journey, and a faster travel pace after a long rest. An attack sends a visiting Harper or noble away. Forge of the Artificer's other rooms' orders are kept and timed; their results are applied by hand for now. |
| Planned orders       | On the Bastion window's Plan tab, owners plan orders per facility through dnd5e's own order dialog, even while the facility is busy, and pick one order to repeat every week. Nothing is issued or paid yet: planned orders are for playing through several weeks at once. A Menagerie's creature or a War Room's troops are chosen when planned, counting the recruits ahead of them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Play through weeks   | The GM plays up to 60 bastion turns in a row from the Turn Console: facilities take their planned orders, owners without orders Maintain, deliveries and events happen each week, and each character gets one summary card. A preview shows the orders and any shortfall first; an order nobody can pay for stops the run and asks. A week that leaves an event waiting for an answer stops the run, and the GM answers it for the owner; an event held for the GM is decided in the run's dialog alone, and gets its card only if the run stops with it still waiting.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Undo last turn       | The GM undoes the last bastion turn from the Turn Console. A preview inside the window lists, per character, what will be put back (orders, storage, the purse, staff, the Bastion Event, the counts) and what changed since, which blocks that character; nothing changes until "Undo". Each bastion keeps a turn log of its last 20 turns, which the Bastion window's History tab shows.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Adoption             | On a world where dnd5e ran bastions before the module, the GM's first login holds the facilities whose orders the module never recorded and posts one card for the GMs. Its adoption wizard decides them all in one window: orders dnd5e marked paid stay paid, unpaid ones wait for payment at the rules' price, old unpaid order cards are let go or kept as debts, hirelings and defenders placed by hand become the module's (never deleted by it), and Gardens get their type.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

## How to use it

1. Switch on bastions in dnd5e's system settings, and give characters
   facilities as usual: the Bastion tab's "Start your bastion" steps
   open dnd5e's own picker. The GM needs to be online once, so the module can
   create each character's bastion actor. In a world without the DMG
   module, the GM first makes the facility items: "Facility items" in
   the module's settings, or "Make facility items" in the Turn Console's
   setup checklist, lists the 35 facilities dnd5e knows with their
   level, order, size and hirelings, all ticked. Make puts them in a
   world compendium, "Bastion facilities", which players can see, so
   dnd5e's picker finds them. Each has dnd5e's name, a Foundry icon and
   a line of the module's own; change them in dnd5e's item sheets
   afterwards. Running it again adds only the ones missing and never
   changes those already there.
2. Issue orders from the character sheet as usual. Costs, delivery and
   limits happen on their own; payments that wait show Pay buttons on the
   order card. The GM's client records and pays each order, so orders that
   cost something, paying, deposits, taking goods out of storage, Maintain
   and presence need a GM online; free orders don't.
3. On the character sheet's Bastion tab, "Manage bastion" opens the
   Bastion window. Its Overview tab shows the next steps, this bastion
   turn's mode with Orders and Maintain each explained, the owner's
   presence (the GM also marks out of commission, for an owner who is
   dead, captured or lost, and walls there), the bastion's purse with a
   Deposit form that moves coins from the character into it and a
   "Storage" button, and what needs attention. The Facilities tab counts
   the facilities of those allowed, with buttons that open dnd5e's own picker while a slot is
   free, and has a card per facility: its state, progress, the next
   bastion turn, its trade (a Storehouse's goods of their limit, a
   Stable's creatures, what a running Trade order buys or sells),
   hirelings and defenders as slots of their places ("Defenders: 5 of
   12"), storage and orders. The Storage tab starts with the purse, in
   the character sheet's coin row, with a Deposit row and a Take row
   that moves coins back to the character (neither while the owner is
   away; the GM always can). Below it a section per facility with
   something stored, each item with Take, which puts it in the
   character's inventory (a drag onto the character's sheet does the
   same), a Storehouse's goods, and the general storage last (a
   Treasure, a Magical Discovery and a removed facility's goods wait
   there); facilities with nothing stored share a line. A container
   inside a storage is listed with Open, not Take. The Ledger
   tab shows what the bastion owes and has paid, with Pay, Forfeit and,
   for the GM, Waive. The History tab lists the last 20 bastion turns,
   newest first: the mode, the days, the gold gained and spent, the
   Bastion Event, the orders completed and what was delivered; the
   Overview sums up the last one in a line with a History button. A
   player sees an event held for the GM only as waiting or decided, and
   only the GM sees whether the last turn can be undone. Payments are on
   the Ledger. In calendar mode orders finish at midnight as the days
   pass: a "This bastion turn so far" card at the top lists what the days
   finished, and the bastion turn's end moves those lines onto its own
   card. The Guide tab explains bastions in short
   sections; a "?" beside a part of the window opens the section about
   it. Its tabs work with the arrow keys, Home and End, and with screen
   readers.
4. To show rooms on a map, the GM draws them: on the Facilities tab,
   "Draw rooms on this scene" (in the slot bar, with how many facilities
   aren't drawn on the scene you view yet) or a card's "Draw on map"
   switches the canvas to the Regions layer's rectangle tool and shows
   a banner over the map, "Draw: Smithy (3 of 4)" with Skip and Stop.
   The next region you draw there, with any region tool, gets the
   facility's name and becomes its room; then the next facility follows.
   Stop, Esc or viewing another scene ends it, with a notice of what
   was drawn. A region is drawn on the level the map shows, and a
   facility drawn already can get another region (a room on two
   floors). Each card says where its facility is on the map. A region
   can also be linked by hand: open its configuration, and on its
   Appearance tab pick the facility under "Bastion room". A line below
   it says who sees the room's label: players never see a hidden
   region's, and see a region kept to some of the scene's levels only
   while their map shows one of them. Its "Presets"
   button opens the room's presets: arrange the room the way it should
   look in a state, then press Capture on that state's row. A capture
   takes the tiles, lights, sounds, doors and drawings inside the region
   on its levels, plus anything selected on the canvas (smoke over the
   roof, say). A state without a capture takes the next one along: a
   working order falls back to Working, then Idle; the others to Idle.
   Show previews a state; "Show the current state" puts the room back.
   What the GM changes by hand in a room stays when its state changes:
   a room changes only what its last preset set.
5. The Plan tab lists each facility that takes orders, with its planned
   orders. "Plan" opens dnd5e's order dialog and saves the choice instead
   of issuing it; arrows reorder the planned orders, and one order per
   facility can repeat every week.
6. Before a bastion turn, the GM opens the Bastion Turn Console from the
   "Bastions" button in the Actors directory, or from the button under
   dnd5e's turn button (or in its place when that button is off). Until
   the GM presses Done, a setup checklist sits at the top: each line says
   Ready, Check or To do, and its buttons open dnd5e's or Foundry's own
   window for the fix (or change the module's own setting). Done waits
   until no line is To do; the toolbar's Setup button shows the
   checklist again. "How to run a bastion turn" gives the three steps.
   Each character's row shows badges for what waits and opens to its
   facilities; characters level enough to start a bastion are named under
   the rows, each opening dnd5e's Bastion tab. The window follows changes
   as they happen; its "Advance the bastion turn" button runs dnd5e's own
   turn, confirmation and all.
   "Undo last turn" opens a preview inside the window: for each character
   whose last bastion turn can be looked at, what undoing it puts back,
   or, when something changed since (an item taken or used, an entry
   paid, a choice answered, a new order), what blocks it. Tick the
   characters to undo and press "Undo for ...": each bastion goes back to
   just before its last bastion turn ended, all or nothing, and its owners
   get a card. The clock never goes back: with dnd5e's calendar on, only
   the bastion turn's end is undone, not the days before it; what those
   days finished goes back to "This bastion turn so far". Chat cards
   and dnd5e's record of bastion turns stay. Only the last bastion turn
   can be undone, once.
7. "Play through weeks" in the console plays several bastion turns at once. Pick
   the weeks, each owner's availability for the whole run (from the
   Bastion window), and in manual mode whether the game clock moves too; in
   calendar mode it always does. The preview lists each owner's orders by
   week, their cost and what can pay. When an order can't be paid for, the
   run asks: try again after a deposit, issue it waiting for payment, skip
   it this week, remove it from the plan, or stop. Weeks played stay
   played, and each character's summary card covers them.
8. The Bastion window's Staff tab (also the Staff button under a
   character in the Turn Console) is the roster. Each hireling has a
   "Move to" list: facilities with a free slot, then swaps with the people
   of full facilities. Dragging a row onto a facility does the same. Lieutenants stay in the War Room.
   A hireling with no facility has a "Move to" list of the facilities
   with a free place, and its row drags onto one. Each free hireling
   place is a row with Hire (a new hireling, made by the GM's client) and
   Add an NPC (a list of the NPCs you own); you can also drag an NPC onto
   the facility from the Actors directory or a compendium. Your own NPC
   goes in as it is and is never deleted when dismissed; a compendium's
   is copied into the world first. None of it works while the owner is
   away and out of touch or out of commission, and it needs a GM online.
   Dismissing asks first; a player's dismissal needs a GM online, whose
   client deletes the module's own hirelings (an NPC you added stays).
   The GM can also change an army's headcount.
9. Recruiting in a Menagerie opens dnd5e's Compendium Browser; pick a
   creature, then confirm its price. Recruiting in a War Room asks for a
   lieutenant or soldiers, and how many. Planning either on the Plan tab
   asks the same, counting the recruit under way and those planned before
   it: two lieutenants can plan a third, then the 300 soldiers the three
   will muster. When a run reaches a recruit that can't be had any more
   (no space left, ten lieutenants, an army already, the creature gone),
   it stops and asks, as for an order nobody can pay for. On the Staff
   tab, the shield next to a Menagerie creature takes it off defence, or
   puts it back. The rules have nothing for an army leaving on campaign,
   and the module adds nothing: while it is away it stays on the Staff
   tab and its upkeep goes on, as the rules charge it every day. The GM
   changes the headcount for its losses, adds the gold back to the purse
   when someone else feeds it, and disbands it if it doesn't come back.
10. When the GM moves the clock a bastion turn or more outside a run, the module
    offers to play the missed weeks: the run window opens with them filled
    in. In manual mode they play as usual without moving the clock again;
    in calendar mode, where dnd5e moved the facilities along already, they
    play only the ends of the bastion turns (Maintain, events, neglect). Close the window to
    skip them.
11. The GM edits the slot table from the "Slot table" button in the
    module's settings: one row per facility type, the hireling and defender
    slots it gets at Roomy and Vast. An empty cell ("same") keeps the
    facility's own count; a note names the six facilities the rules give
    more slots when enlarged, which is why the other rows start empty.
    Saving checks the numbers (hirelings 0 to 12, defenders 0 to 25);
    "Reset to the rules" puts the rules' numbers back. Slots only ever
    rise, when a facility grows; facilities enlarged before keep their
    counts.
12. When a Teleportation Circle's caster visits, its card on the Facilities tab
    shows the days left and "Ask for a spell". The owner can ask only while
    at the bastion; the GM always can.
13. A Guildhall's card on the Facilities tab asks for the guild before its first
    recruit order; a recruit without one is refused.
14. An event that needs an answer shows its buttons on its card and under
    "Events waiting for an answer" on the Overview, for the owner and the
    GM: Pay or Decline an opportunity or a bribe; Send defenders (tick
    each one) or Decline a request for aid; pick a potion or a spell
    scroll for a discovery; take one of Inner Peace's two events. Answers
    and payments go through the GM's client. An owner who is away and out
    of touch, or out of commission, can't answer; the GM answers for them.
    Left unanswered to the end of the next bastion turn, an opportunity or
    a request for aid is declined, a bribe goes unpaid (the hireling is
    arrested, and a facility left without hirelings can't be used next
    bastion turn),
    and Inner Peace takes its first roll; a discovery waits until picked.
    The Turn Console counts each character's waiting events. In "Play
    through weeks", a week that leaves one stops the run: the GM answers
    for the owner, leaves a discovery to them, or stops the run.
    An Attack, Lost Hirelings, Friendly Visitors, Refugees, a Guest or
    Treasure waits for a GM while "Confirm event effects" is on (the
    default), whichever way it came (a Maintain, a bastion turn's end, a run, the
    reroll after an opportunity, Inner Peace's pick). Its card goes to the
    GMs only, and so does the Bastion Events table's draw. A GM presses
    Apply (its dice are rolled then, and its usual card posts for
    everyone) or Dismiss (nothing happens), on the card, under "Events
    waiting for an answer" on the Overview, or in the Turn Console, which
    lists each character's held events and has "Apply all". One left until
    the end of the next bastion turn applies, and the lapse card says so.
    A run stops for one and asks in its own dialog: Apply, Dismiss or stop
    the run. Its card for the GMs comes only if the run stops with it still
    waiting, so it is never asked in two places at once.
15. Research at a Library, Archive, Trophy Room or Pub asks first: type
    the topic (the Trophy Room can hunt for a trinket instead; the Pub's
    spies can look for a creature you name). Planning research on the Plan
    tab asks the same, and the run uses it. When the order finishes, the
    Overview shows the question under "Waiting for the GM". The GM sees it
    under "For the GM" on the Overview, on the Turn Console and on its
    card: "Write" opens the question's page in the character's lore
    journal (in the "Bastion lore" folder), "Answered" shows the page to
    the character's owners and sends them a card with a link, and "Drop"
    sets it aside, hidden. A trinket for the GM to pick has "Pick" (dnd5e's
    Compendium Browser, Common items) and "Nothing found".
16. On the Facilities tab, a Training Area's card picks its trainer, a Pub's
    its drinks on tap (one, two when Vast; the owner can change them once
    per bastion turn) and an Archive's its reference books (picked once;
    the GM can change them). "Pour" next to a drink asks who drinks among
    the player characters; the owner must be at the bastion. When a
    Training Area's Empower order finishes, its card and the Overview ask
    "Who trained?": tick the characters, with a skill or a weapon for
    Skills or Weapon Expert, before the end of the next bastion turn. The
    trainer counts as it was when the order was issued. A Meditation
    Chamber's card has "Meditate" for Fortify Self: after 7 days at the
    bastion its owner gets advantage on two saves for 7 days; being away
    when the days are counted loses it, and "Stop" ends it early.
17. Rest as usual with dnd5e. An owner whose bastion has a facility that gives
    something on rests sees a "Bastion" part in the rest dialog: "Rested
    at the bastion" (untick it for a rest elsewhere) and, on a short rest
    with a Sacristy, the spell level to get back. The GM's client gives
    what the facilities allow and posts a card; charms are features on the
    character, gone once used or after 7 days. A Sanctum's card on the
    Facilities tab names whom its Fortifying Rites are for when its Empower is
    issued. When an Observatory's Empower finds a charm, or a Theater's
    rehearsals end, its card and the Overview have a button: pick the
    charm and who gets it, or tick who contributed and type how many
    Performance checks succeeded (the table rolls them). A Theater die is
    a feature with one use that rolls the die. The GM picks other items
    for the charms in "Charm items" in the module's settings: drop an item
    on a row, or paste its UUID.
18. On the Facilities tab, a Workshop's card picks its artisan's tools (six,
    nine when Vast) and a Garden's card its type (two when Vast), each
    once; the GM can change them. Each craft or harvest facility's card says
    what it makes. A Garden's Change order asks which garden turns into
    which type. Craft and harvest as usual with dnd5e's order dialog: an
    item the facility can't make is refused with the reason, and a harvest's
    quantity is set to the rules' number when the GM's client records it.
19. Installing on a running campaign: at the GM's first login, every
    order dnd5e started without the module that costs something is held
    (it makes no progress), and one card tells the GMs. Its "Open the
    adoption wizard" button (also "Adoption wizard" in the module's
    settings and "Adoption" in the Turn Console) lists, per character,
    the held facilities, dnd5e's unpaid order cards of orders that
    finished, hirelings and defenders placed by hand, and Gardens without
    a type. Each list starts on
    what the rules suggest: "Paid already" when dnd5e's card says paid
    (a paid ledger entry at its number; no coins move), "Owner pays" (the
    rules' price, waiting for payment) otherwise, "Let it go" for old
    cards, "Link" for those that were already in the slots when the
    module met the bastion ("Leave" for any placed later), and the Garden
    type its harvest belongs to. An NPC that another player can see
    isn't offered for linking, and dnd5e's cards count only when a GM or
    one of the character's owners wrote them.
    Apply does what the lists say; anything left on "Decide later" or
    "Leave" stays for another time, and the wizard can be opened again.
    Items players already claimed from dnd5e's turn cards stay with
    their characters: nothing marks them as the bastion's, so the module
    can't tell them from bought ones. Drop the ones that belong in
    storage into a facility's container yourself.

For macros, `game.modules.get("immersive-bastions").api.bastion` offers
`maintain(characterUuid)`, `setPresence(characterUuid, presence)`,
`rollEvent(characterUuid)` (GM), `rooms(sceneUuid)`, `console()` (GM,
opens the Turn Console), `presets(regionUuid)` (GM, opens a room's
presets), `open(characterUuid, tab)` (owner or GM, opens the Bastion
window, on "overview", "facilities", "storage", "plan", "staff", "ledger", "history" or "guide" if
named; "rooms" still opens Facilities) and
`roster(characterUuid)` (owner or GM, opens its Staff tab),
`slotTable()` (GM, opens the slot table), `charmItems()` (GM, opens
the charm items), `facilityItems()` (GM, opens the facility items),
`adopt()` (GM, opens the adoption wizard) and
`revert(characterUuid)` (GM, undoes the character's last bastion turn
with no preview; it answers "reverted", "changed" when something changed
since, or why not, such as "busy" during a run or "missing" with nothing
to undo).

## Settings

| Setting                                         | Default         | What it does                                                                                                 |
| ----------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------ |
| When order costs are paid                       | When issued     | Or when the order completes (items only), or the GM decides each time.                                       |
| Where finished work goes                        | Bastion storage | Or the owner's inventory, or dnd5e's chat card only.                                                         |
| Crafting limits                                 | On              | The DMG's limits on what hirelings craft.                                                                    |
| Maintain when no orders were given              | On              | A bastion turn that ends without orders counts as Maintain.                                                  |
| Roll an event for that Maintain                 | On              | Off rolls only when the owner chose Maintain or was away.                                                    |
| Players can change orders until a GM locks them | On              | Owners cancel and change open orders and take Maintain back; off, Maintain asks first and only a GM cancels. |
| Neglect                                         | On              | Warnings and abandonment for owners out of commission.                                                       |
| While away, pay only from the bastion's purse   | On              | Away owners pay from the purse only, even when in touch by magic, and can't deposit.                         |
| Confirm event effects                           | On              | Events that change the bastion wait for a GM's Apply or Dismiss; off, they apply at once.                    |
| Bastion Events table                            | The DMG's       | Empty rolls a plain d100 with the module's own short texts.                                                  |
| Rooms on the map                                | GM and owners   | Who sees the room labels.                                                                                    |
| Apply room presets automatically                | On              | Rooms on the map take their state's preset on their own; off, only when the GM shows one.                    |
| Slot table (a button)                           | The rules'      | The slots a facility gets when it is enlarged to Roomy or Vast.                                              |
| Charm items (a button)                          | The module's    | The item given as each charm; another module's or your own instead of the built-in one.                      |
| Adoption wizard (a button)                      | Nothing         | Opens the adoption wizard, for bastions dnd5e ran before the module.                                         |
| Facility items (a button)                       | Nothing         | Makes facility items for worlds without the DMG module.                                                      |

## Known limits

- Undo last turn compares the bastion before and after each bastion turn.
  Whatever else is written in the seconds the turn takes to settle (a
  player's payment, the hiring for a facility just added) counts as part
  of that turn and is undone with it. A turn that was too big to record
  (over 64,000 characters of changes), whose deliveries hadn't finished
  in 30 seconds, or during which something else was deleted can't be
  undone; the preview says which.
- An undo leaves a RollTable's drawn results, folders, the lore journal
  and storage containers the turn made, and events rolled at Maintain
  during the turn; a run's planned orders, presence and the clock stay
  as the run left them.

- A player owns their character and its facilities, so they can still
  edit their own coins and a facility's progress, as without the module.
  What the module keeps (the purse, storage, ledger and what it will
  deliver) only the GM's client writes.
- Harvest orders take any item and quantity typed in dnd5e's dialog.
- A sale's gold comes from the facility's livestock and stock, which its
  owner can edit (dnd5e's sheet lets owners add livestock). Sale prices
  are capped at the listed creatures' worth, and dnd5e caps goods sales at
  the stock, but the module doesn't track where livestock and stock came
  from.
- When the GM's client doesn't answer in time, a Deposit or a Take may
  still go through; look before trying again.
- "Fully Stock" has no price rule in dnd5e: the player's number is
  recorded and the order waits for a GM to pay or waive it.
- A run's preview, and its stop for an order nobody can pay for, use the
  numbers saved in the planned orders; the GM's client then charges the rules'
  price.
- Containers stay in storage (take what's inside), and players can't put
  items into storage themselves yet; the GM can.
- A GM who edits a running order by hand gets the same hold card as a
  changed order; Accept, then Waive the entry if it shouldn't cost.
- A GM logged in twice (two browsers, or two tabs on a table served over
  plain http) can answer one request twice.
- Moving and dismissing hirelings and defenders run on the owner's client: they change only
  the owner's own facilities. A player's dismissal only marks the actor;
  the GM's client deletes it, and only the module's own hirelings and
  defenders of a character that player owns.
- "Play through weeks" doesn't show upkeep in its preview.
- A planned recruit is chosen counting the recruits ahead of it. Moving or
  removing one of those, or skipping it in a run, leaves the choices
  after it as they were: the run checks each when it comes, and stops for
  one that can't be had.
- Room presets change how things look, never where they are, and leave
  tokens alone. A placeable moved out of a room after a capture still
  follows it until the next capture. Copying presets between different
  rooms isn't built; a duplicated scene keeps its rooms' presets.
- The module keeps its preset changes out of the GM's undo (Ctrl+Z)
  with an option Foundry uses itself but doesn't document.
- Each window (the Bastion window, the Turn Console, "Play through weeks"
  and room presets) loads its own file the first time it opens. If that
  file can't load, for example because the module was updated while the
  page was open, a notification asks you to reload the page; the next
  open tries again.
- A creature taken off defence still takes Menagerie space. dnd5e's own
  attack, reachable only from a macro, still counts every defender slot.
- A spell's component price comes from its cost field, or else from the
  first gold amount in its components text; dnd5e's 2024 spells mostly
  give it only in the text. The confirmation shows the price first, and
  the GM can waive the ledger entry.
- The Guildhall's guild and a creature's defence setting are flags the
  owner could edit by hand, as is a facility's type. The guild counts as the GM's client recorded
  it when the order was issued.
- Trophies, captured beasts, walls, vessels and stolen objects from guild
  assignments stay with the GM, as does a Bakers' favour instead of coin.
- The GM's client loads a small file of GM-only work when it starts;
  players never fetch it.
- Bastion Events run from the GM's small file of GM-only work. If it
  can't load (the module was updated with the page open), the GM's
  client can't roll events until the page is reloaded; the error shows
  in the console.
- A spell scroll from a Magical Discovery is made by dnd5e from the
  compendium spell; whoever uses it must be able to see that spell's
  compendium.
- `rollEvent` from a macro rolls even when this bastion turn's event was rolled.
- Research used without dnd5e's dialog (from a macro or another module)
  asks nothing; it waits for the GM with no topic.
- A research topic is a flag on the facility, which its owner can edit;
  the GM's client keeps the copy it recorded with the order, and it only
  ever reaches the owner's own lore journal and the GM's list.
- The lore journal's readers are the character's owners. Owners added
  later can read it once the GM marks an answer; someone who stops owning
  the character keeps reading it until the GM changes the journal's
  ownership.
- A facility's type is its owner's to edit, so a room made into a Gaming
  Hall wins as a real one does, and one made into a Trophy Room hunts for
  trinkets, as a Guildhall made by hand collects a guild's payouts. A trade
  the GM's client recorded with a cost or a deal wins nothing.
- Benefits are Active Effects that end when a GM's client sees the time
  pass; in combat an ended one stays, inactive, until the combat ends.
- Battle Expert, Unarmed Combat Expert, Sterner Stuff and the Archive's
  books are described on the effect or the card, not automated: dnd5e has
  no way to apply them on its own.
- Drinks and training go only to player characters (the GM: any
  character). A Pub pours as many pints as asked but no more different
  drinks in a turn than it has on tap. Training another player's character
  doesn't replace a training benefit it already has; only its owners or
  the GM can.
- The module can't tell who trained 8 hours a day, nor where the owner
  meditates: the owner says who trained, and being at the bastion stands
  for staying in the chamber. Bigby's Burden grows the token, as dnd5e
  does for Enlarge.
- Rest benefits need a GM online: with none, the player is told and the
  GM gives them by hand. A rest without dnd5e's dialog (a macro, an
  automatic rest) follows the owner's presence. Resting at the bastion
  counts as resting in the Workshop, Observatory or Demiplane.
- Charms and Theater dice are items the character owns, so their player
  can delete or edit them; a spent one is removed a few seconds after its
  last use, and a room's charm when a GM's client sees its 7 days pass.
- The Theater's checks are typed by the owner or the GM, not rolled by
  the module, and who stayed for the whole production isn't checked. The
  Sanctum's beneficiary, like the trainer, counts as it was when the
  Empower order was issued.
- The tools' craft lists are the module's own copy of SRD 5.2.1's, by
  item identifier and kind; a GM's Accept on an unlisted item is kept in
  a hidden world setting with no window to edit it yet. The Scriptorium's
  book replicas and paperwork, the Sacristy's extra holy water dice, the
  Reliquary's talisman and the decorative Garden's bouquets (not items)
  aren't checked or made; a Vast Garden's two harvests are one order, as
  dnd5e runs one order per room. A Garden's Change issued by a macro
  (without dnd5e's dialog) changes no type.
- A held event's name is in the bastion actor's flags, which its owner
  can read, and a whispered card's data reaches every client: hiding it
  until a GM applies it keeps it off the cards and windows, not secret.
  A held event can't be rerolled or swapped for another; Dismiss it and
  roll with `rollEvent` instead. A bastion with 20 events waiting for an
  answer or a GM applies a new one at once. After Apply or Dismiss, the
  GMs' card loses its buttons but keeps its "waiting" line. If applying
  fails part way, the event is no longer held and the GM is told to
  finish it by hand. An event held during a run gets its card when the
  run ends; if the GM's page is closed or reloaded before that, it gets
  none, but it still waits on the Overview and in the Turn Console.
- The adoption wizard's "Paid already" starts from dnd5e's order card,
  which its player wrote and could mark paid without paying (dnd5e's
  "Mark as paid" allows it). Check the number before applying. A debt
  kept from an old card is an open order entry: that room waits for it
  to be paid before it takes or runs another order. A linked actor
  gets its old ownership back when the module lets it go.
- The History tab names a turn's Bastion Event, including one rolled at
  Maintain, but turns logged before this version miss events rolled at
  Maintain. Calendar-mode turns logged before this version list only
  what the turn's end did, without the orders finished as the days
  passed. Gold a player deposits in the seconds while a day's
  deliveries settle counts as gold that day gained. An undone turn
  leaves no card; the turn played again takes its number.
- Made facility items carry the rules' numbers (level, order, size,
  hirelings, defenders, a Storehouse's or Stable's stock) but no rules
  text: a line says what each facility is for, and the DMG has the
  rest. Their names are dnd5e's in the GM's language when they were
  made. dnd5e's picker shows the world's name as their source, not the
  compendium's. The maker knows a facility by its type, so it never
  makes a second Smithy, even one renamed by hand. Two GMs pressing
  Make at the same moment (or one GM in two browser tabs) can make a
  facility twice; delete the extra one in the compendium.
- The setting books' rooms are known by dnd5e's identifier: a homebrew
  facility given one of theirs (say `museum`) counts as the book's.
  Forge of the Artificer's results (charms, research, the helms'
  journeys) are applied by hand for now. Prerequisites (faction,
  renown, a spellcasting focus) aren't checked, as for the DMG's
  facilities. Renown is dnd5e's own: with dnd5e's Renown setting on, the
  Tournament Field's tournament gives a renown item for the faction
  `order-of-the-gauntlet`, the identifier dnd5e makes from a faction
  actor named "Order of the Gauntlet"; a faction actor with another
  identifier doesn't collect it. The module's effects are its own, not
  the book's: Reconnaissance gives advantage on every Survival check,
  not only to forage or navigate, and has no end, so delete it when the
  journey ends. The book's own Harper Hideout and Travel Station items
  keep their activities (Train, Reconnaissance), which the module never
  uses: using one by hand adds the book's effect beside the module's.
  The Station's travel pace and the noble's news stay
  with the table and the GM. Only the module's own undead defenders
  come back; one placed by hand doesn't. An attack rolled at the end of
  the noble's last bastion turn comes after the noble's d2, so it
  doesn't send them away. The Grove's picker takes any
  Plant, Fey or Celestial up to Huge; its card lists the book's twelve
  but doesn't check the name, so it works in any language. The
  Artificer's Forge's extra charge for magic items in the bastion isn't
  applied. Forge of the Artificer's Kundarak Vault and Manifest Zone
  items come with an order already set, so they show as working when
  added, and the GM resets that order from the card before the next
  bastion turn.
- Not yet: an entry point from Tidy 5e's sheets.

## Credits

The tools' craft lists are mechanics from the System Reference Document:
this work includes material from the System Reference Document 5.2.1
("SRD 5.2.1") by Wizards of the Coast LLC, available at
https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the
Creative Commons Attribution 4.0 International License, available at
https://creativecommons.org/licenses/by/4.0/legalcode.

## Inside this package

`src/domain` holds the rules, free of Foundry; `src/foundry` connects them to
Foundry and dnd5e. The windows load on demand: `src/index.ts` loads each
with `import()`, so its code sits in a file of its own next to the entry
(`<name>-<hash>.js`), counted against its own budget. GM-only work (the
slot table on enlarge, the Teleportation Circle, the Guildhall and the
Bastion Events, the outcomes of research, the Gaming Hall and training,
the benefits' effects and Fortify Self, the GM's research buttons, the
rests' charms, dice and rites, and the Heroes of Faerûn rooms' results)
sits in `gm-services`, which only a GM's client loads. The dialogs of
event choices sit in `event-ask`, and the research question (and the noble's), the drinker,
the trainees, the Observatory's charm, the Theater's contributors and
the Garden's Change in `outcome-ask`, which a player's client loads on first use; the charm
items window is a chunk of its own, like the slot table;
the research list is a small file the Bastion window, the Turn Console
and `gm-services` share, and dnd5e's facility slots with the next steps
a small `next-steps` file the sheet's Bastion tab, the Bastion window and
the Turn Console share. The turn log and its undo sit in
`turn-log-chunk`, which `gm-services` loads when a bastion turn (or, in
calendar mode, a day) first ends or the console looks for one to undo;
what the days finish waits on the bastion actor in a `turnDays` flag
until the bastion turn's end takes it in. The History tab reads the
log through a small `turn-log-read` file it shares with that chunk,
without the undo. The schema migration sits in a `migration` chunk the
active GM's client loads only when a bastion still has an old schema.
Every rule keyed by facility reads its kind (`room-kind.ts`): dnd5e's
subtype, or the identifier of a setting book's room; the books' rooms
and their books sit in the Bastion window's chunk, the Grove's d2 in
`gm-services`. Design notes and
decisions are in `docs/PLAN.md` at the repository root.
