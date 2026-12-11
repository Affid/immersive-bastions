import { MODULE_ID } from "../constants.ts";
import { storedPicks } from "../domain/charm-items.ts";
import {
  charmItemsView,
  readCharmFields,
  type CharmField,
  type CharmItemsView,
} from "./charm-items-fields.ts";
import {
  CHARM_ITEMS_SETTING,
  readCharmItemsSetting,
} from "./charm-items-setting.ts";
import { charmItemsHtml } from "./charm-items-view.ts";
import type { ApplicationBase } from "./console-window.ts";
import { fill } from "./focus-keep.ts";
import type { WritableSettings } from "./gm-state.ts";
import type { FoundryPort } from "./port.ts";

/**
 * The GM's charm items window (docs/PLAN.md 8.6, M6 part 3), the root of
 * a chunk of its own: per charm, an item given instead of the built-in
 * one, saved in the `charmItems` world setting. Save checks every row
 * first and saves nothing while one is invalid; "Reset to built-in" asks,
 * then saves `{}`.
 */
export interface CharmItemsWindowDeps {
  readonly port: Pick<FoundryPort, "localize" | "notify" | "fromUuid">;
  readonly settings: WritableSettings;
  readonly confirm: (title: string, text: string) => Promise<boolean>;
  readonly onError: (error: unknown) => void;
}

export interface CharmItemsWindow {
  open(): void;
}

interface DropEvent {
  preventDefault(): void;
  readonly dataTransfer?: { getData(type: string): string } | null;
}

interface ElementLike {
  readonly dataset?: Readonly<Record<string, string | undefined>>;
  readonly name?: string;
  value?: string;
  addEventListener?(event: string, fn: (event: DropEvent) => void): void;
  querySelector?(selector: string): ElementLike | null;
  focus?(): void;
}

interface ContentLike {
  innerHTML: string;
  querySelector(selector: string): ElementLike | null;
  querySelectorAll(selector: string): Iterable<ElementLike>;
}

interface ApplicationLike {
  readonly element: { readonly style: Record<string, string> } | null;
  render(options?: object): Promise<unknown>;
  bringToFront?(): void;
  close(): Promise<unknown>;
}

const T = `${MODULE_ID}.charmItems`;

interface EditorState {
  readonly typed: Readonly<Record<string, string>> | undefined;
  readonly invalid: readonly string[];
  readonly focus: string | undefined;
}

const FRESH: EditorState = { typed: undefined, invalid: [], focus: undefined };

class CharmItemsEditor {
  state: EditorState = FRESH;
  busy = false;
  readonly deps: CharmItemsWindowDeps;

  constructor(deps: CharmItemsWindowDeps) {
    this.deps = deps;
  }

  l(key: string): string {
    return this.deps.port.localize(key);
  }

  view(): Promise<CharmItemsView> {
    return charmItemsView(
      readCharmItemsSetting(this.deps.settings),
      this.state.typed,
      this.state.invalid,
      this.deps.port,
    );
  }

  async save(fields: readonly CharmField[]): Promise<boolean> {
    const read = await readCharmFields(fields, this.deps.port);
    if (read.invalid.length > 0) {
      this.state = {
        typed: Object.fromEntries(fields.map((f) => [f.name, f.value])),
        invalid: read.invalid,
        focus: `[aria-invalid="true"]`,
      };
      this.deps.port.notify("warn", this.l(`${T}.invalid`));
      return false;
    }
    await this.deps.settings.set(
      MODULE_ID,
      CHARM_ITEMS_SETTING,
      storedPicks(read.picks),
    );
    for (const warning of read.warnings) this.deps.port.notify("warn", warning);
    this.deps.port.notify("info", this.l(`${T}.saved`));
    return true;
  }

  async reset(): Promise<boolean> {
    const title = this.l(`${T}.confirm.title`);
    if (!(await this.deps.confirm(title, this.l(`${T}.confirm.text`))))
      return false;
    await this.deps.settings.set(MODULE_ID, CHARM_ITEMS_SETTING, {});
    this.state = { ...FRESH, focus: "input" };
    return true;
  }

  run(work: () => Promise<void>): void {
    if (this.busy) return;
    this.busy = true;
    work()
      .catch((error: unknown) => {
        this.deps.onError(error);
        this.deps.port.notify("error", this.l(`${T}.failed`));
      })
      .finally(() => {
        this.busy = false;
      });
  }
}

interface WindowControls {
  readonly redraw: () => void;
  readonly close: () => void;
}

function fieldsOf(content: ContentLike): readonly CharmField[] {
  return [...content.querySelectorAll("input[name]")].map((field) => ({
    name: field.name ?? "",
    value: field.value ?? "",
  }));
}

/** The uuid of an item dragged from a sidebar or compendium, if any. */
function droppedItem(event: DropEvent): string | undefined {
  try {
    const data = JSON.parse(
      event.dataTransfer?.getData("text/plain") ?? "",
    ) as { type?: unknown; uuid?: unknown } | null;
    return data?.type === "Item" && typeof data.uuid === "string"
      ? data.uuid
      : undefined;
  } catch {
    return undefined;
  }
}

function wireRows(content: ContentLike): void {
  for (const row of content.querySelectorAll("[data-ib-charm-row]")) {
    const input = row.querySelector?.("input[name]");
    row.addEventListener?.("dragover", (event) => {
      event.preventDefault();
    });
    row.addEventListener?.("drop", (event) => {
      event.preventDefault();
      const uuid = droppedItem(event);
      if (input && uuid) input.value = uuid;
    });
  }
}

function wire(
  content: ContentLike,
  editor: CharmItemsEditor,
  controls: WindowControls,
): void {
  content.querySelector("form")?.addEventListener?.("submit", (event) => {
    event.preventDefault();
    editor.run(async () => {
      if (await editor.save(fieldsOf(content))) controls.close();
      else controls.redraw();
    });
  });
  for (const button of content.querySelectorAll("[data-ib-charm]"))
    button.addEventListener?.("click", () => {
      const action = button.dataset?.ibCharm;
      if (action === "cancel") controls.close();
      if (action === "clear") {
        const field = content.querySelector(
          `input[name="${button.dataset?.key ?? ""}"]`,
        );
        if (field) field.value = "";
        field?.focus?.();
      }
      if (action === "reset")
        editor.run(async () => {
          if (await editor.reset()) controls.redraw();
        });
    });
  wireRows(content);
}

function focusAfter(content: ContentLike, editor: CharmItemsEditor): void {
  const { focus } = editor.state;
  if (!focus) return;
  editor.state = { ...editor.state, focus: undefined };
  content.querySelector(focus)?.focus?.();
}

const windowOptions = {
  id: `${MODULE_ID}-charm-items`,
  tag: "section",
  classes: [`${MODULE_ID}-window`, `${MODULE_ID}-charm-items`, "dnd5e2"],
  window: { title: `${T}.title`, icon: "fa-solid fa-gem", resizable: true },
  position: { width: 720, height: "auto" },
};

function charmItemsAppClass(
  base: ApplicationBase,
  editor: CharmItemsEditor,
): new () => ApplicationLike {
  const Base = base as unknown as new () => ApplicationLike;
  const { onError } = editor.deps;
  return class ImmersiveBastionsCharmItems extends Base {
    static DEFAULT_OPTIONS = windowOptions;

    async _renderHTML(): Promise<unknown> {
      const l = editor.deps.port.localize.bind(editor.deps.port);
      return charmItemsHtml(await editor.view(), l);
    }

    // Drawn only when opened and after its own actions: always anew,
    // keeping the scroll and the focus unless an action moves it
    // (docs/PLAN.md 13, item 354).
    _replaceHTML(result: unknown, content: ContentLike): void {
      if (this.element) this.element.style.maxHeight = "calc(100vh - 32px)";
      fill(content, typeof result === "string" ? result : "", () => {
        wire(content, editor, {
          redraw: () => {
            this.render().catch(onError);
          },
          close: () => {
            this.close().catch(onError);
          },
        });
      });
      focusAfter(content, editor);
    }
  };
}

export function createCharmItemsWindow(
  base: ApplicationBase,
  deps: CharmItemsWindowDeps,
): CharmItemsWindow {
  const editor = new CharmItemsEditor(deps);
  const CharmItemsApp = charmItemsAppClass(base, editor);
  let app: ApplicationLike | undefined;
  return {
    open: () => {
      editor.state = FRESH;
      app ??= new CharmItemsApp();
      const shown = app;
      shown
        .render({ force: true })
        .then(() => shown.bringToFront?.())
        .catch(deps.onError);
    },
  };
}
