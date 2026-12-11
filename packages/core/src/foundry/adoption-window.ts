import { MODULE_ID } from "../constants.ts";
import type { AdoptOutcome } from "./adoption-apply.ts";
import { requestsFrom, type FormField } from "./adoption-form.ts";
import { scanAdoption, type ScanDeps } from "./adoption-scan.ts";
import { adoptionHtml } from "./adoption-view.ts";
import { ADOPT_ACTION } from "./adopt-name.ts";
import type { ApplicationBase } from "./console-window.ts";
import { fill } from "./focus-keep.ts";
import type { GmAnswer } from "./gm-request.ts";

/**
 * The adoption wizard (docs/PLAN.md 8.10), part of the `adoption` chunk:
 * what each character's bastion still needs decided, with the rules'
 * defaults. Apply sends one request per character to the active GM's
 * client, then the window reads the world again, so what was decided
 * goes and what was skipped stays.
 */

export interface AdoptionWindowDeps extends ScanDeps {
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  readonly onError: (error: unknown) => void;
}

export interface AdoptionWindow {
  open(): void;
}

interface ElementLike {
  readonly name?: string;
  readonly value?: string;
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

interface ApplicationLike {
  readonly element: { readonly style: Record<string, string> } | null;
  render(options?: object): Promise<unknown>;
  bringToFront?(): void;
  close(): Promise<unknown>;
}

const T = `${MODULE_ID}.adoption`;

/** Sends each character's decisions in turn and tells the GM the count. */
export async function applyFields(
  fields: readonly FormField[],
  deps: AdoptionWindowDeps,
): Promise<void> {
  let done = 0;
  let skipped = 0;
  for (const request of requestsFrom(fields)) {
    const answer = await deps.askGm(ADOPT_ACTION, request);
    if (!answer.ok) {
      deps.port.notify(
        "warn",
        deps.port.localize(`${T}.refused`, { code: answer.code }),
      );
      continue;
    }
    const outcome = answer.value as AdoptOutcome;
    done += outcome.done;
    skipped += outcome.skipped;
  }
  deps.port.notify(
    "info",
    deps.port.localize(`${T}.applied`, {
      done: String(done),
      skipped: String(skipped),
    }),
  );
}

function fieldsOf(content: ContentLike): readonly FormField[] {
  return [...content.querySelectorAll("select[name]")].map((field) => ({
    name: field.name ?? "",
    value: field.value ?? "",
  }));
}

function wire(
  content: ContentLike,
  deps: AdoptionWindowDeps,
  app: { redraw(): void; close(): void },
): void {
  let busy = false;
  content.querySelector("form")?.addEventListener?.("submit", (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    applyFields(fieldsOf(content), deps)
      .catch((error: unknown) => {
        deps.onError(error);
        deps.port.notify("error", deps.port.localize(`${T}.failed`));
      })
      .finally(() => {
        busy = false;
        app.redraw();
      });
  });
  content
    .querySelector("[data-ib-adopt='close']")
    ?.addEventListener?.("click", () => {
      app.close();
    });
}

const windowOptions = {
  id: `${MODULE_ID}-adoption`,
  tag: "section",
  classes: [`${MODULE_ID}-window`, `${MODULE_ID}-adoption`, "dnd5e2"],
  window: {
    title: `${T}.title`,
    icon: "fa-solid fa-clipboard-list",
    resizable: true,
  },
  position: { width: 860, height: "auto" },
};

function adoptionAppClass(
  base: ApplicationBase,
  deps: AdoptionWindowDeps,
): new () => ApplicationLike {
  const Base = base as unknown as new () => ApplicationLike;
  return class ImmersiveBastionsAdoption extends Base {
    static DEFAULT_OPTIONS = windowOptions;

    _renderHTML(): Promise<unknown> {
      const l = deps.port.localize.bind(deps.port);
      return Promise.resolve(adoptionHtml(scanAdoption(deps), l));
    }

    // Drawn only when opened and after Apply: always anew, keeping the
    // scroll and the focus (docs/PLAN.md 13, item 354).
    _replaceHTML(result: unknown, content: ContentLike): void {
      if (this.element) this.element.style.maxHeight = "calc(100vh - 32px)";
      fill(content, typeof result === "string" ? result : "", () => {
        wire(content, deps, {
          redraw: () => {
            this.render().catch(deps.onError);
          },
          close: () => {
            this.close().catch(deps.onError);
          },
        });
      });
    }
  };
}

export function createAdoptionWindow(
  base: ApplicationBase,
  deps: AdoptionWindowDeps,
): AdoptionWindow {
  const AdoptionApp = adoptionAppClass(base, deps);
  let app: ApplicationLike | undefined;
  return {
    open: () => {
      app ??= new AdoptionApp();
      const shown = app;
      shown
        .render({ force: true })
        .then(() => shown.bringToFront?.())
        .catch(deps.onError);
    },
  };
}
