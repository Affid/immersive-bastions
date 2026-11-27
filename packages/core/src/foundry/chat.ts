import { MODULE_ID } from "../constants.ts";
import type { LockedBatch } from "../domain/completion.ts";
import { isOpen, type LedgerEntry } from "../domain/ledger.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { HookBus } from "./completions.ts";
import { flag, FLAG, readLedger } from "./flags.ts";
import { buttonsHtml, escapeHtml, type CardButton } from "./html.ts";
import {
  forfeitEntry,
  payEntry,
  waiveEntry,
  type PaymentDeps,
  type SettleOutcome,
} from "./payments.ts";
import type {
  ActorDocument,
  ChatMessageDocument,
  FacilityItem,
} from "./types.ts";

export interface ChatDeps extends PaymentDeps {
  readonly onError: (error: unknown) => void;
  readonly isGM: () => boolean;
  /** Whether this user may pay for the character: its owner or a GM. */
  readonly canManage: (character: ActorDocument) => boolean;
  /** Draws a chat message again, so its buttons follow the ledger. */
  readonly rerender: (message: ChatMessageDocument) => void;
}

const T = `${MODULE_ID}.cards`;
const LOCKED_CARD = "locked";

/** The chat card that tells the owner finished results wait for payment. */
export function lockedCardData(
  facility: FacilityItem,
  batch: LockedBatch,
  entry: LedgerEntry,
  deps: Pick<ChatDeps, "port">,
): object {
  const character = facility.parent;
  const text = deps.port.localize(`${T}.locked.text`, {
    facility: escapeHtml(facility.name),
    gold: String(entry.amountGp),
    count: String(batch.items.reduce((n, i) => n + i.quantity, 0)),
  });
  return {
    speaker: { actor: character?.id ?? null, alias: facility.name },
    content: `<div class="immersive-bastions-card"><p>${text}</p></div>`,
    flags: {
      [MODULE_ID]: {
        [FLAG.card]: LOCKED_CARD,
        [FLAG.ledgerId]: entry.id,
        actorUuid: character?.uuid ?? null,
      },
    },
  };
}

function openEntry(
  character: ActorDocument,
  id: string,
  deps: ChatDeps,
): LedgerEntry | undefined {
  const bastion = findBastionActor(character, deps.port);
  const entry = bastion ? readLedger(bastion)[id] : undefined;
  return entry && isOpen(entry) ? entry : undefined;
}

function buttonsFor(
  entry: LedgerEntry,
  character: ActorDocument,
  deps: ChatDeps,
): CardButton[] {
  if (!deps.canManage(character)) return [];
  const label = (key: string): string =>
    deps.port.localize(`${T}.buttons.${key}`, { gold: String(entry.amountGp) });
  const buttons: CardButton[] = [
    { action: "pay", label: label("pay"), icon: "fa-coins" },
  ];
  if (entry.status === "locked")
    buttons.push({
      action: "forfeit",
      label: label("forfeit"),
      icon: "fa-trash",
    });
  if (deps.isGM())
    buttons.push({
      action: "waive",
      label: label("waive"),
      icon: "fa-hand-holding-heart",
    });
  return buttons;
}

const ACTIONS: Readonly<
  Record<
    CardButton["action"],
    (c: ActorDocument, id: string, d: PaymentDeps) => Promise<SettleOutcome>
  >
> = { pay: payEntry, forfeit: forfeitEntry, waive: waiveEntry };

function wire(
  html: HTMLElement,
  character: ActorDocument,
  entryId: string,
  deps: ChatDeps,
): void {
  for (const button of html.querySelectorAll<HTMLButtonElement>(
    "[data-ib-action]",
  )) {
    button.addEventListener("click", () => {
      const action = button.dataset.ibAction as CardButton["action"];
      button.disabled = true;
      ACTIONS[action](character, entryId, deps)
        .then((outcome) => {
          deps.port.notify(
            outcome === "settled" ? "info" : "warn",
            deps.port.localize(`${T}.outcome.${outcome}`),
          );
          if (outcome === "settled")
            html.querySelector(".immersive-bastions-buttons")?.remove();
          else button.disabled = false;
        })
        .catch((error: unknown) => {
          button.disabled = false;
          deps.onError(error);
        });
    });
  }
}

function addButtons(
  container: Element | null,
  character: ActorDocument | undefined,
  entryId: string,
  deps: ChatDeps,
): void {
  if (!container || !character) return;
  const entry = openEntry(character, entryId, deps);
  if (!entry) return;
  container.insertAdjacentHTML(
    "beforeend",
    buttonsHtml(buttonsFor(entry, character, deps)),
  );
  wire(container as HTMLElement, character, entryId, deps);
}

function characterOf(
  message: ChatMessageDocument,
  deps: ChatDeps,
): ActorDocument | undefined {
  const uuid = flag(message, "actorUuid");
  if (typeof uuid === "string")
    return deps.port.fromUuidSync(uuid) as ActorDocument | undefined;
  const id = message.speaker.actor;
  return id ? deps.port.getActor(id) : undefined;
}

/**
 * Draws again the cards of ledger entries that changed. The entry of a
 * new order is written just after its card, and payments made elsewhere
 * change what each client's card should offer.
 */
function rerenderLedgerCards(changes: unknown, deps: ChatDeps): void {
  const flags = (changes as { flags?: Record<string, unknown> }).flags;
  const ledger = (flags?.[MODULE_ID] as { ledger?: object } | undefined)
    ?.ledger;
  if (!ledger) return;
  const changed = new Set(Object.keys(ledger));
  for (const message of deps.messages()) {
    const entryId = flag(message, FLAG.ledgerId);
    if (typeof entryId === "string" && changed.has(entryId))
      deps.rerender(message);
  }
}

/**
 * Pay, forfeit and waive buttons: on the module's own locked-results
 * cards, and in place of dnd5e's pay buttons on an order card the
 * ledger tracks, so nothing is paid twice.
 */
export function installChatCards(hooks: HookBus, deps: ChatDeps): void {
  hooks.on(
    "renderChatMessageHTML",
    (message: ChatMessageDocument, html: HTMLElement) => {
      const entryId = flag(message, FLAG.ledgerId);
      if (
        flag(message, FLAG.card) !== LOCKED_CARD ||
        typeof entryId !== "string"
      )
        return;
      addButtons(
        html.querySelector(".immersive-bastions-card"),
        characterOf(message, deps),
        entryId,
        deps,
      );
    },
  );

  hooks.on(
    "dnd5e.renderChatMessage",
    (message: ChatMessageDocument, html: HTMLElement) => {
      const entryId = flag(message, FLAG.ledgerId);
      if (message.type !== "bastionOrder" || typeof entryId !== "string")
        return;
      for (const native of html.querySelectorAll('[data-action="pay"]'))
        native.remove();
      addButtons(
        html.querySelector(".order-card") ?? html,
        characterOf(message, deps),
        entryId,
        deps,
      );
    },
  );

  hooks.on("updateActor", (_actor: ActorDocument, changes: unknown) => {
    rerenderLedgerCards(changes, deps);
  });
}
