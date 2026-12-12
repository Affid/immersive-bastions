---
"@immersive-bastions/core": patch
---

Deleting a bastion actor no longer leaves its turn count and the GM's other notes on it behind in the world's settings: the GM's client drops them at once, and at its next start drops those of bastion actors deleted before, which every client loaded each time the world opened. A bastion actor Foundry can't load keeps its notes.
