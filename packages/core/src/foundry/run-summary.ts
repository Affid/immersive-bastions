import { MODULE_ID } from "../constants.ts";
import { FLAG } from "./flags.ts";
import { escapeHtml, goldText } from "./html.ts";
import type { WeekRecord } from "./run-week.ts";

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.run.summary`;

function weekParts(record: WeekRecord, l: Localize): string[] {
  const list = (key: string, items: readonly string[]): string[] =>
    items.length > 0 ? [l(`${T}.${key}`, { list: items.join(", ") })] : [];
  return [
    ...list("issued", record.issued),
    ...list("completed", record.completed),
    ...(record.paidGp > 0
      ? [l(`${T}.paid`, { gold: goldText(record.paidGp) })]
      : []),
    ...list("events", record.events),
    ...record.notes,
  ];
}

function weekHtml(record: WeekRecord, l: Localize): string {
  const heading = record.played
    ? l(`${T}.week`, { week: String(record.week) })
    : l(`${T}.unplayed`, { week: String(record.week) });
  const parts = weekParts(record, l);
  const body = parts.length > 0 ? parts.join(" ") : l(`${T}.quiet`);
  return `<p><strong>${escapeHtml(heading)}</strong> ${escapeHtml(body)}</p>`;
}

/** One character's run, a short line per week (docs/PLAN.md 13, item 14). */
export function summaryHtml(
  name: string,
  weeks: readonly WeekRecord[],
  l: Localize,
): string {
  const played = weeks.filter((w) => w.played).length;
  const paid = weeks.reduce((sum, w) => sum + w.paidGp, 0);
  return [
    `<div class="immersive-bastions-card">`,
    `<h3>${escapeHtml(l(`${T}.title`, { name, weeks: String(played) }))}</h3>`,
    weeks.map((w) => weekHtml(w, l)).join(""),
    `<p>${escapeHtml(l(`${T}.total`, { gold: goldText(paid) }))}</p>`,
    `</div>`,
  ].join("");
}

/** The summary card, whispered to the character's owners and the GMs. */
export function summaryCardData(
  character: { readonly uuid: string; readonly name: string },
  weeks: readonly WeekRecord[],
  recipients: readonly string[],
  l: Localize,
): object {
  return {
    content: summaryHtml(character.name, weeks, l),
    whisper: [...recipients],
    speaker: { alias: character.name },
    flags: {
      [MODULE_ID]: { [FLAG.card]: "run-summary", actorUuid: character.uuid },
    },
  };
}
