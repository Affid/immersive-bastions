import { MODULE_ID } from "../constants.ts";
import {
  createRequestHandler,
  type Caller,
  type GmAction,
  type RequestHandler,
} from "./gm-handlers.ts";
import {
  askGm,
  QUERY_NAME,
  refused,
  type GmAnswer,
  type GmLink,
  type GmRequest,
} from "./gm-request.ts";
import type { Serializer } from "./serial.ts";
import {
  electLeader,
  type LockManagerLike,
  type TabLeader,
} from "./tab-leader.ts";

/** Foundry's users and queries as the request channel uses them. */
interface QueryUser {
  readonly id: string;
  query(
    name: string,
    data: object,
    options: { timeout: number },
  ): Promise<unknown>;
}

interface GmGlobals {
  CONFIG: {
    queries: Record<string, (data: unknown, context: unknown) => unknown>;
  };
  game: {
    user: { id: string; isGM: boolean; can(permission: string): boolean };
    users: { activeGM?: QueryUser | null };
  };
  navigator?: { locks?: LockManagerLike };
}

const live = (): GmGlobals => globalThis as unknown as GmGlobals;

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** Called in `init`: queries replayed at the GM's login find the handler. */
export function registerGmQueries(handler: RequestHandler): void {
  live().CONFIG.queries[QUERY_NAME] = (data, context) =>
    handler.onQuery(data, context);
}

/** This client's user, as a caller of its own requests. */
export function selfCaller(): Caller {
  const { user } = live().game;
  return { id: user.id, isGM: user.isGM };
}

/** The asking side, over Foundry's users; `local` runs the GM's own. */
export function liveGmLink(
  local: (request: GmRequest) => Promise<GmAnswer>,
  onError: (error: unknown) => void,
): GmLink {
  return {
    activeGm: () => {
      const { game } = live();
      const gm = game.users.activeGM;
      if (!gm) return null;
      return {
        self: gm.id === game.user.id,
        query: (name, data, options) => gm.query(name, data, options),
      };
    },
    canQuery: () => live().game.user.can("QUERY_USER"),
    local,
    delay,
    onError,
  };
}

/** One leading tab per GM user, decided on the first request. */
export function liveLeader(onError: (error: unknown) => void): TabLeader {
  let leader: TabLeader | undefined;
  const get = (): TabLeader => {
    const g = live();
    leader ??= electLeader(
      g.navigator?.locks,
      `${MODULE_ID}:gm:${g.game.user.id}`,
      onError,
    );
    return leader;
  };
  return {
    decided: () => get().decided(),
    isLeader: () => get().isLeader(),
  };
}

/** The request channel, both sides, built in `init`. */
export interface GmChannel {
  /** Asks the active GM's client to run an action. */
  readonly ask: (action: string, payload: unknown) => Promise<GmAnswer>;
  /**
   * Builds the GM's side once its actions exist, and registers it.
   * Requests run in `serial`, the queue per character that deliveries,
   * upkeep and the check before an advance share.
   */
  install(
    actions: Readonly<Record<string, GmAction>>,
    isActiveGm: () => boolean,
    serial: Serializer,
  ): void;
  /** Lets requests that arrived during startup run. */
  markStarted(): void;
}

export function liveGmChannel(onError: (error: unknown) => void): GmChannel {
  let requests: RequestHandler | undefined;
  let markStarted = (): void => undefined;
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });
  const link = liveGmLink(
    (request) =>
      requests
        ? requests.local(request, selfCaller())
        : Promise.resolve(refused("failed")),
    onError,
  );
  return {
    ask: (action, payload) => askGm(link, action, payload),
    install: (actions, isActiveGm, serial) => {
      requests = createRequestHandler({
        actions,
        started: () => started,
        isActiveGm,
        leader: liveLeader(onError),
        serial,
        delay,
        onError,
        now: () => Date.now(),
      });
      registerGmQueries(requests);
    },
    markStarted: () => {
      markStarted();
    },
  };
}
