import { MODULE_ID } from "../constants.ts";
import { CARD_CHOICES, ORDER_CHOICES } from "../domain/adoption.ts";
import { GARDEN_TYPES } from "../domain/modes.ts";
import { fieldName } from "./adoption-form.ts";
import type {
  CardRow,
  CharacterRows,
  GardenRow,
  OrderRow,
  StaffRowView,
} from "./adoption-scan.ts";
import { escapeHtml, goldText } from "./html.ts";

/**
 * The adoption wizard's content (docs/PLAN.md 8.10), built in code: a
 * section per character, a table per kind of decision, a labelled list
 * per row. Every name and label is escaped.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.adoption`;

const text = (value: string): string => escapeHtml(value);

function select(
  name: string,
  label: string,
  options: readonly { value: string; label: string }[],
  chosen: string,
): string {
  const items = options
    .map(
      (o) =>
        `<option value="${text(o.value)}"${o.value === chosen ? " selected" : ""}>${text(o.label)}</option>`,
    )
    .join("");
  return `<select name="${text(name)}" aria-label="${text(label)}">${items}</select>`;
}

function table(
  caption: string,
  heads: readonly string[],
  rows: readonly string[],
): string {
  if (rows.length === 0) return "";
  const head = heads.map((h) => `<th scope="col">${text(h)}</th>`).join("");
  const count = `<span class="ib-chip">${String(rows.length)}</span>`;
  return `<table class="ib-table"><caption>${text(caption)} ${count}</caption><thead><tr>${head}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

const orderName = (order: string, l: Localize): string =>
  order ? l(`DND5E.FACILITY.Orders.${order}.inf`) : "";

/** dnd5e's card for the order: paid or unpaid as a badge, or none. */
function cardHtml(row: OrderRow, l: Localize): string {
  if (!row.card) return text(l(`${T}.noCard`));
  const key = row.card.paid ? "cardPaid" : "cardUnpaid";
  const cls = row.card.paid ? "ib-ledger-paid" : "ib-ledger-awaiting";
  const label = l(`${T}.${key}`, { gold: goldText(row.card.gold) });
  return `<span class="ib-badge ${cls}">${text(label)}</span>`;
}

function orderRow(c: CharacterRows, row: OrderRow, l: Localize): string {
  const what = [orderName(row.order, l), row.item].filter(Boolean).join(": ");
  const options = ORDER_CHOICES.map((value) => ({
    value,
    label: l(`${T}.order.${value}`),
  }));
  const label = l(`${T}.decide`, { room: row.room });
  const cell = (value: string): string => `<td>${text(value)}</td>`;
  const cells = [
    cell(row.room),
    cell(what),
    cell(String(row.daysLeft)),
    cell(l(`${T}.gold`, { gold: goldText(row.rulesGp) })),
    `<td>${cardHtml(row, l)}</td>`,
    cell(l(`${T}.reason.${row.reason}`)),
  ];
  const choice = select(
    fieldName("o", c.uuid, row.facilityId, row.order),
    label,
    options,
    row.choice,
  );
  return `<tr>${cells.join("")}<td>${choice}</td></tr>`;
}

function cardRow(c: CharacterRows, row: CardRow, l: Localize): string {
  const options = CARD_CHOICES.map((value) => ({
    value,
    label: l(`${T}.card.${value}`),
  }));
  const label = l(`${T}.decide`, { room: row.room });
  const cells = [
    row.room,
    orderName(row.order, l),
    l(`${T}.gold`, { gold: goldText(row.gold) }),
  ].map((cell) => `<td>${text(cell)}</td>`);
  const choice = select(
    fieldName("c", c.uuid, row.messageId),
    label,
    options,
    "letGo",
  );
  return `<tr>${cells.join("")}<td>${choice}</td></tr>`;
}

function staffRow(c: CharacterRows, row: StaffRowView, l: Localize): string {
  const options = ["link", "leave"].map((value) => ({
    value,
    label: l(`${T}.staff.${value}`),
  }));
  const label = l(`${T}.decide`, { room: row.name });
  const cells = [
    row.name,
    l(`${MODULE_ID}.roster.role.${row.role}`),
    row.rooms.join(", "),
  ].map((cell) => `<td>${text(cell)}</td>`);
  const choice = select(
    fieldName("s", c.uuid, row.uuid),
    label,
    options,
    row.suggested ? "link" : "leave",
  );
  return `<tr>${cells.join("")}<td>${choice}</td></tr>`;
}

function gardenRow(c: CharacterRows, row: GardenRow, l: Localize): string {
  const options = [
    { value: "", label: l(`${T}.garden.none`) },
    ...GARDEN_TYPES.map((value) => ({
      value,
      label: l(`${MODULE_ID}.modes.garden.${value}`),
    })),
  ];
  const lists = Array.from({ length: row.slots }, (_, slot) => {
    const label = l(`${T}.garden.label`, {
      room: row.room,
      slot: String(slot + 1),
    });
    const chosen = slot === 0 ? (row.guess ?? "") : "";
    return select(
      fieldName("g", c.uuid, row.facilityId, String(slot)),
      label,
      options,
      chosen,
    );
  });
  return `<tr><td>${text(row.room)}</td><td>${lists.join(" ")}</td></tr>`;
}

function characterHtml(c: CharacterRows, l: Localize): string {
  const h = (key: string): string => l(`${T}.heads.${key}`);
  return [
    `<section class="ib-card ib-adopt-character">`,
    `<div class="ib-row">${c.img ? `<img class="ib-avatar" src="${text(c.img)}" alt="">` : ""}`,
    `<h3 class="ib-card-title">${text(c.name)}</h3></div>`,
    table(
      l(`${T}.orders`),
      [
        h("room"),
        h("order"),
        h("days"),
        h("price"),
        h("card"),
        h("why"),
        h("choice"),
      ],
      c.orders.map((r) => orderRow(c, r, l)),
    ),
    table(
      l(`${T}.cards`),
      [h("room"), h("order"), h("price"), h("choice")],
      c.cards.map((r) => cardRow(c, r, l)),
    ),
    table(
      l(`${T}.staffList`),
      [h("name"), h("role"), h("rooms"), h("choice")],
      c.staff.map((r) => staffRow(c, r, l)),
    ),
    table(
      l(`${T}.gardens`),
      [h("room"), h("type")],
      c.gardens.map((r) => gardenRow(c, r, l)),
    ),
    `</section>`,
  ].join("");
}

function buttons(l: Localize, applies: boolean): string {
  const apply = applies
    ? `<button type="submit" class="ib-btn ib-primary"><i class="fa-solid fa-check" inert></i> ${text(l(`${T}.apply`))}</button>`
    : "";
  return `<div class="ib-row ib-slot-buttons">${apply}<button type="button" class="ib-btn" data-ib-adopt="close"><i class="fa-solid fa-xmark" inert></i> ${text(l(`${T}.close`))}</button></div>`;
}

export function adoptionHtml(
  rows: readonly CharacterRows[],
  l: Localize,
): string {
  const body =
    rows.length === 0
      ? `<div class="ib-card ib-done"><p class="ib-row"><span class="ib-num"><i class="fa-solid fa-check" inert></i></span> ${text(l(`${T}.nothing`))}</p></div>`
      : rows.map((c) => characterHtml(c, l)).join("");
  return [
    `<form class="ib-adopt-form">`,
    `<p class="hint">${text(l(`${T}.intro`))}</p>`,
    body,
    buttons(l, rows.length > 0),
    `</form>`,
  ].join("");
}
