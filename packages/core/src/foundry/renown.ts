/**
 * dnd5e's world setting "Renown", read live (docs/PLAN.md 8.13); off
 * when it can't be read, as in an older dnd5e. In a file of its own: the
 * entry's House Favor check and the GM's renown items both read it.
 */
export function liveRenownOn(): boolean {
  try {
    const g = globalThis as {
      game?: { settings?: { get?(scope: string, key: string): unknown } };
    };
    return g.game?.settings?.get?.("dnd5e", "renownScore") === true;
  } catch {
    return false;
  }
}
