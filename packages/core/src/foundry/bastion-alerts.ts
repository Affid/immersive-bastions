import { MODULE_ID } from "../constants.ts";
import type { BastionForecast } from "../domain/forecast.ts";
import { escapeHtml, goldText } from "./html.ts";
import type { RoomVisit } from "./room-visits.ts";

/**
 * What needs the owner's or the GM's attention, on the Bastion window's
 * Overview tab: unpaid costs, finished work waiting for payment, results
 * still being delivered, neglect, read from the Turn Console's forecast;
 * and visiting casters.
 */

export interface Alert {
  readonly key: string;
  readonly data: Readonly<Record<string, string>>;
}

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.bastion.alerts`;

export function alertsOf(
  forecast: BastionForecast | undefined,
): readonly Alert[] {
  if (!forecast) return [];
  const { unpaid, locked, undelivered } = forecast;
  const alerts: Alert[] = [];
  if (unpaid.count > 0)
    alerts.push({
      key: "unpaid",
      data: { count: String(unpaid.count), gold: goldText(unpaid.totalGp) },
    });
  if (locked > 0)
    alerts.push({ key: "locked", data: { count: String(locked) } });
  if (undelivered > 0)
    alerts.push({ key: "undelivered", data: { count: String(undelivered) } });
  if (forecast.abandoned) alerts.push({ key: "abandoned", data: {} });
  else if (forecast.neglect !== "none")
    alerts.push({
      key: "neglect",
      data: { count: String(forecast.idleTurns) },
    });
  return alerts;
}

/** A line per caster visiting through a Teleportation Circle. */
export function visitAlerts(visits: readonly RoomVisit[]): readonly Alert[] {
  return visits.map((visit) => ({
    key: "visit",
    data: { room: visit.room, days: String(visit.daysLeft) },
  }));
}

export function alertsHtml(alerts: readonly Alert[], l: Localize): string {
  const items =
    alerts.length > 0
      ? `<ul class="ib-list ib-alerts">${alerts.map((a) => `<li>${escapeHtml(l(`${T}.${a.key}`, a.data))}</li>`).join("")}</ul>`
      : `<p class="ib-muted">${escapeHtml(l(`${T}.none`))}</p>`;
  return `<section class="ib-card"><h3 class="ib-card-title">${escapeHtml(l(`${T}.title`))}</h3>${items}</section>`;
}
