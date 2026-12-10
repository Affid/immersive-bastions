import { describe, expect, it } from "vitest";
import {
  layoutProblems,
  linesOf,
  type ButtonFact,
  type LayoutFacts,
} from "./layout-rules.ts";

const button = (label: string, top: number, height = 24): ButtonFact => ({
  label,
  top,
  bottom: top + height,
});

const facts = (over: Partial<LayoutFacts> = {}): LayoutFacts => ({
  groups: [],
  helps: [],
  spills: [],
  scrollWidth: 400,
  clientWidth: 400,
  ...over,
});

describe("linesOf", () => {
  it("puts buttons that share a line together, even of different heights", () => {
    // Arrange
    const buttons = [
      button("Storage", 1, 22),
      button("Harvest", 0),
      button("Delete", 32),
    ];

    // Act
    const lines = linesOf(buttons);

    // Assert
    expect(lines.map((line) => line.map((b) => b.label))).toEqual([
      ["Harvest", "Storage"],
      ["Delete"],
    ]);
  });
});

describe("layoutProblems", () => {
  it("finds nothing in a group on one line", () => {
    const group = {
      where: "footer",
      buttons: [button("A", 0), button("B", 0)],
    };

    expect(layoutProblems(facts({ groups: [group] }))).toEqual([]);
  });

  it("names a button alone on a wrapped line", () => {
    // Arrange
    const group = {
      where: "footer",
      buttons: [
        button("Harvest", 0),
        button("Change", 0),
        button("Storage", 32),
      ],
    };

    // Act
    const problems = layoutProblems(facts({ groups: [group] }));

    // Assert
    expect(problems).toEqual([
      'footer: "Storage" alone on line 2 of 2 (buttons 2+1)',
    ]);
  });

  it("names a button alone on a wrapped line even at the row's end", () => {
    // Arrange
    const group = {
      where: "footer",
      buttons: [
        button("Harvest", 0),
        button("Storage", 0),
        button("Delete", 32),
      ],
    };

    // Act
    const problems = layoutProblems(facts({ groups: [group] }));

    // Assert
    expect(problems).toEqual([
      'footer: "Delete" alone on line 2 of 2 (buttons 2+1)',
    ]);
  });

  it("lets a group stack one button per line", () => {
    const stacked = {
      where: "td",
      buttons: [button("Pay", 0), button("Waive", 32)],
    };

    expect(layoutProblems(facts({ groups: [stacked] }))).toEqual([]);
  });

  it("names a help button alone on its line", () => {
    const helps = [
      { where: "h3", sharesLine: true },
      { where: "p.ib-row", sharesLine: false },
    ];

    expect(layoutProblems(facts({ helps }))).toEqual([
      'p.ib-row: "?" alone on its line',
    ]);
  });

  it("names content wider than the window, and boxes past their parent", () => {
    // Arrange
    const spills = [{ where: "span.ib-badge", by: 12 }];

    // Act
    const problems = layoutProblems(
      facts({ spills, scrollWidth: 430, clientWidth: 400 }),
    );

    // Assert
    expect(problems).toEqual([
      "the content is 430 px wide in 400 px",
      "span.ib-badge: 12 px past its box",
    ]);
  });

  it("allows a pixel of rounding in the width", () => {
    expect(
      layoutProblems(facts({ scrollWidth: 401, clientWidth: 400 })),
    ).toEqual([]);
  });
});
