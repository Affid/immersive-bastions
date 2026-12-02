import { MODULE_ID } from "../constants.ts";
import type { FacilityKind } from "../domain/facility-kit.ts";
import { escapeHtml } from "./html.ts";

/**
 * The facility maker's content (docs/PLAN.md 8.12), built in code: what
 * it makes and where, a table per kind with a tick for each facility not
 * in the compendium yet, and Make and Cancel. Every name and number is
 * escaped.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface MakerRow {
  /** `kind:subtype`. */
  readonly key: string;
  readonly kind: FacilityKind;
  readonly name: string;
  readonly img: string;
  readonly level: number;
  /** dnd5e's order and size names; the order empty for a basic facility. */
  readonly order: string;
  readonly size: string;
  readonly hirelings: number;
  /** More of its numbers in words: defenders, stock, animals. */
  readonly note: string;
  /** Already in the compendium: shown, not made. */
  readonly present: boolean;
}

export interface MakerView {
  readonly rows: readonly MakerRow[];
  /** The compendium's name. */
  readonly pack: string;
  readonly dmg: boolean;
}

const T = `${MODULE_ID}.facilityItems`;

const text = (l: Localize, key: string, data?: Record<string, string>) =>
  escapeHtml(l(`${T}.${key}`, data));

function nameCell(row: MakerRow, l: Localize): string {
  const img = `<img class="ib-thumb" src="${escapeHtml(row.img)}" alt="">`;
  const note = row.note
    ? ` <span class="ib-muted">(${escapeHtml(row.note)})</span>`
    : "";
  const there = row.present
    ? ` <span class="ib-badge ib-ledger-paid"><i class="fa-solid fa-check" inert></i> ${text(l, "present")}</span>`
    : "";
  return `<td><span class="ib-row">${img}${escapeHtml(row.name)}${note}${there}</span></td>`;
}

function tickCell(row: MakerRow, l: Localize): string {
  if (row.present)
    return `<td><span class="ib-muted" aria-hidden="true">-</span></td>`;
  const label = text(l, "tick", { name: row.name });
  return `<td><input type="checkbox" name="make" value="${escapeHtml(row.key)}" checked aria-label="${label}"></td>`;
}

function rowHtml(row: MakerRow, l: Localize): string {
  const cells =
    row.kind === "special"
      ? [String(row.level), row.order, row.size, String(row.hirelings)]
      : [row.size];
  return [
    `<tr data-ib-make-row="${escapeHtml(row.key)}">`,
    tickCell(row, l),
    nameCell(row, l),
    ...cells.map((c) => `<td>${escapeHtml(c)}</td>`),
    "</tr>",
  ].join("");
}

function tableHtml(kind: FacilityKind, view: MakerView, l: Localize): string {
  const rows = view.rows.filter((r) => r.kind === kind);
  const toMake = rows.filter((r) => !r.present).length;
  const heads = (
    kind === "special"
      ? ["make", "facility", "level", "order", "size", "hirelings"]
      : ["make", "facility", "size"]
  ).map((h) => `<th scope="col">${text(l, `heads.${h}`)}</th>`);
  const caption = text(l, `caption.${kind}`, {
    count: String(toMake),
    total: String(rows.length),
  });
  return [
    `<table class="ib-table"><caption>${caption}</caption>`,
    `<thead><tr>${heads.join("")}</tr></thead><tbody>`,
    ...rows.map((r) => rowHtml(r, l)),
    "</tbody></table>",
  ].join("");
}

/** The Make button's words for a count. */
export const makeLabel = (count: number, l: Localize): string =>
  l(`${T}.make`, { count: String(count) });

function buttonsHtml(count: number, l: Localize): string {
  const disabled = count === 0 ? " disabled" : "";
  return [
    `<div class="ib-row ib-slot-buttons">`,
    `<button type="button" class="ib-btn" data-ib-make="cancel"><i class="fa-solid fa-xmark" inert></i> ${text(l, "cancel")}</button>`,
    `<button type="submit" class="ib-btn ib-primary" data-ib-make="go"${disabled}><i class="fa-solid fa-plus" inert></i> <span data-ib-make-label>${escapeHtml(makeLabel(count, l))}</span></button>`,
    "</div>",
  ].join("");
}

export function facilityItemsHtml(view: MakerView, l: Localize): string {
  const count = view.rows.filter((r) => !r.present).length;
  const dmg = view.dmg ? `<p class="ib-note">${text(l, "dmg")}</p>` : "";
  return [
    `<form class="ib-facility-items">`,
    `<section class="ib-card"><h3 class="ib-card-title">${text(l, "heading")}</h3>`,
    `<p>${text(l, "intro", { pack: view.pack })}</p>`,
    `<p class="ib-muted">${text(l, "kept")}</p>${dmg}</section>`,
    tableHtml("special", view, l),
    tableHtml("basic", view, l),
    buttonsHtml(count, l),
    "</form>",
  ].join("");
}
