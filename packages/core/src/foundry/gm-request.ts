import { MODULE_ID } from "../constants.ts";

/**
 * Asking the active GM's client to do what only it may: record and pay
 * costs, move coins and goods. Foundry's `User#query` carries the request,
 * and the server tells the GM's client who asked (docs/PLAN.md 9).
 */
export const QUERY_NAME = `${MODULE_ID}.request`;

/** How long a player's client waits for the GM's answer. */
export const ANSWER_TIMEOUT_MS = 20_000;
/** Foundry's own timeout can leave a query unsettled; ours comes later. */
const GIVE_UP_MS = ANSWER_TIMEOUT_MS + 1_000;

export type GmAnswer =
  | { readonly ok: true; readonly value?: unknown }
  | { readonly ok: false; readonly code: string };

export interface GmRequest {
  readonly action: string;
  readonly payload: unknown;
}

/** The active GM as the asking client sees it. */
export interface GmTarget {
  /** This client is the active GM's. */
  readonly self: boolean;
  query(
    name: string,
    data: object,
    options: { timeout: number },
  ): Promise<unknown>;
}

export interface GmLink {
  activeGm(): GmTarget | null;
  /** Whether this user may send queries (Foundry's `QUERY_USER`). */
  canQuery(): boolean;
  /** Runs a request on this client, when it is the active GM's. */
  local(request: GmRequest): Promise<GmAnswer>;
  delay(ms: number): Promise<void>;
  onError(error: unknown): void;
}

const CODE = /^[a-z][a-z-]{0,39}$/;

export function refused(code: string): GmAnswer {
  return { ok: false, code };
}

/** The GM's answer as it came back; anything else is a failure. */
export function readAnswer(raw: unknown): GmAnswer {
  if (typeof raw !== "object" || raw === null) return refused("failed");
  const { ok, code, value } = raw as Record<string, unknown>;
  if (ok === true) return value === undefined ? { ok } : { ok, value };
  if (ok === false && typeof code === "string" && CODE.test(code))
    return refused(code);
  return refused("failed");
}

function failed(error: unknown, link: GmLink): GmAnswer {
  if (error instanceof Error && error.message.includes("timed out"))
    return refused("timeout");
  link.onError(error);
  return refused("failed");
}

/** Asks the active GM's client to run an action; never rejects. */
export function askGm(
  link: GmLink,
  action: string,
  payload: unknown,
): Promise<GmAnswer> {
  const target = link.activeGm();
  if (!target) return Promise.resolve(refused("no-gm"));
  const request: GmRequest = { action, payload };
  if (target.self) return link.local(request);
  if (!link.canQuery()) return Promise.resolve(refused("no-query"));
  const reply = target
    .query(QUERY_NAME, request, { timeout: ANSWER_TIMEOUT_MS })
    .then(readAnswer, (error: unknown) => failed(error, link));
  const late = link.delay(GIVE_UP_MS).then(() => refused("timeout"));
  return Promise.race([reply, late]);
}
