# Releasing

Releases are made by hand with `tools/release/`, adapted from Modular
A/V's. Each release has:

- the tag `immersive-bastions-v<version>`;
- a GitHub release with `immersive-bastions.zip` and `module.json`, its
  notes taken from the version's section of `packages/core/CHANGELOG.md`;
- the manifest on the `manifests` branch, which holds only that file.

The manifest URL stays the same for every version:

```
https://raw.githubusercontent.com/Affid/immersive-bastions/manifests/immersive-bastions/module.json
```

The zip's `module.json` points at that URL and at its own release's zip,
so Foundry's Update button finds the next version.

## Steps

1. Record changes as you go: `pnpm changeset` (until 1.0, a minor version
   for features, a patch for fixes).
2. On the branch: `pnpm version:packages` writes the version into
   `packages/core/package.json` and the notes into
   `packages/core/CHANGELOG.md`. Commit them.
3. Check as for any branch: `pnpm verify`, `pnpm test:foundry`
   (docs/LOCAL-SETUP.md), the code and security reviews, the fresh-clone
   check. Then fast-forward `main` and push it.
4. On `main`, `pnpm release:publish` checks the tree (clean, on `main`,
   the same as `origin/main`, the tag not on another commit), builds the
   zip into `release/` and lists what it would do.
5. `pnpm release:publish --yes` tags and pushes the tag, creates the
   GitHub release and updates the manifest on the `manifests` branch. It
   can be run again after a partial failure: each step skips what is done.
6. Check the release: the manifest URL answers the new version, and its
   `download` gives the zip.

A version with a hyphen (`0.2.0-beta.1`) is a prerelease: it gets a GitHub
prerelease, and the `manifests` branch keeps the last full release.

`pnpm release:pack` builds the zip alone, to look at it.

The zip keeps the source maps, as Modular A/V's do, so a stack trace in a
bug report points at the source.

## foundryvtt.com

The module isn't listed on foundryvtt.com; it installs by manifest URL.
Listing it starts with the owner creating the package page there. Since
Foundry 14.366, Foundry looks for a listed package's updates on
foundryvtt.com rather than at its manifest URL, so each release would then
also be sent there with the package's release token, as Modular A/V's
`release:listing` does (its docs/RELEASING.md).
