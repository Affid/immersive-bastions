import { MODULE_ID } from "../constants.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { metStaffOf, readMetStaff } from "../domain/adopted-staff.ts";
import { flag, FLAG } from "./flags.ts";
import { buttonsHtml, escapeHtml, plainName } from "./html.ts";
import type { FoundryPort } from "./port.ts";
import { holdOf } from "./room-store.ts";
import { roomsOf } from "./roster.ts";
import { isFacility, type ActorDocument } from "./types.ts";

/**
 * A first meeting (docs/PLAN.md 8.10): the GM's startup made bastions for
 * characters dnd5e ran without the module. Their rooms are held without
 * a card each; one card names them for the GMs, with a button that
 * opens the adoption wizard.
 */
export const ADOPT_CARD = "adopt";

const T = `${MODULE_ID}.adoption`;

/** How many of the character's rooms wait for a GM. */
function heldCount(character: ActorDocument, bastion: ActorDocument): number {
  return character.items
    .filter(isFacility)
    .filter((room) => holdOf(bastion, room.id) !== undefined).length;
}

/** The card, whispered to the GMs, naming who has something to decide. */
export function adoptCardData(
  met: readonly ActorDocument[],
  port: FoundryPort,
  gmIds: readonly string[],
): object | undefined {
  const rows = met.flatMap((character) => {
    const bastion = findBastionActor(character, port);
    if (!bastion) return [];
    const held = heldCount(character, bastion);
    const staff = readMetStaff(flag(bastion, FLAG.metStaff)).size;
    if (held + staff === 0) return [];
    const line = port.localize(`${T}.metRow`, {
      name: escapeHtml(plainName(character.name)),
      held: String(held),
      staff: String(staff),
    });
    return [`<li>${line}</li>`];
  });
  if (rows.length === 0) return undefined;
  const intro = port.localize(`${T}.met`);
  return {
    whisper: [...gmIds],
    content: `<div class="immersive-bastions-card"><p>${intro}</p><ul>${rows.join("")}</ul></div>`,
    flags: { [MODULE_ID]: { [FLAG.card]: ADOPT_CARD } },
  };
}

/**
 * Records who was in each met bastion's slots (dnd5e placed them, so the
 * wizard suggests linking them), then tells the GMs about the bastions
 * met this startup. One character's failure stops none of the others.
 */
export async function meetBastions(
  met: readonly ActorDocument[],
  deps: {
    readonly port: FoundryPort;
    readonly gmIds: () => readonly string[];
    readonly onError: (error: unknown) => void;
  },
): Promise<void> {
  for (const character of met) {
    const bastion = findBastionActor(character, deps.port);
    const placed = roomsOf(character).flatMap((r) => [
      ...r.hirelings,
      ...r.defenders,
    ]);
    await bastion
      ?.setFlag(MODULE_ID, FLAG.metStaff, [...metStaffOf(placed)])
      .catch(deps.onError);
  }
  const data = adoptCardData(met, deps.port, deps.gmIds());
  if (data) await deps.port.createChatMessage(data);
}

/** The card's button, drawn for GMs only; it opens the wizard. */
export function addAdoptButton(
  container: Element | null,
  open: () => void,
  port: FoundryPort,
): void {
  if (!container) return;
  container.insertAdjacentHTML(
    "beforeend",
    buttonsHtml([
      {
        action: "adopt",
        label: port.localize(`${T}.open`),
        icon: "fa-clipboard-list",
      },
    ]),
  );
  container
    .querySelector("[data-ib-action='adopt']")
    ?.addEventListener("click", open);
}
