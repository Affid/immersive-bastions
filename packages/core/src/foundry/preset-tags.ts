import { MODULE_ID } from "../constants.ts";
import { isTag } from "../domain/presets.ts";
import {
  PLACEABLE_TYPES,
  type PlaceableType,
} from "../domain/room-geometry.ts";
import type { HookBus } from "./completions.ts";
import { FLAG } from "./flags.ts";
import { docsOf, tagOf, type PresetScene } from "./preset-docs.ts";

/**
 * Keeps presets' tags one per placeable on a scene
 * (docs/PLAN-ROOM-PRESETS.md 4.5). Paste and the sidebar's Duplicate copy
 * flags, so a new placeable whose tag its scene already has loses it.
 * Undoing a delete brings the tag back, the original being gone. Runs on
 * the creating client, before the document is saved.
 */

interface PendingPlaceable {
  readonly id?: string | null;
  readonly parent?: PresetScene | null;
  updateSource(changes: object): unknown;
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;

function tagInData(data: unknown): string | undefined {
  const flags = isRecord(data) ? data.flags : undefined;
  const ours = isRecord(flags) ? flags[MODULE_ID] : undefined;
  const tag = isRecord(ours) ? ours[FLAG.tag] : undefined;
  return isTag(tag) ? tag : undefined;
}

function taken(
  scene: PresetScene,
  type: PlaceableType,
  tag: string,
  id: unknown,
) {
  return docsOf(scene, type).some((doc) => doc.id !== id && tagOf(doc) === tag);
}

export function installTagGuard(hooks: HookBus): void {
  for (const type of PLACEABLE_TYPES)
    hooks.on(`preCreate${type}`, (doc: PendingPlaceable, data: unknown) => {
      const tag = tagInData(data);
      const scene = doc.parent;
      if (tag && scene && taken(scene, type, tag, doc.id))
        doc.updateSource({ [`flags.${MODULE_ID}.${FLAG.tag}`]: null });
    });
}
