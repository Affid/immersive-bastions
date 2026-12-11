---
"@immersive-bastions/core": patch
---

A spent charm's chat card keeps working once the charm is gone. The module removes a spent charm from the character, and dnd5e then found nothing behind its card when the card was drawn again, after a reload or for a player joining later: a Heroism charm's card lost its Heal button and its effect, a Vitality charm's its effect, and a charm's cast spell card its buttons. The module now leaves dnd5e a copy of the charm, and of the spells cast from it, on each of their cards before removing it, as dnd5e does for an item it deletes itself, so Heal and Apply still work.
