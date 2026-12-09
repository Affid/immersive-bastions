import { describe, expect, it } from "vitest";
import { drawLineHtml } from "../../src/foundry/room-draw-view.ts";

const D = "immersive-bastions.draw";
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

describe("drawLineHtml", () => {
  it("offers to draw the facilities not drawn on the viewed scene yet", () => {
    // Act
    const html = drawLineHtml(
      { key: "undrawn", data: { scene: "Keep", count: "4", total: "7" } },
      l,
    );

    // Assert
    expect(html).toBe(
      `<div class="ib-row ib-wide"><button type="button" class="ib-btn ib-primary" data-ib-room-draw-all>${D}.drawAll</button><span class="ib-muted">${D}.undrawn{&quot;scene&quot;:&quot;Keep&quot;,&quot;count&quot;:&quot;4&quot;,&quot;total&quot;:&quot;7&quot;}</span></div>`,
    );
  });

  it("offers nothing to draw once every facility is drawn", () => {
    const html = drawLineHtml({ key: "allDrawn", data: { scene: "Keep" } }, l);

    expect(html).toContain(`${D}.allDrawn`);
    expect(html).not.toContain("<button");
  });

  it("asks to view a scene when none is", () => {
    const html = drawLineHtml(undefined, l);

    expect(html).toBe(
      `<div class="ib-row ib-wide"><span class="ib-muted">${D}.noScene</span></div>`,
    );
  });
});
