import { describe, expect, it, vi } from "vitest";
import type { ResearchRequest } from "../../src/domain/research-requests.ts";
import {
  researchCardButtons,
  wireResearchButtons,
  type ResearchButtonDeps,
} from "../../src/foundry/research-buttons.ts";
import {
  researchItemsHtml,
  researchPanelHtml,
} from "../../src/foundry/research-list.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const PAGE = "JournalEntry.j1.JournalEntryPage.p1";

const lore: ResearchRequest = {
  id: "r1",
  kind: "lore",
  facilityId: "f1",
  room: "Library",
  topic: "Vecna <b>",
  pageUuid: PAGE,
  turn: 1,
  at: 1,
};
const trinket: ResearchRequest = {
  id: "r2",
  kind: "trinket",
  facilityId: "f2",
  room: "Trophy Room",
  topic: "",
  turn: 1,
  at: 1,
};

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key} ${JSON.stringify(data)}` : key;

/** A container of buttons, as the browser would give them. */
function fakeRoot(html: string) {
  const buttons = [
    ...html.matchAll(
      /<button[^>]*data-ib-research="([a-z]+)"[^>]*data-ib-request="([A-Za-z0-9]+)"[^>]*data-ib-character="([^"]+)"[^>]*>/g,
    ),
  ].map((m) => {
    const listeners: (() => void)[] = [];
    return {
      dataset: { ibResearch: m[1], ibRequest: m[2], ibCharacter: m[3] },
      disabled: false,
      addEventListener: (_e: string, fn: () => void) => listeners.push(fn),
      click: () => {
        listeners.forEach((fn) => {
          fn();
        });
      },
    };
  });
  return {
    buttons,
    querySelectorAll: () => buttons,
  };
}

async function setup(gm = true) {
  const world = fakeWorld();
  const { character } = characterWithFacility(world, "library");
  world.documents.set(character.uuid, character);
  const bastion = await ensureStorage(world, character);
  await bastion.setFlag(M, "researchRequests", { r1: lore, r2: trinket });
  const render = vi.fn();
  world.documents.set(PAGE, {
    documentName: "JournalEntryPage",
    sheet: { render },
  });
  const browseTrinket = vi.fn(() => Promise.resolve("Compendium.x.y.Item.z"));
  const deps: ResearchButtonDeps = {
    port: world.port,
    isGM: () => gm,
    askGm: vi.fn(() =>
      Promise.resolve({ ok: true as const, value: "answered" }),
    ),
    services: () => Promise.resolve({ browseTrinket }),
    onError: vi.fn(),
  };
  return { world, character, bastion, deps, render, browseTrinket };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const asElement = (box: object): Element => box as unknown as Element;

describe("researchItemsHtml", () => {
  it("gives the GM each request's buttons, escaped", () => {
    // Act
    const html = researchItemsHtml("Actor.a", [lore, trinket], true, l);

    // Assert
    expect(html).toContain("Vecna &lt;b&gt;");
    expect(html).toContain(
      'class="ib-btn ib-primary" data-ib-research="write"',
    );
    expect(html).toContain('class="ib-btn" data-ib-research="answered"');
    expect(html).toContain('class="ib-btn" data-ib-research="drop"');
    expect(html).toContain('class="ib-btn ib-primary" data-ib-research="pick"');
    expect(html).toContain('class="ib-btn" data-ib-research="nothing"');
    expect(html).toContain('class="ib-research-buttons"');
  });

  it("shows the owner what waits, without buttons", () => {
    const html = researchItemsHtml("Actor.a", [lore], false, l);
    expect(html).toContain("Library");
    expect(html).not.toContain("<button");
  });
});

describe("a news request", () => {
  it("gets a question's buttons, and its own words without a name", () => {
    // Arrange
    const news: ResearchRequest = {
      ...lore,
      id: "r3",
      kind: "news",
      topic: "",
    };

    // Act
    const html = researchItemsHtml("Actor.a", [news], true, l);

    // Assert
    expect(html).toContain("immersive-bastions.research.what.news");
    expect(html).toContain('data-ib-research="write"');
    expect(html).toContain('data-ib-research="answered"');
    expect(html).toContain('data-ib-research="drop"');
  });
});

describe("an agents' report", () => {
  it("gets a question's buttons, and its own words without a person", () => {
    // Arrange
    const watch: ResearchRequest = {
      ...lore,
      id: "r4",
      kind: "watch",
      topic: "",
    };

    // Act
    const html = researchItemsHtml("Actor.a", [watch], true, l);

    // Assert
    expect(html).toContain("immersive-bastions.research.what.watch");
    expect(html).toContain('data-ib-research="write"');
    expect(html).toContain('data-ib-research="answered"');
    expect(html).toContain('data-ib-research="drop"');
  });
});

describe("researchPanelHtml", () => {
  it("is titled for the GM or for the owner, and empty with nothing waiting", async () => {
    // Arrange
    const gm = await setup(true);
    const player = await setup(false);

    // Act / Assert
    expect(researchPanelHtml(gm.character, gm.bastion, gm.deps, l)).toContain(
      "research.panel.gm",
    );
    expect(
      researchPanelHtml(player.character, player.bastion, player.deps, l),
    ).toContain("research.panel.owner");
    await gm.bastion.setFlag(M, "researchRequests", {});
    expect(researchPanelHtml(gm.character, gm.bastion, gm.deps, l)).toBe("");
  });
});

describe("wireResearchButtons", () => {
  it("opens the page to write in, and asks the GM's client for the rest", async () => {
    // Arrange
    const ctx = await setup();
    const root = fakeRoot(
      researchItemsHtml(ctx.character.uuid, [lore], true, l),
    );

    // Act
    wireResearchButtons(root as unknown as ParentNode, ctx.deps);
    root.buttons.find((b) => b.dataset.ibResearch === "write")?.click();
    root.buttons.find((b) => b.dataset.ibResearch === "answered")?.click();
    await flush();

    // Assert
    expect(ctx.render).toHaveBeenCalledWith(true);
    expect(ctx.deps.askGm).toHaveBeenCalledWith("researchAction", {
      characterUuid: ctx.character.uuid,
      requestId: "r1",
      action: "answered",
    });
  });

  it("picks a trinket in the browser first, and asks nothing when it is closed", async () => {
    // Arrange
    const ctx = await setup();
    const root = fakeRoot(
      researchItemsHtml(ctx.character.uuid, [trinket], true, l),
    );
    wireResearchButtons(root as unknown as ParentNode, ctx.deps);

    // Act
    root.buttons.find((b) => b.dataset.ibResearch === "pick")?.click();
    await flush();
    ctx.browseTrinket.mockResolvedValueOnce(null as never);
    root.buttons.find((b) => b.dataset.ibResearch === "pick")?.click();
    await flush();

    // Assert
    expect(ctx.deps.askGm).toHaveBeenCalledTimes(1);
    expect(ctx.deps.askGm).toHaveBeenCalledWith("researchAction", {
      characterUuid: ctx.character.uuid,
      requestId: "r2",
      action: "pick",
      uuid: "Compendium.x.y.Item.z",
    });
  });

  it("does nothing for a player", async () => {
    const ctx = await setup(false);
    const root = fakeRoot(
      researchItemsHtml(ctx.character.uuid, [lore], true, l),
    );
    wireResearchButtons(root as unknown as ParentNode, ctx.deps);
    root.buttons[1]?.click();
    await flush();
    expect(ctx.deps.askGm).not.toHaveBeenCalled();
  });
});

describe("researchCardButtons", () => {
  function container() {
    const html: string[] = [];
    return {
      html,
      insertAdjacentHTML: (_p: "beforeend", text: string) => html.push(text),
      querySelectorAll: () => [],
    };
  }
  const card = (requestId: unknown) => ({
    getFlag: (_s: string, key: string) =>
      key === "requestId" ? requestId : undefined,
  });

  it("adds the GM's buttons while the request waits", async () => {
    // Arrange
    const ctx = await setup();
    const box = container();

    // Act
    researchCardButtons(asElement(box), card("r1"), ctx.character, ctx.deps);

    // Assert
    expect(box.html.join("")).toContain('data-ib-research="answered"');
  });

  it("adds nothing for a player, an answered request or a card without one", async () => {
    // Arrange
    const gm = await setup();
    const player = await setup(false);
    const boxes = [container(), container(), container()];

    // Act
    const [a, b, c] = boxes.map(asElement);
    researchCardButtons(a ?? null, card("r1"), player.character, player.deps);
    researchCardButtons(b ?? null, card("gone"), gm.character, gm.deps);
    researchCardButtons(c ?? null, card(undefined), gm.character, gm.deps);

    // Assert
    expect(boxes.map((b) => b.html.length)).toEqual([0, 0, 0]);
  });
});
