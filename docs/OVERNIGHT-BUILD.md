# Overnight build report: Immersive Bastions (2026-11-27)

A snapshot for the owner of what was built on the night of 2026-11-27.
Current facts live in docs/PLAN.md and CLAUDE.md; delete this file once it
has been read.

## Where things are

Each step was built on its own local branch, each on the one before:
`setup`, `turns`, `staff`, `staff-care`. Each passed `pnpm verify` in a
fresh clone; the last has 447 unit tests and 17 end-to-end tests in the real
Foundry. `main` was fast-forwarded to `staff-care` with the owner's OK.
Nothing is pushed.

Work stopped at 02:55, earlier than it had to.

| Branch     | What it holds                                                                                                                                                                                                                             |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| setup      | M0 workspace (Modular Sound's tooling), own Foundry (~/foundry/data-bastions, port 30200, dnd5e 6.1.2 and the owner's DMG module); M1 payments, ledger, delivery to room storage, crafting limits; its review round                       |
| turns      | M2 part 1: Orders and Maintain turns, presence, neglect, Bastion Events with effects, turn panel on the Bastion tab, api for macros; M3 basics: regions linked to facilities, labels on the map, click to open storage; two review rounds |
| staff      | M4 part 1: hirelings for every room, Barrack recruits pointing at one shared defender actor; its review round                                                                                                                             |
| staff-care | M4 part 2: removing a facility keeps its goods in general storage, settles what it still held and releases its hirelings; staff ownership follows the character; reviewed                                                                 |

Docs: docs/PLAN.md (progress table at the end, decisions in 13, known limits
in 9), packages/core/README.md (user guide), CLAUDE.md (status),
docs/LOCAL-SETUP.md.

## Things to know

1. The entry size budget was raised twice: 4 kB to 64 kB to 100 kB. The
   build is unminified on purpose, like the sister projects; it is about
   85 kB now. Loading the turn, event and map code lazily would shrink it.
2. Known limit: costs, limits and the ledger run on the acting user's
   client, so a player with developer tools can bypass them. What only the
   GM decides (turn count, event rolled, out of commission, walls, neglect)
   is in a world setting players can't write. The real fix is a path the
   GM's client runs (players Observer on the bastion actor, payments through
   `User#query`), planned.
3. Decisions made while the owner was away (docs/PLAN.md 13): no hard
   libWrapper dependency; Modular Sound's tooling; a turn boundary is any
   real advance (no duration, duration 0, or a full turn), with repeats
   within 2 s ignored.
4. Every branch got a code review and a security review (agents, given the
   diff). All CRITICAL and HIGH findings were fixed; most mediums too; the
   rest are listed in the progress table.

## Still open (next steps)

- M2: play through several weeks, the GM's turn console with a dry run and
  revert, Tidy and Calendaria integration, events with choices
  (opportunity, aid).
- M4: a roster window to move staff between rooms, the slot table on
  enlarge, Menagerie, War Room and Teleportation Circle recruits.
- M5 room state presets; M6 lore, benefits and charms; the Bastion window;
  M7 adoption wizard, setting books.

## Screenshot

![Two room labels on a scene](images/overlay.png)

Two rooms on a real canvas: "Smithy: Craft, 4 day(s) left" with its
progress bar, and "Garden: waits for payment".
