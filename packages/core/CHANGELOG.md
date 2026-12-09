# @immersive-bastions/core

## 0.2.0

### Minor Changes

- 447b617: The GM draws a bastion's rooms on a map without opening each region's settings. On the Bastion window's Facilities tab, "Draw rooms on this scene" in the slot bar says how many facilities aren't drawn on the scene being viewed yet, and each facility's card says where it is on the map and has "Draw on map" (a facility drawn already can get another region, a room on two floors). Either switches the canvas to the Regions layer's rectangle tool and shows a banner over the map, "Draw: Smithy (3 of 4)" with Skip and Stop: the next region the GM draws there, with any region tool, gets the facility's name and becomes its room, and the next facility follows. Stop, Esc or viewing another scene ends it, with a notice of the rooms drawn and the facilities skipped. A region drawn this way is on the level the map shows, as Foundry draws regions; the banner names that level when the scene has several.
- 7303eb0: Players change their orders until a GM locks them (a new setting, on by default). An order stays open until a GM's "Lock orders" on the Turn Console (for everyone, or one character from its row) or until it makes progress (a day in calendar mode, or the bastion turn's end); a run's orders lock as they are issued. While it is open, its owner cancels it from the facility's card or the Overview's next steps, with a full refund to the coins and purse it came from, or changes it (cancel, then dnd5e's order choice). Maintain stays open too: "Give orders instead" takes it back, and its Bastion Event is rolled when it locks. A GM cancels any order at any time, with a "Refund the cost" tick that starts off once the order has made progress, and "Unlock" lets an owner change orders again. The order's chat card says who cancelled it and what went back; an order not paid yet shows "Cancelled" on the Ledger. With the setting off, Maintain asks before it is issued, since its event is rolled at once, and only a GM cancels orders.
- e6b22ad: The Bastion window has a Storage tab after Facilities. It starts with the purse, in the character sheet's coin row: a Deposit row moves coins from the character into it and a Take row moves them back, through the GM's client (neither while the owner is away; the GM always can). Below it, a section per facility with something stored, with the item count, Open for the container's sheet and a row per item with Take, which puts it in the character's inventory; an item can also be dragged onto the character's sheet. A Storehouse shows its goods, the general storage comes last, and facilities with nothing stored share a line. The Overview's "General storage" button becomes "Storage" and opens the tab, the guide has a Storage section that a "?" beside the purse opens, and `api.bastion.open(uuid, "storage")` opens the tab.

### Patch Changes

- abab516: Two requests to take the same stored item at once, from a double click or two players, move it once, and the second is told the item is gone.

## 0.1.2

### Patch Changes

- cc3b909: Auto-staffing fills a facility once, when it is built or enlarged, and no longer at every GM login, so a place a player frees for their own NPC stays free. A facility built while no GM was online is still staffed at the next login. A facility you emptied by dismissals before 0.1.2 gets filled once more at the first GM login after the update; dismiss them again if you want the places free. The GM gets "Hire for every free place" on the Staff tab, beside a facility with free places. Add an NPC now takes only an NPC the player owns, on the GM's side too, and leaves no stray copy when the facility can't take it.
- 5ba3206: A region's "Bastion room" field tells the GM who sees the room's label on the map: players don't see a hidden region's label; a region kept to some levels of a scene shows its label only to those viewing one of them (each user's map can show another level than the GM's); and only the owners of the facility's character see it, named, or only GMs when no player owns the character. Characters with the same name are told apart in its list by their folder. A room's label is no wider than the room, and labels redraw when Foundry draws regions.
- 786821e: Every button in the module's windows now looks like a button, and a step's main action is gold: Save, Pour, Meditate and Stop on the Facilities cards, a rest's pick, the GM's research buttons, "Who trained?" and the run window's Play, Stop and Back. A facility's mode Save turns gold once a pick differs from what is saved. A facility's card and its tile on dnd5e's Bastion tab show its trade ("Goods worth 120 of 500 gp, sold at +10%", "Creatures: 2 of 3", and what a running Trade order buys or sells) and its defenders of their places ("Defenders: 5 of 12", as slots); the Bastion tab's defenders figure reads "5 / 12". The Storehouse's goods limit and sales premium rise with its owner's level, as the rules give them (500, 2,000 or 5,000 gp; 10, 20, 50 or 100 percent); a GM's higher number stands.
- 02da559: The Staff tab fills free hireling places again, as dnd5e's facility lists did before the module hid them. Each free place is a row with Hire, which asks the GM's client for a new hireling named as auto-staffing names them and filed in the character's folder, and Add an NPC, which lists the NPCs you own (every NPC for the GM). An NPC can also be dragged onto a facility from the Actors directory or a compendium. An NPC you add goes in as it is: linked, its ownership left alone, never deleted when dismissed. A compendium NPC is copied into the world first, as the character's hireling. A hireling with no facility now has a "Move to" list and drags onto a facility. As with moves, never more than a facility's slots, and nothing while the owner is away and out of touch or out of commission.

## 0.1.1

### Patch Changes

- 5031c7e: The Overview's purse card has a "General storage" button once something has gone there (a Treasure, a Magical Discovery, a removed facility's goods), so players reach it from the Bastion window instead of the Actors directory.
- 0e15f77: The Overview's "Maintain this bastion turn" button keeps its icon and label inside it when the Bastion window is narrow; before, they spilled out on both sides.
- dff30dc: Clicking a room's label on the map opens its card in the Bastion window when the room has no storage yet (a Bedroom never does); before, nothing happened.
- 85c4286: During "Play through weeks", an event held for the GM is asked in the run's dialog alone, worded as the GM's own decision. Its card for the GMs comes only if the run stops with it still waiting, so it is never asked in two places at once.

## 0.1.0

### Minor Changes

- The first release: 2024 DMG bastions for dnd5e 6.1 on Foundry VTT v14, with less bookkeeping.

  - Costs charged at the rules' price, paid from the owner's coins or the bastion's purse, and kept in a ledger.
  - Finished work delivered into each facility's storage, on a bastion actor per character.
  - Orders and Maintain turns, Bastion Events (held for the GM's Apply or Dismiss, or waiting for the owner's answer) and neglect.
  - The results of every DMG special facility: crafts within the DMG's limits, research the GM answers, benefits and rests, recruits, the Guildhall and the Teleportation Circle.
  - Hirelings and defenders hired, moved and dismissed; War Room armies and their upkeep.
  - The Bastion window, the GM's Turn Console with a setup checklist, playing through several weeks, and undoing the last bastion turn.
  - Rooms on your own maps: labels on linked regions, and presets that change a room's look with its state.
  - An adoption wizard for worlds that ran dnd5e's bastions before, and facility items for worlds without the DMG module.
  - Heroes of Faerûn's and Forge of the Artificer's facilities known by their own rules; most of their results are still applied by hand.

  Covered by unit and end-to-end tests, but not yet run in a long campaign: back up your world before turning it on.
