import { describe, expect, it } from "vitest";
import {
  presetsHtml,
  stateLabel,
  type PresetsView,
} from "../../src/foundry/presets-view.ts";

const T = "immersive-bastions.presets";

/** Keys come back as they are, with their data, so the tests read them. */
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

/** The fake keys' JSON as it reads once escaped in the HTML. */
const esc = (text: string): string => text.replaceAll('"', "&quot;");

const view: PresetsView = {
  room: "Forge <b>",
  owner: "Hero",
  scene: "Keep",
  now: "working:craft",
  showing: "working",
  automatic: true,
  dropped: 0,
  rows: [
    {
      state: "idle",
      summary: { counts: { Tile: 2, Wall: 1 }, missing: 1, duplicates: 0 },
    },
    { state: "working:craft", summary: undefined },
  ],
};

describe("stateLabel", () => {
  it("names a working order with dnd5e's word for it", () => {
    expect(stateLabel("working:craft", l)).toBe(
      `${T}.states.workingOrder{"order":"DND5E.FACILITY.Orders.craft.present"}`,
    );
    expect(stateLabel("idle", l)).toBe(`${T}.states.idle`);
  });
});

describe("presetsHtml", () => {
  it("shows the room, its state now and the state shown, escaped", () => {
    const html = presetsHtml(view, l);

    expect(html).toContain("Forge &lt;b&gt;");
    expect(html).not.toContain("Forge <b>");
    expect(html).toContain(`${T}.now`);
    expect(html).toContain('data-ib-preset="current"');
  });

  it("lists each state with what its capture holds", () => {
    const html = presetsHtml(view, l);

    expect(html).toContain(esc(`${T}.types.Tile{"count":"2"}`));
    expect(html).toContain(esc(`${T}.types.Wall{"count":"1"}`));
    expect(html).toContain(esc(`${T}.missing{"count":"1"}`));
    expect(html).toContain(`${T}.notCaptured`);
  });

  it("offers Show and Clear only for captured states, and Forget only with missing placeables", () => {
    const html = presetsHtml(view, l);

    expect(html).toContain(
      'data-ib-preset="show" data-ib-state="idle" aria-label',
    );
    expect(html).toMatch(
      /data-ib-preset="show" data-ib-state="working:craft"[^>]*disabled/,
    );
    expect(html).toContain('data-ib-preset="forget" data-ib-state="idle"');
    expect(html).not.toContain(
      'data-ib-preset="forget" data-ib-state="working:craft"',
    );
  });

  it("labels every button with its state for screen readers", () => {
    const html = presetsHtml(view, l);

    expect(html).toContain(
      `aria-label="${T}.capture.label{&quot;state&quot;:&quot;${T}.states.idle&quot;}"`,
    );
  });

  it("says when rooms don't change on their own, and when entries were dropped", () => {
    const html = presetsHtml(
      { ...view, automatic: false, dropped: 3, showing: undefined },
      l,
    );

    expect(html).toContain(`${T}.manual`);
    expect(html).toContain(esc(`${T}.dropped{"count":"3"}`));
    expect(html).toContain(`${T}.showingNone`);
  });

  it("names a room whose facility is gone", () => {
    const html = presetsHtml({ ...view, now: undefined }, l);

    expect(html).toContain(`${T}.nowUnknown`);
  });

  it("draws the room as a card with its state now and shown as badges", () => {
    const html = presetsHtml(view, l);

    expect(html).toContain('<section class="ib-card">');
    expect(html).toMatch(/<h3 class="ib-card-title">Forge &lt;b&gt;<\/h3>/);
    expect(html).toMatch(
      /class="ib-badge ib-st-working"><i [^>]*><\/i> [^<]*presets\.now/,
    );
    expect(html).toMatch(
      /class="ib-badge ib-st-idle"><i [^>]*><\/i> [^<]*presets\.showing/,
    );
  });

  it("keeps Show the current state and each state's buttons beside their text", () => {
    const html = presetsHtml(view, l);

    expect(html).toMatch(
      /<div class="ib-row"><span class="ib-row ib-grow"><span class="ib-badge [^]*?<\/span><\/span><button [^>]*data-ib-preset="current"/,
    );
    expect(html).toContain('<span class="ib-head-main ib-grow"><strong>');
  });

  it("shows what each capture holds as chips, missing ones marked", () => {
    const html = presetsHtml(view, l);

    expect(html).toContain(
      `<span class="ib-chip">${esc(`${T}.types.Tile{"count":"2"}`)}</span>`,
    );
    expect(html).toContain(
      `<span class="ib-chip ib-st-awaiting">${esc(`${T}.missing{"count":"1"}`)}</span>`,
    );
  });

  it("makes Capture the primary button for a state not captured yet", () => {
    const html = presetsHtml(view, l);

    expect(html).toContain(
      'class="ib-btn ib-primary" data-ib-preset="capture" data-ib-state="working:craft"',
    );
    expect(html).toContain(
      'class="ib-btn" data-ib-preset="capture" data-ib-state="idle"',
    );
  });

  it("shows a room whose facility is gone without the working look or an owner", () => {
    const html = presetsHtml({ ...view, now: undefined, owner: "" }, l);

    expect(html).toMatch(
      /class="ib-badge ib-st-idle"><i [^>]*><\/i> [^<]*presets\.nowUnknown/,
    );
    expect(html).toContain(esc(`${T}.on{"scene":"Keep"}`));
    expect(html).not.toContain(`${T}.where`);
  });
});
