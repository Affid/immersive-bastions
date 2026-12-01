import { MODULE_ID } from "../constants.ts";
import type {
  SetupCheck,
  SetupFix,
  SetupLine,
  SetupState,
} from "../domain/setup-check.ts";
import { escapeHtml } from "./html.ts";

/**
 * The Turn Console's setup checklist (docs/PLAN-GM.md 3.2): a card with a
 * line per thing a GM sets up, its state as a word and an icon, never
 * colour alone, and its fixes; Done once no line is To do.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const T = `${MODULE_ID}.console.setup`;

/** dnd5e's own windows keep dnd5e's labels. */
const DND5E_LABELS: Partial<Record<SetupFix, string>> = {
  bastionConfig: "DND5E.Bastion.Configuration.Label",
  calendarConfig: "DND5E.CALENDAR.Configuration.Label",
  packSources: "DND5E.CompendiumBrowser.Sources.Label",
};

const ICONS: Readonly<Record<SetupState, string>> = {
  ready: "fa-check",
  check: "fa-exclamation",
  todo: "fa-xmark",
};

const icon = (name: string): string => `<i class="fa-solid ${name}" inert></i>`;

function fixButton(fix: SetupFix, primary: boolean, l: Localize): string {
  const label = l(DND5E_LABELS[fix] ?? `${T}.fix.${fix}`);
  const cls = primary ? "ib-btn ib-primary" : "ib-btn";
  return `<button type="button" class="${cls}" data-ib-setup-fix="${fix}">${escapeHtml(label)}</button>`;
}

function lineHtml(line: SetupLine, l: Localize): string {
  const text = l(`${T}.${line.key}.${line.message}`, line.data);
  const word = l(`${T}.states.${line.state}`);
  const fixes = line.fixes.map((fix, i) =>
    fixButton(fix, line.state === "todo" && i === 0, l),
  );
  return [
    `<li class="ib-${line.state}">`,
    `<span class="ib-num ib-st-${line.state}">${icon(ICONS[line.state])}</span>`,
    `<p><strong class="ib-count ib-st-${line.state}">${escapeHtml(word)}</strong> ${escapeHtml(text)}</p>`,
    fixes.length > 0 ? `<div class="ib-row">${fixes.join("")}</div>` : "",
    `</li>`,
  ].join("");
}

export function setupHtml(check: SetupCheck, l: Localize): string {
  const count = l(`${T}.count`, {
    ready: String(check.ready),
    total: String(check.lines.length),
  });
  const off = check.canFinish ? "" : " disabled";
  return [
    `<section class="ib-card ib-setup">`,
    `<div class="ib-row"><h3 class="ib-card-title">${icon("fa-list-check")} ${escapeHtml(l(`${T}.title`))}</h3>`,
    `<span class="ib-chip">${escapeHtml(count)}</span>`,
    `<button type="button" class="ib-btn ib-primary ib-end" data-ib-setup="finish"${off}>${escapeHtml(l(`${T}.done`))}</button></div>`,
    `<ul class="ib-checks">${check.lines.map((line) => lineHtml(line, l)).join("")}</ul>`,
    `</section>`,
  ].join("");
}
