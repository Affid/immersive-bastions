# Plan: delete keys with Foundry's marker

Foundry v14 still accepts `{"a.b.-=key": null}`, but it logs a
compatibility warning each time (deprecated since 14, removed in 16). The
replacement is `{"a.b.key": _del}`. `_del` is a global that v14 sets up as
`new foundry.data.operators.ForcedDeletion()`; Foundry's own `unsetFlag`
uses it. The owner approved this plan on 2026-11-28.

## Facts

| Fact                   | Where                                                                                                                                                          |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The global marker      | `client/client.mjs` line 68: `_del: new foundry.data.operators.ForcedDeletion()`                                                                               |
| The warning            | `common/data/fields.mjs` (ObjectField cleaning) and `common/utils/helpers.mjs` `_migrateDeletionKey`, `logCompatibilityWarning(..., {since: 14, until: 16})`   |
| It reaches the server  | `DataFieldOperator#toJSON` writes `{"__$OPERATOR$__": "ForcedDeletion"}`; `reconstructOperator` builds it again                                                |
| Nested and dotted keys | ObjectField cleaning expands dotted keys and rebuilds operators at any depth, so flags and `ownership` both work                                               |
| Sites in our code      | 14 keys in 9 files: room-store, gm-record, order-audit (3), circle, circle-cast, migration (4), lifecycle, bastion-actor (ownership), preset-capture (a batch) |

## Steps

| Step | What                                                                                                                                                                                                         | Commit                   |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------ |
| 1    | A helper `deletion()` that returns Foundry's `_del` and throws when it is missing. A test setup file gives Node a stand-in. The fakes delete a key given the marker.                                         | `test:` helper and fakes |
| 2    | The 14 keys use the marker. The fakes refuse `-=` keys (red first). A unit test scans the source for them (a hook protects the lint config). The e2e join helper counts the warning as an error (red first). | `refactor:` the keys     |
| 3    | Full e2e suite, reviews, fresh clone. Fold this plan into PLAN.md (14, 17), then delete it.                                                                                                                  | `docs:`                  |

No budget change: the helper adds a few hundred bytes at most.

## Progress

| Step | State                     |
| ---- | ------------------------- |
| 1    | done                      |
| 2    | done; entry 259,613 bytes |
| 3    | not yet                   |
