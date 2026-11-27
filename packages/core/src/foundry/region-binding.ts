import { MODULE_ID } from "../constants.ts";
import { hasFacilities } from "./bastion-actor.ts";
import type { HookBus } from "./completions.ts";
import { flag, FLAG } from "./flags.ts";
import { escapeHtml } from "./html.ts";
import type { FoundryPort } from "./port.ts";
import type { RegionDocument } from "./rooms.ts";
import { isFacility } from "./types.ts";

export interface FacilityOption {
  readonly uuid: string;
  /** "Character: Facility". */
  readonly label: string;
}

const T = `${MODULE_ID}.rooms`;

/** Every facility of every character, to pick a room's facility from. */
export function facilityOptions(port: FoundryPort): readonly FacilityOption[] {
  return port
    .characters()
    .filter(hasFacilities)
    .flatMap((character) =>
      character.items
        .filter(isFacility)
        .map((f) => ({ uuid: f.uuid, label: `${character.name}: ${f.name}` })),
    );
}

/** The field added to a region's configuration. */
export function bindingFieldHtml(
  options: readonly FacilityOption[],
  current: string,
  localize: (key: string) => string,
): string {
  const none = `<option value="">${escapeHtml(localize(`${T}.none`))}</option>`;
  const items = options
    .map((o) => {
      const selected = o.uuid === current ? " selected" : "";
      return `<option value="${escapeHtml(o.uuid)}"${selected}>${escapeHtml(o.label)}</option>`;
    })
    .join("");
  return [
    `<div class="form-group immersive-bastions-room">`,
    `<label>${escapeHtml(localize(`${T}.label`))}</label>`,
    `<div class="form-fields"><select data-ib-room>${none}${items}</select></div>`,
    `<p class="hint">${escapeHtml(localize(`${T}.hint`))}</p>`,
    `</div>`,
  ].join("");
}

export interface BindingDeps {
  readonly port: FoundryPort;
  readonly isGM: () => boolean;
  readonly onError: (error: unknown) => void;
}

/** Saves the choice at once, so it doesn't depend on the form's submit. */
async function bind(region: RegionDocument, uuid: string): Promise<void> {
  if (uuid) await region.setFlag(MODULE_ID, FLAG.room, uuid);
  else await region.unsetFlag(MODULE_ID, FLAG.room);
}

/** GM only: a "Bastion room" field in the region's appearance tab. */
export function installRegionBinding(hooks: HookBus, deps: BindingDeps): void {
  hooks.on(
    "renderRegionConfig",
    (app: { document?: RegionDocument }, element: HTMLElement) => {
      const region = app.document;
      const tab = element.querySelector('.tab[data-tab="appearance"]');
      if (!deps.isGM() || !region || !tab) return;
      tab.querySelector(".immersive-bastions-room")?.remove();
      const current = flag(region, FLAG.room);
      tab.insertAdjacentHTML(
        "beforeend",
        bindingFieldHtml(
          facilityOptions(deps.port),
          typeof current === "string" ? current : "",
          (k) => deps.port.localize(k),
        ),
      );
      tab
        .querySelector<HTMLSelectElement>("[data-ib-room]")
        ?.addEventListener("change", (event) => {
          const select = event.currentTarget as HTMLSelectElement;
          bind(region, select.value).catch(deps.onError);
        });
    },
  );
}
