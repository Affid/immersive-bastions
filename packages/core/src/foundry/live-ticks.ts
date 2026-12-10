import { DIALOG_WIDTH } from "../constants.ts";

/**
 * Foundry's dialog with checkboxes (docs/PLAN.md 8.7): the values of the
 * boxes ticked when OK is pressed, or null when it is closed.
 */
interface TickForm {
  querySelectorAll(selector: string): Iterable<{ readonly value: string }>;
}

interface TickButton {
  readonly form?: TickForm | null;
}

interface TickGlobals {
  foundry?: {
    applications?: {
      api?: { DialogV2?: { wait(options: object): Promise<unknown> } };
    };
  };
}

export async function liveTicks(
  title: string,
  content: string,
  ok: string,
): Promise<readonly string[] | null> {
  const dialog = (globalThis as TickGlobals).foundry?.applications?.api
    ?.DialogV2;
  if (!dialog) return null;
  const picked = await dialog.wait({
    window: { title },
    position: { width: DIALOG_WIDTH },
    content,
    rejectClose: false,
    modal: true,
    buttons: [
      {
        action: "ok",
        label: ok,
        default: true,
        callback: (_event: unknown, button: TickButton): string[] =>
          [...(button.form?.querySelectorAll("input:checked") ?? [])].map(
            (input) => input.value,
          ),
      },
    ],
  });
  return Array.isArray(picked)
    ? picked.filter((v): v is string => typeof v === "string")
    : null;
}
