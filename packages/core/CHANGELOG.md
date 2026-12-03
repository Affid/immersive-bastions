# @immersive-bastions/core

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
