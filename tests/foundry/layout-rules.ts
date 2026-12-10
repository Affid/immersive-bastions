// What the layout spec counts as a problem (docs/PLAN-LAYOUT.md, step
// 11), worked out from plain facts the page reports (layout-facts.ts),
// so the rules can be tested without Foundry.

/** A button of a group that wraps, where the page drew it. */
export interface ButtonFact {
  readonly label: string;
  readonly top: number;
  readonly bottom: number;
  /** Pushed to the end of its row (`.ib-end`), so it may wrap alone. */
  readonly end: boolean;
}

/** The buttons of one container whose items wrap. */
export interface GroupFact {
  readonly where: string;
  readonly buttons: readonly ButtonFact[];
}

/** A "?" guide link: does it share a line with what it explains? */
export interface HelpFact {
  readonly where: string;
  readonly sharesLine: boolean;
}

/** A box that reaches past the right edge of its parent. */
export interface SpillFact {
  readonly where: string;
  readonly by: number;
}

export interface LayoutFacts {
  readonly groups: readonly GroupFact[];
  readonly helps: readonly HelpFact[];
  readonly spills: readonly SpillFact[];
  /** The window content's width with its overflow, and without. */
  readonly scrollWidth: number;
  readonly clientWidth: number;
}

/** Below this many pixels of overlap, two boxes are on different lines. */
const LINE_OVERLAP = 2;
/** Rounding allowed when comparing widths. */
const ROUNDING = 1;

/** The buttons grouped by line, top to bottom. */
export function linesOf(
  buttons: readonly ButtonFact[],
): readonly (readonly ButtonFact[])[] {
  const sorted = [...buttons].sort((a, b) => a.top - b.top);
  return sorted.reduce<readonly (readonly ButtonFact[])[]>((lines, b) => {
    const last = lines.at(-1);
    const shares = last?.some(
      (o) => b.top < o.bottom - LINE_OVERLAP && b.bottom > o.top + LINE_OVERLAP,
    );
    return last && shares
      ? [...lines.slice(0, -1), [...last, b]]
      : [...lines, [b]];
  }, []);
}

function orphans(group: GroupFact): readonly string[] {
  const lines = linesOf(group.buttons);
  if (lines.length < 2 || lines.every((line) => line.length === 1)) return [];
  const counts = lines.map((line) => line.length).join("+");
  return lines.flatMap((line, i) => {
    const [only] = line;
    return i > 0 && line.length === 1 && only && !only.end
      ? [
          `${group.where}: "${only.label}" alone on line ${String(i + 1)} of ${String(lines.length)} (buttons ${counts})`,
        ]
      : [];
  });
}

/** Every problem, in words that say where. */
export function layoutProblems(facts: LayoutFacts): readonly string[] {
  const wide =
    facts.scrollWidth > facts.clientWidth + ROUNDING
      ? [
          `the content is ${String(facts.scrollWidth)} px wide in ${String(facts.clientWidth)} px`,
        ]
      : [];
  return [
    ...facts.groups.flatMap(orphans),
    ...facts.helps
      .filter((help) => !help.sharesLine)
      .map((help) => `${help.where}: "?" alone on its line`),
    ...wide,
    ...facts.spills.map(
      (spill) => `${spill.where}: ${String(spill.by)} px past its box`,
    ),
  ];
}
