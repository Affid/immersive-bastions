import { describe, expect, it } from "vitest";
import type { BastionForecast } from "../../src/domain/forecast.ts";
import { PRESENT } from "../../src/domain/turn-mode.ts";
import {
  alertsHtml,
  alertsOf,
  visitAlerts,
} from "../../src/foundry/bastion-alerts.ts";

const T = "immersive-bastions.bastion.alerts";

const calm: BastionForecast = {
  mode: "orders",
  presence: PRESENT,
  maintains: false,
  rollsEvent: false,
  eventRolled: false,
  idleTurns: 0,
  neglect: "none",
  abandoned: false,
  unpaid: { count: 0, totalGp: 0 },
  locked: 0,
  undelivered: 0,
  choices: 0,
  rooms: [],
};

describe("alertsOf", () => {
  it("finds nothing in a calm bastion, or without a forecast", () => {
    expect(alertsOf(calm)).toEqual([]);
    expect(alertsOf(undefined)).toEqual([]);
  });

  it("names unpaid costs, locked rooms, deliveries and neglect", () => {
    const alerts = alertsOf({
      ...calm,
      unpaid: { count: 2, totalGp: 150 },
      locked: 1,
      undelivered: 3,
      neglect: "warn",
      idleTurns: 4,
    });

    expect(alerts).toEqual([
      { key: "unpaid", data: { count: "2", gold: "150" } },
      { key: "locked", data: { count: "1" } },
      { key: "undelivered", data: { count: "3" } },
      { key: "neglect", data: { count: "4" } },
    ]);
  });

  it("names an abandoned bastion rather than its neglect", () => {
    expect(alertsOf({ ...calm, abandoned: true, neglect: "abandon" })).toEqual([
      { key: "abandoned", data: {} },
    ]);
  });
});

describe("visitAlerts", () => {
  it("gives a line per visiting caster, by room, with the days left", () => {
    expect(
      visitAlerts([
        { id: "a", room: "Circle", daysLeft: 7 },
        { id: "b", room: "Far Circle", daysLeft: 1 },
      ]),
    ).toEqual([
      { key: "visit", data: { room: "Circle", days: "7" } },
      { key: "visit", data: { room: "Far Circle", days: "1" } },
    ]);
    expect(visitAlerts([])).toEqual([]);
  });
});

describe("alertsHtml", () => {
  const l = (key: string, data?: Readonly<Record<string, string>>) =>
    data && Object.keys(data).length > 0
      ? `${key}:${Object.values(data).join(",")}`
      : key;

  it("lists the alerts", () => {
    const html = alertsHtml([{ key: "locked", data: { count: "1" } }], l);

    expect(html).toContain(
      `<section class="ib-card"><h3 class="ib-card-title">${T}.title</h3>`,
    );
    expect(html).toContain(`<li>${T}.locked:1</li>`);
  });

  it("says when nothing needs attention", () => {
    expect(alertsHtml([], l)).toContain(`${T}.none`);
  });

  it("escapes what it shows", () => {
    expect(alertsHtml([{ key: "<b>", data: {} }], l)).toContain("&lt;b&gt;");
  });
});
