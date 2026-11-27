type Method = (...args: never[]) => unknown;

type MethodKeys<T> = {
  [K in keyof T]: T[K] extends Method ? K : never;
}[keyof T];

/**
 * Replaces `target[name]` on the instance with `wrapper`, which receives
 * the method it replaced, bound to `target`. A method another module put
 * on the instance earlier stays in the chain. (libWrapper isn't a
 * dependency; see docs/PLAN.md, decision 9.)
 */
export function wrapMethod<T extends object, K extends MethodKeys<T>>(
  target: T,
  name: K,
  wrapper: T[K] extends (...args: infer A) => infer R
    ? (original: (...args: A) => R, ...args: A) => R
    : never,
): void {
  const previous: unknown = target[name];
  if (typeof previous !== "function")
    throw new TypeError(`"${String(name)}" is not a method`);
  const original = (previous as Method).bind(target) as never;
  const replaced = (...args: never[]): unknown =>
    (wrapper as (original: never, ...args: never[]) => unknown)(
      original,
      ...args,
    );
  Object.defineProperty(target, name, {
    value: replaced,
    configurable: true,
    writable: true,
  });
}
