import { MODULE_ID } from "../constants.ts";
import { STUDY_DAYS } from "../domain/museum.ts";
import { escapeHtml } from "./html.ts";
import type { StudyCard } from "./museum-card.ts";

/**
 * The study of a Museum's treasure on its card
 * (docs/PLAN-KHORVAIRE-ROOMS.md 4.8): its days, or that the charm waits
 * for the next long rest; why no study can start; a Study button per
 * treasure, and Stop.
 */
type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.museum`;

function stateLine(study: StudyCard, l: Localize): string {
  if (study.origin === undefined || study.days === undefined)
    return study.held ? l(`${T}.outcome.held`) : "";
  const origin = l(`${T}.origin.${study.origin}`);
  return study.days >= STUDY_DAYS
    ? l(`${T}.ready`, { origin })
    : l(`${T}.days`, { origin, days: String(study.days) });
}

export function studyHtml(
  room: { readonly id: string; readonly study?: StudyCard },
  l: Localize,
): string {
  const { study } = room;
  if (!study) return "";
  const id = escapeHtml(room.id);
  const line = stateLine(study, l);
  const buttons = [
    ...study.canStudy.map((origin) => {
      const text = l(`${T}.study`, { origin: l(`${T}.origin.${origin}`) });
      return `<button type="button" class="ib-btn" data-ib-room-study="${id}" data-ib-origin="${escapeHtml(origin)}">${escapeHtml(text)}</button>`;
    }),
    ...(study.canStop
      ? [
          `<button type="button" class="ib-btn" data-ib-room-study="${id}">${escapeHtml(l(`${T}.stop`))}</button>`,
        ]
      : []),
  ];
  return [
    line ? `<p>${escapeHtml(line)}</p>` : "",
    buttons.length > 0 ? `<div class="ib-row">${buttons.join("")}</div>` : "",
  ].join("");
}
