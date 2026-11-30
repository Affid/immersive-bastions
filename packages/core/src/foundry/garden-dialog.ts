import { MODULE_ID } from "../constants.ts";
import type { GardenChange } from "../domain/modes.ts";
import type { GardenQuestion } from "./garden-ask.ts";
import { escapeHtml } from "./html.ts";
import type { FormDialog } from "./outcome-ask.ts";
import type { FoundryPort } from "./port.ts";

/**
 * The Garden's Change order dialog (M6 part 4), in the `outcome-ask`
 * chunk: which garden changes (two when Vast) and its new type. The
 * answer is read again with limits by the caller.
 */
const T = `${MODULE_ID}.garden`;

function slotChoice(question: GardenQuestion, port: FoundryPort): string {
  if (question.slots < 2) return "";
  const radio = (slot: number): string => {
    const now = question.types[slot];
    const type = now ? port.localize(`${MODULE_ID}.modes.garden.${now}`) : "";
    const label = port.localize(`${T}.slot`, {
      garden: String(slot + 1),
      type: type || port.localize(`${T}.none`),
    });
    return `<label class="checkbox"><input type="radio" name="slot" value="${String(slot)}"${slot === 0 ? " checked" : ""}> ${escapeHtml(label)}</label>`;
  };
  const legend = escapeHtml(port.localize(`${T}.which`));
  return `<fieldset><legend>${legend}</legend>${radio(0)}${radio(1)}</fieldset>`;
}

function typeChoice(question: GardenQuestion, port: FoundryPort): string {
  const radios = question.options
    .map(
      (type, i) =>
        `<label class="checkbox"><input type="radio" name="type" value="${type}"${i === 0 ? " checked" : ""}> ${escapeHtml(port.localize(`${MODULE_ID}.modes.garden.${type}`))}</label>`,
    )
    .join("");
  const legend = escapeHtml(port.localize(`${T}.newType`));
  return `<fieldset><legend>${legend}</legend>${radios}</fieldset>`;
}

/** Asks which garden turns into which type; null when closed. */
export async function askGarden(
  question: GardenQuestion,
  port: FoundryPort,
  form: FormDialog,
): Promise<GardenChange | null> {
  const intro = `<p>${escapeHtml(port.localize(`${T}.intro`, { room: question.room }))}</p>`;
  const values = await form(
    port.localize(`${T}.title`, { room: question.room }),
    `${intro}${slotChoice(question, port)}${typeChoice(question, port)}`,
    port.localize(`${T}.ok`),
  );
  if (!values) return null;
  const type = question.options.find((t) => t === values.type);
  const slot = question.slots < 2 ? 0 : Number(values.slot);
  if (!type || !Number.isSafeInteger(slot)) return null;
  // The caller reads the answer again with limits (readGardenChange).
  return { slot, type } as GardenChange;
}
