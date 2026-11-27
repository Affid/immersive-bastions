# Changesets

Every change a player or module author would notice gets a changeset:
`pnpm changeset`, pick the packages, describe the change. Until 1.0 all
packages share one version ("fixed" group); `pnpm version:packages`
bumps them together, writes the changelogs and updates the lockfile.
