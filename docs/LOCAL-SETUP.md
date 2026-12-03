# Local setup

Unit tests run anywhere with `pnpm verify`. The end-to-end tier
(`pnpm test:foundry`) runs against a real Foundry in WSL, which needs a
licence, so it never runs in public CI.

## Settings

Copy `.env.example` to `.env.local` (untracked, mode 600) and fill it in.
Never commit it.

| Setting                  | Default                   | What it is                                                     |
| ------------------------ | ------------------------- | -------------------------------------------------------------- |
| `FOUNDRY_APP_DIR`        | `~/foundry/vtt`           | The Foundry v14 Node.js build, shared with the sister projects |
| `FOUNDRY_DATA_DIR`       | `~/foundry/data-bastions` | This project's own data folder                                 |
| `FOUNDRY_PORT`           | `30200`                   | This project's own port                                        |
| `FOUNDRY_ADMIN_PASSWORD` | none                      | The local server's administrator password                      |
| `FOUNDRY_USER_PASSWORD`  | empty                     | The test users' password, empty for none                       |

The scripts refuse Modular A/V's port and data folder (30000,
`~/foundry/data`), so this project can run next to it and next to Modular
Sound (30100, `~/foundry/data-sound`).

## Foundry VTT

1. The Foundry v14 Node.js build lives in `~/foundry/vtt` (14.370 on
   2026-11-27).
2. The data folder needs a licence: `Config/license.json`, copied from
   another of the owner's data folders on the owner's instruction. Never
   read or print it.
3. `pnpm foundry:start` runs Foundry with this project's data folder and
   port. Stop it by its exact command line:
   `pkill -f "vtt/main.js --dataPath=$HOME/foundry/data-bastions"` run
   from a script or a command that doesn't itself contain the pattern.
4. `pnpm build && pnpm foundry:link` links `packages/core/dist` into
   `Data/modules/immersive-bastions`. Rebuild (the core package's `dev`
   script keeps building) and reload Foundry to
   pick up changes.
5. `pnpm foundry:setup` sets everything else up, and is safe to repeat:
   the administrator password (on the very first run it sets it and asks
   you to restart Foundry), the `dnd5e` system, the
   `immersive-bastions-test` world, the users, and the modules enabled.
   It also enables the DMG module when it is installed.
6. `pnpm foundry:check` joins as Gamemaster and Player1 and checks the
   module is active with its api and nothing logs errors.

Users, all without passwords: `Gamemaster`, `Assistant` (an Assistant GM),
`Player1` and `Player2` (players).

## Paid content

The data folder has the owner's DMG module (`dnd-dungeon-masters-guide`
3.0.0), installed through Foundry's own package installer, which checks
the licence's account owns it. Three setting books are installed the
same way (2026-12-03), but not enabled in the test world: Adventures in
Faerûn (`dnd-adventures-faerun`, no bastion rules), Heroes of Faerûn
(`dnd-heroes-faerun`) and Forge of the Artificer
(`dnd-forge-artificer`). Installing a package needs Foundry on its setup
screen: stop the server, start it again, install, then
`pnpm foundry:setup` launches the world again. The owner also owns the
Player's Handbook, Monster Manual, Heroes of the Borderlands, Phandelver
and Below and Tasha's Cauldron modules; install them only when asked.

Tests must pass without paid content: the DMG module is enabled when
present, never required. Its compendiums are never copied into the repo.

## End to end

`pnpm test:foundry` needs Foundry running the test world
(`pnpm foundry:start`, `pnpm foundry:setup`) and the module built and
linked (`pnpm build && pnpm foundry:link`). After the run, a teardown
(`tests/foundry/global-teardown.ts`) deletes what tests leave in the
shared world: the module's actors whose character is gone, bastion chat
cards of characters that are gone, and the module's empty character
folders. It touches nothing it can't tie to a deleted character.

A new machine needs Playwright's Chromium once:
`pnpm exec playwright install chromium`.
