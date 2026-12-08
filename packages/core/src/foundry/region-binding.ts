import { MODULE_ID } from "../constants.ts";
import { hasFacilities } from "./bastion-actor.ts";
import type { HookBus } from "./completions.ts";
import { flag, FLAG } from "./flags.ts";
import { escapeHtml } from "./html.ts";
import type { FoundryPort } from "./port.ts";
import type {
  OverlayVisibility,
  RegionDocument,
  SceneLevels,
} from "./rooms.ts";
import { isFacility, type ActorDocument, type ItemDocument } from "./types.ts";

export interface FacilityOption {
  readonly uuid: string;
  /** "Character: Facility". */
  readonly label: string;
}

const T = `${MODULE_ID}.rooms`;

/**
 * A character's name in the list, with its folder (or, when that doesn't
 * tell them apart, its id) when another character has the same name.
 */
function characterTag(
  character: ActorDocument,
  all: readonly ActorDocument[],
): string {
  const twins = all.filter((c) => c.name === character.name);
  if (twins.length < 2) return character.name;
  const folder = character.folder?.name;
  const told =
    folder && twins.filter((c) => c.folder?.name === folder).length === 1;
  return `${character.name} (${told ? folder : character.id})`;
}

/** Every facility of every character, to pick a room's facility from. */
export function facilityOptions(port: FoundryPort): readonly FacilityOption[] {
  const characters = port.characters().filter(hasFacilities);
  return characters.flatMap((character) => {
    const tag = characterTag(character, characters);
    return character.items
      .filter(isFacility)
      .map((f) => ({ uuid: f.uuid, label: `${tag}: ${f.name}` }));
  });
}

export interface SeenDeps {
  readonly port: FoundryPort;
  readonly visibility: () => OverlayVisibility;
}

type Say = (key: string, data?: Record<string, string>) => string;
type SeenRegion = Pick<RegionDocument, "hidden" | "levels"> & {
  /** Its scene. */
  readonly parent?: { readonly levels?: SceneLevels } | null;
};

/**
 * The names of the levels a region is on, when it isn't on all of them
 * (players see a label only on the level they view); undefined when it is.
 */
function levelNames(region: SeenRegion): readonly string[] | undefined {
  const ids = [...(region.levels ?? [])];
  const all = region.parent?.levels;
  if (!all || ids.length === 0) return undefined;
  const names = ids.flatMap((id) => all.get(id)?.name ?? []);
  return names.length < all.size ? names : undefined;
}

function whoSees(character: ActorDocument, say: Say, deps: SeenDeps): string {
  const visibility = deps.visibility();
  if (visibility !== "owners") return say(visibility);
  const names = deps.port.ownerNames(character);
  return names.length > 0
    ? say("owners", { character: character.name, names: names.join(", ") })
    : say("nobody", { character: character.name });
}

/** Who sees the label of a region linked to `uuid`, in plain words. */
export function seenLine(
  region: SeenRegion,
  uuid: string,
  deps: SeenDeps,
): string {
  if (!uuid) return "";
  const say: Say = (key, data) => deps.port.localize(`${T}.seen.${key}`, data);
  const facility = deps.port.fromUuidSync(uuid) as ItemDocument | undefined;
  const character = isFacility(facility) ? facility.parent : null;
  if (!character) return say("gone");
  if (region.hidden === true) return say("hidden");
  const levels = levelNames(region);
  if (levels?.length === 0) return say("noLevel");
  const where = levels
    ? `${say("levels", { levels: levels.join(", ") })} `
    : "";
  return `${where}${whoSees(character, say, deps)}`;
}

/** The button that opens the room's presets, once the region is a room. */
function presetsButton(
  current: string,
  withPresets: boolean,
  localize: (key: string) => string,
): string {
  if (!withPresets || !current) return "";
  const label = escapeHtml(localize(`${MODULE_ID}.presets.open`));
  return `<button type="button" data-ib-presets><i class="fa-solid fa-swatchbook" inert></i> ${label}</button>`;
}

/** The field added to a region's configuration. */
export function bindingFieldHtml(
  options: readonly FacilityOption[],
  current: string,
  localize: (key: string) => string,
  withPresets = false,
  seen = "",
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
    `<div class="form-fields"><select data-ib-room>${none}${items}</select>${presetsButton(current, withPresets, localize)}</div>`,
    `<p class="hint" data-ib-seen>${escapeHtml(seen)}</p>`,
    `<p class="hint">${escapeHtml(localize(`${T}.hint`))}</p>`,
    `</div>`,
  ].join("");
}

export interface BindingDeps extends SeenDeps {
  readonly isGM: () => boolean;
  readonly onError: (error: unknown) => void;
  /** Opens a room's presets; absent when the window isn't available. */
  readonly openPresets?: (regionUuid: string) => unknown;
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
      const found = flag(region, FLAG.room);
      const current = typeof found === "string" ? found : "";
      tab.insertAdjacentHTML(
        "beforeend",
        bindingFieldHtml(
          facilityOptions(deps.port),
          current,
          (k) => deps.port.localize(k),
          deps.openPresets !== undefined,
          seenLine(region, current, deps),
        ),
      );
      tab
        .querySelector("[data-ib-presets]")
        ?.addEventListener("click", () => deps.openPresets?.(region.uuid));
      const seen = tab.querySelector("[data-ib-seen]");
      tab
        .querySelector<HTMLSelectElement>("[data-ib-room]")
        ?.addEventListener("change", (event) => {
          const select = event.currentTarget as HTMLSelectElement;
          if (seen) seen.textContent = seenLine(region, select.value, deps);
          bind(region, select.value).catch(deps.onError);
        });
    },
  );
}
