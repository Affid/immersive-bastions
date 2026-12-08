import { MODULE_ID } from "../constants.ts";
import {
  RULES_SLOT_TABLE,
  SLOT_SIZES,
  type SlotKind,
  type SlotSize,
} from "../domain/slot-table.ts";
import { escapeHtml } from "./html.ts";
import {
  SLOT_KINDS,
  slotFieldName,
  type FacilityType,
} from "./slot-table-fields.ts";

/**
 * The slot table window's content (docs/PLAN.md 8.4), built in code: a
 * form with a row per facility type and a text field per size and kind,
 * each labelled with its facility, size and kind for screen readers.
 * Every label and value is escaped.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface SlotTableView {
  /** One per facility type, in the order shown. */
  readonly rows: readonly FacilityType[];
  /** Each field's text, by field name; a missing field is empty. */
  readonly values: Readonly<Record<string, string>>;
  /** The names of the fields the window found invalid. */
  readonly invalid: readonly string[];
}

const T = `${MODULE_ID}.slotTable`;
/** The note that says why marked fields are invalid. */
const INVALID_ID = `${MODULE_ID}-slot-table-invalid`;

interface Column {
  readonly size: SlotSize;
  readonly kind: SlotKind;
}

const COLUMNS: readonly Column[] = SLOT_SIZES.flatMap((size) =>
  SLOT_KINDS.map((kind) => ({ size, kind })),
);

function fieldHtml(
  row: FacilityType,
  column: Column,
  view: SlotTableView,
  l: Localize,
  first: boolean,
): string {
  const name = slotFieldName(row.key, column.size, column.kind);
  const value =
    (Object.hasOwn(view.values, name) ? view.values[name] : undefined) ?? "";
  const label = l(`${T}.cell`, {
    facility: row.label,
    size: l(`${T}.sizes.${column.size}`),
    kind: l(`${T}.kinds.${column.kind}`),
  });
  const invalid = view.invalid.includes(name);
  const marks = invalid
    ? ` aria-invalid="true" aria-describedby="${INVALID_ID}"`
    : "";
  const mark = invalid
    ? `<i class="fa-solid fa-circle-exclamation ib-invalid-mark" inert></i>`
    : "";
  const same = escapeHtml(l(`${T}.same`));
  return `<td><input type="text" inputmode="numeric" name="${escapeHtml(name)}" value="${escapeHtml(value)}" placeholder="${same}" aria-label="${escapeHtml(label)}"${marks}${first ? " autofocus" : ""}>${mark}</td>`;
}

function rowHtml(
  row: FacilityType,
  view: SlotTableView,
  l: Localize,
  first: boolean,
): string {
  const cells = COLUMNS.map((column, i) =>
    fieldHtml(row, column, view, l, first && i === 0),
  );
  return `<tr><th scope="row">${escapeHtml(row.label)}</th>${cells.join("")}</tr>`;
}

function headHtml(l: Localize): string {
  const heads = [
    l(`${T}.facility`),
    ...COLUMNS.map((c) => l(`${T}.heads.${c.size}.${c.kind}`)),
  ].map((text) => `<th scope="col">${escapeHtml(text)}</th>`);
  return `<thead><tr>${heads.join("")}</tr></thead>`;
}

function buttonsHtml(l: Localize): string {
  const button = (
    cls: string,
    attributes: string,
    icon: string,
    key: string,
  ): string =>
    `<button class="${cls}" ${attributes}><i class="fa-solid ${icon}" inert></i> ${escapeHtml(l(`${T}.${key}`))}</button>`;
  return [
    `<div class="ib-row ib-slot-buttons">`,
    button("ib-btn ib-primary", `type="submit"`, "fa-floppy-disk", "save"),
    button(
      "ib-btn",
      `type="button" data-ib-slot="reset"`,
      "fa-rotate-left",
      "reset",
    ),
    button(
      "ib-btn",
      `type="button" data-ib-slot="cancel"`,
      "fa-xmark",
      "cancel",
    ),
    `</div>`,
  ].join("");
}

/** Why most rows are empty: only these facilities gain slots in the rules. */
function rulesNoteHtml(view: SlotTableView, l: Localize): string {
  const names = view.rows
    .filter((row) => Object.hasOwn(RULES_SLOT_TABLE, row.key))
    .map((row) => row.label);
  if (names.length === 0) return "";
  const text = l(`${T}.rulesNote`, { names: names.join(", ") });
  return `<p class="ib-note"><i class="fa-solid fa-circle-info" inert></i> <span>${escapeHtml(text)}</span></p>`;
}

export function slotTableHtml(view: SlotTableView, l: Localize): string {
  const note =
    view.invalid.length > 0
      ? `<p id="${INVALID_ID}" class="ib-invalid-note"><i class="fa-solid fa-circle-exclamation" inert></i> ${escapeHtml(l(`${T}.invalid`))}</p>`
      : "";
  return [
    `<form class="ib-slot-form">`,
    `<p class="hint">${escapeHtml(l(`${T}.intro`))}</p>`,
    rulesNoteHtml(view, l),
    note,
    `<table class="ib-table">`,
    headHtml(l),
    `<tbody>`,
    ...view.rows.map((row, i) => rowHtml(row, view, l, i === 0)),
    `</tbody></table>`,
    buttonsHtml(l),
    `</form>`,
  ].join("");
}
