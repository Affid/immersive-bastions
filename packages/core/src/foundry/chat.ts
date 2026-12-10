import { MODULE_ID } from "../constants.ts";
import { ADOPT_CARD } from "./adopt-card.ts";
import type { LockedBatch } from "../domain/completion.ts";
import { isOpen, type LedgerEntry } from "../domain/ledger.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { HookBus } from "./completions.ts";
import { flag, FLAG, readLedger } from "./flags.ts";
import { lockedOf } from "./room-store.ts";
import { buttonsHtml, type CardButton, escapeHtml, goldText } from "./html.ts";
import { refusalText } from "./gm-refusal.ts";
import { addHoldButtons, HOLD_CARD } from "./hold-card.ts";
import type { GmAnswer } from "./gm-request.ts";
import { SETTLE_ACTION } from "./gm-settle.ts";
import type { PaymentDeps } from "./payments.ts";
import {
  isFacility,
  type ActorDocument,
  type ChatMessageDocument,
  type FacilityItem,
} from "./types.ts";

export interface ChatDeps extends PaymentDeps {
  /** Draws a chat message again, so its buttons follow the ledger. */
  readonly rerender: (message: ChatMessageDocument) => void;
  /** Asks the active GM's client to run an action (gm-request.ts). */
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  /** An event card's buttons for its open choice (choice-buttons.ts). */
  readonly choices?: (
    container: Element | null,
    message: ChatMessageDocument,
    character: ActorDocument | undefined,
  ) => void;
  /** A training card's "Who trained?" button (training-ask.ts). */
  readonly training?: (
    container: Element | null,
    message: ChatMessageDocument,
    character: ActorDocument | undefined,
  ) => void;
  /** An Observatory's or Theater's card's button (rest-choose.ts). */
  readonly restChoice?: (
    container: Element | null,
    message: ChatMessageDocument,
    character: ActorDocument | undefined,
  ) => void;
  /** A research card's buttons for the GM (research-buttons.ts). */
  readonly research?: (
    container: Element | null,
    message: ChatMessageDocument,
    character: ActorDocument | undefined,
  ) => void;
  /** A first meeting's card's button for the GM (adopt-card.ts). */
  readonly adopt?: (container: Element | null) => void;
}

const T = `${MODULE_ID}.cards`;

/** The module's own cards: results locked, or an order waiting for money. */
type CardKind = "locked" | "awaiting";
/**
 * Cards that may carry pay buttons; events carry them for a bribe, and
 * upkeep cards for an army that went unfed.
 */
const CARD_KINDS: readonly string[] = [
  "locked",
  "awaiting",
  "event",
  "held",
  "upkeep",
  "research",
  "training",
  "gift",
  "theater",
  ADOPT_CARD,
];

function cardData(
  kind: CardKind,
  facility: FacilityItem,
  entry: LedgerEntry,
  text: string,
): object {
  const character = facility.parent;
  return {
    speaker: { actor: character?.id ?? null, alias: facility.name },
    content: `<div class="immersive-bastions-card"><p>${text}</p></div>`,
    flags: {
      [MODULE_ID]: {
        [FLAG.card]: kind,
        [FLAG.ledgerId]: entry.id,
        actorUuid: character?.uuid ?? null,
      },
    },
  };
}

/** The card that tells the owner finished results wait for payment. */
export function lockedCardData(
  facility: FacilityItem,
  batch: LockedBatch,
  entry: LedgerEntry,
  deps: Pick<ChatDeps, "port">,
): object {
  const text = deps.port.localize(`${T}.locked.text`, {
    facility: escapeHtml(facility.name),
    gold: goldText(entry.amountGp),
    count: String(batch.items.reduce((n, i) => n + i.quantity, 0)),
  });
  return cardData("locked", facility, entry, text);
}

/** A new card for an order that waits for payment and has lost its own. */
export function awaitingCardData(
  facility: FacilityItem,
  entry: LedgerEntry,
  deps: Pick<ChatDeps, "port">,
): object {
  const text = deps.port.localize(`${T}.awaiting.text`, {
    facility: escapeHtml(facility.name),
    gold: goldText(entry.amountGp),
  });
  return cardData("awaiting", facility, entry, text);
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

/** Forfeit only where finished results are locked for this very entry. */
function canForfeit(
  character: ActorDocument,
  entry: LedgerEntry,
  kind: string,
  deps: ChatDeps,
): boolean {
  const facility = character.items.get(entry.facilityId);
  const bastion = findBastionActor(character, deps.port);
  return (
    kind === "locked" &&
    isFacility(facility) &&
    lockedOf(bastion, facility.id)?.ledgerId === entry.id
  );
}

/** What the card's entry offers this user, by the card's kind. */
export function cardButtons(
  entry: LedgerEntry,
  character: ActorDocument,
  kind: string,
  deps: ChatDeps,
): CardButton[] {
  if (!deps.canManage(character)) return [];
  const label = (key: string): string =>
    deps.port.localize(`${T}.buttons.${key}`, {
      gold: goldText(entry.amountGp),
    });
  const buttons: CardButton[] = [
    { action: "pay", label: label("pay"), icon: "fa-coins" },
  ];
  if (canForfeit(character, entry, kind, deps))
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
  if (deps.isGM() && kind === "upkeep")
    buttons.push({
      action: "disband",
      label: label("disband"),
      icon: "fa-flag",
    });
  return buttons;
}

const OUTCOME = /^[a-z][a-z-]{0,39}$/;
/** Outcomes that mean the request went through. */
const DONE: ReadonlySet<string> = new Set([
  "settled",
  "deposited",
  "accepted",
  "reset",
  "taken",
  "cast",
  "declined",
  "dismissed",
  "applied",
  "chosen",
  "sent",
  "found",
  "answered",
  "dropped",
  "picked",
  "cleared",
  "poured",
  "trained",
  "meditating",
  "stopped",
  "given",
  "performed",
  "studying",
]);

/** The GM's answer as the player reads it; true when it was settled. */
export function tellOutcome(
  answer: GmAnswer,
  key: string,
  port: PaymentDeps["port"],
): boolean {
  if (!answer.ok) {
    port.notify("warn", refusalText(answer.code, port));
    return false;
  }
  const outcome = typeof answer.value === "string" ? answer.value : "";
  if (!OUTCOME.test(outcome)) return false;
  const done = DONE.has(outcome);
  port.notify(done ? "info" : "warn", port.localize(`${key}.${outcome}`));
  return done;
}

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
      const payload = { characterUuid: character.uuid, entryId, how: action };
      deps
        .askGm(SETTLE_ACTION, payload)
        .then((answer) => {
          if (tellOutcome(answer, `${T}.outcome`, deps.port))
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
  kind: string,
  deps: ChatDeps,
): void {
  if (!container || !character) return;
  const entry = openEntry(character, entryId, deps);
  if (!entry) return;
  container.insertAdjacentHTML(
    "beforeend",
    buttonsHtml(cardButtons(entry, character, kind, deps)),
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
 * Draws again the cards of ledger entries and event choices that
 * changed. The entry of a new order is written just after its card, and
 * payments and answers made elsewhere change what each card offers.
 */
function rerenderLedgerCards(changes: unknown, deps: ChatDeps): void {
  const flags = (changes as { flags?: Record<string, unknown> }).flags;
  const ours = flags?.[MODULE_ID] as
    | {
        ledger?: object;
        eventChoices?: object;
        researchRequests?: object;
        trainings?: object;
      }
    | undefined;
  const changed = new Set([
    ...Object.keys(ours?.ledger ?? {}),
    ...Object.keys(ours?.eventChoices ?? {}),
    ...Object.keys(ours?.researchRequests ?? {}),
    ...Object.keys(ours?.trainings ?? {}),
  ]);
  if (changed.size === 0) return;
  const named = (message: ChatMessageDocument, key: string): boolean => {
    const id = flag(message, key);
    return typeof id === "string" && changed.has(id);
  };
  for (const message of deps.messages())
    if (
      named(message, FLAG.ledgerId) ||
      named(message, FLAG.choiceId) ||
      named(message, FLAG.requestId) ||
      named(message, FLAG.trainingId)
    )
      deps.rerender(message);
}

/** The module's own card: its buttons, by kind, if a GM's client made it. */
function decorateCard(
  message: ChatMessageDocument,
  html: HTMLElement,
  deps: ChatDeps,
): void {
  const entryId = flag(message, FLAG.ledgerId);
  const kind = flag(message, FLAG.card);
  if (kind === HOLD_CARD) {
    addHoldButtons(message, html, {
      ...deps,
      tell: (answer, key) => tellOutcome(answer, key, deps.port),
    });
    return;
  }
  if (typeof kind !== "string" || !CARD_KINDS.includes(kind)) return;
  if (message.author?.isGM !== true) return;
  const container = html.querySelector(".immersive-bastions-card");
  const character = characterOf(message, deps);
  if (typeof entryId === "string")
    addButtons(container, character, entryId, kind, deps);
  if (kind === "event" || kind === "held")
    deps.choices?.(container, message, character);
  if (kind === "research") deps.research?.(container, message, character);
  if (kind === "training") deps.training?.(container, message, character);
  if (kind === "gift" || kind === "theater")
    deps.restChoice?.(container, message, character);
  if (kind === ADOPT_CARD && deps.isGM()) deps.adopt?.(container);
}

/** dnd5e's order card: a cancelled line, and the ledger's buttons for its own. */
function decorateOrder(
  message: ChatMessageDocument,
  html: HTMLElement,
  deps: ChatDeps,
): void {
  if (message.type !== "bastionOrder") return;
  const card = html.querySelector(".order-card") ?? html;
  // A cancelled order's line, as the GM's client wrote it.
  const cancelled = flag(message, FLAG.cancelled);
  if (typeof cancelled === "string")
    card.insertAdjacentHTML(
      "beforeend",
      `<p><strong>${escapeHtml(cancelled)}</strong></p>`,
    );
  const entryId = flag(message, FLAG.ledgerId);
  if (typeof entryId !== "string") return;
  for (const native of html.querySelectorAll('[data-action="pay"]'))
    native.remove();
  addButtons(card, characterOf(message, deps), entryId, "order", deps);
}

/**
 * Pay, forfeit and waive buttons: on the module's own cards, and in
 * place of dnd5e's pay buttons on an order card the ledger tracks, so
 * nothing is paid twice. The module's cards count only when a GM's
 * client made them, so a player can't post a look-alike.
 */
export function installChatCards(hooks: HookBus, deps: ChatDeps): void {
  hooks.on(
    "renderChatMessageHTML",
    (message: ChatMessageDocument, html: HTMLElement) => {
      decorateCard(message, html, deps);
    },
  );
  hooks.on(
    "dnd5e.renderChatMessage",
    (message: ChatMessageDocument, html: HTMLElement) => {
      decorateOrder(message, html, deps);
    },
  );
  hooks.on("updateActor", (_actor: ActorDocument, changes: unknown) => {
    rerenderLedgerCards(changes, deps);
  });
}
