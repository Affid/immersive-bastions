import { MODULE_ID } from "../constants.ts";
import { readStudy, STUDY_DAYS } from "../domain/museum.ts";
import { flag, FLAG } from "./flags.ts";
import { escapeHtml } from "./html.ts";
import type { StudyCard } from "./museum-card.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The study of a Museum's treasure on its card
 * (docs/PLAN-KHORVAIRE-ROOMS.md 4.8): its days, or that the charm waits
 * for the next long rest, boxed; why no study can start; a Study button
 * per treasure, and Stop. On the Overview, as meditation: the study in a
 * line.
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
    line ? `<p class="ib-note">${escapeHtml(line)}</p>` : "",
    buttons.length > 0 ? `<div class="ib-row">${buttons.join("")}</div>` : "",
  ].join("");
}

/** The owner's study on the Overview: which treasure, where, its days. */
export function studyLineHtml(
  character: ActorDocument,
  bastion: ActorDocument,
  l: Localize,
): string {
  const study = readStudy(flag(bastion, FLAG.study));
  if (!study) return "";
  const data = {
    origin: l(`${T}.origin.${study.origin}`),
    room: character.items.get(study.facilityId)?.name ?? "",
    days: String(study.days),
  };
  const key = study.days >= STUDY_DAYS ? "ready" : "days";
  const text = l(`${T}.overview.${key}`, data);
  return `<section class="ib-section"><p>${escapeHtml(text)}</p></section>`;
}
