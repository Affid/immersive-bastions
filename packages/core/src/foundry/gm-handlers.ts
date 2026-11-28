import { refused, type GmAnswer, type GmRequest } from "./gm-request.ts";
import type { Serializer } from "./serial.ts";
import type { TabLeader } from "./tab-leader.ts";

/**
 * The active GM's side of requests: checks what came in, waits for the
 * module to start, and runs one request at a time per character. Who asked
 * comes from the server, never from the request.
 */

/** The asking user, as the server named them. */
export interface Caller {
  readonly id: string;
  readonly isGM: boolean;
}

/** A checked request, ready to run under its character's key. */
export interface Prepared {
  readonly key: string;
  run(): Promise<GmAnswer>;
}

/** Checks a payload and the caller; a refusal when either is wrong. */
export type GmAction = (
  payload: unknown,
  caller: Caller,
) => Prepared | GmAnswer;

export interface HandlerDeps {
  readonly actions: Readonly<Record<string, GmAction>>;
  /** Resolves once the module's ready step has run. */
  readonly started: () => Promise<void>;
  readonly isActiveGm: () => boolean;
  readonly leader: TabLeader;
  readonly serial: Serializer;
  readonly delay: (ms: number) => Promise<void>;
  readonly onError: (error: unknown) => void;
  /** Real time in milliseconds, for the limit on requests per user. */
  readonly now: () => number;
}

export interface RequestHandler {
  /** Foundry's query handler: `(data, { user, timeout })`. */
  onQuery(data: unknown, context: unknown): Promise<GmAnswer>;
  /** The GM's own requests, run on this client. */
  local(request: GmRequest, caller: Caller): Promise<GmAnswer>;
}

/**
 * A tab that doesn't lead answers late, after the leading tab, whose
 * answer Foundry takes; by then the asking client has given up.
 */
export const FOLLOWER_WAIT_MS = 60_000;

/** The most requests one user may send in any LIMIT_WINDOW_MS. */
export const LIMIT_REQUESTS = 20;
export const LIMIT_WINDOW_MS = 10_000;

/** Whether a user may send one more request now; remembers it if so. */
type Limiter = (userId: string) => boolean;

function createLimiter(now: () => number): Limiter {
  const sent = new Map<string, readonly number[]>();
  return (userId) => {
    const at = now();
    const recent = (sent.get(userId) ?? []).filter(
      (time) => at - time < LIMIT_WINDOW_MS,
    );
    if (recent.length >= LIMIT_REQUESTS) {
      sent.set(userId, recent);
      return false;
    }
    sent.set(userId, [...recent, at]);
    return true;
  };
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function readRequest(
  data: unknown,
  actions: HandlerDeps["actions"],
): GmRequest | undefined {
  if (!isRecord(data) || typeof data.action !== "string") return undefined;
  if (!Object.hasOwn(actions, data.action)) return undefined;
  return { action: data.action, payload: data.payload };
}

function readCaller(context: unknown): Caller | undefined {
  const user = isRecord(context) ? context.user : undefined;
  if (!isRecord(user) || typeof user.id !== "string") return undefined;
  return { id: user.id, isGM: user.isGM === true };
}

async function runChecked(
  request: GmRequest,
  caller: Caller,
  deps: HandlerDeps,
): Promise<GmAnswer> {
  await deps.started();
  if (!deps.isActiveGm()) return refused("not-active-gm");
  const action = deps.actions[request.action];
  const prepared = action?.(request.payload, caller);
  if (!prepared) return refused("malformed");
  if (!("run" in prepared)) return prepared;
  return deps.serial(prepared.key, () => prepared.run());
}

async function guarded(
  run: () => Promise<GmAnswer>,
  deps: HandlerDeps,
): Promise<GmAnswer> {
  try {
    return await run();
  } catch (error: unknown) {
    deps.onError(error);
    return refused("failed");
  }
}

export function createRequestHandler(deps: HandlerDeps): RequestHandler {
  const allowed = createLimiter(deps.now);
  return {
    onQuery: (data, context) =>
      guarded(async () => {
        const request = readRequest(data, deps.actions);
        const caller = readCaller(context);
        if (!request || !caller) return refused("malformed");
        // At once: a client that isn't the active GM has nothing to wait for.
        if (!deps.isActiveGm()) return refused("not-active-gm");
        if (!allowed(caller.id)) return refused("busy");
        await deps.leader.decided();
        if (!deps.leader.isLeader()) {
          await deps.delay(FOLLOWER_WAIT_MS);
          return refused("not-active-gm");
        }
        return runChecked(request, caller, deps);
      }, deps),
    local: (request, caller) =>
      guarded(() => {
        const known = readRequest(request, deps.actions);
        return known
          ? runChecked(known, caller, deps)
          : Promise.resolve(refused("malformed"));
      }, deps),
  };
}
