import { describe, expect, it } from "vitest";
import { buttonsHtml, escapeHtml } from "../../src/foundry/html.ts";

describe("escapeHtml", () => {
  it("escapes the characters that make HTML", () => {
    expect(escapeHtml(`<img src=x onerror="a('b')">&`)).toBe(
      "&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;",
    );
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
});
