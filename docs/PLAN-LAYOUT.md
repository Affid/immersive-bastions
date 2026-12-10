# Plan: layout and responsiveness (`layout`)

Status: approved by the owner (2026-12-10), with every recommendation in
section 5. Branch `layout`, on top of `khorvaire-rooms` (`d93766c`).

## 1. Goal

After the research requests became cards (`d93766c`), the owner still
found layout problems that a good web app solves early:

- a "?" help button drops onto a line of its own when it could sit next
  to the heading or text above it;
- buttons wrap under other buttons or under a row's text, and groups end
  up spread over several lines;
- windows and dialogs don't adapt well to their width.

The owner asked for every issue of this family to be found at once and
fixed at its cause, so that one fix covers many places.

## 2. How the issues were found (2026-12-10)

Two audits ran in parallel. Neither changed the repo.

- **Live, in the test Foundry.** Every window, tab, dialog and chat card,
  as the GM and as a player. Each window at its smallest width (420 px for
  the Bastion window and the Turn Console), its default, and 1100 px, in
  the dark and light themes. Dialogs also at 1280 by 720.
  - Stress data: a 40-character name, a long facility name, a pasted URL
    with no spaces, 17 facilities, 24 defenders, 38 ledger rows, sums up
    to 99,999 gp, a poor character and a new one with nothing.
  - Measured in the page, not by eye: a "?" alone on its line, button rows
    that wrap or stack, labels cut inside buttons, horizontal overflow,
    overlaps, target sizes, contrast, focus and scroll after a redraw,
    double clicks, empty states.
  - About 1,900 findings, grouped into 26 issues.
- **On the code.** The markup builders and the stylesheet, read against
  Foundry's and dnd5e's own CSS, to find the cause of each problem: 16
  causes, and the bytes the stylesheet can give back.

Their files are in the session scratchpad (`ux-audit/`, with screenshots
in `ux-audit/shots/`); they are temporary. This plan holds what matters
from them.

## 3. Facts the fixes rest on

1. **The module's stylesheet is in the `modules` cascade layer.** Foundry
   puts a module's CSS there, after its own layers and dnd5e's `system`
   layer. Any property the module sets beats Foundry's and dnd5e's rules,
   including their hover and focus rules, whatever their specificity.
2. **Foundry's buttons are block-level flex boxes with a fixed height**
   (`display: flex`, `height` and `min-height` of `--button-size`, 2em).
   Inside a paragraph, a caption or a plain heading, a button starts a new
   line. A long label can't wrap.
3. **Foundry's selects and text inputs are `width: 100%`.** In a wrapping
   row, the button next to a select always drops below it.
4. **dnd5e lays out `.card-buttons` as a column** in its chat cards, and
   its bastion order card is `compact`, so the module's Pay, Forfeit and
   Waive there stack one per line.
5. **Only the Bastion window keeps focus and scroll across a redraw**
   (`fill` in `bastion-window.ts`, with a skip when the HTML is the same).
   The Turn Console, presets, run, adoption, charm items, facility items
   and slot table windows replace their content and lose focus. The Turn
   Console redraws on any actor or item change in the world, at most once
   a second: during combat, every HP change.
6. **Twelve click handlers disable their button until their request ends;
   sixteen don't**, Advance among them. dnd5e's Advance confirm doesn't
   block the window.
7. **The stylesheet is at 15,949 of 16,000 bytes.** About 1,216 bytes can
   go with no visible change, enough for every fix here.

## 4. The fixes

Issue numbers in brackets are the live audit's, worst first (L1 to L26).
Bytes are the stylesheet's.

### A. Behaviour (code only)

**A1. Buttons that can't be pressed twice** [L1]. One helper,
`busy(button, work)`, disables a button until its work ends, as the coin
rows already do. Used at the 16 handlers that lack it: Advance and Play
(disabled while dnd5e's confirm is open), Lock, Unlock and Cancel on the
console, Apply all, the setup checklist's Done and fixes, the roster's
Dismiss, Let go, Defend, Disband, Hire and Add an NPC, the rest and
training choices, the room cards' buttons, and the presets' Capture, Show
and Clear. Worst today: Advance pressed twice opens two confirms; answering
both runs two bastion turns, and the second confirm hides behind the
console. 0 bytes.

**A2. Redraws keep focus and scroll** [L6]. `fill` and its same-HTML skip
move from `bastion-window.ts` into `focus-keep.ts`, and every window uses
it. The Turn Console redraws only for actors and items it shows. 0 bytes.

**A3. Play works on the first click** [L7]. In the run window, typing the
weeks and clicking Play redraws the window between the press and the
release, so the click is lost. The weeks are stored as they are typed,
without a redraw, and Play's label changes in place. 0 bytes.

**A4. The draw-rooms banner shows** [L2]. When drawing starts from the
Bastion window, the banner opens behind that window, which also covers
the map. Recommended: minimise the window while drawing, restore it at the
end, and put the banner above windows. About 20 bytes.

As built: the banner is a manual popover, so it sits in the top layer
above every window (`#ui-top` makes its own stacking context, so a
z-index can't lift it). A minimised Bastion window left at the top of the
screen can sit under the banner until the drawing ends.

**A5. A new bastion's Plan tab and its "not set up" line** [L24]. A new
character's Plan tab is empty, and the other tabs say a GM needs to be
online once, though a GM was online when the character was made. First
find out why the bastion wasn't set up then; then set it up at once, or
reword the line, and show the line on the Plan tab too. Also: a facility
with progress but no order shows a raw dnd5e key; show a plain word. 0
bytes.

### B. Rows and wrapping (the owner's complaint)

**B1. Buttons sit in the line; "?" next to its heading** [L4, L19]. The
module's buttons become inline flex boxes. The five "?" placed outside a
heading row move into it: the Overview's "Events waiting for an answer",
the Plan tab's intro, the Ledger's caption, the Staff tab (alone in a row
today) and the middle of the Facilities slot bar. "?" grows from 22 to 24
px, the smallest comfortable target. About +35 bytes.

**B2. Chat card buttons in a row** [L9]. Pay, Forfeit and Waive on
dnd5e's order cards, and Pay and Decline on event cards with a cost, sit
in one row that wraps, centred; Pay and Decline go in one box. About +25
bytes.

**B3. A facility card's buttons in two clear rows** [L10]. Today a card
spreads its buttons over up to five lines: the mode select, then Save
alone under it; the guild select, then Choose; the order buttons; a map
line; then Storage, Presets, Draw on map and Delete.

- A select and its button share one row, the select taking the free space
  (all mode pickers, the guild picker). The Workshop's six tool selects
  go two per row.
- One footer at the bottom: the order buttons first (gold), then the
  smaller Storage, Ask for a spell, Presets and Draw on map, with Delete
  pushed to the end. The map line sits above it.

About +16 bytes.

**B4. A row's text and its button stay side by side** [L12]. The button
keeps its place at the end of the row, and the text wraps beside it:
Next steps (Pay, Answer, Order), the purse's Deposit, the Facilities slot
line, a new bastion's two "Choose a facility" buttons, the sheet's "How
bastions work" and "Manage bastion", the presets rows, and "Maintain this
bastion turn". About +10 bytes.

As built: the module's buttons have 6 px of side padding instead of 8 and
may shrink, and the turn panel's two choices go one per row below 500 px,
so "Maintain this bastion turn" stays on one line. A new bastion's two
"Choose" buttons stay side by side with their labels on two lines. On the
sheet at 800 px the two badges and the two buttons need 518 of 509 px, so
the buttons still go to a line of their own, at its end: the badges don't
wrap.

**B5. The Turn Console's toolbar in two rows by role** [L13]. Today its
six buttons wrap 1+2+2+1 at 420 px (Adoption alone) and 3+3 with uneven
gaps at 600. Advance and Play first; the rest on a second row. The setup
checklist's two Configure buttons share a row. 0 bytes.

**B6. The Bastion window's eight tabs fit at its narrowest** [L14]. Today
"Guide" wraps alone at 420 px. Recommended: a tighter gap so all eight fit
at 420; if they still don't, they scroll sideways rather than wrap. About
+20 bytes.

As built: 2 px of side padding per tab and a 1 px gap; at 420 px the
eight tabs take 387 of 390 px. The strip doesn't shrink in the window's
column, which would squash it once it scrolls.

**B7. The window title doesn't run under the header buttons** [L15]. A
long title is cut with an ellipsis before the menu button, the full title
in its tooltip. About +40 bytes.

As built: the tooltip comes from one `renderApplicationV2` hook for every
module window, in the entry (about 0.3 kB), since the windows' own files
belong to the behaviour steps.

### C. Long text and overflow

**C1. Button labels can wrap** [L23]. The module's buttons lose their
`nowrap` and fixed height, as the Maintain button already does, so a long
label wraps instead of spilling or being cut. That one rule replaces the
Maintain exception (saves 148 bytes). "Lock orders for {name}" becomes
"Lock orders", as its row already names the character.

**C2. Player and GM text wraps** [L26]. Names, topics and notes wrap even
when they are one long word or a URL, in the windows, on the sheet and on
the module's chat cards (a long item link today runs out of the card).
About +115 bytes.

As built: `overflow-wrap: anywhere` on the windows, the sheet's section
and the chat messages that hold an order card or the module's markup,
whose item links may wrap; tables keep their words whole. The sender's
name in a chat card's header is Foundry's and still runs out of a narrow
card. About +280 bytes with C3 to C5.

**C3. The Ledger fits a narrow window** [L3]. At 420 px the table is
wider than its window and Pay is cut ("PAY 1,500 GF"); Pay and Waive stack
at 420 and 640. The table scrolls sideways inside its own box, the actions
cell wraps, and the cell is no longer a flex box (which breaks the row's
borders). About +40 bytes.

As built: the status badges in a table wrap too, so at 420 px the Ledger
fits without scrolling, Pay above Waive; the box scrolls only for a
longer word.

**C4. Grids, tiles and cells** [L18, L21, L22]. Grids with fixed minimum
widths shrink to the window. The sheet's purse figure and a tile's
"Waiting for payment" badge stay in their tile. The console's Days "0 /
150" stays on one line. A long facility name in a card header wraps
without being cut. About +70 bytes.

**C5. Dialogs have a sensible width** [L8, L16]. No dialog sets a width
today, so each grows to its longest line: the Lyrandar Helm's travel
question is 1,067 px wide, War Room troops 924. A default of 480 px, in the
module's dialog helper and its other dialogs. Send defenders, 24 rows tall
at 1280 by 720, lists its defenders two per row. About +30 bytes.

### D. Contrast and access

**D1. Readable colours in both themes** [L5, L11, L17].

- Light theme: the status badges measure 1.9 to 2.5:1 against the 4.5:1
  text needs (blue Working, orange Waiting for payment and Held, green
  Paid); the console's gold step numbers 2.8:1; the gold button borders
  2.3 to 2.8:1 against the 3:1 a border needs.
- Dark theme: the grey labels (the console's "Ready", the sheet's
  "Purse") measure 3.8:1.

Darker colours for the light theme and a lighter grey for the dark one,
picked by measurement. About +200 bytes.

As built: Foundry marks the theme with `theme-light` or `theme-dark` on
the body (the windows' theme) and on themed parts such as the sidebar, so
the module's colours are variables set on both classes and the nearest
one wins. Light: blue #4567a4, orange #8e5c23, green #197721, step numbers
#6f6652 (4.6 to 5.2:1 on the cards and tinted boxes), button edges
#877c63 (3.1 to 3.8:1); dark keeps dnd5e's colours, its grey labels and
muted text #aaa (4.6:1). The savings S10 and S11 made room (about 245
bytes): the tinted boxes share one rule (Next steps' rows and the figures
get 6 by 8 px of padding), and the badges share the labels' type rule.
About +240 bytes in all.

**D2. Targets and names** [L19, L20]. The facility name buttons, the
console's "How to run a bastion turn" and the character links get at least
24 px of height. The run window's presence selects get a label naming the
character. Visible words appear in the accessible names, the console's
pressed Undo looks pressed, and tabs show hover. About +40 bytes.

As built: the facility names and the console's character links get 5 px
of padding above and below, the console's summary a 24 px minimum; the
pressed Undo is drawn like a primary button. The run window's selects are
left to the behaviour steps, which own that window.

### E. Consistency (the owner's call)

**E1. One way to draw each thing.** The Overview mixes two card styles
(gold-barred cards and plain sections with a different heading font);
all become cards. Windows end with buttons in three patterns; one footer,
primary button first. The run window's inline styles give way to the
shared classes, and it gets the `dnd5e2` class the others have. Saves
about 150 bytes.

As built: the Overview's events, research, trainings, rest choices,
meditation, study and "Needs attention" are cards with a card title, and
`.ib-section` is gone. The adoption, charm items, facility items and slot
table windows and the undo preview end in one footer, `.ib-foot`, primary
button first (facility items and the undo preview had it last). The setup
checklist's Done and the presets window's "Show the current state" are
buttons in a heading row, not footers, and stay where step 7 put them.
Saved 79 bytes.

**E2. Left alone:** the Actors directory's Bastions button on its own row
is Foundry's layout for a third header button.

### Stylesheet room

First, the savings with no visible change (1,216 bytes): one shared rule
for the seven card-like boxes, which repeat the same border, radius and
background (555); the C1 rule (148); dead properties in the tab rule (172);
two wrappers that copy `.ib-panel` (126); the window rule written twice
(105); and four smaller ones (110). The Facilities cards' corner radius
goes from 7 to 6 px.

The fixes add about 660 bytes by these estimates, so the stylesheet ends
near 15,400 of 16,000 with no budget raised; about 15,250 with E1.
Estimates have run low before: if the stylesheet would pass its budget,
the code audit's smaller savings come next (about 285 bytes, small visual
changes), then a raise is asked of the owner.

## 5. Choices for the owner

| #   | Choice                                        | Recommended                                                                          | Other options                                        |
| --- | --------------------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| 1   | Where the work goes                           | `layout` on top of `khorvaire-rooms`; `main` gets both after one review              | Fix on `main` first, then rebase `khorvaire-rooms`   |
| 2   | The draw banner (A4)                          | Minimise the Bastion window while drawing                                            | Only raise the banner, the window stays over the map |
| 3   | Tabs at 420 px (B6)                           | Tighter gap; sideways scroll only if needed                                          | Two rows; an overflow menu                           |
| 4   | The facility card (B3)                        | Orders first, extras smaller, Delete at the end, in one footer                       | Two footers: orders, then extras                     |
| 5   | "Lock orders for {name}" (C1)                 | "Lock orders"                                                                        | Keep the name and let it wrap                        |
| 6   | Consistency (E1)                              | Yes                                                                                  | Leave the Overview's two styles                      |
| 7   | A mockup                                      | None: the fixes keep today's look; before and after screenshots of each step instead | An HTML mockup first                                 |
| 8   | Minifying the stylesheet (11.4 kB)            | Not now: with the optimizing before the wide announcement (decision 322)             | Now                                                  |
| 9   | A layout spec that guards against regressions | Yes (step 11)                                                                        | No                                                   |

## 6. Steps

One commit each; `pnpm verify` exits 0 before each.

| Step | What                                                                                                                                                                             | Fixes                     |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| 1    | Stylesheet room, no visible change                                                                                                                                               | savings                   |
| 2    | Buttons that can't be pressed twice                                                                                                                                              | A1                        |
| 3    | Redraws keep focus; Play on the first click; the run window's markup and labels                                                                                                  | A2, A3, part of E1 and D2 |
| 4    | A new bastion's lines                                                                                                                                                            | A5                        |
| 5    | Inline buttons, "?" in headings, chat card rows, wrapping labels                                                                                                                 | B1, B2, C1                |
| 6    | The facility card                                                                                                                                                                | B3                        |
| 7    | Text beside its button, console toolbar, tabs, title, draw banner                                                                                                                | B4 to B7, A4              |
| 8    | Long text, the Ledger, grids, dialogs                                                                                                                                            | C2 to C5                  |
| 9    | Contrast and targets                                                                                                                                                             | D1, D2                    |
| 10   | One way to draw each thing (if chosen)                                                                                                                                           | E1                        |
| 11   | A layout spec: at 420 and 640 px, in both themes, no "?" alone on its line, no button alone on a wrapped line, no horizontal overflow in the Bastion window and the Turn Console | guard                     |
| 12   | Before and after screenshots to the owner; the full end-to-end suite                                                                                                             | check                     |

How the work is split:

- **Two agents in parallel worktrees.** One builds the behaviour steps (2
  to 4): code only, unit tests, no test Foundry, no stylesheet; it also
  does the run window's part of E1 and D2, since it changes that window
  for A3. The other owns the stylesheet and builds steps 1 and 5 to 11,
  with A4 in step 7, measuring in the test Foundry. Picked in line on `layout` by the main session.
- **Then** `khorvaire-rooms`'s step 15 (its end-to-end spec) runs once the
  test Foundry is free, and its step 16 (reviews, fresh-clone check) covers
  both branches together.

Tests: the `busy` helper, the shared `fill`, the run window's weeks, and
the moved markup ("?" in the heading, the card footer, the chat card row)
get unit tests first. Step 11's spec runs the audit's three main checks.

### As built

- **Step 2 (A1).** `busy` and `onPress` in `busy.ts`, in the entry,
  since three of the buttons are there (the rest and training buttons
  on chat cards). Advance keeps a flag of its own, so a redraw while
  dnd5e's confirm is open draws it off too, and it comes back on once
  the confirm is answered. A facility card's order buttons and Delete
  are covered with the rest of the card. The console's "Play through
  weeks" opens no confirm; the run window's Play now starts nothing once
  a run is under way. The presets already ran one action at a time;
  their buttons now look off while it runs.
- **Step 3 (A2, A3, the run window's E1 and D2).** `fill` and
  `createFiller` in `focus-keep.ts`. The Bastion window, the Turn
  Console, the presets and the run window skip a redraw that draws the
  same; adoption, charm items, facility items and the slot table are
  drawn only when opened and after their own actions, which must draw
  anew, so they use `fill` alone. The console redraws for characters,
  bastion actors, their items, the world's facility items, and dnd5e's,
  the module's and compendium access settings (`console-shows.ts`). As
  the weeks are typed, the run window changes Play's words and state,
  the hint and each preview in place, so the preview stays up to date
  too. The weeks field keeps its own width, which no shared class sets.
  Chunks: every window now reaches `focus-keep.ts`, so the bundler gives
  it a chunk of its own (2.1 kB), and the rest of the old `focus-keep`
  chunk is named `facility-status`: one more file, loaded with the
  windows, not at startup.
- **Step 4 (A5).** Why the line showed: a bastion actor comes with the
  character's first facility, and the audit's new character had none,
  so nothing waited for a GM. The tabs now say a character with no
  facilities has none yet and send it to the Facilities tab; "a GM
  needs to be online once" stays for a facility added while no GM was
  online. A missed case turned up too: Foundry fires no `createItem` for
  items made with their actor, so a character copied or imported with
  its facilities waited for the next GM login. The active GM's client
  now sets it up on `createActor`, staffing only facilities never
  staffed, then checks its running orders as a login does (the owner's
  later request): a copy's costly running order, which its own bastion
  never recorded, is held at once with its card. The Plan tab says the
  same lines, and that none of the facilities has orders to plan when it
  would be empty. An order not named reads "The order" in the forecast's
  lines (the Facilities tab, the Turn Console, a run's summary).
- **Step 11.** `tests/foundry/layout.spec.ts` gives a GM's
  character nine of the DMG module's rooms, one with a long name, and
  checks every tab of the Bastion window and the Turn Console with every
  part open. The page reports where things are (`layout-facts.ts`); the
  rules that judge them are plain code with unit tests (`layout-rules.ts`).
  A button pushed to the end of its row (`.ib-end`: a facility's Delete,
  the console's Setup and Adoption) may wrap alone at the row's right end,
  by design; a group stacked one button per line (the Ledger's Pay above
  Waive) is not an orphan. Content clipped by its card counts as overflow;
  inside a box that scrolls sideways (the Ledger, the tabs) it does not.
- **The last lone buttons (after step 12, the owner's choices).** A
  facility card's Delete is Foundry's trash icon, named and tipped "Delete
  {room}"; the Plan tab puts a room's Plan buttons in a row of their own
  under its name; the console's second row is a grid (`.ib-bar`, on the
  stat tiles' rule) whose buttons share its width, Setup and Adoption
  last. No button may wrap alone now, `.ib-end` or not; a group stacked
  one per line still may.

## 7. Sizes

- Stylesheet: section 4, "Stylesheet room".
- Code: `busy` and its 16 uses about 1 kB, spread over the window chunks,
  `gm-services` and the entry (chat card buttons; the entry has 2.8 kB
  left). `fill` moves into the existing `focus-keep` chunk. No new chunk.
- No budget raised.

## 8. Not covered

- The order cancel and change dialogs: the audit couldn't reach them;
  step 12 checks them.
- Tidy 5e's sheets: not installed.
- The books' own rooms with their modules enabled: the audit used rooms
  made by hand, and no book is enabled without the owner's OK.
