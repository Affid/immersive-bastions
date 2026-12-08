import { describe, expect, it, vi } from "vitest";
import {
  GUIDE_SECTIONS,
  guideLinkHtml,
  wireGuideLinks,
} from "../../src/foundry/guide-link.ts";

const G = "immersive-bastions.guide";
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}(${JSON.stringify(data)})` : key;

class FakeLink {
  readonly listeners: (() => void)[] = [];
  readonly dataset: Record<string, string | undefined>;
  constructor(dataset: Record<string, string | undefined>) {
    this.dataset = dataset;
  }
  addEventListener(_type: string, fn: () => void): void {
    this.listeners.push(fn);
  }
  click(): void {
    for (const fn of this.listeners) fn();
  }
}

function root(links: FakeLink[]) {
  const heading = { focus: vi.fn(), scrollIntoView: vi.fn() };
  const asked: string[] = [];
  return {
    heading,
    asked,
    querySelectorAll: () => links,
    querySelector: (selector: string) => {
      asked.push(selector);
      return selector === '[data-ib-guide-sec="money"]' ? heading : null;
    },
  };
}

describe("guideLinkHtml", () => {
  it("draws a small button naming the guide's section it opens", () => {
    // Act
    const html = guideLinkHtml("money", l);

    // Assert
    expect(html).toContain('class="ib-btn ib-help"');
    expect(html).toContain('data-ib-guide-link="money"');
    expect(html).toContain(`aria-label="${G}.help(`);
    expect(html).toContain(`${G}.money.title`);
    expect(html).toContain(">?</button>");
  });
});

describe("wireGuideLinks", () => {
  it("opens the guide at the link's section, the focus on its title", () => {
    // Arrange
    const link = new FakeLink({ ibGuideLink: "money" });
    const r = root([link]);
    const openGuide = vi.fn();
    wireGuideLinks(r, openGuide);

    // Act
    link.click();

    // Assert
    expect(openGuide).toHaveBeenCalledTimes(1);
    expect(r.heading.scrollIntoView).toHaveBeenCalled();
    expect(r.heading.focus).toHaveBeenCalledTimes(1);
  });

  it("leaves links to sections it doesn't know alone", () => {
    const link = new FakeLink({ ibGuideLink: '"] *' });
    const r = root([link]);
    const openGuide = vi.fn();
    wireGuideLinks(r, openGuide);

    link.click();

    expect(link.listeners).toHaveLength(0);
    expect(openGuide).not.toHaveBeenCalled();
    expect(r.asked).toEqual([]);
  });

  it("knows the guide's eight sections, in reading order", () => {
    expect(GUIDE_SECTIONS).toEqual([
      "bastion",
      "facilities",
      "turns",
      "orders",
      "money",
      "storage",
      "people",
      "events",
    ]);
  });
});
