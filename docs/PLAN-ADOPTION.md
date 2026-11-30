# Plan: the adoption wizard

Status: draft 2, 2026-11-30, with the owner's answers (5), all as
recommended. Branch `adoption`, from `main`. When done, this file folds into PLAN.md (8.2,
8.4, 8.9, 8.10, 9, 10, 11, 13, 14, 17) and is deleted.

## 1. Goal

A table installs the module on a world where dnd5e has been running
bastions on its own. PLAN.md 8.10 lists three parts for an adoption
wizard:

1. Import unpaid native order cards into the ledger.
2. Link existing defender and hireling actors.
3. Optionally move bastion items out of character inventories.

The wizard should cover only what the module doesn't already handle on
its own. Section 2 says what that is, from a check in the test Foundry.

## 2. What happens today (checked in the test Foundry, 2026-11-30)

### 2.1 How it was checked

A scratch Playwright script (in the session's scratchpad, not the repo)
joined the shared test world as Gamemaster with the module's files
blocked in that one browser tab, so dnd5e ran alone; the world's module
list and schema version were not touched. With dnd5e only, it made a
character owned by Player1 with six DMG facilities and:

| Room           | State made with dnd5e alone                                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Smithy         | a Dagger craft, never paid, finished; the Dagger claimed into the inventory from the turn card                         |
| Smithy         | then a Longsword craft (8 gp on the card) paid the dnd5e way: coins taken, card and room marked paid, 3 of 7 days done |
| Laboratory     | an Alchemist's Fire craft (25 gp), unpaid, 3 of 7 days done                                                            |
| Library        | research (free), 3 of 7 days done                                                                                      |
| Garden         | a harvest of 100 Rations (free), 3 of 7 days done                                                                      |
| Barrack        | defenders dropped by hand: one "Guard" actor three times and a "Captain"                                               |
| Menagerie      | a "Bear" NPC dropped in a defender slot                                                                                |
| Smithy, Garden | one hand-made hireling each; the other rooms' hireling slots empty                                                     |

Then the GM logged in normally, so the module's startup ran on the
active GM's client. Afterwards everything the script made was deleted.

### 2.2 What the module did at the GM's login

- **Migration (decision 37): nothing.** It only migrates bastion actors
  that exist; this character had none.
- **A bastion actor was created** (schema 2, Player1 an Observer), with
  no room containers yet: they are made at the first delivery.
- **Every costly running order was held** (decision 36), with one
  whispered card per room to the GMs. The earlier guess was right, with
  two twists:
  - At login the cards said "runs a craft the crafting limits refuse",
    not "never recorded". The check reads the craft item synchronously
    (`fromUuidSync`) before dnd5e or anything else has loaded it from
    its compendium, and fails closed. Re-checked once the items were
    loaded, both crafts were held as "unrecorded". This is a bug on
    `main`, not only for adoption: any login that finds an unrecorded
    or changed craft says "refused" (step 2 fixes it).
  - **The free Garden harvest was held too** ("refused", 0 gp): a DMG
    Garden has no module Garden type (`gardenTypes`, M6 part 4), so
    every harvest is refused until the owner picks one on the Rooms tab.
- **The free research was recorded** as it runs, and the turn marked
  Orders.
- **The natively paid Smithy was held like the unpaid one.** Its Accept
  wrote a new "awaiting" entry at the rules' 7 gp, froze the room until
  paid and posted a public "waits for payment of 7 gp" card: the owner
  would pay twice. Today the only way out is Accept, then Waive.
- **Old order cards keep dnd5e's "Pay automatically" and "Mark as
  paid"** for the GM and the player, on the running Laboratory and on
  the finished Dagger. Paying there takes the character's coins and
  marks the card and room paid; the module doesn't read that (8.2's
  "the ledger reconciles" was never built), so the room stays held and
  Accept charges again. The Dagger's 1 gp was dropped by dnd5e when the
  order finished; nothing tracks it.
- **Auto-staffing filled only empty hireling slots.** The Smithy kept
  its hand-made hireling and got one more; the Garden, full, got none.
  The Menagerie's defender slots were raised to 16.
- **Hand-placed staff stay as they were.** The Staff tab lists them as
  "Not hired by the module": they can be moved and taken out of a slot
  (never deleted), count in attacks and die there as entries. They don't
  follow the character's ownership (players can't open them unless the
  GM shared them), a creature gets no "defends" shield, and the three
  "Guard" entries are not the bastion's shared defender, so the first
  Barrack recruit adds a second group of defenders beside them.
- **Claimed results carry no marker.** dnd5e deletes
  `flags.dnd5e.bastionClaim` from the dropped item (dnd5e.mjs, the drop
  handlers), so the Dagger in the inventory looks like any other dagger.
  Only the turn card lists what was made, by source uuid.
- No errors in the console.

### 2.3 The gaps the wizard should cover

| Gap                                                                                                              | Part of 8.10 |
| ---------------------------------------------------------------------------------------------------------------- | ------------ |
| Held rooms whose order dnd5e already marked paid would be charged again                                          | 1            |
| Held rooms are decided one card at a time, with no overview                                                      | 1            |
| dnd5e's Pay buttons on old cards still take coins the module ignores                                             | 1            |
| Old unpaid cards of finished orders: nothing tracks them                                                         | 1            |
| Hand-placed staff don't follow ownership, get no shield, and repeated defenders don't become the shared defender | 2            |
| DMG Gardens have no type: their harvests are held, later ones refused                                            | new          |
| Claimed results in inventories can't be told apart from other items                                              | 3            |

## 3. Size (estimated from the source)

Built bytes are about 0.5 of the source in the entry and 0.6 in the
chunks (decision 169; the source averages 33 bytes a line).

| Part                                                    | Source      | Entry (329.7 of 340) | Console (19.0 of 150) | New `adoption` chunk | Bastion window (86.8 of 150) | `gm-services` (119.4 of 150) |
| ------------------------------------------------------- | ----------- | -------------------- | --------------------- | -------------------- | ---------------------------- | ---------------------------- |
| Step 2: load the craft item before the check            | 0.3 kB      | +0.2 kB              |                       |                      |                              |                              |
| First meeting: holds without cards, one login card      | 4 kB        | +2 kB                |                       |                      |                              |                              |
| Openers: settings button, `api.bastion.adopt()`, loader | 1.5 kB      | +0.8 kB              |                       |                      |                              |                              |
| The request's stub (`adoptAction`)                      | 1 kB        | +0.5 kB              |                       |                      |                              |                              |
| Linked staff never deleted (choice 7)                   | 1 kB        | +0.5 kB              |                       |                      |                              |                              |
| The console's button                                    | 0.5 kB      |                      | +0.3 kB               |                      |                              |                              |
| The wizard: scan, defaults, window, applying            | 30 to 35 kB |                      |                       | 18 to 21 kB          |                              |                              |
| Part 3, if chosen (choice 1b or 1c)                     | 6 to 8 kB   |                      |                       | +4 to 5 kB           |                              |                              |

The entry ends near 334 kB of 340; no budget needs raising. The wizard
is GM-only, so it is a chunk of its own, `adoption`, loaded on the first
open on a GM's client and by the active GM's client when it applies a
request. `gm-services` and the Bastion window gain nothing. The chunk
imports only modules the entry already holds (order records, the ledger,
cards), never one `gm-services` alone reaches, so the bundler has no
reason to split the entry (decision 115); the built file list is read
after each step.

## 4. Design

### 4.1 Opening (choice 2)

- An "Adopt running bastions" button in the module's settings, through
  the stand-in menu class the slot table uses (`settings-menu.ts`).
- An "Adopt" button in the Turn Console's header.
- `api.bastion.adopt()`.
- At the active GM's login, a bastion the startup created for a
  character that already had facilities is a first meeting: its rooms
  are held as today, but without a card each; instead one whispered card
  names the characters and counts the held rooms, with "Open the
  adoption wizard". Nothing is held less than today.

### 4.2 Running once or again (choice 3)

The wizard can be opened at any time and lists only what still needs a
decision: held rooms, unpaid order cards the ledger doesn't track,
hand-placed staff not linked, Gardens without a type. When nothing is
left it says so. No setting records that it ran.

### 4.3 The window

One window, one section per character, four lists, each row with a
choice and its default:

1. **Orders under way:** each held room, any reason: the order, item and
   days left, the rules' price, dnd5e's card (paid or not, its number).
   Choices: Paid already, Owner pays, Free, Reset, Decide later.
   - Paid already (choice 4): recorded as it runs, with a paid ledger
     entry at the number on dnd5e's card (the rules' price when there is
     no card); no coins move. Default when dnd5e's card, or the room,
     says paid.
   - Owner pays (choice 5): what Accept does today, a waiting entry at
     the rules' price; the room waits for payment. Default otherwise.
   - Free: recorded with a waived entry at the rules' price.
   - Reset: what Reset does today.
   - The running order's dnd5e card is linked to its entry (the
     `ledgerId` flag), so dnd5e's Pay buttons give way to the module's,
     as on cards the module recorded.
2. **Old unpaid cards** (choice 6): dnd5e order cards of the character
   with gold, unpaid, not the running order's and not linked; the last 200. Choices: Let it go (default: a waived entry, the card linked, so
   dnd5e's Pay buttons go) or Owner owes it (a waiting entry for that
   room).
3. **Staff** (choice 7): every actor in the character's slots that isn't
   the module's, with its room and role (hireling, defender, lieutenant
   in a War Room, creature in a Menagerie). Choices: Link (default for an
   actor placed only in this character's rooms) or Leave (default, and
   the only choice, for one placed in another character's rooms too, a
   player character, or a compendium actor). The actor repeated most in
   the defender slots becomes the bastion's shared defender when the
   bastion has none.
4. **Gardens** (choice 8): each Garden without a type, with a type list
   (two for a Vast Garden), guessed from its running harvest's item
   where the rules' yields name one, else empty. Setting it records a
   held harvest at the rules' number, as the check does for free orders.

"Apply" sends the decisions; rows left on "Decide later" or empty stay
as they are.

### 4.4 Applying

- Any GM may open the wizard (decided by Claude, open to revision). Its
  Apply is one request per character, `adoptAction`, to the active GM's
  client, which runs it in that character's queue, like Accept and
  Reset (9). The payload carries ids and choices only; the GM's client
  checks the caller is a GM, re-reads each room, card and slot, skips a
  decision whose subject changed (no longer held, card already linked or
  paid, actor no longer in that slot) and reports what it did and
  skipped.
- Writes: the bastion's ledger, order records and holds in one update
  per character; the cards' `ledgerId` flags (a GM may update any
  message); the linked actors' flags and ownership; the Gardens' types
  (the facility belongs to the player, which a GM may write).
- One whispered summary card per character for the GMs. Owners get the
  usual "waits for payment" card for each Owner pays and Owner owes it.

### 4.5 Linked staff (choice 7)

A linked actor gets `ownerUuid`, its `role` and `adopted: true`, and is
owned like the character, as the module's own staff are (7.4): the
character's players can open and rename it, its ownership follows the
character (`syncStaffOwnership`), a creature gets the shield, and a
creature killed in an attack is marked dead. With `adopted`, the module
never deletes it: dismissing it, a player's dismissal and the removal of
its room only take it out of the slots and drop the module's flags.

## 5. Choices (answered by the owner, 2026-11-30, all as recommended)

1. **What the wizard covers: parts 1 and 2, plus the Gardens' types**
   (2.3). Part 3 is not built: claimed items carry no marker (2.2), so
   any list would be a guess that also catches the same item bought
   elsewhere; the GM can already drop items into a room's storage
   (8.3), and players keeping what they claimed is dnd5e's own way. The
   README says so. Not chosen: part 3 as a plain picker of the
   character's items (about 4 kB more in the chunk); the picker with
   items found on dnd5e's turn cards ticked (about 5 kB more).
2. **Where it opens from: the settings button, the Turn Console's
   button, `api.bastion.adopt()`, and at a first meeting one whispered
   card with "Open the adoption wizard"** in place of a hold card per
   room (4.1). Not chosen: no login card, the hold cards as today; a
   dialog at the GM's login instead of the card.
3. **Again, at any time,** listing only what still needs a decision
   (4.2). Not chosen: once per world, the openers hidden after an Apply.
4. **Orders dnd5e marks as paid: "Paid already" by default,** a paid
   ledger entry at the number on dnd5e's card, no coins moved. A player
   who marked their own card paid without paying gets the same default;
   the GM sees both numbers and decides. Not chosen: no ledger entry,
   only the record; no default.
5. **Unpaid running orders cost the rules' price,** as Accept charges
   (decision 35), with dnd5e's number shown beside it. Not chosen: the
   number on dnd5e's card.
6. **Old unpaid cards of finished orders: listed, "Let it go" by
   default** (a waived entry, the card linked, dnd5e's buttons gone),
   "Owner owes it" the other choice; a debt is an open order entry, so
   that room takes no new order until it is paid. Not chosen: "Owner
   owes it" by default; not listed.
7. **Linked staff are the module's in every way but one: the module
   never deletes them** (4.5). Not chosen: deleted like the module's
   own; only shared with the character's players.
8. **Gardens without a type: the wizard asks,** guessed from the
   running harvest, and records a held harvest once set. Not chosen:
   left to the Rooms tab.

## 6. Steps (one commit each, test first)

1. Plan (this file), with the owner's answers.
2. Fix: the check before an advance loads a craft or harvest item from
   its compendium before judging it, so a login doesn't call an
   unloaded item refused (`order-audit.ts`). Unit test first.
3. Rules (`domain/adoption.ts`, pure): a held room's default from
   dnd5e's card and the room; which cards are old and unpaid; staff
   proposals (role by room, who can be linked, the shared defender); a
   Garden's guessed type from the harvest's yields; reading the request's
   payload with limits. Unit tests first.
4. First meeting: holds without cards for bastions the startup created,
   one login card with its button; linked staff never deleted (the
   `adopted` flag in `roster.ts` and `lifecycle.ts`). Unit tests first.
5. Applying: `adoptAction` (stub in the entry, the work in the
   `adoption` chunk), in the character's queue, re-checking each
   decision. Unit tests first.
6. The window (`adoption-window.ts`, `adoption-view.ts`, in the
   `adoption` chunk), the settings button, the console's button and
   `api.bastion.adopt()`. Unit tests first.
7. End to end (`tests/foundry/adoption.spec.ts`): a GM tab with the
   module's files blocked builds the native state as in 2.1, then a GM
   logs in: one card, the rooms held; the wizard's defaults; Apply: the
   paid Smithy runs with a paid entry, the Laboratory waits with "Pay via
   ledger" on dnd5e's card, the Dagger's card is let go, the hand-placed
   staff are linked (the player opens one; dismissing it keeps the
   actor), the Garden gets food and its harvest is recorded; opened
   again, nothing waits. "Confirm event effects" off while it runs, as
   `events.spec.ts` does, if it advances turns.
8. README: adopting a running campaign, and what happens to items
   players already claimed.
9. Reviews (code and security, in parallel, read-only, given the diff,
   told not to switch branches), fixes, the fresh-clone check, the full
   end-to-end suite, the fold into PLAN.md, CLAUDE.md's status.

## 7. Not in this plan

- Unclaimed results on old dnd5e turn cards: dnd5e's claim still works
  into the character; the module marks only new cards claimed (8.3).
- A War Room's army kept by hand: dnd5e has no army, so there is
  nothing to link; the GM recruits soldiers through the module.
- Reconciling dnd5e's own Pay on cards the module tracks (8.2): the
  wizard links the cards, so their dnd5e buttons are hidden instead.
- Duplicated or imported characters (8.10, a separate item).
