/**
 * Runs tasks with the same key one after another, so two of them never
 * read and write the same documents at once (two rooms paying gold into
 * one purse in the same turn, say). Tasks with other keys run freely.
 */
export type Serializer = <T>(key: string, task: () => Promise<T>) => Promise<T>;

export function createSerializer(): Serializer {
  const tails = new Map<string, Promise<unknown>>();
  return <T>(key: string, task: () => Promise<T>): Promise<T> => {
    const previous = tails.get(key) ?? Promise.resolve();
    const run = previous.then(task, task);
    const tail = run.catch(() => undefined);
    tails.set(key, tail);
    void tail.then(() => {
      if (tails.get(key) === tail) tails.delete(key);
    });
    return run;
  };
}
