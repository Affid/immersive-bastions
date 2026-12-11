import { MODULE_ID } from "../constants.ts";
import type { ConstructOption, ConstructQuestion } from "./construct-pick.ts";
import { escapeHtml, goldText } from "./html.ts";
import type { FormDialog } from "./outcome-ask.ts";
import type { FoundryPort } from "./port.ts";

/**
 * The Construct Forge's list (docs/PLAN.md 13, item 341), in the
 * `outcome-ask` chunk: one radio per construct with its days and cost,
 * disabled and greyed out with what it needs when no pack has it (an
 * inline style, as Foundry's dialog is outside the stylesheet's scope).
 * The rows come in the question; the caller reads the answer again.
 */
const T = `${MODULE_ID}.constructs`;

function radio(
  option: ConstructOption,
  checked: boolean,
  port: FoundryPort,
): string {
  const text = port.localize(`${T}.row`, {
    name: option.name,
    days: String(option.days),
    gold: goldText(option.gold),
  });
  const state = option.needs ? " disabled" : checked ? " checked" : "";
  const needs = option.needs ? ` <em>${escapeHtml(option.needs)}</em>` : "";
  const grey = option.needs ? ' style="opacity:.5"' : "";
  return `<label class="checkbox"${grey}><input type="radio" name="construct" value="${escapeHtml(option.id)}"${state}> ${escapeHtml(text)}${needs}</label>`;
}

/** Asks which construct to build; its id, or null when closed. */
export async function askConstruct(
  question: ConstructQuestion,
  port: FoundryPort,
  form: FormDialog,
): Promise<string | null> {
  const first = question.options.find((o) => !o.needs);
  const radios = question.options
    .map((o) => radio(o, o === first, port))
    .join("");
  const intro = `<p>${escapeHtml(port.localize(`${T}.intro`, { room: question.room }))}</p>`;
  const legend = escapeHtml(port.localize(`${T}.legend`));
  const values = await form(
    port.localize(`${T}.title`, { room: question.room }),
    `${intro}<fieldset><legend>${legend}</legend>${radios}</fieldset>`,
    port.localize(`${T}.ok`),
  );
  const picked = question.options.find(
    (o) => !o.needs && o.id === values?.construct,
  );
  return picked?.id ?? null;
}
