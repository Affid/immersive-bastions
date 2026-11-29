# M6 part 3: rests

Status: approved, 2026-11-29 (seven choices answered, section 3). Branch `rests`, on top of `main`. Folded into
PLAN.md and deleted when the branch is done.

## 1. Goal

The bastion's rest benefits, applied for the table:

- **Facility charms** after a long rest in the bastion: Arcane Study
  (Identify), Sanctuary (Healing Word), Reliquary (Greater Restoration),
  Sanctum (Heal), Observatory (Contact Other Plane, rested in the
  Observatory). 7 days or until used; not gained again while held.
- **Short rest passives**, once per long rest: the Workshop's Heroic
  Inspiration (rested in the Workshop), the Sacristy's spent spell slot of
  level 5 or lower (rested in the bastion).
- **Temp HP at long rests** while an Empower lasts: the Sanctum's
  Fortifying Rites (the owner's level, to the owner or a character they
  name, wherever they rest), the Demiplane's Arcane Resilience (5 x the
  owner's level, rested in the Demiplane).
- **The Observatory's Empower:** after 7 nights a die; odd gives a Charm
  of Darkvision, Heroism or Vitality to the owner or another creature.
- **The Theater's Empower:** 14 days of rehearsal; contributors make DC 15
  Performance checks; more successes than failures give the owner and each
  contributor a Theater die (d6, d8 from level 13, d10 from 17), spent on
  one D20 Test; a new die replaces the old one.

Out of scope, as PLAN.md 8.6 says: the Demiplane's Fabrication and the
Sanctum's Word of Recall (the DMG module's activities), the Theater's
composer and the 7 days of performances (flavour), two orders at once.

## 2. Facts (checked 2026-11-29 in the running test Foundry)

Mechanics in our own words; PLAN.md 4.11 has the rest.

| Question                   | Answer                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The DMG module's charms    | `feat` items, `supernaturalGift`/`charm`, in its `equipment` pack. The five facility charms and Darkvision cast spells from `Compendium.dnd-players-handbook.spells`, a pack only the Player's Handbook module has; it isn't installed here, so casting them fails. Their cast activities set `consumption.spellSlot: true` (a slot would be spent, against the text). The Sanctum Charm has no use limit. |
| Gift charms                | Darkvision: 3 uses, casts Darkvision. Heroism: 1 use, a Potion of Heroism's benefit (the item: 10 temp HP and a Bless-like effect). Vitality: 1 use, a Potion of Vitality's benefit, no activity on the item. They don't expire.                                                                                                                                                                           |
| dnd5e's own spells         | `dnd5e.spells24` (SRD 5.2) has Identify, Healing Word, Greater Restoration, Heal, Contact Other Plane and Darkvision, with the same ids as the Player's Handbook's (`phbsplIdentify00`...).                                                                                                                                                                                                                |
| dnd5e's own potions        | `dnd5e.equipment24` has Potion of Heroism (heal activity, 10 temp HP; effect "Blessed", 1 hour: 1d4 on saves and attacks) and Potion of Vitality (utility activity applying "Full of Vitality", 24 hours, no changes), ids `dmgPotionOfHeroi`, `dmgPotionOfVital`.                                                                                                                                         |
| Casting for free           | A cast activity's `consumption.spellSlot: false` spends no slot; `spell.properties: ["material"]` drops Material components (the DMG's Arcane Study and Reliquary charms do this).                                                                                                                                                                                                                         |
| The rest flow              | `initiateRest` runs on the resting client: `dnd5e.preShortRest` or `preLongRest`, the dialog, `dnd5e.shortRest`/`longRest`, then `_rest`: `dnd5e.preRestCompleted(actor, result, config)`, the updates (a long rest clears temp HP: `recoverTemp`), `dnd5e.restCompleted(actor, result, config)` (`callAll`, so nothing waits on it).                                                                      |
| A field in the rest dialog | The dialog's form data is expanded and merged into the rest's `config` (`_processFormData`), so an input named `immersive-bastions.atBastion` arrives as `config["immersive-bastions"].atBastion` in both hooks. Classes: `dnd5e.applications.actor.ShortRestDialog`, `LongRestDialog`. A rest without a dialog (`dialog: false`, a macro, auto rest) has no such field.                                   |
| Rest requests              | dnd5e's party rest sends each member a request; the member rests on their own client (`handleRestRequest`), with the dialog.                                                                                                                                                                                                                                                                               |
| Order days                 | dnd5e's Empower has no duration, so it takes the world's turn length (7 days). The Theater's rehearsals are 14 days: the GM's client already raises a room's days to the rules' days when shorter, so it needs a Theater rule there.                                                                                                                                                                       |
| Theater die                | Nothing in dnd5e. A `feat` with one use and a utility activity that rolls the die fits; feats don't delete themselves when spent.                                                                                                                                                                                                                                                                          |
| Spell slots                | `system.spells.spellN.value` and `.max`; pact slots come back on every short rest anyway.                                                                                                                                                                                                                                                                                                                  |
| Who writes                 | A player's client writes only actors its user owns. The Observatory's charm, the Sanctum's beneficiary and the Theater's contributors can be other players' characters.                                                                                                                                                                                                                                    |

## 3. Choices (answered by the owner, 2026-11-29)

Every choice as recommended except the Theater's (7).

1. **Where the rest work runs:** the resting client sends one request,
   `restAction`, to the active GM's client, which checks it and grants
   everything (the work in `gm-services`), as for every other benefit. With
   no GM online the player is told the bastion's rest benefits weren't
   applied. (Not chosen: the resting client granting its own benefits.)
2. **Charm items:** the module's own by default, built in code: dnd5e
   charm feats casting dnd5e's SRD spells with no slot (no Material
   components where the room says so), one use; the Heroism and Vitality
   charms copy dnd5e's SRD potions; names and short mechanics-only
   descriptions from the language file. **The GM may pick another item per
   charm** (the owner asked what happens when other modules bring charm
   items): a "Charm items" window, opened from the module's settings like
   the slot table and a chunk of its own, has a row per known charm (the
   five facility charms, Darkvision, Heroism, Vitality); dropping a
   compendium or world item there uses a copy of it instead. Copies get the
   module's flag, one use if they have none, and the same expiry; a cast
   whose spell can't be found gives the GM a warning. (Not chosen: rows
   for other facility types now, which waits for M7's setting-book
   facilities; built-in items only.)
3. **Where the rest happened:** a "Rested at the bastion" box in dnd5e's
   short and long rest dialogs, for an owner whose bastion has a rest
   benefit, ticked when the owner is at the bastion (presence); a rest
   without the dialog follows presence. Resting at the bastion counts as
   resting in the Workshop, Observatory or Demiplane too. An owner marked
   away gets nothing whatever the box says. (Not chosen: presence alone; a
   room list.)
4. **The Sacristy's slot:** picked in the short rest dialog beside the box
   (the levels 1 to 5 with a spent slot), the highest by default. (Not
   chosen: always the highest.)
5. **The Sanctum's beneficiary:** a "Rites for" mode on the Sanctum's card
   on the Rooms tab (the owner or a player character; a GM any character),
   recorded with the Empower order as the trainer is. (Not chosen: always
   the owner; asked when issued.)
6. **The Observatory's charm:** on an odd roll, a choice on the bastion for
   the owner (or the GM): which of the three charms and who gets it (the
   owner or a player character; a GM any character). It never lapses, as a
   Magical Discovery doesn't. (Not chosen: a random charm; a lapse.)
7. **The Theater's checks:** when rehearsals end, a choice for the owner
   (or the GM) to tick the contributors among the player characters and
   type how many of their checks succeeded; the table rolls however it
   likes. More successes than failures give the owner and each contributor
   a die. Unanswered, it lapses at the next turn's end like a training.
   (Recommended was: the GM's client rolls each check; not chosen either:
   each player rolls from the card.)

## 4. Decided by Claude (open to revision)

- Rest benefits go to the bastion's owner only (the text says "you"),
  except the Sanctum's beneficiary and the Observatory's and Theater's
  recipients. A room counts only when built and not shut down.
- Charms and Theater dice are marked with the module's flag
  `{ kind, source, facilityId, expiresAt }`. The active GM's client deletes
  one when its uses are spent (`updateItem`), and a facility charm 7 days
  after it was given (on world time changes and at startup). One charm per
  facility type at a time; one Theater die at a time, a new one replacing
  it.
- The Theater die's size follows the owner's level when it is given
  ("you reach level 13"); the die rolls as a utility activity and is then
  spent.
- Fortifying Rites and Arcane Resilience start when the GM's client
  records the Empower order (the text: "when you issue"), as Inner Peace is
  charged then: a 7-day Active Effect on the beneficiary (the owner for the
  Demiplane), named from the language file, which shows the time left and
  ends on its own. At each long rest while it lasts, the GM's client sets
  temp HP to the owner's level (times 5 for the Demiplane) unless the
  character already has more.
- Once per long rest: marks on the bastion actor (`restMarks`, the
  Workshop and the Sacristy), cleared by the owner's next long rest.
- The Theater's Empower takes 14 days: a rule in `domain/order-cost.ts`,
  so the GM's client raises the room's days as it does for other orders.
- A long rest gives charms and temp HP after dnd5e's own updates, so the
  rest's clearing of temp HP comes first.

## 5. Steps (one commit each)

1. `chore`: the chunk budget to 120 kB (the owner, 2026-11-29); this plan.
2. The rules, test first: which room gives what on which rest and where
   (`domain/rest-benefits.ts`); the charms and their spells, uses and
   expiry, read with limits (`domain/charms.ts`); the GM's charm items
   setting, read with limits (`domain/charm-items.ts`); the slot pick
   (`domain/spell-slots.ts`); the Theater's count, die size and the
   contributors' choice (`domain/theater.ts`); the Observatory's choice
   (`domain/gifts.ts`); `restMarks`; the `restAction` payload; the
   Theater's 14 days.
3. Items on the GM's client (`gm-services`): charm and die items built
   from dnd5e's spells and potions, or copied from the GM's pick
   (`rest-items.ts`), and the active GM's watch that deletes spent and
   expired ones (`rest-items-watch.ts`, its hooks in the entry, the work in
   the chunk). The "Charm items" window (`charm-items-window.ts`, a chunk
   of its own), its settings button and `api.bastion.charmItems()`.
4. Rests: the dialog's box (and the Sacristy's list) (`rest-dialog.ts`);
   `dnd5e.restCompleted` sends `restAction` (`rest-wiring.ts`); the GM's
   client checks the caller, the bastion, presence and the box, then gives
   charms, inspiration, the slot and temp HP, and writes the marks
   (`rest-answer.ts`), with a card listing what was gained.
5. The Sanctum and the Demiplane: the "Rites for" mode, the marker effect
   when the Empower is recorded, temp HP at long rests.
6. The Observatory: its Empower as an outcome (1d2 on a card, the choice
   on odd), the dialog in `outcome-ask`, the answer through
   `benefitAction` or `restAction` (whichever fits the payload checks
   best), the charm on the recipient.
7. The Theater: its Empower as an outcome (the contributors' choice), the
   dialog in `outcome-ask` (contributors ticked, successes typed), the dice
   on the GM's client.
8. Where it shows: the Overview lists the waiting Observatory and Theater
   choices and the charms and dice held; the Turn Console counts the
   choices; each room's card says what it gives on rests.
9. End to end with a GM and a player (`tests/foundry/rests.spec.ts`,
   facility items made by hand, dice fixed): a long rest at the bastion
   gives the Arcane Study's charm, which casts Identify with no slot and
   is gone after use; the same rest away gives nothing; a charm still held
   isn't given twice, and is gone 7 days later; a short rest gives the
   Workshop's inspiration and the Sacristy's slot once, not again before a
   long rest; Fortifying Rites on another player's character gives temp HP
   at its long rest; the Observatory's charm picked for another character;
   the Theater's contributors ticked with their successes, the dice given
   and one spent; a charm item picked in the "Charm items" window given
   instead of the built-in one. Then the full suite.
10. The README.
11. Code and security reviews in parallel, fixes, the full suite, the
    fresh-clone check; this plan folded into PLAN.md (4.11, 8.6, 8.9, 9,
    11, 12, 13, 14) and deleted.

## 6. Size

Now: entry 282.7 kB of 300, `gm-services` 88.7 kB (budget 120 after step
1), Bastion window 75.7, `outcome-ask` 7.2. Expected: entry about +4 kB
(hooks, the dialog's box, card buttons), `gm-services` +20 to 25 kB,
`outcome-ask` +3 kB, the Bastion window +3 kB. Read the built file list
after each step (decisions 115, 125): the new dialogs stay in
`outcome-ask` and reach no document.

## 7. Risks

- dnd5e's rest flow is a protected method chain; the hooks and the
  dialog's form handling are public, but the dialog's markup can change.
  The box is added from the render hook and fails quietly (presence then
  decides).
- A rest with no GM online gives no bastion benefit (choice 1a); the
  player is told.
- Effects and charm expiry need a GM's client to see the time pass, as for
  every timed benefit.
- A player owns their character: they can delete or edit a charm, a die or
  their own temp HP, as without the module.
