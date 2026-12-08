import { creditCopper } from "../domain/money.ts";
import { applyPayment } from "./payments.ts";
import { presenceOf } from "./turn-engine.ts";

/**
 * What the order change chunk uses of the entry's rules, handed to it
 * rather than imported (docs/PLAN.md 13, items 115 and 185): its imports
 * of these made the bundler split the entry.
 */
export const orderKit = { applyPayment, creditCopper, presenceOf };

export type OrderKit = typeof orderKit;
