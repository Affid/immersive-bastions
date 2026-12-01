// After the end-to-end tests: deletes what the run left in the shared
// test world (`leftovers.ts`): of what was made since the suite started,
// the module's actors whose character is gone, bastion chat cards of
// characters that are gone, and the module's character folders left
// empty. Nothing else is touched.
import { chromium } from "@playwright/test";
import {
  leftovers,
  SUITE_START,
  type Leftovers,
  type WorldRows,
} from "./leftovers.ts";
import { joinWorld } from "./world.ts";

const M = "immersive-bastions";

/** The rows `leftovers` reads, from Foundry's collections in the page. */
const READ = `
  const M = "${M}";
  const text = (v) => (typeof v === "string" && v ? v : undefined);
  return {
    actors: game.actors.map((a) => ({ id: a.id, uuid: a.uuid, createdTime: a._stats?.createdTime,
      ownerUuid: text(a.getFlag(M, "ownerUuid")), folder: text(a.folder?.id) })),
    messages: game.messages.map((m) => ({ id: m.id, createdTime: m._stats?.createdTime, speakerActor: text(m.speaker?.actor),
      ours: !!m.flags?.[M], actorUuid: text(m.flags?.[M]?.actorUuid),
      bastionType: ["bastionOrder", "bastionTurn", "bastionAttack"].includes(m.type) })),
    folders: game.folders.filter((f) => f.type === "Actor").map((f) => ({ id: f.id, createdTime: f._stats?.createdTime,
      ownerUuid: text(f.getFlag(M, "folderOf")), root: f.getFlag(M, "bastionsRoot") === true,
      parent: text(f.folder?.id) })),
  };`;

const DELETE = `
  await Actor.deleteDocuments(arg.actors);
  await ChatMessage.deleteDocuments(arg.messages);
  await Folder.deleteDocuments(arg.folders);`;

export default async function globalTeardown(): Promise<void> {
  const since = Number(process.env[SUITE_START]);
  if (!Number.isFinite(since)) {
    process.stdout.write("Test world not cleaned: no start time from setup.\n");
    return;
  }
  const browser = await chromium.launch();
  try {
    const gm = await joinWorld(browser, "Gamemaster");
    try {
      const rows = await gm.page.evaluate<WorldRows>(
        `(async () => { ${READ} })()`,
      );
      const found: Leftovers = leftovers(rows, since);
      await gm.page.evaluate(
        `(async (arg) => { ${DELETE} })(${JSON.stringify(found)})`,
      );
      // Reported in the terminal, after Playwright's own list.
      process.stdout.write(
        `Test world cleaned: ${String(found.actors.length)} actor(s), ${String(found.messages.length)} chat card(s), ${String(found.folders.length)} folder(s).\n`,
      );
    } finally {
      await gm.close();
    }
  } finally {
    await browser.close();
  }
}
