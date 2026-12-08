import { MODULE_ID } from "../constants.ts";
import { escapeHtml } from "./html.ts";
import type {
  StorageModel,
  StorageSection,
  StoredRow,
} from "./storage-read.ts";

/**
 * The Storage tab's rooms (docs/PLAN-PLAY-FIXES.md 7): a card per
 * storage with its count and Open, a row per item with its picture,
 * name, quantity and Take, each row dragged as the container's sheet
 * drags it; the rooms with nothing stored on one line.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const S = `${MODULE_ID}.storage`;

const text = (value: string): string => escapeHtml(value);

function button(attr: string, id: string, label: string, aria: string): string {
  return `<button type="button" class="ib-btn" ${attr}="${text(id)}" aria-label="${text(aria)}">${text(label)}</button>`;
}

/** Open for a container inside the storage, Take for anything else. */
function actionOf(row: StoredRow, canTake: boolean, l: Localize): string {
  const item = { item: row.name };
  if (row.container)
    return button(
      "data-ib-store-open",
      row.id,
      l(`${S}.open`),
      l(`${S}.openItem`, item),
    );
  if (!canTake) return "";
  return button(
    "data-ib-store-take",
    row.id,
    l(`${S}.take`),
    l(`${S}.takeItem`, item),
  );
}

function rowHtml(row: StoredRow, canTake: boolean, l: Localize): string {
  const drag = canTake
    ? ` draggable="true" data-ib-drag="${text(row.uuid)}"`
    : "";
  return [
    `<tr${drag}>`,
    `<td><img class="ib-thumb" src="${text(row.img)}" alt=""></td>`,
    `<td>${text(row.name)}</td>`,
    `<td>${text(String(row.quantity))}</td>`,
    `<td>${actionOf(row, canTake, l)}</td>`,
    `</tr>`,
  ].join("");
}

function tableHtml(
  rows: readonly StoredRow[],
  canTake: boolean,
  l: Localize,
): string {
  if (rows.length === 0) return "";
  const head = `<thead><tr><th scope="col" colspan="2">${text(l("DND5E.ItemName"))}</th><th scope="col">${text(l("DND5E.Quantity"))}</th><td></td></tr></thead>`;
  const body = rows.map((r) => rowHtml(r, canTake, l)).join("");
  return `<table class="ib-table">${head}<tbody>${body}</tbody></table>`;
}

/** "2 items" and Open, for a section with a container. */
function countAndOpen(section: StorageSection, l: Localize): string {
  if (!section.containerId) return "";
  const count = section.rows.length;
  const words =
    count === 1 ? l(`${S}.one`) : l(`${S}.many`, { count: String(count) });
  return [
    `<span class="ib-muted ib-end">${text(words)}</span>`,
    button(
      "data-ib-store-open",
      section.containerId,
      l(`${S}.open`),
      section.general
        ? l(`${S}.openItem`, { item: section.name })
        : l(`${S}.openStorage`, { room: section.name }),
    ),
  ].join("");
}

function sectionHtml(
  section: StorageSection,
  canTake: boolean,
  l: Localize,
): string {
  return [
    `<section class="ib-card">`,
    `<h3 class="ib-card-title">${text(section.name)}${countAndOpen(section, l)}</h3>`,
    section.goods ? `<p>${text(section.goods)}</p>` : "",
    tableHtml(section.rows, canTake, l),
    `</section>`,
  ].join("");
}

/** The intro, the storages and the rooms with nothing stored. */
export function storageHtml(
  model: StorageModel,
  characterName: string,
  canTake: boolean,
  l: Localize,
): string {
  const anyRows = model.sections.some((s) => s.rows.length > 0);
  const intro =
    canTake && anyRows
      ? `<p class="ib-muted">${text(l(`${S}.intro`, { name: characterName }))}</p>`
      : "";
  const none =
    model.sections.length === 0 && model.empty.length === 0
      ? `<p class="ib-muted">${text(l(`${S}.none`))}</p>`
      : "";
  const empty =
    model.empty.length > 0
      ? `<p class="ib-muted">${text(l(`${S}.nothing`, { names: model.empty.join(", ") }))}</p>`
      : "";
  return [
    intro,
    ...model.sections.map((s) => sectionHtml(s, canTake, l)),
    none,
    empty,
  ].join("");
}
