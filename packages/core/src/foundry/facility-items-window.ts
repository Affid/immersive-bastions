import { MODULE_ID } from "../constants.ts";
import {
  FACILITY_KIT,
  type FacilityKind,
  type FacilityKitRow,
} from "../domain/facility-kit.ts";
import {
  facilityItemData,
  facilityKey,
  missingRows,
} from "../domain/facility-make.ts";
import type { ApplicationBase } from "./console-window.ts";
import { fill } from "./focus-keep.ts";
import {
  liveFacilityStore,
  type FacilityStore,
} from "./facility-items-store.ts";
import {
  facilityItemsHtml,
  makeLabel,
  type MakerRow,
  type MakerView,
} from "./facility-items-view.ts";
import { escapeHtml, goldText } from "./html.ts";
import type { FoundryPort } from "./port.ts";

/**
 * The GM's facility maker (docs/PLAN.md 8.12), the root of a chunk of its
 * own: the facilities dnd5e lists, those not in the "Bastion facilities"
 * compendium yet ticked, and Make, which makes the compendium if needed
 * and the ticked facilities in it. Items already there are never changed.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface FacilityItemsDeps {
  readonly port: Pick<FoundryPort, "localize" | "notify">;
  readonly onError: (error: unknown) => void;
  /** dnd5e's name for a facility; the running dnd5e's when not given. */
  readonly names?: (kind: FacilityKind, subtype: string) => string;
  /** The compendium; the running Foundry's when not given. */
  readonly store?: FacilityStore;
}

export interface FacilityItemsWindow {
  open(): void;
}

const T = `${MODULE_ID}.facilityItems`;

interface Dnd5eGlobals {
  CONFIG?: {
    DND5E?: {
      facilities?: {
        types?: Record<string, { subtypes?: Record<string, unknown> }>;
      };
    };
  };
}

/** dnd5e's names, localized by dnd5e when it set up. */
function liveNames(kind: FacilityKind, subtype: string): string {
  const types = (globalThis as Dnd5eGlobals).CONFIG?.DND5E?.facilities?.types;
  const name = types?.[kind]?.subtypes?.[subtype];
  return typeof name === "string" && name !== "" ? name : subtype;
}

/** A facility's numbers past the table's columns, in words. */
function noteOf(row: FacilityKitRow, l: Localize): string {
  const parts = [
    row.defenders
      ? l(`${T}.note.defenders`, { count: String(row.defenders) })
      : "",
    row.trade?.stock
      ? l(`${T}.note.stock`, { gold: goldText(row.trade.stock) })
      : "",
    row.trade?.creatures
      ? l(`${T}.note.creatures`, { count: String(row.trade.creatures) })
      : "",
  ];
  return parts.filter((p) => p !== "").join(", ");
}

class Maker {
  busy = false;
  readonly deps: FacilityItemsDeps;
  readonly store: FacilityStore;
  readonly names: (kind: FacilityKind, subtype: string) => string;

  constructor(deps: FacilityItemsDeps) {
    this.deps = deps;
    this.store = deps.store ?? liveFacilityStore(() => this.l(`${T}.pack`));
    this.names = deps.names ?? liveNames;
  }

  l(key: string, data?: Readonly<Record<string, string>>): string {
    return this.deps.port.localize(key, data);
  }

  async view(): Promise<MakerView> {
    const present = await this.store.present();
    const l = this.l.bind(this);
    const rows = FACILITY_KIT.map((row): MakerRow => ({
      key: facilityKey(row),
      kind: row.kind,
      name: this.names(row.kind, row.subtype),
      img: row.icon,
      level: row.level,
      order: row.order ? l(`DND5E.FACILITY.Orders.${row.order}.inf`) : "",
      size: l(`DND5E.FACILITY.Sizes.${row.size}`),
      hirelings: row.hirelings,
      note: noteOf(row, l),
      present: present.has(facilityKey(row)),
    }));
    return { rows, pack: l(`${T}.pack`), dmg: this.store.dmgActive() };
  }

  /** The ticked facilities still missing, made; how many were. */
  async make(keys: ReadonlySet<string>): Promise<number> {
    const about = (row: FacilityKitRow): string =>
      `<p>${escapeHtml(this.l(`${MODULE_ID}.guide.about.${row.kind === "basic" ? "basic" : row.subtype}`))}</p>`;
    const items = missingRows(await this.store.present())
      .filter((row) => keys.has(facilityKey(row)))
      .map((row) =>
        facilityItemData(row, {
          name: this.names(row.kind, row.subtype),
          description: about(row),
        }),
      );
    return this.store.make(items);
  }
}

interface ElementLike {
  readonly value?: string;
  readonly checked?: boolean;
  disabled?: boolean;
  textContent?: string | null;
  readonly dataset?: Readonly<Record<string, string | undefined>>;
  addEventListener?(
    event: string,
    fn: (event: { preventDefault(): void }) => void,
  ): void;
}

interface ContentLike {
  innerHTML: string;
  querySelector(selector: string): ElementLike | null;
  querySelectorAll(selector: string): Iterable<ElementLike>;
}

const ticked = (content: ContentLike): ReadonlySet<string> =>
  new Set(
    [...content.querySelectorAll('input[name="make"]')]
      .filter((box) => box.checked === true)
      .map((box) => box.value ?? ""),
  );

/** Keeps the Make button's count and state with the ticks. */
function wireTicks(content: ContentLike, l: Localize): void {
  const go = content.querySelector('[data-ib-make="go"]');
  const label = content.querySelector("[data-ib-make-label]");
  const update = (): void => {
    const count = ticked(content).size;
    if (label) label.textContent = makeLabel(count, l);
    if (go) go.disabled = count === 0;
  };
  for (const box of content.querySelectorAll('input[name="make"]'))
    box.addEventListener?.("change", update);
}

interface Controls {
  readonly redraw: () => void;
  readonly close: () => void;
}

function wire(content: ContentLike, maker: Maker, controls: Controls): void {
  const l = maker.l.bind(maker);
  wireTicks(content, l);
  content
    .querySelector('[data-ib-make="cancel"]')
    ?.addEventListener?.("click", () => {
      controls.close();
    });
  content.querySelector("form")?.addEventListener?.("submit", (event) => {
    event.preventDefault();
    const keys = ticked(content);
    if (maker.busy || keys.size === 0) return;
    maker.busy = true;
    const go = content.querySelector('[data-ib-make="go"]');
    if (go) go.disabled = true;
    maker
      .make(keys)
      .then((count) => {
        maker.deps.port.notify(
          "info",
          l(`${T}.made`, { count: String(count), pack: l(`${T}.pack`) }),
        );
      })
      .catch((error: unknown) => {
        maker.deps.onError(error);
        maker.deps.port.notify("error", l(`${T}.failed`));
      })
      .finally(() => {
        maker.busy = false;
        controls.redraw();
      });
  });
}

interface ApplicationLike {
  readonly element: { readonly style: Record<string, string> } | null;
  render(options?: object): Promise<unknown>;
  bringToFront?(): void;
  close(): Promise<unknown>;
}

const windowOptions = {
  id: `${MODULE_ID}-facility-items`,
  tag: "section",
  classes: [`${MODULE_ID}-window`, `${MODULE_ID}-facility-items`, "dnd5e2"],
  window: { title: `${T}.title`, icon: "fa-solid fa-hammer", resizable: true },
  position: { width: 640, height: "auto" },
};

function makerAppClass(
  base: ApplicationBase,
  maker: Maker,
): new () => ApplicationLike {
  const Base = base as unknown as new () => ApplicationLike;
  const { onError } = maker.deps;
  return class ImmersiveBastionsFacilityItems extends Base {
    static DEFAULT_OPTIONS = windowOptions;

    async _renderHTML(): Promise<unknown> {
      return facilityItemsHtml(await maker.view(), maker.l.bind(maker));
    }

    // Drawn only when opened and after Make: always anew, keeping the
    // scroll and the focus (docs/PLAN.md 13, item 354).
    _replaceHTML(result: unknown, content: ContentLike): void {
      if (this.element) this.element.style.maxHeight = "calc(100vh - 32px)";
      fill(content, typeof result === "string" ? result : "", () => {
        wire(content, maker, {
          redraw: () => {
            this.render().catch(onError);
          },
          close: () => {
            this.close().catch(onError);
          },
        });
      });
    }
  };
}

export function createFacilityItemsWindow(
  base: ApplicationBase,
  deps: FacilityItemsDeps,
): FacilityItemsWindow {
  const maker = new Maker(deps);
  const MakerApp = makerAppClass(base, maker);
  let app: ApplicationLike | undefined;
  return {
    open: () => {
      app ??= new MakerApp();
      const shown = app;
      shown
        .render({ force: true })
        .then(() => shown.bringToFront?.())
        .catch(deps.onError);
    },
  };
}
