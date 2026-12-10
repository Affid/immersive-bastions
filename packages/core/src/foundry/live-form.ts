import { DIALOG_WIDTH } from "../constants.ts";

/**
 * Foundry's dialog with a small form (docs/PLAN.md 8.6): the named fields
 * when OK is pressed, radio buttons and boxes only when picked, or null
 * when it is closed.
 */
interface FormInput {
  readonly name: string;
  readonly value: string;
  readonly type?: string;
  readonly checked?: boolean;
}

interface FormLike {
  querySelectorAll(selector: string): Iterable<FormInput>;
}

interface FormButton {
  readonly form?: FormLike | null;
}

interface FormGlobals {
  foundry?: {
    applications?: {
      api?: { DialogV2?: { wait(options: object): Promise<unknown> } };
    };
  };
}

const PICKED_ONLY: ReadonlySet<string | undefined> = new Set([
  "radio",
  "checkbox",
]);

function fieldsOf(form: FormLike | null | undefined): Record<string, string> {
  const inputs = [...(form?.querySelectorAll("input, select") ?? [])];
  return Object.fromEntries(
    inputs
      .filter((i) => i.name !== "" && (!PICKED_ONLY.has(i.type) || i.checked))
      .map((i) => [i.name, i.value]),
  );
}

const isFields = (value: unknown): value is Record<string, string> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export async function liveForm(
  title: string,
  content: string,
  ok: string,
  width = DIALOG_WIDTH,
): Promise<Readonly<Record<string, string>> | null> {
  const dialog = (globalThis as FormGlobals).foundry?.applications?.api
    ?.DialogV2;
  if (!dialog) return null;
  const picked = await dialog.wait({
    window: { title },
    position: { width },
    content,
    rejectClose: false,
    modal: true,
    buttons: [
      {
        action: "ok",
        label: ok,
        default: true,
        callback: (_event: unknown, button: FormButton) =>
          fieldsOf(button.form),
      },
    ],
  });
  return isFields(picked) ? picked : null;
}
