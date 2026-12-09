import { MODULE_ID } from "../constants.ts";
import type { OrderHold } from "../domain/order-hold.ts";
import { flag, FLAG } from "./flags.ts";
import type { GmAnswer } from "./gm-request.ts";
import { buttonsHtml, escapeHtml, goldText } from "./html.ts";
import type { FoundryPort } from "./port.ts";
import type { ChatMessageDocument, FacilityItem } from "./types.ts";

/**
 * The card the GMs get when the check before an advance holds a room:
 * Accept charges the rules' price, Reset clears the order.
 */
export const HOLD_CARD = "hold";
export const HOLD_ACTION = "resolveHold";

const T = `${MODULE_ID}.holds`;

/** The held item's name, for the card; its uuid when it can't be read. */
function itemName(uuid: string | undefined, port: FoundryPort): string {
  if (!uuid) return "";
  const name = (port.fromUuidSync(uuid) as { name?: unknown } | null)?.name;
  return typeof name === "string" ? name : uuid;
}

export function holdCardData(
  facility: FacilityItem,
  hold: OrderHold,
  port: FoundryPort,
  gmIds: readonly string[],
): object {
  const character = facility.parent;
  const text = port.localize(`${T}.${hold.reason}`, {
    facility: escapeHtml(facility.name),
    owner: escapeHtml(character?.name ?? ""),
    gold: goldText(hold.costGp),
    item: escapeHtml(itemName(hold.craftItem, port)),
  });
  return {
    speaker: { actor: character?.id ?? null, alias: facility.name },
    whisper: [...gmIds],
    content: `<div class="immersive-bastions-card"><p>${text}</p></div>`,
    flags: {
      [MODULE_ID]: {
        [FLAG.card]: HOLD_CARD,
        actorUuid: character?.uuid ?? null,
        facilityId: facility.id,
      },
    },
  };
}

export interface HoldCardDeps {
  readonly port: FoundryPort;
  readonly isGM: () => boolean;
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  readonly onError: (error: unknown) => void;
  readonly tell: (answer: GmAnswer, key: string) => boolean;
}

/** Accept and Reset on a hold card, for GMs only. */
export function addHoldButtons(
  message: ChatMessageDocument,
  html: HTMLElement,
  deps: HoldCardDeps,
): void {
  const container = html.querySelector(".immersive-bastions-card");
  const characterUuid = flag(message, "actorUuid");
  const facilityId = flag(message, "facilityId");
  if (!container || !deps.isGM() || message.author?.isGM !== true) return;
  if (typeof characterUuid !== "string" || typeof facilityId !== "string")
    return;
  const label = (key: string): string => deps.port.localize(`${T}.${key}`);
  container.insertAdjacentHTML(
    "beforeend",
    buttonsHtml([
      { action: "accept", label: label("accept"), icon: "fa-check" },
      { action: "reset", label: label("reset"), icon: "fa-rotate-left" },
    ]),
  );
  for (const button of container.querySelectorAll<HTMLButtonElement>(
    "[data-ib-action]",
  ))
    button.addEventListener("click", () => {
      button.disabled = true;
      const how = button.dataset.ibAction;
      deps
        .askGm(HOLD_ACTION, { characterUuid, facilityId, how })
        .then((answer) => {
          if (deps.tell(answer, `${T}.outcome`))
            container.querySelector(".immersive-bastions-buttons")?.remove();
          else button.disabled = false;
        })
        .catch((error: unknown) => {
          button.disabled = false;
          deps.onError(error);
        });
    });
}
