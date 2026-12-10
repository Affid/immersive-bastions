import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buttonsHtml,
  escapeHtml,
  goldText,
  slotsHtml,
} from "../../src/foundry/html.ts";
import { stubNumberFormat } from "../fakes.ts";

describe("escapeHtml", () => {
  it("escapes the characters that make HTML", () => {
    expect(escapeHtml(`<img src=x onerror="a('b')">&`)).toBe(
      "&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;",
    );
  });
});

describe("goldText", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("writes gold in dnd5e's number format, with thousands separators", () => {
    // Arrange
    stubNumberFormat();

    // Act and assert
    expect(goldText(2000)).toBe("2,000");
    expect(goldText(200000)).toBe("200,000");
    expect(goldText(50)).toBe("50");
  });

  it("falls back to the plain number when dnd5e's helper is missing", () => {
    expect(goldText(2000)).toBe("2000");
    vi.stubGlobal("dnd5e", { utils: {} });
    expect(goldText(2000)).toBe("2000");
  });
});

describe("slotsHtml", () => {
  it("draws a slot per place, the filled ones first", () => {
    const html = slotsHtml(2, 3);

    expect(html.match(/class="ib-slot"/g)).toHaveLength(2);
    expect(html.match(/class="ib-slot ib-empty"/g)).toHaveLength(1);
    expect(html.indexOf("ib-empty")).toBeGreaterThan(
      html.lastIndexOf('class="ib-slot"'),
    );
  });

  it("draws everyone over the places, and at most the slot table's 25", () => {
    expect(slotsHtml(4, 2).match(/class="ib-slot"/g)).toHaveLength(4);
    expect(slotsHtml(0, 99).match(/ib-slot/g)).toHaveLength(25);
    expect(slotsHtml(0, 0)).toBe("");
  });
});

describe("buttonsHtml", () => {
  it("renders nothing without buttons", () => {
    expect(buttonsHtml([])).toBe("");
  });

  it("renders each button with its action and an escaped label", () => {
    const html = buttonsHtml([
      { action: "pay", label: "Pay <b>200</b>", icon: "fa-coins" },
    ]);

    expect(html).toContain('data-ib-action="pay"');
    expect(html).toContain("Pay &lt;b&gt;200&lt;/b&gt;");
    expect(html).toContain("fa-coins");
  });

  it("draws the module's buttons in a row that wraps", () => {
    const html = buttonsHtml([
      { action: "pay", label: "Pay", icon: "fa-coins" },
      { action: "forfeit", label: "Forfeit", icon: "fa-xmark" },
    ]);

    expect(html).toMatch(
      /^<div class="card-buttons immersive-bastions-buttons ib-row">/,
    );
    expect(html.match(/<button type="button" class="ib-btn" /g)).toHaveLength(
      2,
    );
  });
});
