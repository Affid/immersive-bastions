import { MODULE_ID } from "../constants.ts";
import { slotTableFromCells } from "../domain/slot-table.ts";
import type { ApplicationBase } from "./console-window.ts";
import { fill } from "./focus-keep.ts";
import type { WritableSettings } from "./gm-state.ts";
import type { FoundryPort } from "./port.ts";
import {
  knownFacilityTypes,
  readSlotFields,
  slotTableRows,
  slotTableTexts,
  type SlotField,
} from "./slot-table-fields.ts";
import { readSlotTableSetting } from "./slot-table-setting.ts";
import { slotTableHtml, type SlotTableView } from "./slot-table-view.ts";

/**
 * The GM's slot table window (docs/PLAN.md 8.4), the root of a chunk of
 * its own: hireling and defender slots by facility type and size, saved
 * in the `slotTable` world setting. Save checks every field first and
 * saves nothing while one is invalid; "Reset to the rules" asks, then
 * saves `{}`, which reads as the rules' table.
 */

export interface SlotTableWindowDeps {
  readonly port: Pick<FoundryPort, "localize" | "notify">;
  /** The world settings, where the table is read and saved. */
  readonly settings: WritableSettings;
  /** dnd5e's special facility subtypes, as `CONFIG` holds them. */
  readonly subtypes: () => unknown;
  /** Foundry's yes/no dialog. */
  readonly confirm: (title: string, text: string) => Promise<boolean>;
  readonly onError: (error: unknown) => void;
}

export interface SlotTableWindow {
  open(): void;
}

interface ElementLike {
  readonly dataset?: Readonly<Record<string, string | undefined>>;
  readonly name?: string;
  readonly value?: string;
  addEventListener?(
    event: string,
    fn: (event: { preventDefault(): void }) => void,
  ): void;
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

const T = `${MODULE_ID}.slotTable`;
const SETTING = "slotTable";

/** What the window shows besides the saved table; replaced whole. */
interface EditorState {
  /** What the GM typed, kept while a save is refused. */
  readonly typed: Readonly<Record<string, string>> | undefined;
  readonly invalid: readonly string[];
  /** The control to focus after the next drawing. */
  readonly focus: string | undefined;
}

const FRESH: EditorState = { typed: undefined, invalid: [], focus: undefined };

/** The window's state and what Save and Reset do; no DOM. */
class SlotTableEditor {
  state: EditorState = FRESH;
  /** A save or reset is running. */
  busy = false;
  readonly deps: SlotTableWindowDeps;

  constructor(deps: SlotTableWindowDeps) {
    this.deps = deps;
  }

  l(key: string): string {
    return this.deps.port.localize(key);
  }

  view(): SlotTableView {
    const table = readSlotTableSetting(this.deps.settings);
    const known = knownFacilityTypes(this.deps.subtypes(), (key) =>
      this.l(key),
    );
    return {
      rows: slotTableRows(known, table),
      values: this.state.typed ?? slotTableTexts(table),
      invalid: this.state.invalid,
    };
  }

  /** Saves the typed table; false, with the fields marked, if one is invalid. */
  async save(fields: readonly SlotField[]): Promise<boolean> {
    const read = readSlotFields(fields);
    if (read.invalid.length > 0) {
      this.state = {
        typed: Object.fromEntries(fields.map((f) => [f.name, f.value])),
        invalid: read.invalid,
        focus: `[aria-invalid="true"]`,
      };
      this.deps.port.notify("warn", this.l(`${T}.invalid`));
      return false;
    }
    const table = slotTableFromCells(read.cells);
    await this.deps.settings.set(MODULE_ID, SETTING, { table });
    this.deps.port.notify("info", this.l(`${T}.saved`));
    return true;
  }

  /** Saves the rules' table after asking; false when the GM says no. */
  async reset(): Promise<boolean> {
    const title = this.l(`${T}.confirm.title`);
    if (!(await this.deps.confirm(title, this.l(`${T}.confirm.text`))))
      return false;
    await this.deps.settings.set(MODULE_ID, SETTING, {});
    this.state = { ...FRESH, focus: "input" };
    return true;
  }

  /** Reports a failed save: the details to the log, a notice to the GM. */
  failed(error: unknown): void {
    this.deps.onError(error);
    this.deps.port.notify("error", this.l(`${T}.failed`));
  }

  /** Runs one save or reset at a time, reporting a failure. */
  run(work: () => Promise<void>): void {
    if (this.busy) return;
    this.busy = true;
    work()
      .catch((error: unknown) => {
        this.failed(error);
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

function fieldsOf(content: ContentLike): readonly SlotField[] {
  return [...content.querySelectorAll("input[name]")].map((field) => ({
    name: field.name ?? "",
    value: field.value ?? "",
  }));
}

function wire(
  content: ContentLike,
  editor: SlotTableEditor,
  controls: WindowControls,
): void {
  content.querySelector("form")?.addEventListener?.("submit", (event) => {
    event.preventDefault();
    editor.run(async () => {
      if (await editor.save(fieldsOf(content))) controls.close();
      else controls.redraw();
    });
  });
  for (const button of content.querySelectorAll("[data-ib-slot]"))
    button.addEventListener?.("click", () => {
      const action = button.dataset?.ibSlot;
      if (action === "cancel") controls.close();
      if (action === "reset")
        editor.run(async () => {
          if (await editor.reset()) controls.redraw();
        });
    });
}

/** Puts the focus where the last action asked, once. */
function focusAfter(content: ContentLike, editor: SlotTableEditor): void {
  const { focus } = editor.state;
  if (!focus) return;
  editor.state = { ...editor.state, focus: undefined };
  content.querySelector(focus)?.focus?.();
}

const windowOptions = {
  id: `${MODULE_ID}-slot-table`,
  tag: "section",
  classes: [`${MODULE_ID}-window`, `${MODULE_ID}-slot-table`, "dnd5e2"],
  window: { title: `${T}.title`, icon: "fa-solid fa-table", resizable: true },
  position: { width: 640, height: "auto" },
};

function slotTableAppClass(
  base: ApplicationBase,
  editor: SlotTableEditor,
): new () => ApplicationLike {
  const Base = base as unknown as new () => ApplicationLike;
  const { onError } = editor.deps;
  return class ImmersiveBastionsSlotTable extends Base {
    static DEFAULT_OPTIONS = windowOptions;

    _renderHTML(): Promise<unknown> {
      const l = editor.deps.port.localize.bind(editor.deps.port);
      return Promise.resolve(slotTableHtml(editor.view(), l));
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

export function createSlotTableWindow(
  base: ApplicationBase,
  deps: SlotTableWindowDeps,
): SlotTableWindow {
  const editor = new SlotTableEditor(deps);
  const SlotTableApp = slotTableAppClass(base, editor);
  let app: ApplicationLike | undefined;
  return {
    open: () => {
      // Each opening starts from the saved table.
      editor.state = FRESH;
      app ??= new SlotTableApp();
      const shown = app;
      shown
        .render({ force: true })
        .then(() => shown.bringToFront?.())
        .catch(deps.onError);
    },
  };
}
