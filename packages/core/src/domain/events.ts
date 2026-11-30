/**
 * The core Bastion Events of the 2024 DMG: which event a roll means, and
 * the arithmetic of the ones the module can resolve. Dice are rolled by
 * the caller and passed in, so results stay testable.
 */
export type EventKind =
  | "all-is-well"
  | "attack"
  | "criminal-hireling"
  | "extraordinary-opportunity"
  | "friendly-visitors"
  | "guest"
  | "lost-hirelings"
  | "magical-discovery"
  | "refugees"
  | "request-for-aid"
  | "treasure";

/** Upper end of each event's d100 range, in order. */
const RANGES: readonly (readonly [number, EventKind])[] = [
  [50, "all-is-well"],
  [55, "attack"],
  [58, "criminal-hireling"],
  [63, "extraordinary-opportunity"],
  [72, "friendly-visitors"],
  [76, "guest"],
  [79, "lost-hirelings"],
  [83, "magical-discovery"],
  [91, "refugees"],
  [98, "request-for-aid"],
  [100, "treasure"],
];

/** Whether a stored or received value names one of the DMG's events. */
export function isEventKind(value: unknown): value is EventKind {
  return RANGES.some(([, kind]) => kind === value);
}

/**
 * The events that change the bastion as soon as they apply, with nobody's
 * answer; with "Confirm event effects" on they wait for a GM (PLAN.md 8.7).
 */
const EFFECTS: ReadonlySet<EventKind> = new Set<EventKind>([
  "attack",
  "lost-hirelings",
  "friendly-visitors",
  "refugees",
  "guest",
  "treasure",
]);

export function takesEffect(kind: EventKind): boolean {
  return EFFECTS.has(kind);
}

/** The DMG module's Bastion Events results (docs/PLAN.md, Appendix B). */
const DMG_RESULTS: Readonly<Record<string, EventKind>> = {
  "8eXXiniTpOA0dhE0": "all-is-well",
  RbfXBaEb7ttisG9J: "attack",
  qmWPv5JiAyAuuF4p: "criminal-hireling",
  iMVQIjdVhzmHuGUn: "extraordinary-opportunity",
  "9EJ250iFGgJyQLUA": "friendly-visitors",
  pwHbkND92UL50Pws: "guest",
  zFIGkhzzUt42WHt4: "lost-hirelings",
  "1Er6BFvpr8WKuj16": "magical-discovery",
  MFiSNlGoQ1Q0hdba: "refugees",
  XxwxOAbEy08rpTdy: "request-for-aid",
  cortaVJmhSc3EiHv: "treasure",
};

export function eventForRoll(total: number): EventKind {
  if (!Number.isInteger(total) || total < 1 || total > 100)
    throw new RangeError(
      `A Bastion Events roll is 1 to 100, not ${String(total)}`,
    );
  const found = RANGES.find(([high]) => total <= high);
  if (!found) throw new RangeError(`No event for ${String(total)}`);
  return found[1];
}

/** By the DMG module's result id, else by the roll when there is one. */
export function eventForResult(
  resultId: string,
  total?: number,
): EventKind | undefined {
  return (
    DMG_RESULTS[resultId] ??
    (total === undefined ? undefined : eventForRoll(total))
  );
}

export interface AttackDefences {
  readonly armoryStocked: boolean;
  /** The bastion is completely enclosed by defensive walls. */
  readonly wallsComplete: boolean;
  /** Dice taken off by other means (War Room lieutenants and the like). */
  readonly diceReduction: number;
  /** A friendly monster guest defends the bastion. */
  readonly guestMonster: boolean;
  /** 6 normally; 3 for the Living Dead haunting. */
  readonly baseDice?: number;
}

const ATTACK_DICE = 6;
const WALL_REDUCTION = 2;

export function attackDice(d: AttackDefences): {
  readonly count: number;
  readonly faces: 6 | 8;
} {
  const count =
    (d.baseDice ?? ATTACK_DICE) -
    (d.wallsComplete ? WALL_REDUCTION : 0) -
    d.diceReduction;
  return { count: Math.max(0, count), faces: d.armoryStocked ? 8 : 6 };
}

export interface AttackOutcome {
  readonly deaths: number;
  /** A random special facility is damaged and can't be used next turn. */
  readonly facilityShutDown: boolean;
  readonly armoryExpended: boolean;
  readonly guestMonsterLeaves: boolean;
}

/** An attack's result from its dice and the defenders the bastion has. */
export function resolveAttack(
  d: AttackDefences,
  rolls: readonly number[],
  defenders: number,
): AttackOutcome {
  if (d.guestMonster)
    return {
      deaths: 0,
      facilityShutDown: false,
      armoryExpended: false,
      guestMonsterLeaves: true,
    };
  const deaths = Math.min(defenders, rolls.filter((r) => r === 1).length);
  return {
    deaths,
    facilityShutDown: defenders - deaths === 0,
    armoryExpended: d.armoryStocked,
    guestMonsterLeaves: false,
  };
}

const AID_TARGET = 10;
const ARMORY_FACES = 8;
const PLAIN_FACES = 6;

/**
 * Request for Aid's dice: one per defender sent, d8s instead of d6s while
 * the Armory is stocked (it is then used up).
 */
export function aidDice(
  sent: number,
  armoryStocked: boolean,
): { readonly count: number; readonly faces: 6 | 8 } {
  if (!Number.isInteger(sent) || sent < 1)
    throw new Error("Send at least one defender");
  return { count: sent, faces: armoryStocked ? ARMORY_FACES : PLAIN_FACES };
}

/** Draws an Extraordinary Opportunity's reroll may take before giving up. */
export const MAX_REDRAWS = 20;

/**
 * Extraordinary Opportunity's reroll: any event but itself stands; itself
 * means draw again (undefined), and after MAX_REDRAWS draws all is well.
 */
export function afterRedraw(
  kind: EventKind,
  draws: number,
): EventKind | undefined {
  if (kind !== "extraordinary-opportunity") return kind;
  return draws >= MAX_REDRAWS ? "all-is-well" : undefined;
}

/** One d6 per defender sent, and the 1d6 for the reward (times 100 gp). */
export function requestForAid(
  defenderRolls: readonly number[],
  rewardRoll: number,
): { readonly rewardGp: number; readonly defenderKilled: boolean } {
  if (defenderRolls.length === 0) throw new Error("Send at least one defender");
  const total = defenderRolls.reduce((sum, r) => sum + r, 0);
  const full = rewardRoll * 100;
  return total >= AID_TARGET
    ? { rewardGp: full, defenderKilled: false }
    : { rewardGp: Math.floor(full / 2), defenderKilled: true };
}

export type GuestKind = "renowned" | "sanctuary" | "mercenary" | "monster";

const GUESTS: readonly GuestKind[] = [
  "renowned",
  "sanctuary",
  "mercenary",
  "monster",
];

export function guestFor(d4: number): GuestKind {
  const guest = GUESTS[d4 - 1];
  if (!guest) throw new RangeError(`A guest roll is 1 to 4, not ${String(d4)}`);
  return guest;
}

export type Treasure =
  | { readonly kind: "art"; readonly valueGp: 25 | 250 | 750 | 2500 }
  | { readonly kind: "magic"; readonly rarity: "common" | "uncommon" | "rare" };

const TREASURE: readonly (readonly [number, Treasure])[] = [
  [40, { kind: "art", valueGp: 25 }],
  [63, { kind: "art", valueGp: 250 }],
  [73, { kind: "art", valueGp: 750 }],
  [75, { kind: "art", valueGp: 2500 }],
  [90, { kind: "magic", rarity: "common" }],
  [98, { kind: "magic", rarity: "uncommon" }],
  [100, { kind: "magic", rarity: "rare" }],
];

export function treasureFor(d100: number): Treasure {
  const found = TREASURE.find(([high]) => d100 <= high);
  if (!found || d100 < 1)
    throw new RangeError(`A treasure roll is 1 to 100, not ${String(d100)}`);
  return found[1];
}
