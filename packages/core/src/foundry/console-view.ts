import { MODULE_ID } from "../constants.ts";
import type { SetupCheck } from "../domain/setup-check.ts";
import { rowHtml, type ConsoleViewRow } from "./console-row-view.ts";
import { setupHtml } from "./console-setup-view.ts";
import type { UndoPart } from "./console-undo.ts";
import { undoHtml } from "./console-undo-view.ts";
import { escapeHtml } from "./html.ts";

export type { ConsoleViewRow, HeldRow } from "./console-row-view.ts";

/**
 * The Turn Console's content (docs/PLAN.md 8.1): the setup
 * checklist, how to run a bastion turn, the toolbar, a row per character
 * and the characters who could start a bastion. Built in code, every name
 * escaped.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface ConsoleSetupView {
  readonly check: SetupCheck;
  /** It shows at the top; otherwise a Setup button brings it back. */
  readonly shown: boolean;
  readonly bastionsOn: boolean;
  /** dnd5e's calendar is on. */
  readonly calendar?: boolean;
}

/** A character who could start a bastion: level enough, no facility yet. */
export interface StartableCharacter {
  readonly uuid: string;
  readonly name: string;
}

export interface ConsoleView {
  readonly rows: readonly ConsoleViewRow[];
  /** The length of a bastion turn. */
  readonly days: number;
  /** The rows the GM has open, by character uuid. */
  readonly open: ReadonlySet<string>;
  /** "Play through weeks" can be opened from here. */
  readonly run?: boolean;
  /** Each character's roster can be opened from its row. */
  readonly roster?: boolean;
  /** Each character's Bastion window can be opened from its row. */
  readonly bastion?: boolean;
  /** The adoption wizard can be opened. */
  readonly adopt?: boolean;
  /** The setup checklist (docs/PLAN.md 8.1); absent when not read. */
  readonly setup?: ConsoleSetupView;
  /** The GM opened or folded the steps; absent, they follow the checklist. */
  readonly howOpen?: boolean;
  readonly startable?: readonly StartableCharacter[];
  /** Undo last turn's button and preview (docs/PLAN-REVERT.md 3.8). */
  readonly undo?: UndoPart;
  /** Some row has open orders to lock (docs/PLAN-PLAY-FIXES.md 6). */
  readonly lockAll?: boolean;
}

const T = `${MODULE_ID}.console`;

const icon = (name: string): string => `<i class="fa-solid ${name}" inert></i>`;

/** "How to run a bastion turn" in three steps, open while setting up. */
function howHtml(view: ConsoleView, l: Localize): string {
  const open = view.howOpen ?? view.setup?.shown === true;
  const end = view.setup?.calendar === true ? "calendar" : "manual";
  const step = (n: number, key: string, text: string): string =>
    `<li><span class="ib-num">${String(n)}</span><span><strong>${escapeHtml(l(`${T}.how.${key}.title`))}</strong><span class="ib-muted">${escapeHtml(l(text))}</span></span></li>`;
  return [
    `<details class="ib-card ib-how" data-ib-how${open ? " open" : ""}>`,
    `<summary class="ib-card-title">${icon("fa-circle-question")} ${escapeHtml(l(`${T}.how.title`))}${icon("fa-chevron-down ib-end ib-chev")}</summary>`,
    `<ol class="ib-steps">`,
    step(1, "orders", `${T}.how.orders.text`),
    step(2, "check", `${T}.how.check.text`),
    step(3, "end", `${T}.how.end.${end}`),
    `</ol></details>`,
  ].join("");
}

/** A toolbar button of the console's, by its action. */
function consoleButton(
  action: string,
  name: string,
  key: string,
  l: Localize,
  cls = "ib-btn",
): string {
  return `<button type="button" class="${cls}" data-ib-console="${action}">${icon(name)} ${escapeHtml(l(`${T}.${key}`))}</button>`;
}

/** "Undo last turn", pressed while its preview shows. */
function undoButton(view: ConsoleView, l: Localize): string[] {
  const { undo } = view;
  if (!undo || (!undo.available && !undo.open)) return [];
  const on = undo.open ? " ib-on" : "";
  return [
    `<button type="button" class="ib-btn${on}" data-ib-console="undo" aria-expanded="${String(undo.open)}">${icon("fa-rotate-left")} ${escapeHtml(l(`${T}.undo.open`))}</button>`,
  ];
}

/**
 * Two rows by role: Advance and Play first; then the rest, Setup and
 * Adoption together at the right.
 */
function toolbarHtml(view: ConsoleView, l: Localize): string {
  const held = view.rows.some((r) => (r.held?.length ?? 0) > 0);
  const setup = view.setup !== undefined && !view.setup.shown;
  const first = [
    consoleButton(
      "advance",
      "fa-chess-rook",
      "advance",
      l,
      "ib-btn ib-primary",
    ),
    ...(view.run ? [consoleButton("run", "fa-forward", "run", l)] : []),
  ];
  const buttons = [
    ...undoButton(view, l),
    ...(view.lockAll
      ? [consoleButton("lock", "fa-lock", "lockOrders", l)]
      : []),
    ...(held
      ? [consoleButton("apply-all", "fa-check-double", "applyAll", l)]
      : []),
  ];
  const end = [
    ...(setup
      ? [consoleButton("setup", "fa-list-check", "setup.show", l)]
      : []),
    ...(view.adopt
      ? [consoleButton("adopt", "fa-clipboard-list", "adopt", l)]
      : []),
  ];
  const right =
    end.length > 0 ? `<span class="ib-row ib-end">${end.join("")}</span>` : "";
  const second = buttons.length > 0 || right ? [buttons.join("") + right] : [];
  return [first.join(""), ...second]
    .map((row) => `<div class="ib-row">${row}</div>`)
    .join("");
}

function rowsHtml(view: ConsoleView, l: Localize): string {
  if (view.rows.length === 0) return `<p>${escapeHtml(l(`${T}.empty`))}</p>`;
  const which = {
    roster: view.roster === true,
    bastion: view.bastion === true,
  };
  return view.rows
    .map((r) => rowHtml(r, view.open.has(r.uuid), which, l))
    .join("");
}

/** "Can start a bastion: Kira", each name opening the character's sheet. */
function startHtml(view: ConsoleView, l: Localize): string {
  const startable = view.startable ?? [];
  if (startable.length === 0) return "";
  const names = startable.map(
    (c) =>
      `<button type="button" class="ib-link" data-ib-sheet="${escapeHtml(c.uuid)}">${escapeHtml(c.name)}</button>`,
  );
  return `<p class="hint">${escapeHtml(l(`${T}.start`))} ${names.join(", ")}</p>`;
}

/** The Turn Console's content: one row per character, opening to its rooms. */
export function consoleHtml(view: ConsoleView, l: Localize): string {
  const { setup } = view;
  const checklist = setup?.shown ? setupHtml(setup.check, l) : "";
  const body =
    setup && !setup.bastionsOn
      ? [`<p class="hint">${escapeHtml(l(`${T}.setup.off`))}</p>`]
      : [
          `<p class="hint">${escapeHtml(l(`${T}.intro`, { days: String(view.days) }))}</p>`,
          toolbarHtml(view, l),
          view.undo?.view ? undoHtml(view.undo.view, l) : "",
          rowsHtml(view, l),
          startHtml(view, l),
        ];
  return [
    `<div class="ib-panel">`,
    checklist,
    howHtml(view, l),
    ...body,
    `</div>`,
  ].join("");
}
