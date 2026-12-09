import { MODULE_ID } from "../constants.ts";
import { skillsFor } from "../domain/skills.ts";
import type { Coach, Trainee } from "../domain/trainings.ts";
import { isWeapon } from "../domain/weapons.ts";
import { escapeHtml } from "./html.ts";
import { liveWeaponChoices } from "./live-weapons.ts";
import type { FormDialog } from "./outcome-ask.ts";
import type { FoundryPort } from "./port.ts";
import type { Choosable } from "./research-ask.ts";

/**
 * Who trained at a Training Area (docs/PLAN.md 8.6, M6 part 2) or with a
 * Harper Hideout's Harper: the dialog, in the `outcome-ask` chunk, which
 * reaches no document: the party to tick, each with a skill or a weapon
 * for Skills or Weapon Expert, a skill for the Harper. The GM's client
 * checks it all again.
 */
export interface TraineeQuestion {
  readonly room: string;
  readonly trainer: Coach;
  readonly candidates: readonly Choosable[];
  /** The character ticked at first: the room's own. */
  readonly ticked: string;
}

export type TraineeAsk = (
  question: TraineeQuestion,
  port: FoundryPort,
) => Promise<readonly Trainee[] | null>;

const B = `${MODULE_ID}.benefits`;

/** The base weapons offered to Weapon Expert's trainees. */
export type WeaponList = () => readonly {
  readonly key: string;
  readonly name: string;
}[];

type Option = readonly [value: string, text: string];

/** What each trainee picks: a skill, a weapon, or nothing. */
function optionsFor(
  trainer: Coach,
  port: FoundryPort,
  weapons: WeaponList,
): readonly Option[] {
  const skills = skillsFor(trainer);
  if (skills.length > 0)
    return skills.map((s) => [s, port.localize(`${B}.skill.${s}`)]);
  if (trainer === "weapon") return weapons().map((w) => [w.key, w.name]);
  return [];
}

function pickHtml(
  index: number,
  name: string,
  options: readonly Option[],
  port: FoundryPort,
): string {
  if (options.length === 0) return "";
  const label = escapeHtml(port.localize(`${B}.train.pickFor`, { name }));
  const list = options
    .map(
      ([value, text]) =>
        `<option value="${escapeHtml(value)}">${escapeHtml(text)}</option>`,
    )
    .join("");
  return `<select name="pick-${String(index)}" aria-label="${label}">${list}</select>`;
}

function rowHtml(
  question: TraineeQuestion,
  options: readonly Option[],
  port: FoundryPort,
): string {
  return question.candidates
    .map((c, i) => {
      const checked = c.uuid === question.ticked ? " checked" : "";
      return `<div class="form-group"><label class="checkbox"><input type="checkbox" name="trainee-${String(i)}" value="${escapeHtml(c.uuid)}"${checked}> ${escapeHtml(c.name)}</label>${pickHtml(i, c.name, options, port)}</div>`;
    })
    .join("");
}

/** The trainees ticked, with their picks; null when closed or empty. */
export async function askTrainees(
  question: TraineeQuestion,
  port: FoundryPort,
  form: FormDialog,
  weapons: WeaponList = liveWeaponChoices,
): Promise<readonly Trainee[] | null> {
  const trainer = port.localize(
    `${MODULE_ID}.modes.trainer.${question.trainer}`,
  );
  const intro = `<p>${escapeHtml(port.localize(`${B}.train.intro`, { trainer }))}</p>`;
  const values = await form(
    port.localize(`${B}.train.title`, { room: question.room }),
    `${intro}${rowHtml(question, optionsFor(question.trainer, port, weapons), port)}`,
    port.localize(`${B}.train.ok`),
  );
  if (!values) return null;
  const skills = skillsFor(question.trainer);
  const trainees = question.candidates.flatMap((c, i): Trainee[] => {
    if (values[`trainee-${String(i)}`] !== c.uuid) return [];
    const pick = values[`pick-${String(i)}`];
    if (skills.length > 0) {
      const skill = skills.find((s) => s === pick);
      return skill ? [{ uuid: c.uuid, skill }] : [];
    }
    if (question.trainer === "weapon")
      return isWeapon(pick) ? [{ uuid: c.uuid, weapon: pick }] : [];
    return [{ uuid: c.uuid }];
  });
  return trainees.length > 0 ? trainees : null;
}
