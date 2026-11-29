import { MODULE_ID } from "../constants.ts";
import type { CharmItemsView, CharmRow } from "./charm-items-fields.ts";
import { escapeHtml } from "./html.ts";

/**
 * The charm items window's content (docs/PLAN.md 8.6, M6 part 3), built
 * in code: a form with a row per charm, a field for an item's uuid (an
 * item dropped on the row fills it in), the item it uses now, and a
 * button that empties the field. Every label and value is escaped.
 */
type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.charmItems`;
const INVALID_ID = `${MODULE_ID}-charm-items-invalid`;

function rowHtml(row: CharmRow, l: Localize, first: boolean): string {
  const data = { charm: row.label };
  const marks = row.invalid
    ? ` aria-invalid="true" aria-describedby="${INVALID_ID}"`
    : "";
  const input = `<input type="text" name="${row.key}" value="${escapeHtml(row.value)}" placeholder="${escapeHtml(l(`${T}.placeholder`))}" aria-label="${escapeHtml(l(`${T}.field`, data))}"${marks}${first ? " autofocus" : ""}>`;
  const clear = `<button type="button" data-ib-charm="clear" data-key="${row.key}" aria-label="${escapeHtml(l(`${T}.clear`, data))}"><i class="fa-solid fa-eraser" inert></i></button>`;
  return [
    `<tr data-ib-charm-row="${row.key}">`,
    `<th scope="row">${escapeHtml(row.label)}</th>`,
    `<td>${input}</td>`,
    `<td>${escapeHtml(row.current)}</td>`,
    `<td>${clear}</td>`,
    `</tr>`,
  ].join("");
}

function headHtml(l: Localize): string {
  const heads = ["charm", "item", "now", "actions"].map(
    (key) => `<th scope="col">${escapeHtml(l(`${T}.heads.${key}`))}</th>`,
  );
  return `<thead><tr>${heads.join("")}</tr></thead>`;
}

function buttonsHtml(l: Localize): string {
  const button = (attributes: string, icon: string, key: string): string =>
    `<button ${attributes}><i class="fa-solid ${icon}" inert></i> ${escapeHtml(l(`${T}.${key}`))}</button>`;
  return [
    `<div class="ib-row ib-slot-buttons">`,
    button(`type="submit"`, "fa-floppy-disk", "save"),
    button(`type="button" data-ib-charm="reset"`, "fa-rotate-left", "reset"),
    button(`type="button" data-ib-charm="cancel"`, "fa-xmark", "cancel"),
    `</div>`,
  ].join("");
}

export function charmItemsHtml(view: CharmItemsView, l: Localize): string {
  const note = view.rows.some((r) => r.invalid)
    ? `<p id="${INVALID_ID}" class="ib-invalid-note"><i class="fa-solid fa-circle-exclamation" inert></i> ${escapeHtml(l(`${T}.invalid`))}</p>`
    : "";
  return [
    `<form class="ib-charm-form">`,
    `<p class="hint">${escapeHtml(l(`${T}.intro`))}</p>`,
    note,
    `<table class="ib-slot-table ib-charm-table">`,
    headHtml(l),
    `<tbody>`,
    ...view.rows.map((row, i) => rowHtml(row, l, i === 0)),
    `</tbody></table>`,
    buttonsHtml(l),
    `</form>`,
  ].join("");
}
