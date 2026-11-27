/**
 * Foundry runs a query's handler in every tab of the user it is sent to,
 * and takes the first answer. A GM with two tabs open would pay twice.
 * The browser's Web Locks pick one leading tab per GM user; the others
 * leave requests to it. Web Locks need https or localhost; without them
 * every tab leads, as before.
 */
export interface LockManagerLike {
  request(
    name: string,
    options: { mode: "exclusive"; ifAvailable?: boolean },
    callback: (lock: unknown) => Promise<unknown>,
  ): Promise<unknown>;
}

export interface TabLeader {
  /** Resolves once this tab knows whether it leads; asks on first use. */
  decided(): Promise<void>;
  isLeader(): boolean;
}

/** Held until the tab closes. */
const forever = (): Promise<never> => new Promise<never>(() => undefined);

export function electLeader(
  locks: LockManagerLike | undefined,
  name: string,
  onError: (error: unknown) => void,
): TabLeader {
  if (!locks) return { decided: () => Promise.resolve(), isLeader: () => true };
  let leading = false;
  let decision: Promise<void> | undefined;
  const lead = (): Promise<never> => {
    leading = true;
    return forever();
  };
  const elect = (): Promise<void> =>
    new Promise<void>((settle) => {
      const tryNow = locks.request(
        name,
        { mode: "exclusive", ifAvailable: true },
        (lock) => {
          settle();
          if (lock) return lead();
          // Another tab leads; wait in line to take over when it closes.
          locks.request(name, { mode: "exclusive" }, lead).catch(onError);
          return Promise.resolve();
        },
      );
      tryNow.catch((error: unknown) => {
        // Better two tabs answering than none.
        leading = true;
        onError(error);
        settle();
      });
    });
  return {
    decided: () => (decision ??= elect()),
    isLeader: () => leading,
  };
}
