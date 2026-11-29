import { MODULE_ID } from "../constants.ts";
import {
  readRequests,
  requestOf,
  type ResearchVerb,
} from "../domain/research-requests.ts";
import { tellOutcome } from "./chat.ts";
import { flag, FLAG } from "./flags.ts";
import type { GmAnswer } from "./gm-request.ts";
import type { FoundryPort } from "./port.ts";
import { researchButtonsHtml, type Localize } from "./research-list.ts";
import { RESEARCH_ACTION } from "./research-wiring.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Research waiting for the GM (docs/PLAN.md 8.6): what the owner sees
 * waiting on the Overview, and for the GM the buttons, on the card, the
 * Overview and the Turn Console. "Write" opens the question's page here;
 * the rest goes to the active GM's client as one request.
 */
export interface ResearchButtonDeps {
  readonly port: FoundryPort;
  readonly isGM: () => boolean;
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  /** The GM's chunk, which opens dnd5e's browser for a trinket. */
  readonly services?: () => Promise<{
    browseTrinket(): Promise<string | null>;
  }>;
  readonly onError: (error: unknown) => void;
}

const T = `${MODULE_ID}.research`;

interface Clicked {
  readonly characterUuid: string;
  readonly requestId: string;
  readonly verb: string;
}

async function openPage(clicked: Clicked, deps: ResearchButtonDeps) {
  const character = deps.port.fromUuidSync(clicked.characterUuid) as
    ActorDocument | undefined;
  const bastionId = character ? flag(character, FLAG.bastionActor) : undefined;
  const bastion =
    typeof bastionId === "string" ? deps.port.getActor(bastionId) : undefined;
  const requests = readRequests(
    bastion ? flag(bastion, FLAG.researchRequests) : undefined,
  );
  const uuid = requestOf(requests, clicked.requestId)?.pageUuid;
  const page = uuid
    ? ((await deps.port.fromUuid(uuid)) as {
        readonly sheet?: { render(force: boolean): unknown };
      } | null)
    : null;
  page?.sheet?.render(true);
}

async function ask(clicked: Clicked, deps: ResearchButtonDeps) {
  const picked =
    clicked.verb === "pick" && deps.services
      ? await (await deps.services()).browseTrinket()
      : undefined;
  if (clicked.verb === "pick" && !picked) return;
  const answer = await deps.askGm(RESEARCH_ACTION, {
    characterUuid: clicked.characterUuid,
    requestId: clicked.requestId,
    action: clicked.verb as ResearchVerb,
    ...(picked ? { uuid: picked } : {}),
  });
  tellOutcome(answer, `${T}.outcome`, deps.port);
}

/** Wires every research button under `root`, for a GM. */
export function wireResearchButtons(
  root: Pick<ParentNode, "querySelectorAll">,
  deps: ResearchButtonDeps,
): void {
  for (const button of root.querySelectorAll<HTMLButtonElement>(
    "[data-ib-research]",
  )) {
    const { ibResearch, ibRequest, ibCharacter } = button.dataset;
    if (!ibResearch || !ibRequest || !ibCharacter) continue;
    const clicked = {
      characterUuid: ibCharacter,
      requestId: ibRequest,
      verb: ibResearch,
    };
    button.addEventListener("click", () => {
      if (!deps.isGM()) return;
      const work = ibResearch === "write" ? openPage : ask;
      button.disabled = true;
      work(clicked, deps)
        .catch(deps.onError)
        .finally(() => {
          button.disabled = false;
        });
    });
  }
}

/**
 * A research card's buttons, for a GM, while its request still waits;
 * in their own container, apart from the payment buttons.
 */
export function researchCardButtons(
  container: Element | null,
  message: { getFlag(scope: string, key: string): unknown },
  character: ActorDocument | undefined,
  deps: ResearchButtonDeps,
): void {
  if (!container || !character || !deps.isGM()) return;
  const requestId = message.getFlag(MODULE_ID, FLAG.requestId);
  const bastionId = flag(character, FLAG.bastionActor);
  const bastion =
    typeof bastionId === "string" ? deps.port.getActor(bastionId) : undefined;
  if (typeof requestId !== "string" || !bastion) return;
  const request = requestOf(
    readRequests(flag(bastion, FLAG.researchRequests)),
    requestId,
  );
  if (!request) return;
  const l: Localize = (key, data) => deps.port.localize(key, data);
  container.insertAdjacentHTML(
    "beforeend",
    researchButtonsHtml(character.uuid, request, l),
  );
  wireResearchButtons(container, deps);
}
