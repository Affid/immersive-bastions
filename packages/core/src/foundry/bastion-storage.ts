import { MODULE_ID } from "../constants.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { TabPart } from "./bastion-window.ts";
import { tellOutcome } from "./chat.ts";
import { depositState } from "./deposit-panel.ts";
import { escapeHtml } from "./html.ts";
import { purseCardHtml, wirePurse } from "./storage-purse.ts";
import { TAKE_ACTION } from "./storage-take.ts";
import { readStorage } from "./storage-read.ts";
import { storageHtml } from "./storage-view.ts";
import type { Redraws } from "./turn-panel.ts";
import type { TurnDeps } from "./turn-engine.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The Bastion window's Storage tab (docs/PLAN-PLAY-FIXES.md 7): the
 * purse with Deposit and Take, then what each facility's storage holds,
 * with Take, which moves an item to the character through the `take`
 * request, and a drag onto a sheet, which the drop handling sends the
 * same way (docs/PLAN.md 8.3).
 */

export type StorageDeps = Pick<
  TurnDeps,
  "port" | "askGm" | "canManage" | "isGM" | "settings" | "onError"
>;

const S = `${MODULE_ID}.storage`;

interface Pressed {
  readonly dataset: Readonly<Record<string, string | undefined>>;
  disabled: boolean;
}

interface Openable {
  readonly sheet?: { render(force: boolean): unknown };
}

/** Asks the GM's client to move the item into the character's inventory. */
function takeItem(
  button: Pressed,
  character: ActorDocument,
  app: Redraws,
  deps: StorageDeps,
): void {
  const bastion = findBastionActor(character, deps.port);
  const item = bastion?.items.get(button.dataset.ibStoreTake ?? "");
  if (!item) return;
  button.disabled = true;
  const payload = {
    itemUuid: item.uuid,
    targetUuid: character.uuid,
    containerId: null,
  };
  deps
    .askGm(TAKE_ACTION, payload)
    .then((answer) => {
      if (answer.ok && answer.value === "taken") {
        const data = { item: item.name, name: character.name };
        deps.port.notify("info", deps.port.localize(`${S}.taken`, data));
      } else {
        tellOutcome(answer, `${MODULE_ID}.take.outcome`, deps.port);
        button.disabled = false;
      }
      app.render();
    })
    .catch((error: unknown) => {
      button.disabled = false;
      deps.onError(error);
    });
}

/** A storage container's sheet, or a container's inside it. */
function openItem(id: string, character: ActorDocument, deps: StorageDeps) {
  const bastion = findBastionActor(character, deps.port);
  (bastion?.items.get(id) as Openable | undefined)?.sheet?.render(true);
}

/** Foundry's drag data for an item, as the container's sheet gives it. */
function dragStart(event: DragEvent): void {
  const row = (event.target as Element | null)?.closest<HTMLElement>(
    "[data-ib-drag]",
  );
  const uuid = row?.dataset.ibDrag;
  if (!uuid || !event.dataTransfer) return;
  event.dataTransfer.setData(
    "text/plain",
    JSON.stringify({ type: "Item", uuid }),
  );
}

export const storagePart: TabPart<StorageDeps> = {
  tab: "storage",
  html: (character, deps, l) => {
    const bastion = findBastionActor(character, deps.port);
    if (!bastion)
      return `<p class="ib-muted">${escapeHtml(l(`${MODULE_ID}.bastion.notReady`))}</p>`;
    const model = readStorage(character, bastion, l);
    return [
      purseCardHtml(depositState(character, bastion, deps), character.name, l),
      storageHtml(model, character.name, deps.canManage(character), l),
    ].join("");
  },
  wire: (panel, app, character, deps) => {
    wirePurse(panel, app, character, deps);
    panel.addEventListener("click", (event) => {
      const button = (event.target as Element | null)?.closest<
        HTMLButtonElement & Pressed
      >("[data-ib-store-take], [data-ib-store-open]");
      const data = button?.dataset ?? {};
      if (button && data.ibStoreTake) takeItem(button, character, app, deps);
      else if (data.ibStoreOpen) openItem(data.ibStoreOpen, character, deps);
    });
    panel.addEventListener("dragstart", (event) => {
      dragStart(event as DragEvent);
    });
  },
};
