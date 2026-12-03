# Immersive Bastions

A Foundry VTT module for the dnd5e system that makes the 2024 Dungeon
Master's Guide's bastions easier to run. Costs are paid and recorded,
finished work goes into each facility's storage, hirelings, defenders and
Bastion Events are handled for you, and rooms on your own maps show what
they are doing. It ships no text from the Dungeon Master's Guide.

## Install

It needs Foundry VTT v14 (14.367 or later) and the dnd5e system 6.1. In
Foundry's setup screen, open Add-on Modules, press Install Module and
paste this manifest URL:

```
https://raw.githubusercontent.com/Affid/immersive-bastions/manifests/immersive-bastions/module.json
```

The official Dungeon Master's Guide module is optional: with it, the
module uses its facility items and its Bastion Events table; without it,
the GM makes the facility items in a few clicks.

Version 0.1 is the first release. It is covered by unit and end-to-end
tests but hasn't run a long campaign yet: back up your world before
turning it on.

What it does, how to use it, its settings and known limits:
[packages/core/README.md](packages/core/README.md).

## Development

Node.js 22.18 or later and pnpm. `pnpm install`, then `pnpm verify` runs
the formatting, lint, type, language, unit test, build and size checks.
The end-to-end tests need a local, licensed Foundry
([docs/LOCAL-SETUP.md](docs/LOCAL-SETUP.md)). The design, the facts it
rests on and the decisions are in [docs/PLAN.md](docs/PLAN.md); releases
in [docs/RELEASING.md](docs/RELEASING.md).

## Licence

MIT ([LICENSE](LICENSE)). The tools' craft lists include material from the
System Reference Document 5.2.1 under CC-BY 4.0; see "Credits" in
[packages/core/README.md](packages/core/README.md).
