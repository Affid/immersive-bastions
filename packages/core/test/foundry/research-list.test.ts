import { describe, expect, it } from "vitest";
import type { ResearchRequest } from "../../src/domain/research-requests.ts";
import {
  researchButtonsHtml,
  researchItemsHtml,
} from "../../src/foundry/research-list.ts";

const T = "immersive-bastions.research";

const request = (over: Partial<ResearchRequest> = {}): ResearchRequest => ({
  id: "r1",
  kind: "lore",
  facilityId: "f1",
  room: "Library",
  topic: "lady of the night",
  turn: 1,
  at: 1,
  ...over,
});

/** English for the keys a card uses; any other key comes back as itself. */
const EN: Readonly<Record<string, string>> = {
  [`${T}.cardTitle`]: "{room} {order}",
  "DND5E.FACILITY.Orders.research.inf": "Research",
  "DND5E.FACILITY.Orders.recruit.inf": "Recruit",
};

const l = (key: string, data: Readonly<Record<string, string>> = {}): string =>
  Object.entries(data).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, value),
    EN[key] ?? key,
  );

/** The parts of the first card, in the order they are drawn. */
function cardParts(html: string) {
  const match =
    /^<li class="ib-card"><h4 class="ib-card-title">(.*?)<\/h4><p>(.*?)<\/p>(.*)<\/li>$/.exec(
      html,
    );
  return {
    title: match?.[1],
    text: match?.[2],
    rest: match?.[3],
  };
}

describe("a waiting request, drawn for the GM", () => {
  it("is a card titled by the room and the order, with the player's words and the buttons in a row", () => {
    // Act
    const html = researchItemsHtml("Actor.a", [request()], true, l);

    // Assert
    const { title, text, rest } = cardParts(html);
    expect(title).toBe("Library Research");
    expect(text).toBe("lady of the night");
    expect(rest).toMatch(/^<div class="ib-row ib-research-buttons">/);
    expect(rest).toContain(
      `class="ib-btn ib-primary" data-ib-research="write" data-ib-request="r1" data-ib-character="Actor.a">${T}.button.write`,
    );
    expect(rest).toContain('class="ib-btn" data-ib-research="answered"');
    expect(rest).toContain('class="ib-btn" data-ib-research="drop"');
  });

  it("names the Noble Residence's news by dnd5e's Recruit order", () => {
    const html = researchItemsHtml(
      "Actor.a",
      [
        request({
          kind: "news",
          room: "Noble Residence",
          topic: "Lady Silverhand",
        }),
      ],
      true,
      l,
    );
    expect(cardParts(html).title).toBe("Noble Residence Recruit");
    expect(cardParts(html).text).toBe("Lady Silverhand");
  });

  it.each([
    ["lore", "Museum"],
    ["spies", "Pub"],
    ["trinket", "Trophy Room"],
    ["watch", "Inquisitive Agency"],
  ] as const)("names a %s request by the Research order", (kind, room) => {
    const html = researchItemsHtml(
      "Actor.a",
      [request({ kind, room })],
      true,
      l,
    );
    expect(cardParts(html).title).toBe(`${room} Research`);
  });

  it.each(["lore", "spies", "trinket", "news", "watch"] as const)(
    "says what a %s request is when the player gave no words",
    (kind) => {
      const html = researchItemsHtml(
        "Actor.a",
        [request({ kind, topic: "" })],
        true,
        l,
      );
      expect(cardParts(html).text).toBe(`${T}.what.${kind}`);
    },
  );

  it("offers a trinket's Pick first, then Nothing found", () => {
    const html = researchItemsHtml(
      "Actor.a",
      [request({ id: "r2", kind: "trinket", topic: "" })],
      true,
      l,
    );
    expect(cardParts(html).rest).toContain(
      'class="ib-btn ib-primary" data-ib-research="pick"',
    );
    expect(cardParts(html).rest).toContain(
      'class="ib-btn" data-ib-research="nothing"',
    );
  });

  it("draws one card per request, oldest first as given", () => {
    const html = researchItemsHtml(
      "Actor.a",
      [request(), request({ id: "r2", room: "Archive", topic: "Vecna" })],
      true,
      l,
    );
    expect(html.match(/<li class="ib-card">/g)).toHaveLength(2);
    expect(html.indexOf("Library")).toBeLessThan(html.indexOf("Archive"));
  });
});

describe("a waiting request, drawn for the owner", () => {
  it("is the same card without buttons", () => {
    // Act
    const html = researchItemsHtml("Actor.a", [request()], false, l);

    // Assert
    expect(cardParts(html)).toEqual({
      title: "Library Research",
      text: "lady of the night",
      rest: "",
    });
    expect(html).not.toContain("<button");
  });
});

describe("the player's words and the room's name", () => {
  it("are escaped in the card and its buttons", () => {
    // Arrange
    const unsafe = request({
      id: "r3",
      room: `Hall "<b>" & Co`,
      topic: `<img src=x onerror="alert(1)"> & 'quotes'`,
    });

    // Act
    const html = researchItemsHtml(`Actor."a"`, [unsafe], true, l);

    // Assert
    const { title, text } = cardParts(html);
    expect(title).toBe("Hall &quot;&lt;b&gt;&quot; &amp; Co Research");
    expect(text).toBe(
      "&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;quotes&#39;",
    );
    expect(html).toContain('data-ib-character="Actor.&quot;a&quot;"');
    expect(html).not.toContain("<img");
  });
});

describe("researchButtonsHtml", () => {
  it("puts the chat card's buttons in a row of their own", () => {
    const html = researchButtonsHtml("Actor.a", request(), l);
    expect(html).toMatch(
      /^<div class="ib-row ib-research-buttons">(<button [^>]+>[^<]+<\/button>){3}<\/div>$/,
    );
  });
});
