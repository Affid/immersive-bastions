/** A button, as far as it can be switched off while its work runs. */
export interface BusyButton {
  disabled: boolean;
}

/**
 * Runs a button's work with the button disabled until the work settles,
 * so a second press can't start it again: a second dialog, a second
 * request, a second bastion turn (docs/PLAN.md 13, item 354). A press on a
 * button that is busy starts nothing. A failure is passed on.
 */
export async function busy(
  button: BusyButton,
  work: () => Promise<unknown>,
): Promise<void> {
  if (button.disabled) return;
  button.disabled = true;
  try {
    await work();
  } finally {
    button.disabled = false;
  }
}

/** A button whose press can be listened for. */
export interface Pressable extends BusyButton {
  addEventListener(type: string, fn: () => void): void;
}

/** Wires a button's press to its work, the button off until it is done. */
export function onPress(
  button: Pressable,
  work: () => Promise<unknown>,
  onError: (error: unknown) => void,
): void {
  button.addEventListener("click", () => {
    busy(button, work).catch(onError);
  });
}
