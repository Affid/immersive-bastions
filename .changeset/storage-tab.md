---
"@immersive-bastions/core": minor
---

The Bastion window has a Storage tab after Facilities. It starts with the purse, in the character sheet's coin row: a Deposit row moves coins from the character into it and a Take row moves them back, through the GM's client (neither while the owner is away; the GM always can). Below it, a section per facility with something stored, with the item count, Open for the container's sheet and a row per item with Take, which puts it in the character's inventory; an item can also be dragged onto the character's sheet. A Storehouse shows its goods, the general storage comes last, and facilities with nothing stored share a line. The Overview's "General storage" button becomes "Storage" and opens the tab, the guide has a Storage section that a "?" beside the purse opens, and `api.bastion.open(uuid, "storage")` opens the tab.
