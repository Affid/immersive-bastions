import { MODULE_ID } from "../constants.ts";
import {
  MAX_TOPIC,
  noteFromForm,
  type NoteKind,
  type ResearchNote,
} from "../domain/research.ts";
import { escapeHtml } from "./html.ts";
import { liveForm } from "./live-form.ts";
import type { FoundryPort } from "./port.ts";
import type { Choosable, NoteQuestion, OutcomeAsk } from "./research-ask.ts";
import { askTrainees, type TraineeQuestion } from "./trainee-dialog.ts";
import { askGift, askTheater, type GiftQuestion } from "./rest-ask.ts";
import type { GardenQuestion } from "./garden-ask.ts";
import { askGarden } from "./garden-dialog.ts";
import type { ConstructQuestion } from "./construct-pick.ts";
import { askConstruct } from "./construct-dialog.ts";

/**
 * The player's dialogs of M6's outcomes (docs/PLAN.md 8.6), in a chunk
 * loaded on the first use: the note asked before research at a lore room
 * or a noble's Recruit, and the outcomes' questions. The GM's client
 * reads every answer again with limits.
 */
export type FormDialog = (
  title: string,
  content: string,
  ok: string,
) => Promise<Readonly<Record<string, string>> | null>;

const T = `${MODULE_ID}.research`;

function textField(
  name: string,
  label: string,
  required: boolean,
  port: FoundryPort,
): string {
  const placeholder = escapeHtml(port.localize(`${T}.${name}Hint`));
  return `<div class="form-group"><label for="ib-research-${name}">${escapeHtml(label)}</label><div class="form-fields"><input type="text" id="ib-research-${name}" name="${name}" maxlength="${String(MAX_TOPIC)}" placeholder="${placeholder}"${required ? " required" : ""} autofocus></div></div>`;
}

function kindChoice(port: FoundryPort): string {
  const radio = (kind: NoteKind, checked: boolean): string =>
    `<label class="checkbox"><input type="radio" name="kind" value="${kind}"${checked ? " checked" : ""}> ${escapeHtml(port.localize(`${T}.kind.${kind}`))}</label>`;
  const legend = escapeHtml(port.localize(`${T}.kindLegend`));
  return `<fieldset><legend>${legend}</legend>${radio("lore", true)}${radio("trinket", false)}</fieldset>`;
}

/** The question's words: research's, or the news, watch or travel's. */
function wordsOf(question: NoteQuestion): string {
  if (question.kinds.includes("news")) return `${T}.news`;
  if (question.kinds.includes("travel")) return `${T}.travel`;
  return question.kinds.includes("watch") ? `${T}.watch` : T;
}

/** The form: a topic, the hunt, a creature, whom and where, whom, or where. */
export function noteContent(question: NoteQuestion, port: FoundryPort): string {
  const intro = `<p>${escapeHtml(port.localize(`${wordsOf(question)}.intro`, { room: question.room }))}</p>`;
  if (question.kinds.includes("news"))
    return `${intro}${textField("who", port.localize(`${T}.who`), true, port)}${textField("place", port.localize(`${T}.place`), true, port)}`;
  if (question.kinds.includes("watch"))
    return `${intro}${textField("person", port.localize(`${T}.person`), true, port)}`;
  if (question.kinds.includes("travel"))
    return `${intro}${textField("destination", port.localize(`${T}.destination`), true, port)}`;
  if (question.kinds.includes("spies"))
    return `${intro}${textField("creature", port.localize(`${T}.creature`), false, port)}`;
  const both = question.kinds.includes("trinket");
  const topic = textField("topic", port.localize(`${T}.topic`), !both, port);
  return both ? `${intro}${kindChoice(port)}${topic}` : `${intro}${topic}`;
}

/** Asks the note for an asked order; null when closed or left empty. */
export async function askNote(
  question: NoteQuestion,
  port: FoundryPort,
  form: FormDialog,
): Promise<ResearchNote | null> {
  const words = wordsOf(question);
  const values = await form(
    port.localize(`${words}.title`, { room: question.room }),
    noteContent(question, port),
    port.localize(`${words}.ok`),
  );
  if (!values) return null;
  const note = noteFromForm(values, question.kinds);
  if (!note) port.notify("warn", port.localize(`${words}.noTopic`));
  return note ?? null;
}

const B = `${MODULE_ID}.benefits`;

/** Picks who drinks; only a character offered counts. */
export async function askDrinker(
  question: {
    readonly drink: string;
    readonly characters: readonly Choosable[];
  },
  port: FoundryPort,
  form: FormDialog,
): Promise<string | null> {
  const radios = question.characters
    .map(
      (c, i) =>
        `<label class="checkbox"><input type="radio" name="target" value="${escapeHtml(c.uuid)}"${i === 0 ? " checked" : ""}> ${escapeHtml(c.name)}</label>`,
    )
    .join("");
  const legend = escapeHtml(port.localize(`${B}.pour.who`));
  const values = await form(
    port.localize(`${B}.pour.title`, { drink: question.drink }),
    `<fieldset><legend>${legend}</legend>${radios}</fieldset>`,
    port.localize(`${B}.pour.ok`),
  );
  const picked = values?.target;
  return question.characters.some((c) => c.uuid === picked)
    ? (picked ?? null)
    : null;
}

export const outcomeAsk: OutcomeAsk = Object.freeze({
  askTrainees: (question: TraineeQuestion, port: FoundryPort) =>
    askTrainees(question, port, liveForm),
  askNote: (question: NoteQuestion, port: FoundryPort) =>
    askNote(question, port, liveForm),
  askGift: (question: GiftQuestion, port: FoundryPort) =>
    askGift(question, port, liveForm),
  askTheater: (question: GiftQuestion, port: FoundryPort) =>
    askTheater(question, port, liveForm),
  askGarden: (question: GardenQuestion, port: FoundryPort) =>
    askGarden(question, port, liveForm),
  askDrinker: (
    question: {
      readonly drink: string;
      readonly characters: readonly Choosable[];
    },
    port: FoundryPort,
  ) => askDrinker(question, port, liveForm),
  askConstruct: (question: ConstructQuestion, port: FoundryPort) =>
    askConstruct(question, port, liveForm),
});
